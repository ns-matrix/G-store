-- One private tracking reference from quote to handover. No raw internal event details in the buyer response.
alter table public.gstore_order_requests add column tracking_history jsonb not null default '[]'::jsonb;
alter table public.gstore_sales add column courier text not null default '' check(length(courier)<=80),
 add column delivery_stage text not null default 'in_transit' check(delivery_stage in ('in_transit','out_for_delivery','delayed','attempted')),
 add column eta_from date,add column eta_to date,add column shipment_note text not null default '' check(length(shipment_note)<=220);

create function gstore_private.track_request_change() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status<>new.status then
  if exists(select 1 from public.gstore_sales where website_request_id=old.id) and new.status<>'closed' then raise exception 'This request already has an order';end if;
  new.tracking_history:=old.tracking_history||jsonb_build_array(jsonb_build_object('type',new.status,'at',clock_timestamp()));
 end if;
 return new;
end $$;
revoke all on function gstore_private.track_request_change() from public,anon,authenticated;
create trigger gstore_request_history before update of status on public.gstore_order_requests for each row execute function gstore_private.track_request_change();

-- Freeze the zone estimate on confirmation, in the store's timezone.
create function gstore_private.delivery_estimate() returns trigger language plpgsql security definer set search_path='' as $$
declare estimate jsonb; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if new.website_request_id is not null and new.status='confirmed' and old.status='awaiting_payment' then
  select gstore_private.delivery_check(r.pin,exists(select 1 from jsonb_to_recordset(new.items) i(sku text) join public.gstore_products p on p.sku=i.sku where p.perishable))
  into estimate from public.gstore_order_requests r where r.id=new.website_request_id;
  new.eta_from:=today+(estimate->>'min_days')::integer;
  new.eta_to:=today+(estimate->>'max_days')::integer;
 end if;
 return new;
end $$;
revoke all on function gstore_private.delivery_estimate() from public,anon,authenticated;
create trigger gstore_freeze_estimate before update of status on public.gstore_sales for each row execute function gstore_private.delivery_estimate();

create function public.gstore_approve_request(p_request uuid,p_shipping integer,p_discount integer) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 update public.gstore_order_requests set status='quoted' where id=p_request and status in ('received','reviewing');
 return public.gstore_approve_quote(p_request,p_shipping,p_discount);
end $$;
revoke all on function public.gstore_approve_request(uuid,integer,integer) from public,anon;
grant execute on function public.gstore_approve_request(uuid,integer,integer) to authenticated;

create function public.gstore_shipment_update(p_sale uuid,p_step text,p_courier text,p_reference text,p_eta date,p_note text)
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
  shipment_note=trim(coalesce(p_note,'')),updated_at=now() where id=p_sale;
end $$;
revoke all on function public.gstore_shipment_update(uuid,text,text,text,date,text) from public,anon;
grant execute on function public.gstore_shipment_update(uuid,text,text,text,date,text) to authenticated;

