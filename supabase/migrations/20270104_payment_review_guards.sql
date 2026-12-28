-- Scope order operations to authenticated sessions. The underlying functions also
-- check the current buyer or seller for each order.
revoke execute on function public.gstore_my_orders(), public.gstore_convert_website_request(uuid,integer,integer) from public,anon;
grant execute on function public.gstore_my_orders(), public.gstore_convert_website_request(uuid,integer,integer) to authenticated;

-- A pending claim must be reviewed before a new reference can replace it.
create function gstore_private.guard_upi_submission() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='pending' and new.status='pending' and old.reference is distinct from new.reference then
  raise exception 'A reference is already awaiting verification';
 end if;
 return new;
end $$;
revoke all on function gstore_private.guard_upi_submission() from public,anon,authenticated;
create trigger gstore_guard_reference before update on public.gstore_upi_payment_submissions for each row execute function gstore_private.guard_upi_submission();

-- Avoid changing the beneficiary while a buyer is paying or waiting for verification.
create or replace function gstore_private.payment_options() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.upi_id is distinct from new.upi_id and old.upi_id<>'' and exists(
  select 1 from public.gstore_sales where payment_method='upi_manual' and payment='unpaid' and status<>'cancelled'
 ) then raise exception 'Resolve unpaid UPI orders before changing the payee';end if;
 update public.gstore_settings set upi_ready=(new.upi_id<>'') where id=1;
 return new;
end $$;
create function gstore_private.guard_sale_payment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.website_request_id is null then return new;end if;
 if new.payment_method='cod' and new.payment='paid' and old.payment='unpaid' and old.status<>'shipped' then
  raise exception 'Record cash at delivery after dispatch';
 end if;
 if new.payment_method='upi_manual' and old.website_request_id is null then
  if new.total<=0 or not exists(select 1 from public.gstore_seller_profile where id=1 and upi_id<>'' for share)
  then raise exception 'Confirm a positive amount and configure the UPI payee first';end if;
 end if;
 return new;
end $$;
revoke all on function gstore_private.guard_sale_payment() from public,anon,authenticated;
create trigger gstore_guard_sale_payment before update of website_request_id,payment on public.gstore_sales for each row execute function gstore_private.guard_sale_payment();
