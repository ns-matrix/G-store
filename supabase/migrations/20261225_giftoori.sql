-- Gift store only; do not alter WACAM's existing application tables, policies or authentication settings.
create schema gstore_private;
revoke all on schema gstore_private from public;
grant usage on schema gstore_private to authenticated, anon;

create table gstore_private.admins (
 email text primary key check(email=lower(email)),
 created_at timestamptz not null default now()
);
alter table gstore_private.admins enable row level security;
revoke all on gstore_private.admins from public, anon, authenticated;

create function gstore_private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from gstore_private.admins a join auth.users u
 on lower(u.email)=a.email where u.id=auth.uid() and u.email_confirmed_at is not null)
$$;
revoke all on function gstore_private.is_admin() from public;
grant execute on function gstore_private.is_admin() to anon, authenticated;
create function public.gstore_is_admin() returns boolean
language sql stable security invoker set search_path='' as $$ select gstore_private.is_admin() $$;
revoke all on function public.gstore_is_admin() from public;
grant execute on function public.gstore_is_admin() to authenticated;

create table public.gstore_products (
 sku text primary key check(sku ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 name text not null check(char_length(name) between 2 and 120),
 description text not null check(char_length(description) between 5 and 2000),
 category text not null check(category in ('chocolate','roses','jewellery','plush')),
 contents text[] not null default '{}',
 occasions text[] not null default '{}',
 price integer not null check(price between 1 and 1000000),
 stock integer not null default 0 check(stock between 0 and 100000),
 perishable boolean not null default false,
 images text[] not null default '{}',
 spin_paths text[] not null default '{}',
 model_path text,
 status text not null default 'draft' check(status in ('draft','published')),
 verified boolean not null default false,
 seo_title text not null default '' check(char_length(seo_title)<=70),
 seo_description text not null default '' check(char_length(seo_description)<=170),
 updated_at timestamptz not null default now(),
 check(cardinality(images)<=24 and cardinality(spin_paths)<=24),
 check(status='draft' or (verified and cardinality(images)>0))
);
alter table public.gstore_products enable row level security;
revoke all on public.gstore_products from public, anon, authenticated;
grant select on public.gstore_products to anon, authenticated;
grant insert, update, delete on public.gstore_products to authenticated;
create policy gstore_products_public_read on public.gstore_products for select to anon, authenticated using(status='published' and verified);
create policy gstore_products_admin_read on public.gstore_products for select to authenticated using(gstore_private.is_admin());
create policy gstore_products_admin_insert on public.gstore_products for insert to authenticated with check(gstore_private.is_admin());
create policy gstore_products_admin_update on public.gstore_products for update to authenticated using(gstore_private.is_admin()) with check(gstore_private.is_admin());
create policy gstore_products_admin_delete on public.gstore_products for delete to authenticated using(gstore_private.is_admin());

create table public.gstore_capture_jobs (
 id uuid primary key default gen_random_uuid(),
 sku text not null references public.gstore_products(sku),
 captures jsonb not null default '[]' check(jsonb_typeof(captures)='array' and jsonb_array_length(captures)<=48),
 status text not null default 'review' check(status in ('review','published','needs_retake')),
 note text not null default '',
 created_at timestamptz not null default now()
);
alter table public.gstore_capture_jobs enable row level security;
revoke all on public.gstore_capture_jobs from public, anon, authenticated;
grant select,insert,update,delete on public.gstore_capture_jobs to authenticated;
create policy gstore_capture_admin on public.gstore_capture_jobs for all to authenticated using(gstore_private.is_admin()) with check(gstore_private.is_admin());

-- Order requests, not payments or binding fulfilled orders. Admin must deliberately open requests.
create table public.gstore_settings (
 id integer primary key check(id=1),
 requests_open boolean not null default false,
 customer_auth_ready boolean not null default false,
 public_support text not null default '' check(length(public_support)<=200),
 delivery_terms text not null default '' check(length(delivery_terms)<=2000),
 check(not requests_open or (customer_auth_ready and length(public_support)>5 and length(delivery_terms)>20))
);
insert into public.gstore_settings(id) values(1);
alter table public.gstore_settings enable row level security;
revoke all on public.gstore_settings from public, anon, authenticated;
grant select on public.gstore_settings to anon, authenticated;
grant update(requests_open,public_support,delivery_terms) on public.gstore_settings to authenticated;
create policy gstore_settings_read on public.gstore_settings for select to anon, authenticated using(true);
create policy gstore_settings_admin on public.gstore_settings for update to authenticated using(gstore_private.is_admin()) with check(gstore_private.is_admin());

create table public.gstore_order_requests(
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references auth.users(id),
 request_key uuid not null,
 items jsonb not null,
 subtotal integer not null check(subtotal>0),
 email text not null,
 pin text not null check(pin ~ '^[0-9]{6}$'),
 note text not null default '' check(length(note)<=500),
 status text not null default 'received' check(status in ('received','reviewing','quoted','cancelled','closed')),
 created_at timestamptz not null default now(),
 unique(customer_id,request_key)
);
alter table public.gstore_order_requests enable row level security;
revoke all on public.gstore_order_requests from public, anon, authenticated;
grant select on public.gstore_order_requests to authenticated;
grant update(status) on public.gstore_order_requests to authenticated;
create policy gstore_requests_own on public.gstore_order_requests for select to authenticated using(customer_id=auth.uid() or gstore_private.is_admin());
create policy gstore_requests_admin_update on public.gstore_order_requests for update to authenticated using(gstore_private.is_admin()) with check(gstore_private.is_admin());
create index gstore_requests_customer_idx on public.gstore_order_requests(customer_id,created_at desc);
create index gstore_capture_sku_idx on public.gstore_capture_jobs(sku);
-- Server-owned prices, validated stock, verified account, idempotent requests; no reservation or charge.
create function gstore_private.create_request(p_key uuid,p_items jsonb,p_pin text,p_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); em text; req uuid; item record; pr public.gstore_products%rowtype; amount integer:=0; result_items jsonb:='[]';
begin
 if uid is null then raise exception 'Sign in required'; end if;
 select email into em from auth.users where id=uid and email_confirmed_at is not null;
 if em is null then raise exception 'Verify email first'; end if;
 select id into req from public.gstore_order_requests where customer_id=uid and request_key=p_key;
 if req is not null then return req; end if;
 if not exists(select 1 from public.gstore_settings where id=1 and requests_open) then raise exception 'Order requests are not open'; end if;
 if p_key is null or p_pin is null or p_pin !~ '^[0-9]{6}$' or p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 20 or length(coalesce(p_note,''))>500 then raise exception 'Invalid request'; end if;
 for item in select x.sku,sum(x.qty)::integer qty from jsonb_to_recordset(p_items) as x(sku text,qty integer) group by x.sku loop
  if item.qty is null or item.qty not between 1 and 10 then raise exception 'Invalid quantity'; end if;
  select * into pr from public.gstore_products where sku=item.sku and status='published' and verified;
  if not found or pr.stock<item.qty then raise exception 'Item unavailable'; end if;
  amount:=amount+pr.price*item.qty;
  result_items:=result_items||jsonb_build_array(jsonb_build_object('sku',pr.sku,'name',pr.name,'qty',item.qty,'unit_price',pr.price));
 end loop;
 insert into public.gstore_order_requests(customer_id,request_key,items,subtotal,email,pin,note)
 values(uid,p_key,result_items,amount,em,p_pin,coalesce(p_note,''))
 on conflict(customer_id,request_key) do nothing returning id into req;
 if req is null then select id into req from public.gstore_order_requests where customer_id=uid and request_key=p_key; end if;
 return req;
end $$;
revoke all on function gstore_private.create_request(uuid,jsonb,text,text) from public;
grant execute on function gstore_private.create_request(uuid,jsonb,text,text) to authenticated;
create function public.gstore_create_request(p_key uuid,p_items jsonb,p_pin text,p_note text)
returns uuid language sql security invoker set search_path='' as $$ select gstore_private.create_request(p_key,p_items,p_pin,p_note) $$;
revoke all on function public.gstore_create_request(uuid,jsonb,text,text) from public;
grant execute on function public.gstore_create_request(uuid,jsonb,text,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('gstore-captures','gstore-captures',false,26214400,array['image/jpeg','image/png','image/webp','model/gltf-binary']),
 ('gstore-public','gstore-public',true,26214400,array['image/jpeg','image/png','image/webp','model/gltf-binary']);
create policy gstore_capture_storage on storage.objects for all to authenticated
 using(bucket_id='gstore-captures' and gstore_private.is_admin())
 with check(bucket_id='gstore-captures' and gstore_private.is_admin());
create policy gstore_public_storage_admin on storage.objects for all to authenticated
 using(bucket_id='gstore-public' and gstore_private.is_admin())
 with check(bucket_id='gstore-public' and gstore_private.is_admin());
