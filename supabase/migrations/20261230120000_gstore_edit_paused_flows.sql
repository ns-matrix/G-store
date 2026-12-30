alter table gstore_private.mail_rules add column archived_at timestamptz;
create function public.gstore_edit_flow(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid:=(p_data->>'id')::uuid;
begin
 if public.gstore_is_admin() is not true then raise exception 'Seller required';end if;
 if p_action='edit' then
 update gstore_private.mail_rules set stage=p_data->>'stage', audience=p_data->>'audience', delay_hours=(p_data->>'delay')::int, kind=p_data->>'kind'
 where id=target and not active and archived_at is null;
 elsif p_action='archive' then
 update gstore_private.mail_rules set archived_at=now() where id=target and not active and archived_at is null;
 else raise exception 'Invalid action';end if;
 if not found then raise exception 'Pause this workflow and reload before editing.';end if;
 return to_jsonb(target);
end $$;
revoke all on function public.gstore_edit_flow(text,jsonb) from public,anon;
grant execute on function public.gstore_edit_flow(text,jsonb) to authenticated;
alter table gstore_private.mail_rules add constraint archived_flow_inactive check(archived_at is null or not active);