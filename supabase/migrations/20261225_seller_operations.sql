-- Giftoori seller workspace only. No modification of WACAM CRM/auth tables.
create table public.gstore_customers (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 120),
 email text not null default '' check(length(email)<=200),
 phone text not null default '' check(length(phone)<=40),
 address text not null default '' check(length(address)<=500),
 city text not null default '' check(length(city)<=100),
 pin text not null default '' check(pin='' or pin ~ '^[0-9]{6}$'),
 notes text not null default '' check(length(notes)<=500),
 archived boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.gstore_seller_profile (
 id integer primary key check(id=1),
 seller_name text not null default 'Giftoori' check(length(trim(seller_name)) between 1 and 150),
 address text not null default '' check(length(address)<=500),
 contact text not null default '' check(length(contact)<=200),
 updated_at timestamptz not null default now()
);
insert into public.gstore_seller_profile(id) values(1);
create table public.gstore_sales (
 id uuid primary key default gen_random_uuid(),
 order_no bigint generated always as identity unique,
 request_key uuid not null unique,
 customer_id uuid not null references public.gstore_customers(id) on delete restrict,
 customer_snapshot jsonb not null,
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 20),
 subtotal bigint not null check(subtotal>0),
 shipping integer not null default 0 check(shipping between 0 and 100000),
 discount integer not null default 0 check(discount>=0 and discount<=subtotal),
 total bigint generated always as (subtotal+shipping-discount) stored,
 status text not null default 'confirmed' check(status in ('confirmed','packing','shipped','delivered','cancelled')),
 payment text not null default 'unpaid' check(payment in ('unpaid','paid','refunded')),
 payment_reference text not null default '' check(length(payment_reference)<=180),
 channel text not null default 'manual' check(channel in ('manual','whatsapp','phone','in_person','other')),
 shipping_reference text not null default '' check(length(shipping_reference)<=180),
 note text not null default '' check(length(note)<=500),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index gstore_sales_customer_idx on public.gstore_sales(customer_id);
create index gstore_sales_created_idx on public.gstore_sales(created_at desc);
create table public.gstore_sale_events (
 id bigint generated always as identity primary key,
 sale_id uuid not null references public.gstore_sales(id) on delete restrict,
 event_type text not null,
 detail text not null default '' check(length(detail)<=500),
 actor uuid not null,
 created_at timestamptz not null default now()
);
create index gstore_sale_events_sale_idx on public.gstore_sale_events(sale_id,created_at);
create table public.gstore_bills (
 id uuid primary key default gen_random_uuid(),
 bill_no bigint generated always as identity unique,
 sale_id uuid not null references public.gstore_sales(id) on delete restrict,
 kind text not null check(kind in ('order_summary','receipt')),
 snapshot jsonb not null,
 created_by uuid not null,
 issued_at timestamptz not null default now(),
 unique(sale_id,kind)
);
create index gstore_bills_issued_idx on public.gstore_bills(issued_at desc);

-- All seller data is private. Only the existing verified store administrator can read it.
do $$
declare t text;
begin
 foreach t in array array['gstore_customers','gstore_seller_profile','gstore_sales','gstore_sale_events','gstore_bills'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy seller_admin_read on public.%I for select to authenticated using ((select gstore_private.is_admin()))',t);
 end loop;
end $$;
grant insert,update on public.gstore_customers to authenticated;
create policy seller_customer_insert on public.gstore_customers for insert to authenticated with check((select gstore_private.is_admin()));
create policy seller_customer_update on public.gstore_customers for update to authenticated using((select gstore_private.is_admin())) with check((select gstore_private.is_admin()));
grant update(seller_name,address,contact,updated_at) on public.gstore_seller_profile to authenticated;
create policy seller_profile_update on public.gstore_seller_profile for update to authenticated using((select gstore_private.is_admin())) with check((select gstore_private.is_admin()));

-- Private definer functions are required because the browser cannot write sales or stock reservation
-- records directly. Each one checks the existing server-owned allowlist before doing any work.
create function gstore_private.seller_create_sale(p_key uuid,p_customer uuid,p_items jsonb,p_shipping integer,p_discount integer,p_channel text,p_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); cid public.gstore_customers%rowtype; pr public.gstore_products%rowtype;
 item record; amount bigint:=0; result_items jsonb:='[]'; sid uuid;
begin
 if uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if p_key is null or p_customer is null or p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 20 or p_shipping is null or p_shipping not between 0 and 100000 or p_discount is null or p_discount<0 or p_channel not in ('manual','whatsapp','phone','in_person','other') or length(coalesce(p_note,''))>500 then raise exception 'Invalid order details'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_key::text,0));
 select id into sid from public.gstore_sales where request_key=p_key;
 if found then return sid; end if;
 select * into cid from public.gstore_customers where id=p_customer and not archived;
 if not found then raise exception 'Select an active customer'; end if;
 if exists(select 1 from jsonb_to_recordset(p_items) as x(sku text,qty integer) where x.sku is null or x.qty is null or x.qty not between 1 and 100) then raise exception 'Invalid item quantity'; end if;
 for item in select x.sku,sum(x.qty)::integer qty from jsonb_to_recordset(p_items) as x(sku text,qty integer) group by x.sku order by x.sku loop
  if item.qty not between 1 and 100 then raise exception 'Maximum 100 units per product'; end if;
  select * into pr from public.gstore_products where sku=item.sku for update;
  if not found or not pr.verified or pr.status<>'published' then raise exception 'Product % is not published and verified',item.sku; end if;
  if pr.stock<item.qty then raise exception 'Insufficient stock for % (available %)',item.sku,pr.stock; end if;
  amount:=amount+pr.price::bigint*item.qty;
  result_items:=result_items||jsonb_build_array(jsonb_build_object('sku',pr.sku,'name',pr.name,'qty',item.qty,'unit_price',pr.price,'line_total',pr.price::bigint*item.qty));
  update public.gstore_products set stock=stock-item.qty,updated_at=now() where sku=pr.sku;
 end loop;
 if p_discount>amount then raise exception 'Discount exceeds product subtotal'; end if;
 insert into public.gstore_sales(request_key,customer_id,customer_snapshot,items,subtotal,shipping,discount,channel,note,created_by)
 values(p_key,p_customer,jsonb_build_object('name',cid.name,'email',cid.email,'phone',cid.phone,'address',cid.address,'city',cid.city,'pin',cid.pin),result_items,amount,p_shipping,p_discount,p_channel,coalesce(p_note,''),uid) returning id into sid;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(sid,'created','Order recorded; stock deducted',uid);
 return sid;
