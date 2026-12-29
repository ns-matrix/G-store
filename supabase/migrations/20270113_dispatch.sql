-- Parcel access is separate from checkout identity and the private handover code.
alter table public.gstore_sales add column parcel_code text not null default
 upper(substr(replace(gen_random_uuid()::text,'-',''),1,24)),
 add column parcel_message text not null default '' check(length(parcel_message)<=220);
create unique index gstore_parcel_lookup on public.gstore_sales(parcel_code);
create index gstore_event_dispatch on public.gstore_sale_events(sale_id,created_at);
create index gstore_daily_bills on public.gstore_bills(issued_at,sale_id);

create function public.gstore_track_parcel(p_code text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('status',case when s.payment='refunded' or s.shipping_refunded then 'cancelled' else s.status end,'stage',case when s.status='shipped' then s.delivery_stage end,
  'eta_from',s.eta_from,'eta_to',s.eta_to,
  'message',case when s.payment<>'refunded' and not s.shipping_refunded and s.status in ('confirmed','packing','packed','shipped') then s.parcel_message else '' end,
  'events',coalesce((select jsonb_agg(jsonb_build_object('type',e.event_type,'at',e.created_at) order by e.created_at,e.id)
    from public.gstore_sale_events e where e.sale_id=s.id and e.event_type in ('packing','packed','shipped','in_transit','out_for_delivery','attempted','delayed','delivered','cancelled','shipment_update')),'[]'::jsonb))
 from public.gstore_sales s where length(p_code)<=40 and s.parcel_code=upper(translate(p_code,' -','')) and s.status<>'awaiting_payment'
$$;
revoke all on function public.gstore_track_parcel(text) from public;
grant execute on function public.gstore_track_parcel(text) to anon,authenticated;

-- An update can occur more than once. All other events remain unique per order.
alter table gstore_private.order_mail drop constraint order_mail_event_check,
 drop constraint order_mail_sale_id_event_key,
 add column revision uuid not null default '00000000-0000-0000-0000-000000000000',
 add column public_note text not null default '',
 add column update_stage text,
 add column update_eta date,
 add constraint order_mail_event_check check(event in ('confirmed','shipped','collected','delivered','payment_due','parcel_update')),
 add unique(sale_id,event,revision);
create function gstore_private.record_parcel_update() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.parcel_message ~* '([0-9][ .-]?){6}|@|https?://|www[.]|\m(otp|password|utr)\M' then raise exception 'Leave personal details, codes and links out of public delivery messages.';end if;
 if not new.auto_checkout or new.website_request_id is null then return new;end if;
 if new.status='shipped' and exists(select 1 from gstore_private.order_mail where sale_id=new.id and event='shipped' and update_stage is null and sent_at is null and lease is null) then
  update gstore_private.order_mail set public_note=new.parcel_message,update_stage='shipped',update_eta=new.eta_to where sale_id=new.id and event='shipped' and sent_at is null;
 elsif (new.delivery_stage,new.parcel_message,new.eta_to) is distinct from (old.delivery_stage,old.parcel_message,old.eta_to) then
  insert into gstore_private.order_mail(sale_id,event,revision,public_note,update_stage,update_eta)
  values(new.id,'parcel_update',gen_random_uuid(),new.parcel_message,case when new.status='shipped' then new.delivery_stage else new.status end,new.eta_to);
 end if;
 return new;
end $$;
revoke all on function gstore_private.record_parcel_update() from public,anon,authenticated;
create trigger gstore_update_parcel after update of parcel_message on public.gstore_sales
 for each row execute function gstore_private.record_parcel_update();

create function public.gstore_parcel_message(p_sale uuid,p_note text,p_eta date) returns void language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 if length(trim(coalesce(p_note,''))) not between 3 and 220 or p_eta<today or p_eta>today+365 then raise exception 'Check your note and expected arrival date.';end if;
 update public.gstore_sales set parcel_message=trim(p_note),shipment_note=trim(p_note),updated_at=now(),
  eta_from=coalesce(p_eta,eta_from),eta_to=coalesce(p_eta,eta_to)
 where id=p_sale and status in ('confirmed','packing','packed','shipped') and payment<>'refunded' and not shipping_refunded
  and (parcel_message<>trim(p_note) or (p_eta is not null and p_eta is distinct from eta_to));
 if not found then raise exception 'Check the current stage or change the message before publishing.';end if;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,'shipment_update',trim(p_note),auth.uid());
