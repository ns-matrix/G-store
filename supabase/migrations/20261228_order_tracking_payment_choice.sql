-- Customer payment preference and customer-safe tracking fields.
alter table public.gstore_order_requests
 add column payment_method text not null default 'cod'
   check(payment_method in ('cod','upi_manual')),
 add column updated_at timestamptz not null default now();
alter table public.gstore_sales
 add column payment_method text not null default 'manual'
   check(payment_method in ('manual','cod','upi_manual'));

create or replace function gstore_private.touch_order_request()
returns trigger language plpgsql set search_path='' as $$
begin
 new.updated_at:=now();
 return new;
end $$;
create trigger gstore_order_request_touch before update on public.gstore_order_requests
 for each row execute function gstore_private.touch_order_request();

-- Checkout remains an order request. It records the customer's preference but
-- never charges or marks an order paid. The seller confirms final terms first.
create function gstore_private.create_delivery_request(p_key uuid,p_items jsonb,p_pin text,p_note text,p_address jsonb,p_payment_method text)
 returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); req uuid; name text; phone text; address text; city text; state text; lat numeric; lng numeric; fresh boolean;
begin
 if uid is null or gstore_private.is_admin() or not exists(select 1 from public.gstore_customer_accounts where user_id=uid and verified_at is not null) then raise exception 'Verified customer account required'; end if;
 if p_payment_method not in ('cod','upi_manual') then raise exception 'Choose COD or manual UPI'; end if;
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
 update public.gstore_order_requests set payment_method=p_payment_method,delivery_address=jsonb_build_object('recipient',name,'phone',phone,'address',address,'city',city,'state',state,'lat',lat,'lng',lng) where id=req and customer_id=uid and delivery_address='{}';
 return req;
end $$;
revoke all on function gstore_private.create_delivery_request(uuid,jsonb,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function gstore_private.create_delivery_request(uuid,jsonb,text,text,jsonb,text) to authenticated;
create function public.gstore_create_delivery_request(p_key uuid,p_items jsonb,p_pin text,p_note text,p_address jsonb,p_payment_method text)
 returns uuid language sql security invoker set search_path='' as $$select gstore_private.create_delivery_request(p_key,p_items,p_pin,p_note,p_address,p_payment_method)$$;
revoke all on function public.gstore_create_delivery_request(uuid,jsonb,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.gstore_create_delivery_request(uuid,jsonb,text,text,jsonb,text) to authenticated;

create or replace function gstore_private.convert_website_request(p_request uuid,p_shipping integer,p_discount integer)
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
 update public.gstore_sales set website_request_id=r.id,payment_method=r.payment_method where id=sid;
 update public.gstore_order_requests set status='closed' where id=r.id;
 return sid;
end $$;

create or replace function gstore_private.my_orders() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'order_no',s.order_no,'status',s.status,'payment',s.payment,'payment_method',s.payment_method,
  'payment_reference',s.payment_reference,'shipping_reference',s.shipping_reference,'updated_at',s.updated_at,
  'total',s.total,'subtotal',s.subtotal,'shipping',s.shipping,'discount',s.discount,'items',s.items,'created_at',s.created_at,
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'bill_no',b.bill_no,'kind',b.kind,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b where b.sale_id=s.id),'[]'::jsonb),
  'reviews',coalesce((select jsonb_agg(jsonb_build_object('sku',v.sku,'status',v.status)) from public.gstore_reviews v where v.sale_id=s.id and v.user_id=auth.uid()),'[]'::jsonb)
 ) order by s.created_at desc),'[]'::jsonb)
 from (select s.* from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where r.customer_id=auth.uid() order by s.created_at desc limit 100)s
$$;
notify pgrst,'reload schema';
