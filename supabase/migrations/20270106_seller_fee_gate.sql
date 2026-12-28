-- Seller must save a fee and enable auto approval separately.
alter table public.gstore_settings add column auto_approval boolean not null default false,
 alter column delivery_fee drop default, alter column delivery_fee drop not null,
 add constraint gstore_auto_config check(not auto_approval or delivery_fee is not null);
update public.gstore_settings set delivery_fee=null where id=1 and delivery_fee=49;
create or replace function public.gstore_set_delivery_fee(p_fee integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required';end if;
 if p_fee is null or p_fee not between 1 and 5000 then raise exception 'Set a fee from ₹1 to ₹5000';end if;
 update public.gstore_settings set delivery_fee=p_fee,auto_approval=false where id=1;
end $$;
create function public.gstore_toggle_approval(p_enabled boolean,p_expected_fee integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required';end if;
 update public.gstore_settings set auto_approval=p_enabled where id=1 and
 (not p_enabled or (delivery_fee=p_expected_fee and upi_ready and exists(select 1 from public.gstore_seller_profile where id=1 and upi_id<>'' and length(trim(address))>=5 and length(trim(contact))>=3)));
 if not found then raise exception 'Save the delivery fee and complete billing and UPI setup first';end if;
end $$;
revoke all on function public.gstore_toggle_approval(boolean,integer) from public,anon;
grant execute on function public.gstore_toggle_approval(boolean,integer) to authenticated;
create or replace function public.gstore_checkout(p_key uuid,p_items jsonb,p_pin text,p_note text,p_address jsonb,p_payment_method text,p_fee integer,p_subtotal bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); req uuid; sid uuid; cid uuid; fee integer; r public.gstore_order_requests%rowtype; a jsonb; item record; lines jsonb:='[]'; pr public.gstore_products%rowtype;
begin
 if uid is null or p_key is null or gstore_private.is_admin() or not exists(select 1 from public.gstore_customer_accounts where user_id=uid and verified_at is not null) then raise exception 'Verified buyer required';end if;
 perform pg_advisory_xact_lock(hashtextextended('checkout:'||uid::text,0));
 select s.id into sid from public.gstore_sales s join public.gstore_order_requests x on x.id=s.website_request_id where x.customer_id=uid and x.request_key=p_key;
 if found then return sid;end if;
 if exists(select 1 from public.gstore_order_requests where customer_id=uid and request_key=p_key) then raise exception 'Request already exists. See My orders.'; end if;
 if (select count(*) from public.gstore_sales s join public.gstore_order_requests x on x.id=s.website_request_id where x.customer_id=uid and s.status='awaiting_payment')>=3 then raise exception 'Finish an existing payment in My orders first.';end if;
 select delivery_fee into fee from public.gstore_settings where id=1 and upi_ready and requests_open and auto_approval for share;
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

CREATE OR REPLACE FUNCTION gstore_private.issue_order_documents()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.status='awaiting_payment' then return new;end if;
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


CREATE OR REPLACE FUNCTION public.gstore_approve_quote(p_request uuid, p_shipping integer, p_discount integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.gstore_order_requests%rowtype; cid uuid; sid uuid; a jsonb;
begin
 if auth.uid() is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 select * into r from public.gstore_order_requests where id=p_request for update;
 if not found then raise exception 'Request not found'; end if;
 select id into sid from public.gstore_sales where website_request_id=r.id;
 if found then return sid; end if;
 if r.status<>'quoted' or r.delivery_address='{}' then raise exception 'Confirm delivery details and mark request quoted before conversion'; end if;
 if r.payment_method not in ('upi_manual','cod') or p_shipping is null or p_shipping not between 1 and 5000 or p_discount<0 or p_discount>=r.subtotal then raise exception 'Enter the agreed fee (₹1–5000) and check the item discount';end if;
 if not exists(select 1 from public.gstore_settings where id=1 and upi_ready) or not exists(select 1 from public.gstore_seller_profile where id=1 and length(trim(address))>=5 and length(trim(contact))>=3 and upi_id<>'') then raise exception 'Complete seller billing and UPI settings first';end if;
 if not coalesce((gstore_private.delivery_check(r.pin,exists(select 1 from jsonb_to_recordset(r.items) i(sku text) join public.gstore_products p on i.sku=p.sku where p.perishable))->>'eligible')::boolean,false) then raise exception 'Confirm delivery coverage before approval';end if;
 a:=r.delivery_address;
 insert into public.gstore_customers(account_user_id,name,email,phone,address,city,pin)
 values(r.customer_id,a->>'recipient',r.email,a->>'phone',a->>'address'||', '||(a->>'state'),a->>'city',r.pin)
 on conflict(account_user_id) do update set name=excluded.name,email=excluded.email,phone=excluded.phone,address=excluded.address,city=excluded.city,pin=excluded.pin,updated_at=now()
 returning id into cid;
 sid:=gstore_private.seller_create_sale(r.id,cid,r.items,p_shipping,p_discount,'manual',r.note);
 update public.gstore_sales set website_request_id=r.id,payment_method=r.payment_method,status='awaiting_payment',auto_checkout=true,
  customer_snapshot=customer_snapshot||jsonb_build_object('lat',a->'lat','lng',a->'lng'),hold_until=now()+interval '24 hours'
  where id=sid and subtotal=r.subtotal and website_request_id is null;
 if not found then raise exception 'Item pricing changed. Request an updated checkout.';end if;
 update public.gstore_order_requests set status='closed' where id=r.id;
 return sid;
end $function$
;
revoke all on function public.gstore_approve_quote(uuid,integer,integer) from public,anon;
grant execute on function public.gstore_approve_quote(uuid,integer,integer) to authenticated;
notify pgrst,'reload schema';