CREATE OR REPLACE FUNCTION gstore_private.seller_change_sale(p_sale uuid, p_action text, p_reference text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sale_row public.gstore_sales%rowtype; item record; uid uuid:=auth.uid(); ref text:=trim(coalesce(p_reference,''));
begin
 if uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if length(ref)>180 then raise exception 'Reference is too long'; end if;
 select * into sale_row from public.gstore_sales where id=p_sale for update;
 if not found then raise exception 'Order not found'; end if;
 if sale_row.auto_checkout then
  if sale_row.status='shipped' and (p_action='delivered' or (p_action='paid' and sale_row.payment_method='cod')) and sale_row.delivery_stage<>'out_for_delivery' then raise exception 'Mark out for delivery before collection or handover';end if;
  if sale_row.payment='refunded' and p_action<>'cancelled' then raise exception 'Refund recorded. Cancel this order.'; end if;
  if sale_row.gateway_payment is not null and sale_row.status='awaiting_payment' then
   if p_action<>'approve_capture' or ref<>sale_row.gateway_payment then raise exception 'Check the captured payment and confirm the Razorpay reference'; end if;
   p_action:=case when sale_row.payment_method='cod' then 'verify_shipping' else 'paid' end;
  elsif p_action='approve_capture' then raise exception 'No captured payment awaiting review';end if;
  if p_action='verify_shipping' and sale_row.status='awaiting_payment' and sale_row.payment_method='cod' then
   update public.gstore_upi_payment_submissions set status='verified',reviewed_by=uid,reviewed_at=now(),review_note='Shipping payment verified' where sale_id=p_sale and status='pending' and amount=sale_row.shipping and upper(reference)=upper(ref);
   if not found and sale_row.gateway_payment is null then raise exception 'Match the shipping credit and UPI reference first';end if;
   update public.gstore_sales set shipping_paid=shipping,shipping_utr=ref,status='confirmed',updated_at=now() where id=p_sale;
   insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,p_action,ref,uid);
   return;
  end if;
  if p_action='refund_shipping' and sale_row.shipping_paid>0 and sale_row.payment='unpaid' and sale_row.status in ('confirmed','packing','packed') and length(ref)>=3 and not sale_row.shipping_refunded then
   update public.gstore_sales set shipping_refunded=true,updated_at=now() where id=p_sale;
   insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,p_action,ref,uid);
   return;
  end if;
  if sale_row.shipping_refunded and p_action<>'cancelled' then raise exception 'Delivery fee refunded. Cancel this order.';end if;
  if p_action='cancelled' and ((sale_row.shipping_paid>0 and not sale_row.shipping_refunded) or exists(select 1 from public.gstore_upi_payment_submissions where sale_id=p_sale and status='pending')) then raise exception 'Resolve the payment or refund the delivery fee before cancelling';end if;
  if p_action in ('packing','packed','shipped') and not (sale_row.payment='paid' or (sale_row.payment_method='cod' and sale_row.shipping_paid=sale_row.shipping)) then raise exception 'Verify payment before packing';end if;
  if p_action='refunded' and sale_row.status='shipped' then raise exception 'Resolve the shipment before recording a refund';end if;
 end if;
 if sale_row.website_request_id is not null then
  if p_action='shipped' and (sale_row.payment='refunded' or (sale_row.payment_method<>'cod' and sale_row.payment<>'paid')) then raise exception 'Verify payment before dispatch';end if;
  if p_action='paid' and sale_row.payment_method='razorpay' then raise exception 'Gateway verification required';end if;
  if p_action='paid' and sale_row.payment_method='upi_manual' and sale_row.gateway_payment is null and not exists(select 1 from public.gstore_upi_payment_submissions where sale_id=p_sale and status='pending' and amount=sale_row.total and upper(reference)=upper(ref)) then raise exception 'Match the submitted UPI reference to the exact bank credit first';end if;
  if p_action='delivered' then
   if sale_row.payment<>'paid' then raise exception 'Record collection before handover';end if;
   if not exists(select 1 from gstore_private.delivery_codes where sale_id=p_sale and code=ref) then raise exception 'Check the six-digit delivery code with the recipient';end if;
   delete from gstore_private.delivery_codes where sale_id=p_sale;
   ref:='Delivery code verified';
  end if;
 end if;
 if p_action='packing' and sale_row.status='confirmed' then
  update public.gstore_sales set status='packing',updated_at=now() where id=p_sale;
 elsif p_action='packed' and sale_row.auto_checkout and sale_row.status='packing' then
  update public.gstore_sales set status='packed',updated_at=now() where id=p_sale;
 elsif p_action='shipped' and sale_row.status=(case when sale_row.auto_checkout then 'packed' else 'packing' end) then
  if length(ref)<2 then raise exception 'Enter a tracking or dispatch reference'; end if;
  if sale_row.website_request_id is not null then
   insert into gstore_private.delivery_codes(sale_id,code) values(p_sale,lpad(((('x'||left(replace(gen_random_uuid()::text,'-',''),8))::bit(32)::bigint)%1000000)::text,6,'0'));
  end if;
  update public.gstore_sales set status='shipped',shipping_reference=ref,updated_at=now() where id=p_sale;
 elsif p_action='delivered' and sale_row.status='shipped' then
  update public.gstore_sales set status='delivered',updated_at=now() where id=p_sale;
 elsif p_action='cancelled' and sale_row.status in ('awaiting_payment','confirmed','packing','packed') then
  if sale_row.payment='paid' then raise exception 'Record the externally completed refund before cancellation'; end if;
  for item in select x.sku,x.qty from jsonb_to_recordset(sale_row.items) x(sku text,qty integer) order by x.sku loop
   update public.gstore_products set stock=stock+item.qty,updated_at=now() where sku=item.sku;
   if not found then raise exception 'Product missing; reconcile inventory before cancelling'; end if;
  end loop;
  update public.gstore_sales set status='cancelled',updated_at=now() where id=p_sale;
 elsif p_action='paid' and sale_row.payment='unpaid' and sale_row.status<>'cancelled' then
  if length(ref)<3 then raise exception 'Enter the verified payment method or reference'; end if;
  update public.gstore_sales set payment='paid',status=case when status='awaiting_payment' then 'confirmed' else status end,payment_reference=ref,updated_at=now() where id=p_sale;
 elsif p_action='refunded' and sale_row.payment='paid' then
  if length(ref)<3 then raise exception 'Enter an externally completed refund reference'; end if;
  update public.gstore_sales set payment='refunded',updated_at=now() where id=p_sale;
 else raise exception 'Action not allowed for this order state';
 end if;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,p_action,ref,uid);
