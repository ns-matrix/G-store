-- Retire illustrative inventory permanently upon the first verified publication.
begin;
alter table public.gstore_settings add column if not exists sample_mode boolean not null default true;
update public.gstore_settings set sample_mode=false where id=1 and exists
 (select 1 from public.gstore_products where status='published' and verified);
create function gstore_private.retire_sample_catalog() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.status='published' and new.verified then
   update public.gstore_settings set sample_mode=false where id=1 and sample_mode;
 end if;
 return new;
end $$;
revoke all on function gstore_private.retire_sample_catalog() from public, anon, authenticated;
create trigger gstore_retire_sample_catalog after insert or update of status,verified on public.gstore_products
 for each row execute function gstore_private.retire_sample_catalog();
-- Optional account preference, never an authorization attribute. Existing verified-owner
-- UPDATE policy applies; restrict the additional column with a column-level grant.
alter table public.gstore_customer_accounts add column if not exists delivery_pin text not null default ''
 check (delivery_pin='' or delivery_pin ~ '^[0-9]{6}$');
grant update(delivery_pin) on public.gstore_customer_accounts to authenticated;
notify pgrst,'reload schema';
commit;
