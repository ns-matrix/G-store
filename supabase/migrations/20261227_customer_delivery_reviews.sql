-- Giftoori: additive customer delivery preferences, private zones and verified reviews.
begin;
alter table public.gstore_customer_accounts
 add column delivery_recipient text not null default '' check(length(delivery_recipient)<=120),
 add column delivery_phone text not null default '' check(delivery_phone='' or delivery_phone ~ '^[+]?[0-9 ()-]{7,20}$'),
 add column delivery_address text not null default '' check(length(delivery_address)<=350),
 add column delivery_city text not null default '' check(length(delivery_city)<=100),
 add column delivery_state text not null default '' check(length(delivery_state)<=100),
 add column delivery_lat numeric(9,6) check(delivery_lat between -90 and 90),
 add column delivery_lng numeric(9,6) check(delivery_lng between -180 and 180),
 add constraint gstore_delivery_coordinates_pair check((delivery_lat is null)=(delivery_lng is null));
grant update(delivery_recipient,delivery_phone,delivery_address,delivery_city,delivery_state,delivery_lat,delivery_lng) on public.gstore_customer_accounts to authenticated;

create table public.gstore_delivery_zones (
 id uuid primary key default gen_random_uuid(),
 label text not null check(length(trim(label)) between 1 and 100),
 pin_start integer not null check(pin_start between 100000 and 999999),
 pin_end integer not null check(pin_end between 100000 and 999999 and pin_end>=pin_start),
 min_days integer not null check(min_days between 0 and 60),
 max_days integer not null check(max_days between min_days and 60),
 fresh boolean not null default false,
 enabled boolean not null default true,
 created_at timestamptz not null default now()
);
alter table public.gstore_delivery_zones enable row level security;
revoke all on public.gstore_delivery_zones from public,anon,authenticated;
grant select,insert,update,delete on public.gstore_delivery_zones to authenticated;
create policy gstore_zone_admin on public.gstore_delivery_zones for all to authenticated using((select gstore_private.is_admin())) with check((select gstore_private.is_admin()));
-- Public lookup returns only one eligibility result; no internal PIN range or label.
create function gstore_private.delivery_check(p_pin text,p_fresh boolean default false)
 returns jsonb language plpgsql stable security definer set search_path='' as $$
declare z public.gstore_delivery_zones%rowtype;
begin
 if p_pin is null or p_pin !~ '^[1-9][0-9]{5}$' then return jsonb_build_object('eligible',false); end if;
 select * into z from public.gstore_delivery_zones where enabled and p_pin::integer between pin_start and pin_end and (not coalesce(p_fresh,false) or fresh)
 order by pin_end-pin_start, max_days, id limit 1;
 if not found then return jsonb_build_object('eligible',false); end if;
 return jsonb_build_object('eligible',true,'min_days',z.min_days,'max_days',z.max_days);
end $$;
revoke all on function gstore_private.delivery_check(text,boolean) from public;
grant execute on function gstore_private.delivery_check(text,boolean) to anon,authenticated;
create function public.gstore_delivery_check(p_pin text,p_fresh boolean default false)
 returns jsonb language sql stable security invoker set search_path='' as $$select gstore_private.delivery_check(p_pin,p_fresh)$$;
revoke all on function public.gstore_delivery_check(text,boolean) from public;
grant execute on function public.gstore_delivery_check(text,boolean) to anon,authenticated;

alter table public.gstore_order_requests add column delivery_address jsonb not null default '{}' check(jsonb_typeof(delivery_address)='object');
-- New checkout snapshots the delivery address; old endpoint is deliberately retired.
create function gstore_private.create_delivery_request(p_key uuid,p_items jsonb,p_pin text,p_note text,p_address jsonb)
 returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); req uuid; name text; phone text; address text; city text; state text; lat numeric; lng numeric; fresh boolean;
