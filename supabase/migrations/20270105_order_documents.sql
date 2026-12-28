-- Freeze the payment method at issuance. Historical documents are never rewritten.
create function gstore_private.capture_bill_method() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 new.snapshot := new.snapshot || jsonb_build_object('payment_method',
   (select payment_method from public.gstore_sales where id=new.sale_id));
 return new;
end $$;
revoke all on function gstore_private.capture_bill_method() from public,anon,authenticated;
create trigger gstore_capture_bill_method before insert on public.gstore_bills
 for each row execute function gstore_private.capture_bill_method();

-- Use the existing seller-authorized, idempotent issuer inside the order transaction.
-- The separate payment update is the seller's confirmation of a credit or collection.
create function gstore_private.issue_order_documents() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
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
end $$;
revoke all on function gstore_private.issue_order_documents() from public,anon,authenticated;
create trigger gstore_issue_documents after update of website_request_id,payment on public.gstore_sales
 for each row execute function gstore_private.issue_order_documents();
