-- Price box choices server-side, keep them out of product inventory and product reviews.
CREATE OR REPLACE FUNCTION gstore_private.create_delivery_request(p_key uuid, p_items jsonb, p_pin text, p_note text, p_address jsonb, p_payment_method text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare boxes jsonb:=coalesce(p_address->'boxes','[]'::jsonb); extras jsonb:='[]'::jsonb; extra integer:=0; box record; price integer; label text; uid uuid:=auth.uid(); req uuid; name text; phone text; address text; city text; state text; lat numeric; lng numeric; fresh boolean;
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
 if jsonb_typeof(boxes)<>'array' or jsonb_array_length(boxes)>20 then raise exception 'Check hamper options';end if;
 for box in select * from jsonb_to_recordset(boxes) b(kind text,qty integer) loop
  if box.qty is null or box.qty not between 1 and 10 then raise exception 'Check packaging quantity';end if;
  case box.kind
   when 'cream' then price:=199;label:='Classic cream box';
   when 'rose' then price:=249;label:='Rose ribbon box';
   when 'basket' then price:=299;label:='Woven gift basket';
   else raise exception 'Unknown packaging';
  end case;
  extras:=extras||jsonb_build_array(jsonb_build_object('name',label,'qty',box.qty,'unit_price',price,'line_total',price*box.qty));
  extra:=extra+price*box.qty;
 end loop;
 update public.gstore_order_requests set subtotal=subtotal+extra,payment_method=p_payment_method,delivery_address=jsonb_build_object('packaging',extras,'packing_total',extra,'recipient',name,'phone',phone,'address',address,'city',city,'state',state,'lat',lat,'lng',lng) where id=req and customer_id=uid and delivery_address='{}';
 return req;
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
 update public.gstore_sales set subtotal=r.subtotal,website_request_id=r.id,payment_method=r.payment_method,status='awaiting_payment',auto_checkout=true,
  customer_snapshot=customer_snapshot||jsonb_build_object('packaging',coalesce(a->'packaging','[]'::jsonb),'lat',a->'lat','lng',a->'lng'),hold_until=now()+interval '24 hours'
  where id=sid and subtotal+coalesce((a->>'packing_total')::integer,0)=r.subtotal and website_request_id is null;
 if not found then raise exception 'Item pricing changed. Request an updated checkout.';end if;
 update public.gstore_order_requests set status='closed' where id=r.id;
 return sid;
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
 values(req,cid,jsonb_build_object('name',a->>'recipient','email',r.email,'phone',a->>'phone','address',concat_ws(', ',a->>'address',a->>'state'),'city',a->>'city','pin',r.pin,'packaging',coalesce(a->'packaging','[]'::jsonb),'lat',a->'lat','lng',a->'lng'),lines,r.subtotal,fee,0,'manual',r.note,uid,req,r.payment_method,'awaiting_payment',true,now()+interval '60 minutes')
 returning id into sid;
 update public.gstore_order_requests set status='closed' where id=req;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(sid,'checkout','Verified account and delivery PIN. Inventory reserved pending UPI.',uid);
 return sid;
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
 values(s.id,p_kind,jsonb_build_object('seller',jsonb_build_object('name',seller.seller_name,'address',seller.address,'contact',seller.contact),'customer',s.customer_snapshot,'items',s.items||coalesce(s.customer_snapshot->'packaging','[]'::jsonb),'order_no',s.order_no,'subtotal',s.subtotal,'discount',s.discount,'shipping',s.shipping,'total',s.total,'shipping_paid',s.shipping_paid,'shipping_utr',s.shipping_utr,'payment',s.payment,'payment_reference',s.payment_reference,'order_created_at',s.created_at),uid)
 returning id into bid;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'bill_issued',p_kind,uid);
 return bid;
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
  'auto_checkout',s.auto_checkout,'hold_until',s.hold_until,'shipping_paid',s.shipping_paid,'shipping_refunded',s.shipping_refunded,'total',s.total,'subtotal',s.subtotal,'shipping',s.shipping,'discount',s.discount,'items',s.items,'packaging',coalesce(s.customer_snapshot->'packaging','[]'::jsonb),'created_at',s.created_at,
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
CREATE OR REPLACE FUNCTION gstore_private.convert_website_request(p_request uuid, p_shipping integer, p_discount integer)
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
 if coalesce((r.delivery_address->>'packing_total')::integer,0)>0 then raise exception 'Refresh Orders and use Approve for payment for hampers';end if;
 a:=r.delivery_address;
 insert into public.gstore_customers(account_user_id,name,email,phone,address,city,pin)
 values(r.customer_id,a->>'recipient',r.email,a->>'phone',a->>'address'||', '||(a->>'state'),a->>'city',r.pin)
 on conflict(account_user_id) do update set name=excluded.name,email=excluded.email,phone=excluded.phone,address=excluded.address,city=excluded.city,pin=excluded.pin,updated_at=now()
 returning id into cid;
 sid:=gstore_private.seller_create_sale(r.id,cid,r.items,p_shipping,p_discount,'manual',r.note);
 update public.gstore_sales set website_request_id=r.id,payment_method=r.payment_method where id=sid;
 update public.gstore_order_requests set status='closed' where id=r.id;
 return sid;
end $function$
;
