-- Optional marketing consent is separate from required account/security email.
-- Existing customers default to unsubscribed; only the verified owner may change consent.
begin;
alter table public.gstore_customer_accounts
  add column if not exists marketing_opt_in boolean not null default false,
  add column if not exists marketing_updated_at timestamptz;
grant update(marketing_opt_in) on public.gstore_customer_accounts to authenticated;
create policy gstore_customer_accounts_marketing_update on public.gstore_customer_accounts
 for update to authenticated
 using (user_id=(select auth.uid()) and verified_at is not null)
 with check (user_id=(select auth.uid()) and verified_at is not null);
create function gstore_private.stamp_marketing_preference() returns trigger
 language plpgsql set search_path='' as $$
begin
 if old.marketing_opt_in is distinct from new.marketing_opt_in then
   new.marketing_updated_at=now();
 end if;
 return new;
end $$;
revoke all on function gstore_private.stamp_marketing_preference() from public, anon, authenticated;
create trigger gstore_marketing_preference_stamp
 before update of marketing_opt_in on public.gstore_customer_accounts
 for each row execute function gstore_private.stamp_marketing_preference();
notify pgrst,'reload schema';
commit;