end $$;
revoke all on function public.gstore_parcel_message(uuid,text,date) from public,anon;
grant execute on function public.gstore_parcel_message(uuid,text,date) to authenticated;

-- A seller can obtain a complete IST business day independently of the dashboard list limit.
create function public.gstore_dispatch_day(p_day date,p_scope text,p_sale uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare lo timestamptz:=p_day::timestamp at time zone 'Asia/Kolkata'; hi timestamptz:=(p_day+1)::timestamp at time zone 'Asia/Kolkata';
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 if p_day is null or p_scope not in ('issued','ordered','ready','single') or p_scope is null then raise exception 'Select a date and list.';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
 'id',s.id,'order_no',s.order_no,'customer_snapshot',s.customer_snapshot,'status',s.status,'payment',s.payment,
 'payment_method',s.payment_method,'shipping',s.shipping,'shipping_paid',s.shipping_paid,'shipping_refunded',s.shipping_refunded,
 'total',s.total,'tracking',s.parcel_code,'courier',s.courier,'ref',s.shipping_reference,'qty',(select sum((i->>'qty')::int) from jsonb_array_elements(s.items)i),
 'bills',coalesce((select jsonb_agg(jsonb_build_object('bill_no',b.bill_no,'kind',b.kind,'snapshot',b.snapshot,'issued_at',b.issued_at))
 from public.gstore_bills b where b.sale_id=s.id and (p_scope<>'issued' or b.issued_at<hi)),'[]'::jsonb),
 'received',coalesce((select sum(case when b.kind='shipping_receipt' then s.shipping_paid else s.total-s.shipping_paid end)
 from public.gstore_bills b where b.sale_id=s.id and b.kind in ('shipping_receipt','receipt') and b.issued_at>=lo and b.issued_at<hi),0)
 ) order by s.order_no),'[]'::jsonb) from public.gstore_sales s where
 case p_scope when 'issued' then exists(select 1 from public.gstore_bills b where b.sale_id=s.id and b.issued_at>=lo and b.issued_at<hi)
 when 'ordered' then s.created_at>=lo and s.created_at<hi
 when 'ready' then s.status in ('confirmed','packing','packed') and s.payment<>'refunded' and not s.shipping_refunded
 when 'single' then s.id=p_sale else false end);
end $$;
revoke all on function public.gstore_dispatch_day(date,text,uuid) from public,anon;
grant execute on function public.gstore_dispatch_day(date,text,uuid) to authenticated;

create or replace function public.gstore_shipment_update(p_sale uuid,p_step text,p_courier text,p_reference text,p_eta date,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare s public.gstore_sales%rowtype; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 select * into s from public.gstore_sales where id=p_sale for update;
 if not found or s.website_request_id is null or s.payment='refunded' or s.shipping_refunded then raise exception 'Shipment unavailable';end if;
 if p_eta is not null and (p_eta<today or p_eta>today+365) then raise exception 'Choose a current or future delivery date';end if;
 if length(trim(coalesce(p_courier,''))) not between 2 and 80 or length(trim(coalesce(p_reference,''))) not between 2 and 180 then raise exception 'Enter a courier name and tracking number';end if;
 if p_step='shipped' then
  perform gstore_private.seller_change_sale(p_sale,'shipped',p_reference);
 elsif s.status='shipped' and p_step in ('out_for_delivery','delayed','attempted','in_transit','update') then
  if p_step='attempted' and s.delivery_stage<>'out_for_delivery' then raise exception 'Mark out for delivery before recording an attempt';end if;
  if p_step=s.delivery_stage then raise exception 'This status was already recorded';end if;
  if p_step in ('delayed','attempted') and length(trim(coalesce(p_note,'')))<3 then raise exception 'Explain the delay or next attempt to the buyer';end if;
  insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,case when p_step='update' then 'shipment_update' else p_step end,trim(coalesce(p_note,'')),auth.uid());
 else raise exception 'Check the current order stage';end if;
 update public.gstore_sales set courier=trim(p_courier),shipping_reference=trim(p_reference),
  delivery_stage=case when p_step='shipped' then 'in_transit' when p_step='update' then delivery_stage else p_step end,
  eta_from=case when p_eta is not null then p_eta when p_step in ('attempted','delayed') then null else eta_from end,
  eta_to=case when p_eta is not null then p_eta when p_step in ('attempted','delayed') then null else eta_to end,
  parcel_message=trim(coalesce(p_note,'')),shipment_note=trim(coalesce(p_note,'')),updated_at=now() where id=p_sale;
