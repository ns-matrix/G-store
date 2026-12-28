-- Rollback-only integration fixture. Run against dedicated SNEHFETTI project as database owner.
begin;
do $$
declare customer uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); admin_id uuid; request_id uuid; sale uuid; bill uuid; review uuid; testsku text:='QA-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)); data jsonb; blocked boolean:=false;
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
 request_id:=public.gstore_create_delivery_request(gen_random_uuid(),jsonb_build_array(jsonb_build_object('sku',testsku,'qty',1)),'999995','QA',jsonb_build_object('recipient','QA buyer','phone','9999999999','address','Fixture street','city','Fixture City','state','Fixture State','lat',null,'lng',null),'upi_manual');
 if (select payment_method from public.gstore_order_requests where id=request_id)<>'upi_manual' then raise exception 'Customer payment choice not saved';end if;
 begin perform public.gstore_submit_review(gen_random_uuid(),testsku,5,'QA early review'); exception when others then blocked:=true;end;
 if not blocked then raise exception 'Unverified review not blocked';end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 update public.gstore_order_requests set status='quoted' where id=request_id;
 sale:=public.gstore_convert_website_request(request_id,25,0);
 if public.gstore_convert_website_request(request_id,25,0)<>sale then raise exception 'Sale conversion not idempotent';end if;
 update public.gstore_seller_profile set address='QA address only',contact='QA support' where id=1;
 bill:=public.gstore_seller_issue_bill(sale,'order_summary');
 update public.gstore_sales set status='delivered',payment='paid' where id=sale;
 perform set_config('request.jwt.claim.sub',customer::text,true);
 data:=public.gstore_my_orders();
 if not exists(select 1 from jsonb_array_elements(data) x where x->>'id'=sale::text and jsonb_array_length(x->'bills')=1 and x->>'payment_method'='upi_manual' and x->>'status'='delivered' and x->>'payment'='paid') then raise exception 'Owner order/bill/payment/tracking missing';end if;
 review:=public.gstore_submit_review(sale,testsku,5,'QA verified reviewer');
 if (public.gstore_product_reviews(testsku)->>'count')::integer<>0 then raise exception 'Pending review leaked';end if;
 perform set_config('request.jwt.claim.sub',stranger::text,true);
 if jsonb_array_length(public.gstore_my_orders())<>0 then raise exception 'Cross-user order leak';end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 update public.gstore_reviews set status='approved' where id=review;
 if (public.gstore_product_reviews(testsku)->>'count')::integer<>1 then raise exception 'Verified review not published';end if;
 if has_table_privilege('anon','public.gstore_delivery_zones','SELECT') or has_table_privilege('anon','public.gstore_reviews','SELECT') then raise exception 'Private table exposed';end if;
end $$;
rollback;
select (select count(*) from public.gstore_delivery_zones) as actual_zones,(select count(*) from public.gstore_reviews) as actual_reviews,(select requests_open from public.gstore_settings where id=1) as requests_open;