begin
 if uid is null or gstore_private.is_admin() or not exists(select 1 from public.gstore_customer_accounts where user_id=uid and verified_at is not null) then raise exception 'Verified customer account required'; end if;
 select id into req from public.gstore_order_requests where customer_id=uid and request_key=p_key;
 if found then return req; end if;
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
 update public.gstore_order_requests set delivery_address=jsonb_build_object('recipient',name,'phone',phone,'address',address,'city',city,'state',state,'lat',lat,'lng',lng) where id=req and customer_id=uid and delivery_address='{}';
 return req;
end $$;
revoke execute on function public.gstore_create_request(uuid,jsonb,text,text) from public,anon,authenticated;
revoke execute on function gstore_private.create_request(uuid,jsonb,text,text) from public,anon,authenticated;
revoke all on function gstore_private.create_delivery_request(uuid,jsonb,text,text,jsonb) from public;
grant execute on function gstore_private.create_delivery_request(uuid,jsonb,text,text,jsonb) to authenticated;
create function public.gstore_create_delivery_request(p_key uuid,p_items jsonb,p_pin text,p_note text,p_address jsonb) returns uuid language sql security invoker set search_path='' as $$ select gstore_private.create_delivery_request(p_key,p_items,p_pin,p_note,p_address) $$;
revoke all on function public.gstore_create_delivery_request(uuid,jsonb,text,text,jsonb) from public;
grant execute on function public.gstore_create_delivery_request(uuid,jsonb,text,text,jsonb) to authenticated;

-- Explicitly link confirmed seller Orders to the requesting account. No email-based matching.
alter table public.gstore_sales add column website_request_id uuid unique references public.gstore_order_requests(id);
alter table public.gstore_customers add column account_user_id uuid unique references auth.users(id) on delete set null;
create function gstore_private.convert_website_request(p_request uuid,p_shipping integer,p_discount integer)
 returns uuid language plpgsql security definer set search_path='' as $$
declare r public.gstore_order_requests%rowtype; cid uuid; sid uuid; a jsonb;
begin
 if auth.uid() is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 select * into r from public.gstore_order_requests where id=p_request for update;
 if not found then raise exception 'Request not found'; end if;
 select id into sid from public.gstore_sales where website_request_id=r.id;
 if found then return sid; end if;
 if r.status<>'quoted' or r.delivery_address='{}' then raise exception 'Confirm delivery details and mark request quoted before conversion'; end if;
 a:=r.delivery_address;
 insert into public.gstore_customers(account_user_id,name,email,phone,address,city,pin)
 values(r.customer_id,a->>'recipient',r.email,a->>'phone',a->>'address'||', '||(a->>'state'),a->>'city',r.pin)
 on conflict(account_user_id) do update set name=excluded.name,email=excluded.email,phone=excluded.phone,address=excluded.address,city=excluded.city,pin=excluded.pin,updated_at=now()
 returning id into cid;
 sid:=gstore_private.seller_create_sale(r.id,cid,r.items,p_shipping,p_discount,'manual',r.note);
 update public.gstore_sales set website_request_id=r.id where id=sid;
 update public.gstore_order_requests set status='closed' where id=r.id;
 return sid;
end $$;
revoke all on function gstore_private.convert_website_request(uuid,integer,integer) from public;
grant execute on function gstore_private.convert_website_request(uuid,integer,integer) to authenticated;
create function public.gstore_convert_website_request(p_request uuid,p_shipping integer,p_discount integer) returns uuid language sql security invoker set search_path='' as $$select gstore_private.convert_website_request(p_request,p_shipping,p_discount)$$;
revoke all on function public.gstore_convert_website_request(uuid,integer,integer) from public;
grant execute on function public.gstore_convert_website_request(uuid,integer,integer) to authenticated;

create table public.gstore_reviews(
 id uuid primary key default gen_random_uuid(),
 sale_id uuid not null references public.gstore_sales(id),
 user_id uuid not null references auth.users(id),
 sku text not null references public.gstore_products(sku),
 rating integer not null check(rating between 1 and 5),
 body text not null check(length(trim(body)) between 5 and 700),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(),
 unique(sale_id,sku)
);
create index gstore_reviews_product_status on public.gstore_reviews(sku,status,created_at desc);
alter table public.gstore_reviews enable row level security;
revoke all on public.gstore_reviews from public,anon,authenticated;
grant select on public.gstore_reviews to authenticated;
grant update(status) on public.gstore_reviews to authenticated;
create policy gstore_reviews_owner_read on public.gstore_reviews for select to authenticated using(user_id=(select auth.uid()) or (select gstore_private.is_admin()));
create policy gstore_reviews_admin_moderation on public.gstore_reviews for update to authenticated using((select gstore_private.is_admin())) with check((select gstore_private.is_admin()));
create function gstore_private.submit_review(p_sale uuid,p_sku text,p_rating integer,p_body text)
 returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); rid uuid;
