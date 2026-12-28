-- Store payment switches. Keep both the merchant address and delivery code private.
alter table public.gstore_settings add column cod_enabled boolean not null default true, add column upi_ready boolean not null default false, add column razorpay_enabled boolean not null default false;
grant update(cod_enabled) on public.gstore_settings to authenticated;
create function gstore_private.payment_options() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.gstore_settings set upi_ready=(new.upi_id<>'') where id=1;
 return new;
end $$;
revoke all on function gstore_private.payment_options() from public,anon,authenticated;
create trigger gstore_upi_ready after update of upi_id on public.gstore_seller_profile for each row execute function gstore_private.payment_options();
update public.gstore_settings set upi_ready=exists(select 1 from public.gstore_seller_profile where id=1 and upi_id<>'') where id=1;
alter table public.gstore_settings add constraint gstore_available_method check (cod_enabled or upi_ready or razorpay_enabled);
alter table public.gstore_order_requests drop constraint gstore_order_requests_payment_method_check, add check(payment_method in ('cod','upi_manual','razorpay'));
alter table public.gstore_sales drop constraint gstore_sales_payment_method_check, add check(payment_method in ('cod','upi_manual','razorpay')), add column gateway_order text unique;
create table gstore_private.delivery_codes(sale_id uuid primary key references public.gstore_sales(id) on delete cascade,code text not null);
alter table gstore_private.delivery_codes enable row level security;
revoke all on gstore_private.delivery_codes from anon,authenticated,public;
create unique index gstore_upi_utr on public.gstore_upi_payment_submissions(upper(reference)) where status in ('verified','pending');
create unique index gstore_gateway_receipt on public.gstore_sales(payment_reference) where payment_method='razorpay' and payment_reference<>'';
-- Retire the legacy method-less overload to avoid bypassing disabled COD.
revoke execute on function public.gstore_create_delivery_request(uuid,jsonb,text,text,jsonb) from public,anon,authenticated;
revoke execute on function gstore_private.create_delivery_request(uuid,jsonb,text,text,jsonb) from public,anon,authenticated;
create function public.gstore_reject_upi(p_sale uuid,p_reference text,p_reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not gstore_private.is_admin() then raise exception 'Seller required'; end if;
 perform 1 from public.gstore_sales where id=p_sale and payment='unpaid' and status<>'cancelled' for update;
 if not found or length(trim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'Provide a reason for the buyer on an unpaid order'; end if;
 update public.gstore_upi_payment_submissions set status='rejected',review_note=trim(p_reason),reviewed_at=now(),reviewed_by=auth.uid() where sale_id=p_sale and reference=p_reference and status='pending';
 if not found then raise exception 'Reference changed. Refresh orders.'; end if;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,'upi_rejected',p_reason,auth.uid());
end $$;
revoke all on function public.gstore_reject_upi(uuid,text,text) from public,anon,authenticated;
grant execute on function public.gstore_reject_upi(uuid,text,text) to authenticated;
-- Only the authenticated payment backend can bind processor orders or settle.
create function public.gstore_gateway(p_action text,p_sale uuid,p_order text,p_payment text,p_paise bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.gstore_sales%rowtype;
begin
 if p_action in ('enable','disable') then
  update public.gstore_settings set razorpay_enabled=(p_action='enable') where id=1;
  return jsonb_build_object('enabled',p_action='enable');
 end if;
 select * into s from public.gstore_sales where id=p_sale and payment_method='razorpay' and website_request_id is not null for update;
 if not found or s.total<=0 then raise exception 'Order unavailable'; end if;
 if p_action='bind' and s.gateway_order is null then
  if s.status='cancelled' or s.payment<>'unpaid' or p_order is null or p_order !~ '^order_[A-Za-z0-9]+$' or p_paise is distinct from s.total*100 or not exists(select 1 from public.gstore_settings where id=1 and razorpay_enabled) then raise exception 'Order unavailable';end if;
  update public.gstore_sales set gateway_order=p_order where id=s.id returning * into s;
 elsif p_action='settle' then
  if p_payment is null or p_payment !~ '^pay_[A-Za-z0-9]+$' or p_order is null or s.gateway_order is distinct from p_order or s.total*100 is distinct from p_paise then raise exception 'Payment mismatch';end if;
  if s.payment='unpaid' then
   update public.gstore_sales set payment='paid',payment_reference=p_payment,updated_at=now() where id=s.id returning * into s;
   insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'paid','Razorpay capture '||p_payment||case when s.status='cancelled' then ' · refund required' else '' end,s.created_by);
  elsif s.payment_reference is distinct from p_payment then raise exception 'Review conflicting credit';end if;
 elsif p_action not in ('bind','read') then raise exception 'Unknown action';end if;
 return jsonb_build_object('order',s.gateway_order,'amount',s.total*100,'paid',s.payment='paid','closed',s.status='cancelled' or s.payment<>'unpaid');
end $$;
revoke all on function public.gstore_gateway(text,uuid,text,text,bigint) from public,anon,authenticated;
grant execute on function public.gstore_gateway(text,uuid,text,text,bigint) to service_role;
create or replace function gstore_private.create_delivery_request(p_key uuid,p_items jsonb,p_pin text,p_note text,p_address jsonb,p_payment_method text)
 returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); req uuid; name text; phone text; address text; city text; state text; lat numeric; lng numeric; fresh boolean;
