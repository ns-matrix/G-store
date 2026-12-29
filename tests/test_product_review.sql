-- Rollback-only isolated payment automation fixtures. Never run against a busy store.
begin;
do $$
declare customer uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); admin_id uuid; request_id uuid; sale uuid; bill uuid; review uuid; testsku text:='QA-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)); data jsonb; blocked boolean:=false; k uuid; method text; msg jsonb; code text; other uuid; ref text; amt bigint; proof jsonb;
begin
 select u.id into admin_id from auth.users u join gstore_private.admins a on a.email=lower(u.email) where u.email_confirmed_at is not null limit 1;
 if admin_id is null then raise exception 'Admin fixture missing'; end if;
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(customer,customer::text||'@example.invalid',now(),jsonb_build_object('display_name','QA buyer')),(stranger,stranger::text||'@example.invalid',now(),jsonb_build_object('display_name','QA stranger'));
 insert into public.gstore_delivery_zones(label,pin_start,pin_end,min_days,max_days,enabled,fresh) values('QA only',999990,999999,2,4,true,false);
 if (public.gstore_delivery_check('999995',false)->>'eligible')::boolean is not true then raise exception 'Eligible PIN rejected';end if;
 if (public.gstore_delivery_check('999995',true)->>'eligible')::boolean then raise exception 'Fresh eligibility incorrect';end if;
 update public.gstore_settings set requests_open=true,public_support='qa@example.invalid',delivery_terms='Internal QA fixture; rollback only.' where id=1;
 insert into public.gstore_products(sku,slug,name,description,category,price,stock,images,status,verified) values(testsku,lower(testsku),'QA gift','Validation fixture only','plush',100,10,array[testsku||'/fixture/front.webp'],'published',true);
 perform set_config('request.jwt.claim.sub',customer::text,true);
 update public.gstore_seller_profile set upi_id='qa@fam' where id=1;
 update public.gstore_seller_profile set address='QA address only',contact='QA support' where id=1;
 update public.gstore_settings set cod_enabled=true,auto_approval=false,delivery_fee=null,upi_ready=true where id=1;
 set local role authenticated;
 k:=gen_random_uuid();method:='cod';
 begin sale:=public.gstore_checkout(k,jsonb_build_array(jsonb_build_object('sku',testsku,'qty',1)),'999995','QA',jsonb_build_object('recipient','QA buyer','phone','9999999999','address','Fixture street','city','Fixture City','state','Fixture State','lat',19.0896,'lng',72.8656,'boxes',jsonb_build_array(jsonb_build_object('kind','rose','qty',1,'price',1))),method,49,349);raise exception 'approval bypass'; exception when others then if sqlerrm not like 'Checkout options changed%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 begin perform public.gstore_toggle_approval(true,49);raise exception 'no fee enabled';exception when others then if sqlerrm not like 'Save the delivery fee%' then raise;end if;end;
 perform public.gstore_set_delivery_fee(49);
 if (select auto_approval from public.gstore_settings where id=1) then raise exception 'unexpected activation';end if;
 perform set_config('request.jwt.claim.sub',customer::text,true);
 request_id:=public.gstore_create_delivery_request(k,jsonb_build_array(jsonb_build_object('sku',testsku,'qty',1)),'999995','QA',jsonb_build_object('recipient','QA buyer','phone','9999999999','address','Fixture street','city','Fixture City','state','Fixture State','lat',19.0896,'lng',72.8656,'boxes',jsonb_build_array(jsonb_build_object('kind','rose','qty',1,'price',1))),method);
 perform set_config('request.jwt.claim.sub',admin_id::text,true);

 other:=public.gstore_approve_request(request_id,59,0);
 perform set_config('request.jwt.claim.sub',customer::text,true);
 data:=public.gstore_my_tracking(request_id);
 if jsonb_array_length(data->'requests')<>0 or data->'orders'->0->>'request_id' is distinct from request_id::text then raise exception 'broken link';end if;
 begin perform public.gstore_shipment_update(other,'shipped','Test courier','QA',null,'');raise exception 'buyer shipped';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',stranger::text,true);
 data:=public.gstore_my_tracking(request_id);
 if jsonb_array_length(data->'orders')+jsonb_array_length(data->'requests')<>0 then raise exception 'other buyer access';end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 perform public.gstore_seller_change_sale(other,'cancelled','');
 update public.gstore_delivery_zones set auto_approve=true,fee_override=59 where label='QA only';
 perform public.gstore_toggle_approval(true,49);
 if public.gstore_delivery_check('999995',false)->>'fee' is distinct from '59' then raise exception 'wrong local fee';end if;
 update public.gstore_delivery_zones set fee_override=null where label='QA only';
 insert into public.gstore_delivery_zones(label,pin_start,pin_end,min_days,max_days,enabled,fresh,auto_approve) values('QA override',999996,999996,1,3,true,false,false);
 if public.gstore_delivery_check('999996',false)->>'automatic' is distinct from 'false' then raise exception 'narrower review-only override';end if;
 reset role;
 update gstore_private.payment_worker set key_hash=sha256(convert_to('fixture','UTF8')),ticket=sha256(convert_to('run','UTF8')),enabled=true,mailbox='qa@example.invalid',payee='qa@fam',expires=clock_timestamp()+interval '58 seconds';
 perform set_config('request.jwt.claim.sub','',true);
 set local role anon;
 begin perform public.gstore_payment_worker('wrong','run','start','{}');raise exception 'key bypass';exception when insufficient_privilege then null;end;
 begin perform public.gstore_payment_worker('fixture','expired','start','{}');raise exception 'ticket bypass';exception when insufficient_privilege then null;end;
 perform public.gstore_payment_worker('fixture','run','start','{}');
 begin perform public.gstore_payment_worker('fixture','run','start','{}');raise exception 'replay';exception when others then if sqlerrm<>'Unknown worker action' then raise;end if;end;
 foreach method in array array['upi_manual','cod'] loop
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',customer::text,true);
 k:=gen_random_uuid();
 sale:=public.gstore_checkout(k,jsonb_build_array(jsonb_build_object('sku',testsku,'qty',1)),'999995','QA',jsonb_build_object('recipient','QA buyer','phone','9999999999','address','Fixture street','city','Fixture City','state','Fixture State','lat',19.0896,'lng',72.8656,'boxes',jsonb_build_array(jsonb_build_object('kind','rose','qty',1,'price',1))),method,49,349);
  ref:=case when method='cod' then '123456789012' else '123456789013' end;
  amt:=case when method='cod' then 4900 else 39800 end;
  perform public.gstore_submit_upi_reference(sale,ref);
  perform set_config('request.jwt.claim.sub','',true);
  set local role anon;
  proof:=jsonb_build_object('utr',ref,'amount',amt,'at',now(),'receipt',repeat(case when method='cod' then 'a' else 'b' end,64));
  if public.gstore_payment_worker('fixture','run','credit',proof||'{"amount":123}')<>'false' then raise exception 'wrong amount';end if;
  if public.gstore_payment_worker('fixture','run','credit',proof||jsonb_build_object('at',now()-interval '3 hours'))<>'false' then raise exception 'prior credit';end if;
  if public.gstore_payment_worker('fixture','run','credit',proof||'{"utr":"123400000000"}')<>'false' then raise exception 'wrong UTR';end if;
  if method='cod' and public.gstore_payment_worker('fixture','run','credit',proof||jsonb_build_object('receipt',repeat('b',64)))<>'false' then raise exception 'receipt reused';end if;
  if public.gstore_payment_worker('fixture','run','credit',proof)<>'true' then raise exception 'valid credit rejected';end if;
  if public.gstore_payment_worker('fixture','run','credit',proof)<>'false' then raise exception 'duplicate';end if;
  msg:=public.gstore_payment_worker('fixture','run','claim','{}');
  if msg->>'event' is distinct from 'confirmed' or jsonb_array_length(msg->'bills')<>2 then raise exception 'missing documents';end if;
  if public.gstore_payment_worker('fixture','run','claim','{}') is not null then raise exception 'duplicate lease';end if;
  perform public.gstore_payment_worker('fixture','run','sent',msg);
  reset role;
  if not exists(select 1 from public.gstore_sales where id=sale and status='confirmed' and
   ((method='cod' and payment='unpaid' and shipping_paid=49) or (method='upi_manual' and payment='paid'))) then raise exception 'wrong balance';end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',stranger::text,true);
  if public.gstore_review_eligibility(testsku)<>'{}' then raise exception 'other buyer access';end if;
  begin perform public.gstore_submit_review(sale,testsku,4,'Another buyer');raise exception 'ownership bypass';exception when others then if sqlerrm<>'A fully paid purchase is required.' then raise;end if;end;
  perform set_config('request.jwt.claim.sub',customer::text,true);
  if method='cod' then
   begin perform public.gstore_submit_review(sale,testsku,4,'Delivery fee only');raise exception 'COD bypass';exception when others then if sqlerrm<>'A fully paid purchase is required.' then raise;end if;end;
  else
   if public.gstore_review_eligibility(testsku)->>'sale' is distinct from sale::text then raise exception 'no verified purchase';end if;
   perform public.gstore_submit_review(sale,testsku,5,'Lovely packaging');
   if public.gstore_review_eligibility(testsku)->>'status' is distinct from 'pending' or public.gstore_product_reviews(testsku)->>'count'<>'0' then raise exception 'review moderation';end if;
   begin perform public.gstore_submit_review(sale,testsku,5,'Repeat');raise exception 'duplicate';exception when others then if sqlerrm<>'You have already reviewed this purchase.' then raise;end if;end;
  end if;
  reset role;
 end loop;
end $$;
rollback;
