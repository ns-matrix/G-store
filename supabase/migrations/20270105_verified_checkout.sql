-- Standard web orders. Existing requests and manually entered sales retain their original terms.
alter table public.gstore_settings add column delivery_fee integer not null default 49 check(delivery_fee between 1 and 5000);
alter table public.gstore_sales drop constraint gstore_sales_status_check,
 add constraint gstore_sales_status_check check(status in ('awaiting_payment','confirmed','packing','packed','shipped','delivered','cancelled')),
 add column auto_checkout boolean not null default false,
 add column hold_until timestamptz,
 add column shipping_paid integer not null default 0 check(shipping_paid>=0 and shipping_paid<=shipping),
 add column shipping_utr text not null default '',
 add column shipping_refunded boolean not null default false;
alter table public.gstore_bills drop constraint gstore_bills_kind_check,
 add constraint gstore_bills_kind_check check(kind in ('order_summary','receipt','shipping_receipt'));
create index gstore_active_holds on public.gstore_sales(hold_until) where status='awaiting_payment';
create or replace function public.gstore_set_delivery_fee(p_fee integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required';end if;
 update public.gstore_settings set delivery_fee=p_fee where id=1;
end $$;
revoke all on function public.gstore_set_delivery_fee(integer) from public,anon;
grant execute on function public.gstore_set_delivery_fee(integer) to authenticated;

create function public.gstore_checkout(p_key uuid,p_items jsonb,p_pin text,p_note text,p_address jsonb,p_payment_method text,p_fee integer,p_subtotal bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); req uuid; sid uuid; cid uuid; fee integer; r public.gstore_order_requests%rowtype; a jsonb; item record; lines jsonb:='[]'; pr public.gstore_products%rowtype;
begin
 if uid is null or p_key is null or gstore_private.is_admin() or not exists(select 1 from public.gstore_customer_accounts where user_id=uid and verified_at is not null) then raise exception 'Verified buyer required';end if;
 perform pg_advisory_xact_lock(hashtextextended('checkout:'||uid::text,0));
 select s.id into sid from public.gstore_sales s join public.gstore_order_requests x on x.id=s.website_request_id where x.customer_id=uid and x.request_key=p_key;
 if found then return sid;end if;
 if exists(select 1 from public.gstore_order_requests where customer_id=uid and request_key=p_key) then raise exception 'Request already exists. See My orders.'; end if;
 if (select count(*) from public.gstore_sales s join public.gstore_order_requests x on x.id=s.website_request_id where x.customer_id=uid and s.status='awaiting_payment')>=3 then raise exception 'Finish an existing payment in My orders first.';end if;
 select delivery_fee into fee from public.gstore_settings where id=1 and upi_ready and requests_open for share;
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
 values(req,cid,jsonb_build_object('name',a->>'recipient','email',r.email,'phone',a->>'phone','address',concat_ws(', ',a->>'address',a->>'state'),'city',a->>'city','pin',r.pin,'lat',a->'lat','lng',a->'lng'),lines,r.subtotal,fee,0,'manual',r.note,uid,req,r.payment_method,'awaiting_payment',true,now()+interval '60 minutes')
 returning id into sid;
 update public.gstore_order_requests set status='closed' where id=req;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(sid,'checkout','Verified account and delivery PIN. Inventory reserved pending UPI.',uid);
 return sid;
end $$;
revoke all on function public.gstore_checkout(uuid,jsonb,text,text,jsonb,text,integer,bigint) from public,anon;
grant execute on function public.gstore_checkout(uuid,jsonb,text,text,jsonb,text,integer,bigint) to authenticated;

create function gstore_private.expire_unpaid() returns void language plpgsql security definer set search_path='' as $$
declare s record; item record;
begin
 for s in select * from public.gstore_sales where auto_checkout and status='awaiting_payment' and hold_until<=now() and payment='unpaid' and shipping_paid=0 order by hold_until limit 50 for update skip locked loop
  if exists(select 1 from public.gstore_upi_payment_submissions where sale_id=s.id and status in ('pending','verified')) then continue;end if;
  for item in select * from jsonb_to_recordset(s.items) x(sku text,qty integer) order by x.sku loop
   update public.gstore_products set stock=stock+item.qty,updated_at=now() where sku=item.sku;
  end loop;
  update public.gstore_sales set status='cancelled',updated_at=now() where id=s.id;
  insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'expired','Reservation expired without a pending payment. Stock released.',s.created_by);
 end loop;
end $$;
revoke all on function gstore_private.expire_unpaid() from public,anon,authenticated;
create extension if not exists pg_cron;
select cron.schedule('gstore-expire-reservations','*/5 * * * *','select gstore_private.expire_unpaid()');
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