begin
 if uid is null or gstore_private.is_admin() or not exists(select 1 from public.gstore_customer_accounts where user_id=uid and verified_at is not null) then raise exception 'Verified customer account required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||p_key::text,0));
 select id into req from public.gstore_order_requests where customer_id=uid and request_key=p_key;
 if found then return req; end if;
 if not exists(select 1 from public.gstore_settings where id=1 and
 ((p_payment_method='cod' and cod_enabled) or (p_payment_method='upi_manual' and upi_ready) or (p_payment_method='razorpay' and razorpay_enabled))) then raise exception 'Choose an available payment method'; end if;
 if p_address is null or jsonb_typeof(p_address)<>'object' then raise exception 'Enter delivery address'; end if;
 name:=trim(coalesce(p_address->>'recipient','')); phone:=trim(coalesce(p_address->>'phone','')); address:=trim(coalesce(p_address->>'address',''));city:=trim(coalesce(p_address->>'city',''));state:=trim(coalesce(p_address->>'state',''));
 if length(name) not between 2 and 120 or phone !~ '^[+]?[0-9 ()-]{7,20}$' or length(address) not between 5 and 350 or length(city) not between 2 and 100 or length(state) not between 2 and 100 then raise exception 'Enter a complete recipient name, phone and delivery address'; end if;
 if nullif(p_address->>'lat','') is not null then lat:=(p_address->>'lat')::numeric; end if;
 if nullif(p_address->>'lng','') is not null then lng:=(p_address->>'lng')::numeric; end if;
 if (lat is null)<>(lng is null) or lat not between -90 and 90 or lng not between -180 and 180 then raise exception 'Invalid map pin'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Invalid items'; end if;
 select coalesce(bool_or(p.perishable),false) into fresh from public.gstore_products p join jsonb_to_recordset(p_items) i(sku text) on p.sku=i.sku;
 if not coalesce((gstore_private.delivery_check(p_pin,fresh)->>'eligible')::boolean,false) then raise exception 'Delivery is not currently confirmed for this PIN and gift selection'; end if;
 req:=gstore_private.create_request(p_key,p_items,p_pin,p_note);
 update public.gstore_order_requests set payment_method=p_payment_method,delivery_address=jsonb_build_object('recipient',name,'phone',phone,'address',address,'city',city,'state',state,'lat',lat,'lng',lng) where id=req and customer_id=uid and delivery_address='{}';
 return req;