end $$;

create function gstore_private.seller_change_sale(p_sale uuid,p_action text,p_reference text default '')
returns void language plpgsql security definer set search_path='' as $$
declare sale_row public.gstore_sales%rowtype; item record; uid uuid:=auth.uid(); ref text:=trim(coalesce(p_reference,''));
begin
 if uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if length(ref)>180 then raise exception 'Reference is too long'; end if;
 select * into sale_row from public.gstore_sales where id=p_sale for update;
 if not found then raise exception 'Order not found'; end if;
 if p_action='packing' and sale_row.status='confirmed' then
  update public.gstore_sales set status='packing',updated_at=now() where id=p_sale;
 elsif p_action='shipped' and sale_row.status='packing' then
  if length(ref)<2 then raise exception 'Enter a tracking or dispatch reference'; end if;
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

create function gstore_private.seller_issue_bill(p_sale uuid,p_kind text)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.gstore_sales%rowtype; seller public.gstore_seller_profile%rowtype; uid uuid:=auth.uid(); bid uuid;
begin
 if uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if p_kind not in ('order_summary','receipt') then raise exception 'Unknown document type'; end if;
 select * into s from public.gstore_sales where id=p_sale for update;
 if not found then raise exception 'Order not found'; end if;
 select id into bid from public.gstore_bills where sale_id=p_sale and kind=p_kind;
 if found then return bid; end if;
 if s.status='cancelled' then raise exception 'Cannot issue a new bill for a cancelled order'; end if;
 if p_kind='receipt' and s.payment<>'paid' then raise exception 'Record verified payment before issuing a receipt'; end if;
 select * into seller from public.gstore_seller_profile where id=1;
 if length(trim(seller.address))<5 or length(trim(seller.contact))<3 then raise exception 'Complete seller billing profile in Settings first'; end if;
 insert into public.gstore_bills(sale_id,kind,snapshot,created_by)
 values(s.id,p_kind,jsonb_build_object('seller',jsonb_build_object('name',seller.seller_name,'address',seller.address,'contact',seller.contact),'customer',s.customer_snapshot,'items',s.items,'order_no',s.order_no,'subtotal',s.subtotal,'discount',s.discount,'shipping',s.shipping,'total',s.total,'payment',s.payment,'payment_reference',s.payment_reference,'order_created_at',s.created_at),uid)
 returning id into bid;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'bill_issued',p_kind,uid);
 return bid;
end $$;
revoke all on function gstore_private.seller_create_sale(uuid,uuid,jsonb,integer,integer,text,text) from public,anon,authenticated;
revoke all on function gstore_private.seller_change_sale(uuid,text,text) from public,anon,authenticated;
revoke all on function gstore_private.seller_issue_bill(uuid,text) from public,anon,authenticated;
grant execute on function gstore_private.seller_create_sale(uuid,uuid,jsonb,integer,integer,text,text) to authenticated;
grant execute on function gstore_private.seller_change_sale(uuid,text,text) to authenticated;
grant execute on function gstore_private.seller_issue_bill(uuid,text) to authenticated;
create function public.gstore_seller_create_sale(p_key uuid,p_customer uuid,p_items jsonb,p_shipping integer,p_discount integer,p_channel text,p_note text)
returns uuid language sql security invoker set search_path='' as $$select gstore_private.seller_create_sale(p_key,p_customer,p_items,p_shipping,p_discount,p_channel,p_note)$$;
create function public.gstore_seller_change_sale(p_sale uuid,p_action text,p_reference text default '')
returns void language sql security invoker set search_path='' as $$select gstore_private.seller_change_sale(p_sale,p_action,p_reference)$$;
create function public.gstore_seller_issue_bill(p_sale uuid,p_kind text)
returns uuid language sql security invoker set search_path='' as $$select gstore_private.seller_issue_bill(p_sale,p_kind)$$;
revoke all on function public.gstore_seller_create_sale(uuid,uuid,jsonb,integer,integer,text,text) from public,anon,authenticated;
revoke all on function public.gstore_seller_change_sale(uuid,text,text) from public,anon,authenticated;
revoke all on function public.gstore_seller_issue_bill(uuid,text) from public,anon,authenticated;
grant execute on function public.gstore_seller_create_sale(uuid,uuid,jsonb,integer,integer,text,text) to authenticated;
grant execute on function public.gstore_seller_change_sale(uuid,text,text) to authenticated;
grant execute on function public.gstore_seller_issue_bill(uuid,text) to authenticated;