end $function$
;
CREATE OR REPLACE FUNCTION gstore_private.tracking_sales(p_reference uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object(
  'courier',s.courier,'delivery_stage',s.delivery_stage,'eta_from',s.eta_from,'eta_to',s.eta_to,'shipment_note',s.shipment_note,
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
 order by m.created_at limit 1 for update of m skip locked;
 if not found then return null; end if;
 update gstore_private.order_mail set lease=gen_random_uuid(),attempts=attempts+1,retry_at=now()+interval '5 minutes' where id=job.id returning * into job;
 select jsonb_build_object('id',job.id,'lease',job.lease,'event',job.event,'request_id',r.id,'email',r.email,'order_no',s.order_no,
 'total',s.total,'shipping',s.shipping,'method',s.payment_method,'tracking',s.shipping_reference,'status',s.status,
 'bills',case when job.event='payment_due' then jsonb_build_array(gstore_private.payment_document(s.id)) else coalesce((select jsonb_agg(jsonb_build_object('kind',b.kind,'bill_no',b.bill_no,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b
 where b.sale_id=s.id and ((job.event='confirmed' and (b.kind='order_summary' or b.kind=case when s.payment_method='cod' then 'shipping_receipt' else 'receipt' end)) or (job.event='collected' and b.kind='receipt'))),'[]'::jsonb) end)
 into result from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where s.id=job.sale_id;
 return result;
end $function$
;
notify pgrst,'reload schema';

revoke all on function gstore_private.tracking_sales(uuid) from public,anon,authenticated;
create or replace function gstore_private.my_orders() returns jsonb language sql stable security definer set search_path='' as $$
 select gstore_private.tracking_sales(null);
$$;
create function public.gstore_my_tracking(p_reference uuid default null) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('orders',gstore_private.tracking_sales(p_reference),'requests',
 coalesce((select jsonb_agg(to_jsonb(visible) order by created_at desc) from (
  select r.id,r.status,r.created_at,r.updated_at,r.subtotal,r.payment_method,r.items,r.tracking_history,
    coalesce(r.delivery_address->'packaging','[]'::jsonb) as packaging
  from public.gstore_order_requests r where r.customer_id=auth.uid()
   and not exists(select 1 from public.gstore_sales s where s.website_request_id=r.id)
  order by (r.id=p_reference) desc,r.created_at desc limit 100
 ) visible),'[]'::jsonb));
$$;
revoke all on function public.gstore_my_tracking(uuid) from public,anon;
grant execute on function public.gstore_my_tracking(uuid) to authenticated;
notify pgrst,'reload schema';
