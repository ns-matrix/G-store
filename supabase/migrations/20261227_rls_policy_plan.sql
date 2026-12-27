-- Keep equivalent access rules while avoiding per-row auth function evaluation
-- and duplicate permissive product SELECT policies flagged by Supabase advisors.
drop policy if exists gstore_products_admin_read on public.gstore_products;
drop policy if exists gstore_products_public_read on public.gstore_products;
create policy gstore_products_read on public.gstore_products
 for select to anon, authenticated
 using ((status='published' and verified) or (select gstore_private.is_admin()));

drop policy if exists gstore_requests_own on public.gstore_order_requests;
create policy gstore_requests_own on public.gstore_order_requests
 for select to authenticated
 using (customer_id=(select auth.uid()) or (select gstore_private.is_admin()));
