alter table public.gstore_settings add column store_notices jsonb not null default '{"featured":{"text":"Explore our Gift Card","sku":"GIFT-CARD-C6EAD302"}}'::jsonb;
alter table public.gstore_settings alter column store_notices set default '{}'::jsonb;
create function public.gstore_save_notices(p_notices jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare k text; v jsonb;
begin
 if public.gstore_is_admin() is not true then raise exception 'Seller access required'; end if;
 if jsonb_typeof(p_notices) is distinct from 'object' then raise exception 'Invalid notices'; end if;
 for k,v in select * from jsonb_each(p_notices) loop
 if k not in ('featured','offer','latest','trending','sale') or jsonb_typeof(v->'text') is distinct from 'string' or length(trim(v->>'text')) not between 1 and 80 or jsonb_typeof(v->'sku') is distinct from 'string' or (v-'sku'-'text') <> '{}'::jsonb then raise exception 'Check announcement text'; end if;
 if v->>'sku'<>'' and not exists(select 1 from public.gstore_products where sku=v->>'sku' and verified and status='published' and stock>0) then raise exception 'Select an in-stock published product or link to the shop.'; end if;
 end loop;
 update public.gstore_settings set store_notices=p_notices where id=1;
 if not found then raise exception 'Store settings unavailable'; end if;
 return p_notices;
end $$;
revoke all on function public.gstore_save_notices(jsonb) from public,anon;
grant execute on function public.gstore_save_notices(jsonb) to authenticated;