CREATE OR REPLACE FUNCTION public.gstore_reject_upi(p_sale uuid, p_reference text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not gstore_private.is_admin() then raise exception 'Seller required'; end if;
 perform 1 from public.gstore_sales where id=p_sale and payment='unpaid' and status<>'cancelled' for update;
 if not found or length(trim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'Provide a reason for the buyer on an unpaid order'; end if;
 update public.gstore_upi_payment_submissions set status='rejected',review_note=trim(p_reason),reviewed_at=now(),reviewed_by=auth.uid() where sale_id=p_sale and reference=p_reference and status='pending';
 if not found then raise exception 'Reference changed. Refresh orders.'; end if;
 update public.gstore_sales set hold_until=now()+interval '60 minutes',updated_at=now() where id=p_sale and auto_checkout;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,'upi_rejected',p_reason,auth.uid());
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
  if p_action='verify_shipping' and sale_row.status='awaiting_payment' and sale_row.payment_method='cod' then
   update public.gstore_upi_payment_submissions set status='verified',reviewed_by=uid,reviewed_at=now(),review_note='Shipping payment verified' where sale_id=p_sale and status='pending' and amount=sale_row.shipping and upper(reference)=upper(ref);
   if not found then raise exception 'Match the shipping credit and UPI reference first';end if;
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
  if p_action='paid' and sale_row.payment_method='upi_manual' and not exists(select 1 from public.gstore_upi_payment_submissions where sale_id=p_sale and status='pending' and amount=sale_row.total and upper(reference)=upper(ref)) then raise exception 'Match the submitted UPI reference to the exact bank credit first';end if;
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

CREATE OR REPLACE FUNCTION gstore_private.seller_issue_bill(p_sale uuid, p_kind text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.gstore_sales%rowtype; seller public.gstore_seller_profile%rowtype; uid uuid:=auth.uid(); bid uuid;
begin
 if uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if p_kind not in ('order_summary','receipt','shipping_receipt') then raise exception 'Unknown document type'; end if;
 select * into s from public.gstore_sales where id=p_sale for update;
 if not found then raise exception 'Order not found'; end if;
 select id into bid from public.gstore_bills where sale_id=p_sale and kind=p_kind;
 if found then return bid; end if;
 if s.status='awaiting_payment' then raise exception 'Verify the payment before issuing documents';end if;
 if p_kind='shipping_receipt' and (s.shipping_paid=0 or s.shipping_refunded) then raise exception 'Verify shipping payment first';end if;
 if s.status='cancelled' then raise exception 'Cannot issue a new bill for a cancelled order'; end if;
 if p_kind='receipt' and s.payment<>'paid' then raise exception 'Record verified payment before issuing a receipt'; end if;
 select * into seller from public.gstore_seller_profile where id=1;
 if not found or length(trim(seller.address))<5 or length(trim(seller.contact))<3 then raise exception 'Complete seller billing profile in Settings first'; end if;
 insert into public.gstore_bills(sale_id,kind,snapshot,created_by)
 values(s.id,p_kind,jsonb_build_object('seller',jsonb_build_object('name',seller.seller_name,'address',seller.address,'contact',seller.contact),'customer',s.customer_snapshot,'items',s.items,'order_no',s.order_no,'subtotal',s.subtotal,'discount',s.discount,'shipping',s.shipping,'total',s.total,'shipping_paid',s.shipping_paid,'shipping_utr',s.shipping_utr,'payment',s.payment,'payment_reference',s.payment_reference,'order_created_at',s.created_at),uid)
 returning id into bid;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'bill_issued',p_kind,uid);
 return bid;
end $function$
;

CREATE OR REPLACE FUNCTION gstore_private.issue_order_documents()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.auto_checkout and old.status='awaiting_payment' and new.status='confirmed' then
   perform gstore_private.seller_issue_bill(new.id,'order_summary');
   perform gstore_private.seller_issue_bill(new.id,case when new.payment_method='cod' then 'shipping_receipt' else 'receipt' end);
   return new;
 end if;
 if new.auto_checkout and new.payment='paid' and old.payment='unpaid' then
   perform gstore_private.seller_issue_bill(new.id,'receipt');
   return new;
 end if;
 if not gstore_private.is_admin() or not exists(
  select 1 from public.gstore_seller_profile where id=1 and length(trim(address))>=5 and length(trim(contact))>=3
 ) then return new;end if;
 if old.website_request_id is null and new.website_request_id is not null then
   perform gstore_private.seller_issue_bill(new.id,'order_summary');
 end if;
 if new.payment='paid' and old.payment='unpaid' then
   perform gstore_private.seller_issue_bill(new.id,'receipt');
 end if;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION gstore_private.my_orders()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'order_no',s.order_no,'status',s.status,'payment',s.payment,'payment_method',s.payment_method,
  'payment_reference',s.payment_reference,'shipping_reference',s.shipping_reference,'updated_at',s.updated_at,
  'auto_checkout',s.auto_checkout,'hold_until',s.hold_until,'shipping_paid',s.shipping_paid,'shipping_refunded',s.shipping_refunded,'total',s.total,'subtotal',s.subtotal,'shipping',s.shipping,'discount',s.discount,'items',s.items,'created_at',s.created_at,
  'request_id',s.website_request_id,'delivery_code',(select d.code from gstore_private.delivery_codes d where d.sale_id=s.id and s.status='shipped'),
  'seller_upi_id',case when (s.payment_method='upi_manual' or (s.auto_checkout and s.status='awaiting_payment')) then nullif((select p.upi_id from public.gstore_seller_profile p where p.id=1),'') end,
  'gateway_started',s.gateway_order is not null,
  'upi_submission',(select jsonb_build_object('reference',u.reference,'status',u.status,'created_at',u.created_at,'review_note',u.review_note) from public.gstore_upi_payment_submissions u where u.sale_id=s.id and u.customer_id=auth.uid()),
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'bill_no',b.bill_no,'kind',b.kind,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b where b.sale_id=s.id),'[]'::jsonb),
  'reviews',coalesce((select jsonb_agg(jsonb_build_object('sku',v.sku,'status',v.status)) from public.gstore_reviews v where v.sale_id=s.id and v.user_id=auth.uid()),'[]'::jsonb)
 ) order by s.created_at desc),'[]'::jsonb)
 from (select s.* from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where r.customer_id=auth.uid() order by s.created_at desc limit 100)s
