-- Check region, price and available payment rail on the server.
alter table public.gstore_delivery_zones add column auto_approve boolean not null default false,
 add column fee_override integer check(fee_override between 1 and 5000);
alter table public.gstore_sales add column gateway_payment text,add column gateway_received_at timestamptz;
create unique index gstore_unique_gateway_capture on public.gstore_sales(gateway_payment) where gateway_payment is not null;
alter table public.gstore_settings add constraint gstore_gateway_requires_backup check(not razorpay_enabled or upi_ready);
CREATE OR REPLACE FUNCTION gstore_private.delivery_check(p_pin text, p_fresh boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare z public.gstore_delivery_zones%rowtype;
begin
 if p_pin is null or p_pin !~ '^[1-9][0-9]{5}$' then return jsonb_build_object('eligible',false); end if;
 select * into z from public.gstore_delivery_zones where enabled and p_pin::integer between pin_start and pin_end and (not coalesce(p_fresh,false) or fresh)
 order by pin_end-pin_start, max_days, id limit 1;
 if not found then return jsonb_build_object('eligible',false); end if;
 return jsonb_build_object('eligible',true,'min_days',z.min_days,'max_days',z.max_days) ||
 (select case when z.auto_approve and auto_approval and delivery_fee is not null and upi_ready and requests_open
 then jsonb_build_object('automatic',true,'fee',coalesce(z.fee_override,delivery_fee)) else jsonb_build_object('automatic',false) end
 from public.gstore_settings where id=1);
end $function$
;
CREATE OR REPLACE FUNCTION public.gstore_checkout(p_key uuid, p_items jsonb, p_pin text, p_note text, p_address jsonb, p_payment_method text, p_fee integer, p_subtotal bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); req uuid; sid uuid; cid uuid; fee integer; r public.gstore_order_requests%rowtype; a jsonb; item record; lines jsonb:='[]'; pr public.gstore_products%rowtype;
begin
 if uid is null or p_key is null or gstore_private.is_admin() or not exists(select 1 from public.gstore_customer_accounts where user_id=uid and verified_at is not null) then raise exception 'Verified buyer required';end if;
 perform pg_advisory_xact_lock(hashtextextended('checkout:'||uid::text,0));
 select s.id into sid from public.gstore_sales s join public.gstore_order_requests x on x.id=s.website_request_id where x.customer_id=uid and x.request_key=p_key;
 if found then return sid;end if;
 if exists(select 1 from public.gstore_order_requests where customer_id=uid and request_key=p_key) then raise exception 'Request already exists. See My orders.'; end if;
 if (select count(*) from public.gstore_sales s join public.gstore_order_requests x on x.id=s.website_request_id where x.customer_id=uid and s.status='awaiting_payment')>=3 then raise exception 'Finish an existing payment in My orders first.';end if;
 perform 1 from public.gstore_settings where id=1 for share;
 if p_pin !~ '^[1-9][0-9]{5}$' then raise exception 'Invalid PIN';end if;
 perform 1 from public.gstore_delivery_zones where enabled and p_pin::integer between pin_start and pin_end order by id for share;
 select (gstore_private.delivery_check(p_pin,coalesce(bool_or(p.perishable),false))->>'fee')::integer into fee
 from public.gstore_products p join jsonb_to_recordset(p_items) i(sku text) on i.sku=p.sku;
 if fee is null or p_fee is distinct from fee or p_payment_method is null or p_payment_method not in ('cod','upi_manual') then raise exception 'Checkout options changed. Refresh to review the delivery fee.';end if;
 if not exists(select 1 from public.gstore_seller_profile where id=1 and upi_id<>'' and length(trim(address))>=5 and length(trim(contact))>=3 for share) then raise exception 'Seller billing setup incomplete'; end if;
 if length(regexp_replace(coalesce(p_address->>'phone',''),'[^0-9]','','g')) not between 7 and 15 then raise exception 'Check delivery phone';end if;
 req:=gstore_private.create_delivery_request(p_key,p_items,p_pin,p_note,p_address,p_payment_method);
 select * into strict r from public.gstore_order_requests where id=req and customer_id=uid for update;
 if r.subtotal is distinct from p_subtotal or r.status<>'received' then raise exception 'Cart changed. Review the latest prices.';end if;
 a:=r.delivery_address;
 for item in select * from jsonb_to_recordset(r.items) x(sku text,qty integer,unit_price integer) order by x.sku loop
  select * into pr from public.gstore_products where sku=item.sku for update;
  if not found or pr.price<>item.unit_price or pr.stock<item.qty or pr.status<>'published' or not pr.verified or item.qty not between 1 and 10 then raise exception 'Stock or pricing changed. Review your bag.';end if;
  update public.gstore_products set stock=stock-item.qty,updated_at=now() where sku=item.sku;
  lines:=lines||jsonb_build_array(jsonb_build_object('sku',item.sku,'name',pr.name,'qty',item.qty,'unit_price',pr.price,'line_total',pr.price::bigint*item.qty));
 end loop;
 insert into public.gstore_customers(account_user_id,name,email,phone,address,city,pin)
 values(uid,a->>'recipient',r.email,a->>'phone',concat_ws(', ',a->>'address',a->>'state'),a->>'city',r.pin)
 on conflict(account_user_id) do update set name=excluded.name,email=excluded.email,phone=excluded.phone,address=excluded.address,city=excluded.city,pin=excluded.pin,updated_at=now()
 returning id into cid;
 insert into public.gstore_sales(request_key,customer_id,customer_snapshot,items,subtotal,shipping,discount,channel,note,created_by,website_request_id,payment_method,status,auto_checkout,hold_until)
 values(req,cid,jsonb_build_object('name',a->>'recipient','email',r.email,'phone',a->>'phone','address',concat_ws(', ',a->>'address',a->>'state'),'city',a->>'city','pin',r.pin,'packaging',coalesce(a->'packaging','[]'::jsonb),'lat',a->'lat','lng',a->'lng'),lines,r.subtotal,fee,0,'manual',r.note,uid,req,r.payment_method,'awaiting_payment',true,now()+interval '60 minutes')
 returning id into sid;
 update public.gstore_order_requests set status='closed' where id=req;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(sid,'checkout','Verified account and delivery PIN. Inventory reserved pending UPI.',uid);
 return sid;
end $function$
;
CREATE OR REPLACE FUNCTION public.gstore_toggle_approval(p_enabled boolean, p_expected_fee integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required';end if;
 if p_enabled and not exists(select 1 from public.gstore_delivery_zones where enabled and auto_approve)
 then raise exception 'Save the delivery fee and select an automatic zone in Delivery first';end if;
 update public.gstore_settings set auto_approval=p_enabled where id=1 and
 (not p_enabled or (delivery_fee=p_expected_fee and upi_ready and exists(select 1 from public.gstore_seller_profile where id=1 and upi_id<>'' and length(trim(address))>=5 and length(trim(contact))>=3)));
 if not found then raise exception 'Save the delivery fee and complete billing and UPI setup first';end if;
end $function$
;
CREATE OR REPLACE FUNCTION gstore_private.submit_upi_reference(p_sale uuid, p_reference text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); s public.gstore_sales%rowtype; sub uuid; ref text:=trim(coalesce(p_reference,''));
begin
 if uid is null then raise exception 'Sign in required'; end if;
 if ref !~ '^[A-Za-z0-9-]{6,80}$' then raise exception 'Enter the UPI transaction reference (6–80 letters or numbers)'; end if;
 select x.* into s from public.gstore_sales x join public.gstore_order_requests r on r.id=x.website_request_id where x.id=p_sale and r.customer_id=uid for update of x;
 if not found then raise exception 'Order not found'; end if;
 if s.gateway_order is not null then raise exception 'Razorpay already started. Check the existing payment.';end if;
 if s.auto_checkout and (s.status<>'awaiting_payment' or s.hold_until<=now()) then raise exception 'Reservation expired or already confirmed. If charged, contact the seller and do not pay again.';end if;
 if exists(select 1 from public.gstore_upi_payment_submissions where sale_id=p_sale and status='pending') then raise exception 'Payment already submitted. Do not pay again.';end if;
 if (s.payment_method<>'upi_manual' and not (s.auto_checkout and s.payment_method='cod')) or s.payment<>'unpaid' or s.status='cancelled' then raise exception 'This order is not awaiting UPI payment'; end if;
 if nullif((select nullif(upi_id,'') from public.gstore_seller_profile where id=1),'') is null then raise exception 'Store UPI payments are not configured'; end if;
 insert into public.gstore_upi_payment_submissions(sale_id,customer_id,reference,amount,status,created_at,reviewed_at,reviewed_by,review_note) values(s.id,uid,ref,case when s.payment_method='cod' then s.shipping else s.total end,'pending',now(),null,null,'')
 on conflict(sale_id) do update set reference=excluded.reference,amount=excluded.amount,status='pending',created_at=now(),reviewed_at=null,reviewed_by=null,review_note='' returning id into sub;
 update public.gstore_sales set hold_until=null,updated_at=now() where id=s.id and auto_checkout;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'submitted','Awaiting bank verification',uid);
 return sub;
end $function$
;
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
create function gstore_private.payment_document(p_sale uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'bill_no',s.order_no,'kind','proforma','issued_at',s.created_at,
  'snapshot',jsonb_build_object('order_no',s.order_no,'payment_method',s.payment_method,'payment',s.payment,
   'customer',s.customer_snapshot-'lat'-'lng','seller',jsonb_build_object('name',p.seller_name,'address',p.address,'contact',p.contact),
   'items',s.items||coalesce(s.customer_snapshot->'packaging','[]'::jsonb),'total',s.total,'subtotal',s.subtotal,
   'discount',s.discount,'shipping',s.shipping,'due_now',case when s.payment_method='cod' then s.shipping else s.total end))
 from public.gstore_sales s cross join public.gstore_seller_profile p where p.id=1 and s.id=p_sale and s.status='awaiting_payment';
$$;
revoke all on function gstore_private.payment_document(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION gstore_private.my_orders()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object(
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
 from (select s.* from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where r.customer_id=auth.uid() order by s.created_at desc limit 100)s
$function$
;

alter table gstore_private.order_mail drop constraint order_mail_event_check,
 add constraint order_mail_event_check check(event in ('payment_due','confirmed','shipped','collected','delivered'));
create function gstore_private.payment_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.auto_checkout and new.status='awaiting_payment' and new.hold_until is not null then
  insert into gstore_private.order_mail(sale_id,event) values(new.id,'payment_due') on conflict do nothing;
 else
  delete from gstore_private.order_mail where sale_id=new.id and event='payment_due' and sent_at is null;
 end if;
 return new;
end $$;
revoke all on function gstore_private.payment_notice() from public,anon,authenticated;
create trigger gstore_payment_notice after insert or update of status,hold_until on public.gstore_sales for each row execute function gstore_private.payment_notice();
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
 select jsonb_build_object('id',job.id,'lease',job.lease,'event',job.event,'email',r.email,'order_no',s.order_no,
 'total',s.total,'shipping',s.shipping,'method',s.payment_method,'tracking',s.shipping_reference,'status',s.status,
 'bills',case when job.event='payment_due' then jsonb_build_array(gstore_private.payment_document(s.id)) else coalesce((select jsonb_agg(jsonb_build_object('kind',b.kind,'bill_no',b.bill_no,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b
 where b.sale_id=s.id and ((job.event='confirmed' and (b.kind='order_summary' or b.kind=case when s.payment_method='cod' then 'shipping_receipt' else 'receipt' end)) or (job.event='collected' and b.kind='receipt'))),'[]'::jsonb) end)
 into result from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where s.id=job.sale_id;
 return result;
end $function$
;

-- Only the Edge Function can create bindings and record provider-confirmed captures.
create function public.gstore_rzp(p_action text,p_actor uuid default null,p_sale uuid default null,p_order text default null,p_payment text default null,p_amount bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.gstore_sales%rowtype; due bigint; enabled boolean;
begin
 if p_action in ('enable','disable') then
  if not exists(select 1 from auth.users u join gstore_private.admins a on a.email=lower(u.email) where u.id=p_actor and u.email_confirmed_at is not null) then raise exception 'Seller required';end if;
  update public.gstore_settings set razorpay_enabled=(p_action='enable') where id=1;
  return jsonb_build_object('enabled',p_action='enable');
 end if;
 if p_action='capture' then
  select * into s from public.gstore_sales where gateway_order=p_order and auto_checkout for update;
 else
  select x.* into s from public.gstore_sales x join public.gstore_order_requests r on x.website_request_id=r.id where x.id=p_sale and r.customer_id=p_actor and x.auto_checkout for update of x;
 end if;
 if not found then raise exception 'Order unavailable';end if;
 due:=case when s.payment_method='cod' then s.shipping else s.total end*100;
 if due<100 then raise exception 'Invalid amount';end if;
 if p_action='capture' then
  if p_payment is null or p_payment !~ '^pay_[A-Za-z0-9]+$' or p_order is null or s.gateway_order is distinct from p_order or p_amount is distinct from due then raise exception 'Payment mismatch';end if;
  if s.gateway_payment is not null and s.gateway_payment<>p_payment then raise exception 'Conflicting credit'; end if;
  if s.gateway_payment is null then
   update public.gstore_sales set gateway_payment=p_payment,gateway_received_at=now(),hold_until=null,updated_at=now() where id=s.id;
   insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'gateway_capture',p_payment||case when s.status='cancelled' then ' · late payment requires reconciliation' else ' · seller review required' end,s.created_by);
  end if;
  return jsonb_build_object('received',true);
 end if;
 if s.status<>'awaiting_payment' or s.payment<>'unpaid' or s.gateway_payment is not null or s.hold_until is null or s.hold_until<=now() or exists(select 1 from public.gstore_upi_payment_submissions where sale_id=s.id and status in ('pending','verified')) then raise exception 'No payment due';end if;
 select razorpay_enabled into enabled from public.gstore_settings where id=1 for share;
 if p_action='bind' and s.gateway_order is null then
  if not enabled or p_order is null or p_order !~ '^order_[A-Za-z0-9]+$' or p_amount is distinct from due then raise exception 'Order changed';end if;
  update public.gstore_sales set gateway_order=p_order,updated_at=now() where id=s.id returning * into s;
 elsif p_action not in ('bind','read') then raise exception 'Unknown action';end if;
 return jsonb_build_object('order',s.gateway_order,'amount',due,'enabled',enabled);
end $$;
revoke all on function public.gstore_rzp(text,uuid,uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function public.gstore_rzp(text,uuid,uuid,text,text,bigint) to service_role;
notify pgrst,'reload schema';