end $$;


CREATE OR REPLACE FUNCTION gstore_private.tracking_sales(p_reference uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object(
  'parcel_code',s.parcel_code,'parcel_message',s.parcel_message,'courier',s.courier,'delivery_stage',s.delivery_stage,'eta_from',s.eta_from,'eta_to',s.eta_to,'shipment_note',s.shipment_note,
  'request_created',s.request_created,'request_history',s.request_history,
  'history',coalesce((select jsonb_agg(jsonb_build_object('type',e.event_type,'at',e.created_at) order by e.created_at,e.id)
    from public.gstore_sale_events e where e.sale_id=s.id and e.event_type in
    ('submitted','gateway_capture','upi_rejected','paid','verify_shipping','packing','packed','shipped','out_for_delivery','attempted','delayed','in_transit','shipment_update','delivered','cancelled','expired','refunded','refund_shipping')),'[]'::jsonb),
  'id',s.id,'order_no',s.order_no,'status',s.status,'payment',s.payment,'payment_method',s.payment_method,
  'payment_reference',s.payment_reference,'shipping_reference',s.shipping_reference,'updated_at',s.updated_at,
  'auto_checkout',s.auto_checkout,'hold_until',s.hold_until,'shipping_paid',s.shipping_paid,'shipping_refunded',s.shipping_refunded,'total',s.total,'subtotal',s.subtotal,'shipping',s.shipping,'discount',s.discount,'items',s.items,'packaging',coalesce(s.customer_snapshot->'packaging','[]'::jsonb),'created_at',s.created_at,
  'request_id',s.website_request_id,'delivery_code',(select d.code from gstore_private.delivery_codes d where d.sale_id=s.id and s.status='shipped'),
  'seller_upi_id',case when (s.payment_method='upi_manual' or (s.auto_checkout and s.status='awaiting_payment')) then nullif((select p.upi_id from public.gstore_seller_profile p where p.id=1),'') end,
  'gateway_started',s.gateway_order is not null,'gateway_capture',s.gateway_payment,
  'use_razorpay',s.auto_checkout and s.status='awaiting_payment' and (s.gateway_order is not null or (select razorpay_enabled from public.gstore_settings where id=1)),
  'proforma',case when s.status='awaiting_payment' then gstore_private.payment_document(s.id) end,
  'upi_submission',(select jsonb_build_object('reference',u.reference,'status',u.status,'created_at',u.created_at,'review_note',u.review_note) from public.gstore_upi_payment_submissions u where u.sale_id=s.id and u.customer_id=auth.uid()),
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'bill_no',b.bill_no,'kind',b.kind,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b where b.sale_id=s.id),'[]'::jsonb),
  'reviews',coalesce((select jsonb_agg(jsonb_build_object('sku',v.sku,'status',v.status)) from public.gstore_reviews v where v.sale_id=s.id and v.user_id=auth.uid()),'[]'::jsonb)
 ) order by s.created_at desc),'[]'::jsonb)
 from (select s.*,r.created_at as request_created,r.tracking_history as request_history from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where r.customer_id=auth.uid() order by (r.id=p_reference or s.id=p_reference) desc,s.created_at desc limit 100)s
$function$
;