$function$
;

drop trigger gstore_issue_documents on public.gstore_sales;
create trigger gstore_issue_documents after update of website_request_id,payment,status on public.gstore_sales for each row execute function gstore_private.issue_order_documents();

-- Only store an event and a sale key. Resolve the verified email and issued documents on the server.
create table gstore_private.order_mail (
 id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.gstore_sales(id),
 event text not null check(event in ('confirmed','shipped','collected','delivered')),
 created_at timestamptz not null default now(), sent_at timestamptz, lease uuid, retry_at timestamptz not null default now(),
 attempts integer not null default 0, unique(sale_id,event)
);
revoke all on gstore_private.order_mail from public,anon,authenticated;
alter table gstore_private.order_mail enable row level security;
create function gstore_private.queue_order_mail() returns trigger language plpgsql security definer set search_path='' as $$
declare event_name text;
begin
 if not new.auto_checkout then return new;end if;
 if new.status<>old.status and new.status in ('confirmed','shipped','delivered') then event_name:=new.status;
 elsif new.payment='paid' and old.payment='unpaid' and new.payment_method='cod' then event_name:='collected';
 else return new;end if;
 insert into gstore_private.order_mail(sale_id,event) values(new.id,event_name) on conflict do nothing;
 return new;
end $$;
revoke all on function gstore_private.queue_order_mail() from public,anon,authenticated;
create trigger gstore_queue_order_mail after update of status,payment on public.gstore_sales for each row execute function gstore_private.queue_order_mail();

create function public.gstore_order_mail(p_action text,p_id uuid default null,p_lease uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare job gstore_private.order_mail%rowtype; result jsonb;
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 if p_action='status' then
  return (select jsonb_build_object('waiting',count(*) filter(where sent_at is null),'sent',count(*) filter(where sent_at is not null)) from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id where s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded');
 elsif p_action='sent' then
  update gstore_private.order_mail set sent_at=now(),lease=null where id=p_id and lease=p_lease and sent_at is null;
  if not found then raise exception 'Mail lease expired';end if;
  return 'true'::jsonb;
 elsif p_action<>'claim' or p_action is null then raise exception 'Unknown action';end if;
 select m.* into job from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id
 where m.sent_at is null and m.retry_at<=now() and s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded'
 and not exists(select 1 from gstore_private.order_mail earlier where earlier.sale_id=m.sale_id and earlier.sent_at is null and earlier.created_at<m.created_at)
 order by m.created_at limit 1 for update of m skip locked;
 if not found then return null; end if;
 update gstore_private.order_mail set lease=gen_random_uuid(),attempts=attempts+1,retry_at=now()+interval '5 minutes' where id=job.id returning * into job;
 select jsonb_build_object('id',job.id,'lease',job.lease,'event',job.event,'email',r.email,'order_no',s.order_no,
 'total',s.total,'shipping',s.shipping,'method',s.payment_method,'tracking',s.shipping_reference,'status',s.status,
 'bills',coalesce((select jsonb_agg(jsonb_build_object('kind',b.kind,'bill_no',b.bill_no,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b
 where b.sale_id=s.id and ((job.event='confirmed' and (b.kind='order_summary' or b.kind=case when s.payment_method='cod' then 'shipping_receipt' else 'receipt' end)) or (job.event='collected' and b.kind='receipt'))),'[]'::jsonb))
 into result from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where s.id=job.sale_id;
 return result;
end $$;
revoke all on function public.gstore_order_mail(text,uuid,uuid) from public,anon;
grant execute on function public.gstore_order_mail(text,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
