-- One review per item per fully paid purchase. COD shipping deposits do not qualify.
create function gstore_private.review_purchases(p_sku text)
returns table(sale uuid, placed timestamptz, moderation text)
language sql stable security definer set search_path='' as $$
 select s.id,s.created_at,v.status from public.gstore_order_requests r
 join public.gstore_sales s on s.website_request_id=r.id
 left join public.gstore_reviews v on v.sale_id=s.id and v.sku=p_sku
 where auth.uid()=r.customer_id and not gstore_private.is_admin()
 and s.status in ('confirmed','packing','packed','shipped','delivered')
 and s.payment='paid' and not s.shipping_refunded
 and exists(select 1 from jsonb_array_elements(s.items) i where i->>'sku'=p_sku)
$$;
revoke all on function gstore_private.review_purchases(text) from public,anon,authenticated;

create function public.gstore_review_eligibility(p_sku text)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('sale',sale,'status',moderation)
 from gstore_private.review_purchases(p_sku)
 order by moderation is null desc,placed desc limit 1),'{}'::jsonb)
$$;
revoke all on function public.gstore_review_eligibility(text) from public,anon;
grant execute on function public.gstore_review_eligibility(text) to authenticated;

create or replace function gstore_private.submit_review(p_sale uuid,p_sku text,p_rating integer,p_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid;
begin
 if auth.uid() is null or gstore_private.is_admin() then raise exception 'Verified buyer required';end if;
 if p_rating is null or p_rating not between 1 and 5 or length(trim(coalesce(p_body,''))) not between 5 and 700 then raise exception 'Choose a rating and write 5 to 700 characters.';end if;
 perform 1 from public.gstore_sales s where s.id=p_sale and exists(select 1 from gstore_private.review_purchases(p_sku) where sale=s.id) for share;
 if not found or not exists(select 1 from gstore_private.review_purchases(p_sku) where sale=p_sale) then raise exception 'A fully paid purchase is required.';end if;
 insert into public.gstore_reviews(sale_id,user_id,sku,rating,body) values(p_sale,auth.uid(),p_sku,p_rating,trim(p_body))
 on conflict(sale_id,sku) do nothing returning id into rid;
 if rid is null then raise exception 'You have already reviewed this purchase.';end if;
 return rid;
end $$;
notify pgrst,'reload schema';
