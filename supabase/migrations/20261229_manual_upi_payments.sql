-- No-gateway UPI collection. Customer references remain claims until an administrator checks the merchant bank/UPI app.
alter table public.gstore_seller_profile add column upi_id text not null default '' check (length(upi_id)<=100 and (upi_id='' or upi_id ~ '^[A-Za-z0-9._-]{2,50}@[A-Za-z0-9.-]{2,50}$'));
grant update(seller_name,address,contact,upi_id,updated_at) on public.gstore_seller_profile to authenticated;
create table public.gstore_upi_payment_submissions (
 id uuid primary key default gen_random_uuid(),
 sale_id uuid not null unique references public.gstore_sales(id) on delete cascade,
 customer_id uuid not null references auth.users(id) on delete cascade,
 reference text not null check (reference ~ '^[A-Za-z0-9-]{6,80}$'),
 amount numeric(12,2) not null check(amount>0),
 status text not null default 'pending' check(status in ('pending','verified','rejected')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id),
 review_note text not null default '' check(length(review_note)<=300)
);
alter table public.gstore_upi_payment_submissions enable row level security;
revoke all on public.gstore_upi_payment_submissions from anon,authenticated;
grant select on public.gstore_upi_payment_submissions to authenticated;
create policy upi_submission_customer_or_admin_read on public.gstore_upi_payment_submissions for select to authenticated using(customer_id=(select auth.uid()) or (select gstore_private.is_admin()));
create function gstore_private.submit_upi_reference(p_sale uuid,p_reference text) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); s public.gstore_sales%rowtype; sub uuid; ref text:=trim(coalesce(p_reference,''));
begin
 if uid is null then raise exception 'Sign in required'; end if;
 if ref !~ '^[A-Za-z0-9-]{6,80}$' then raise exception 'Enter the UPI transaction reference (6–80 letters or numbers)'; end if;
 select x.* into s from public.gstore_sales x join public.gstore_order_requests r on r.id=x.website_request_id where x.id=p_sale and r.customer_id=uid for update of x;
 if not found then raise exception 'Order not found'; end if;
 if s.payment_method<>'upi_manual' or s.payment<>'unpaid' or s.status='cancelled' then raise exception 'This order is not awaiting UPI payment'; end if;
 if nullif((select nullif(upi_id,'') from public.gstore_seller_profile where id=1),'') is null then raise exception 'Store UPI payments are not configured'; end if;
 insert into public.gstore_upi_payment_submissions(sale_id,customer_id,reference,amount,status,created_at,reviewed_at,reviewed_by,review_note) values(s.id,uid,ref,s.total,'pending',now(),null,null,'')
 on conflict(sale_id) do update set reference=excluded.reference,amount=excluded.amount,status='pending',created_at=now(),reviewed_at=null,reviewed_by=null,review_note='' returning id into sub;
 return sub;
end $$;
revoke all on function gstore_private.submit_upi_reference(uuid,text) from public,anon,authenticated;
grant execute on function gstore_private.submit_upi_reference(uuid,text) to authenticated;
create function public.gstore_submit_upi_reference(p_sale uuid,p_reference text) returns uuid language sql security invoker set search_path='' as $$select gstore_private.submit_upi_reference(p_sale,p_reference)$$;
revoke all on function public.gstore_submit_upi_reference(uuid,text) from public,anon,authenticated;
grant execute on function public.gstore_submit_upi_reference(uuid,text) to authenticated;
create function gstore_private.sync_upi_submission_payment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.payment='paid' and old.payment is distinct from 'paid' then
  update public.gstore_upi_payment_submissions set status='verified',reviewed_at=now(),reviewed_by=auth.uid(),review_note='Verified by seller against payment record.' where sale_id=new.id and status='pending';
 end if;
 return new;
end $$;
create trigger gstore_sync_upi_submission_payment after update of payment on public.gstore_sales for each row execute function gstore_private.sync_upi_submission_payment();
create or replace function gstore_private.my_orders() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'order_no',s.order_no,'status',s.status,'payment',s.payment,'payment_method',s.payment_method,
  'payment_reference',s.payment_reference,'shipping_reference',s.shipping_reference,'updated_at',s.updated_at,
  'total',s.total,'subtotal',s.subtotal,'shipping',s.shipping,'discount',s.discount,'items',s.items,'created_at',s.created_at,
  'seller_upi_id',nullif((select p.upi_id from public.gstore_seller_profile p where p.id=1),''),
  'upi_submission',(select jsonb_build_object('reference',u.reference,'status',u.status,'created_at',u.created_at,'review_note',u.review_note) from public.gstore_upi_payment_submissions u where u.sale_id=s.id and u.customer_id=auth.uid()),
  'bills',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'bill_no',b.bill_no,'kind',b.kind,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b where b.sale_id=s.id),'[]'::jsonb),
  'reviews',coalesce((select jsonb_agg(jsonb_build_object('sku',v.sku,'status',v.status)) from public.gstore_reviews v where v.sale_id=s.id and v.user_id=auth.uid()),'[]'::jsonb)
 ) order by s.created_at desc),'[]'::jsonb)
 from (select s.* from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id where r.customer_id=auth.uid() order by s.created_at desc limit 100)s
$$;
notify pgrst,'reload schema';