end $$;
create or replace function gstore_private.seller_change_sale(p_sale uuid,p_action text,p_reference text default '')
returns void language plpgsql security definer set search_path='' as $$
declare sale_row public.gstore_sales%rowtype; item record; uid uuid:=auth.uid(); ref text:=trim(coalesce(p_reference,''));
begin
 if uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if length(ref)>180 then raise exception 'Reference is too long'; end if;
 select * into sale_row from public.gstore_sales where id=p_sale for update;
 if not found then raise exception 'Order not found'; end if;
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
 elsif p_action='shipped' and sale_row.status='packing' then
  if length(ref)<2 then raise exception 'Enter a tracking or dispatch reference'; end if;
  if sale_row.website_request_id is not null then
   insert into gstore_private.delivery_codes(sale_id,code) values(p_sale,lpad(((('x'||left(replace(gen_random_uuid()::text,'-',''),8))::bit(32)::bigint)%1000000)::text,6,'0'));
  end if;
  update public.gstore_sales set status='shipped',shipping_reference=ref,updated_at=now() where id=p_sale;
 elsif p_action='delivered' and sale_row.status='shipped' then
  update public.gstore_sales set status='delivered',updated_at=now() where id=p_sale;
 elsif p_action='cancelled' and sale_row.status in ('confirmed','packing') then
  if sale_row.payment='paid' then raise exception 'Record the externally completed refund before cancellation'; end if;
  for item in select x.sku,x.qty from jsonb_to_recordset(sale_row.items) x(sku text,qty integer) order by x.sku loop
   update public.gstore_products set stock=stock+item.qty,updated_at=now() where sku=item.sku;
   if not found then raise exception 'Product missing; reconcile inventory before cancelling'; end if;
  end loop;
  update public.gstore_sales set status='cancelled',updated_at=now() where id=p_sale;
 elsif p_action='paid' and sale_row.payment='unpaid' and sale_row.status<>'cancelled' then
  if length(ref)<3 then raise exception 'Enter the verified payment method or reference'; end if;
  update public.gstore_sales set payment='paid',payment_reference=ref,updated_at=now() where id=p_sale;
 elsif p_action='refunded' and sale_row.payment='paid' then
  if length(ref)<3 then raise exception 'Enter an externally completed refund reference'; end if;
  update public.gstore_sales set payment='refunded',updated_at=now() where id=p_sale;
 else raise exception 'Action not allowed for this order state';
 end if;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,p_action,ref,uid);
end $$;
create or replace function gstore_private.my_orders() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'order_no',s.order_no,'status',s.status,'payment',s.payment,'payment_method',s.payment_method,
  'payment_reference',s.payment_reference,'shipping_reference',s.shipping_reference,'updated_at',s.updated_at,
  'total',s.total,'subtotal',s.subtotal,'shipping',s.shipping,'discount',s.discount,'items',s.items,'created_at',s.created_at,
  'request_id',s.website_request_id,'delivery_code',(select d.code from gstore_private.delivery_codes d where d.sale_id=s.id and s.status='shipped'),
  'seller_upi_id',case when s.payment_method='upi_manual' then nullif((select p.upi_id from public.gstore_seller_profile p where p.id=1),'') end,
  'gateway_started',s.gateway_order is not null,
  'upi_submission',(select jsonb_build_object('reference',u.reference,'status',u.status,'created_at',u.created_at,'review_note',u.review_note) from public.gstore_upi_payment_submissions u where u.sale_id=s.id and u.customer_id=auth.uid()),
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'bill_no',b.bill_no,'kind',b.kind,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b where b.sale_id=s.id),'[]'::jsonb),
  'reviews',coalesce((select jsonb_agg(jsonb_build_object('sku',v.sku,'status',v.status)) from public.gstore_reviews v where v.sale_id=s.id and v.user_id=auth.uid()),'[]'::jsonb)
 ) order by s.created_at desc),'[]'::jsonb)
 from (select s.* from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where r.customer_id=auth.uid() order by s.created_at desc limit 100)s
$$;
notify pgrst,'reload schema';

