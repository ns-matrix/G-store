-- Store availability signal; does not publish PIN boundaries.
begin;
alter table public.gstore_settings add column delivery_configured boolean not null default false;
update public.gstore_settings set delivery_configured=exists(select 1 from public.gstore_delivery_zones where enabled) where id=1;
create function gstore_private.refresh_delivery_readiness() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.gstore_settings set delivery_configured=exists(select 1 from public.gstore_delivery_zones where enabled) where id=1;
 return null;
end $$;
revoke all on function gstore_private.refresh_delivery_readiness() from public,anon,authenticated;
create trigger gstore_zone_readiness after insert or update or delete or truncate on public.gstore_delivery_zones for each statement execute function gstore_private.refresh_delivery_readiness();
notify pgrst,'reload schema';
commit;