CREATE OR REPLACE FUNCTION public.gstore_order_mail(p_action text, p_id uuid DEFAULT NULL::uuid, p_lease uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare job gstore_private.order_mail%rowtype; result jsonb;
begin
 if p_action='notice' then
  if not exists(select 1 from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where s.id=p_id and r.customer_id=auth.uid() and s.status='awaiting_payment' and s.hold_until>now()) then raise exception 'Payment notice unavailable';end if;
 elsif p_action='notice_sent' then
  update gstore_private.order_mail m set sent_at=now(),lease=null from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where m.id=p_id and m.lease=p_lease and m.sale_id=s.id and m.event='payment_due' and r.customer_id=auth.uid() and m.sent_at is null;
  return to_jsonb(found);
 elsif not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 if p_action='status' then
  return (select jsonb_build_object('waiting',count(*) filter(where sent_at is null),'sent',count(*) filter(where sent_at is not null)) from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id where s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded');
 elsif p_action='sent' then
  update gstore_private.order_mail set sent_at=now(),lease=null where id=p_id and lease=p_lease and sent_at is null;
  if not found then raise exception 'Mail lease expired';end if;
  return 'true'::jsonb;
 elsif p_action not in ('notice','claim') or p_action is null then raise exception 'Unknown action';end if;
 select m.* into job from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id
 where (p_action='claim' or (m.event='payment_due' and m.sale_id=p_id)) and (m.event<>'payment_due' or s.hold_until>now()) and m.sent_at is null and m.retry_at<=now() and s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded'
 and not exists(select 1 from gstore_private.order_mail earlier where earlier.sale_id=m.sale_id and earlier.sent_at is null and earlier.created_at<m.created_at)
 order by m.created_at,m.id limit 1 for update of m skip locked;
 if not found then return null; end if;
 update gstore_private.order_mail set lease=gen_random_uuid(),attempts=attempts+1,retry_at=now()+interval '5 minutes' where id=job.id returning * into job;
 select jsonb_build_object('id',job.id,'lease',job.lease,'event',job.event,'parcel_code',s.parcel_code,'buyer',s.customer_snapshot->>'name','note',job.public_note,'stage',job.update_stage,'eta',job.update_eta,'request_id',r.id,'email',r.email,'order_no',s.order_no,
 'total',s.total,'shipping',s.shipping,'method',s.payment_method,'tracking',s.shipping_reference,'status',s.status,
 'bills',case when job.event='payment_due' then jsonb_build_array(gstore_private.payment_document(s.id)) else coalesce((select jsonb_agg(jsonb_build_object('kind',b.kind,'bill_no',b.bill_no,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b
 where b.sale_id=s.id and ((job.event='confirmed' and (b.kind='order_summary' or b.kind=case when s.payment_method='cod' then 'shipping_receipt' else 'receipt' end)) or (job.event='collected' and b.kind in ('receipt','order_summary')))),'[]'::jsonb) end)
 into result from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where s.id=job.sale_id;
 return result;
end $function$
;


create or replace function gstore_private.claim_automatic_mail() returns jsonb language plpgsql security definer set search_path='' as $function$
declare job gstore_private.order_mail%rowtype; result jsonb;
begin
 select m.* into job from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id
 where m.created_at >= (select installed_at from gstore_private.payment_worker where id=1)
 and m.attempts<10 and (m.event<>'payment_due' or s.hold_until>now()) and m.sent_at is null and m.retry_at<=now() and s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded'
 and not exists(select 1 from gstore_private.order_mail earlier where earlier.sale_id=m.sale_id and earlier.sent_at is null and earlier.created_at<m.created_at)
 order by m.created_at,m.id limit 1 for update of m skip locked;
 if not found then return null; end if;
 update gstore_private.order_mail set lease=gen_random_uuid(),attempts=attempts+1,retry_at=now()+interval '5 minutes' where id=job.id returning * into job;
 select jsonb_build_object('id',job.id,'lease',job.lease,'event',job.event,'parcel_code',s.parcel_code,'buyer',s.customer_snapshot->>'name','note',job.public_note,'stage',job.update_stage,'eta',job.update_eta,'request_id',r.id,'email',r.email,'order_no',s.order_no,
 'total',s.total,'shipping',s.shipping,'method',s.payment_method,'tracking',s.shipping_reference,'status',s.status,
 'bills',case when job.event='payment_due' then jsonb_build_array(gstore_private.payment_document(s.id)) else coalesce((select jsonb_agg(jsonb_build_object('kind',b.kind,'bill_no',b.bill_no,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b
 where b.sale_id=s.id and ((job.event='confirmed' and (b.kind='order_summary' or b.kind=case when s.payment_method='cod' then 'shipping_receipt' else 'receipt' end)) or (job.event='collected' and b.kind in ('receipt','order_summary')))),'[]'::jsonb) end)
 into result from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where s.id=job.sale_id;
 return result;
end $function$
;


notify pgrst,'reload schema';