begin
 if uid is null or gstore_private.is_admin() then raise exception 'Verified buyer required'; end if;
 if not exists(select 1 from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where s.id=p_sale and r.customer_id=uid and s.status='delivered' and s.payment='paid' and exists(select 1 from jsonb_array_elements(s.items) i where i->>'sku'=p_sku)) then raise exception 'A paid, delivered purchase is required'; end if;
 insert into public.gstore_reviews(sale_id,user_id,sku,rating,body) values(p_sale,uid,p_sku,p_rating,trim(p_body)) returning id into rid;
 return rid;
end $$;
revoke all on function gstore_private.submit_review(uuid,text,integer,text) from public;
grant execute on function gstore_private.submit_review(uuid,text,integer,text) to authenticated;
create function public.gstore_submit_review(p_sale uuid,p_sku text,p_rating integer,p_body text) returns uuid language sql security invoker set search_path='' as $$select gstore_private.submit_review(p_sale,p_sku,p_rating,p_body)$$;
revoke all on function public.gstore_submit_review(uuid,text,integer,text) from public;
grant execute on function public.gstore_submit_review(uuid,text,integer,text) to authenticated;
-- Explicitly avoid revealing reviews for unpublished products.
create function gstore_private.product_reviews(p_sku text) returns jsonb language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.gstore_products where sku=p_sku and verified and status='published') then
 jsonb_build_object('count',count(*),'average',coalesce(round(avg(rating),1),0),'reviews',coalesce((select jsonb_agg(jsonb_build_object('rating',x.rating,'text',x.body,'date',x.created_at) order by x.created_at desc) from (select rating,body,created_at from public.gstore_reviews where sku=p_sku and status='approved' order by created_at desc limit 30)x),'[]'::jsonb))
 else jsonb_build_object('count',0,'average',0,'reviews','[]'::jsonb) end from public.gstore_reviews where sku=p_sku and status='approved'
$$;
revoke all on function gstore_private.product_reviews(text) from public;
grant execute on function gstore_private.product_reviews(text) to anon,authenticated;
create function public.gstore_product_reviews(p_sku text) returns jsonb language sql stable security invoker set search_path='' as $$select gstore_private.product_reviews(p_sku)$$;
revoke all on function public.gstore_product_reviews(text) from public;
grant execute on function public.gstore_product_reviews(text) to anon,authenticated;
-- Own order view without seller-private event/actor/note fields.
create function gstore_private.my_orders() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'order_no',s.order_no,'status',s.status,'payment',s.payment,'total',s.total,'subtotal',s.subtotal,'shipping',s.shipping,'discount',s.discount,'items',s.items,'created_at',s.created_at,'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'bill_no',b.bill_no,'kind',b.kind,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b where b.sale_id=s.id),'[]'::jsonb),'reviews',coalesce((select jsonb_agg(jsonb_build_object('sku',v.sku,'status',v.status)) from public.gstore_reviews v where v.sale_id=s.id and v.user_id=auth.uid()),'[]'::jsonb)) order by s.created_at desc),'[]'::jsonb)
 from (select s.* from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where r.customer_id=auth.uid() order by s.created_at desc limit 100)s
$$;
revoke all on function gstore_private.my_orders() from public;
grant execute on function gstore_private.my_orders() to authenticated;
create function public.gstore_my_orders() returns jsonb language sql stable security invoker set search_path='' as $$select gstore_private.my_orders()$$;
revoke all on function public.gstore_my_orders() from public;
grant execute on function public.gstore_my_orders() to authenticated;
notify pgrst,'reload schema';
commit;
