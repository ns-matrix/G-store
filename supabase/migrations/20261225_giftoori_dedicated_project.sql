-- Retire legacy WACAM CRM in the explicitly repurposed Giftoori project.
-- Reviewed inventory: 37 legacy tables, 40 functions, 12 storage policies.
-- Preserve the existing auth.users row, all gstore_ objects, Supabase-managed schemas and extensions.
-- Only audited objects are targeted. No CASCADE. Abort if old business data changed since inspection.
begin;
do $$
declare t text; n bigint; total bigint:=0;
begin
 if not exists(select 1 from auth.users u join gstore_private.admins a on a.email=lower(u.email) where u.email_confirmed_at is not null) then raise exception 'Verified store administrator not found'; end if;
 foreach t in array array['account_invitations','accounts','ai_configs','ai_knowledge_chunks','ai_knowledge_documents','ai_usage_log','api_keys','automation_logs','automation_pending_executions','automation_steps','automations','broadcast_recipients','broadcasts','contact_custom_values','contact_notes','contact_tags','contacts','conversations','custom_fields','deals','flow_nodes','flow_run_events','flow_runs','flows','member_presence','message_reactions','message_templates','messages','notifications','pending_message_statuses','pipeline_stages','pipelines','profiles','quick_replies','tags','webhook_endpoints','whatsapp_config'] loop
  execute format('lock table public.%I in access exclusive mode',t);
  execute format('select count(*) from public.%I',t) into n;
  if n>(case when t in ('accounts','profiles','member_presence') then 1 else 0 end) then raise exception 'Legacy data changed in %. Stop and re-audit.',t; end if;
  total:=total+n;
 end loop;
 if total>3 then raise exception 'Legacy data changed. Stop.'; end if;
end $$;
drop trigger on_auth_user_created on auth.users;
drop policy "Members can delete chat media" on storage.objects;
drop policy "Members can delete flow media" on storage.objects;
drop policy "Members can read chat media" on storage.objects;
drop policy "Members can read flow media" on storage.objects;
drop policy "Members can update chat media" on storage.objects;
drop policy "Members can update flow media" on storage.objects;
drop policy "Members can upload chat media" on storage.objects;
drop policy "Members can upload flow media" on storage.objects;
drop policy "Users can delete their own avatar" on storage.objects;
drop policy "Users can read their own avatar" on storage.objects;
drop policy "Users can update their own avatar" on storage.objects;
drop policy "Users can upload their own avatar" on storage.objects;
-- Legacy public RLS policies/triggers may refer to retired functions.
do $$
declare p record;
begin
 for p in select tablename,policyname from pg_policies where schemaname='public' and tablename=any(array['account_invitations','accounts','ai_configs','ai_knowledge_chunks','ai_knowledge_documents','ai_usage_log','api_keys','automation_logs','automation_pending_executions','automation_steps','automations','broadcast_recipients','broadcasts','contact_custom_values','contact_notes','contact_tags','contacts','conversations','custom_fields','deals','flow_nodes','flow_run_events','flow_runs','flows','member_presence','message_reactions','message_templates','messages','notifications','pending_message_statuses','pipeline_stages','pipelines','profiles','quick_replies','tags','webhook_endpoints','whatsapp_config']) loop
  execute format('drop policy %I on public.%I',p.policyname,p.tablename);
 end loop;
end $$;
drop trigger "set_updated_at" on public."accounts";
drop trigger "enforce_account_identity_columns" on public."accounts";
drop trigger "ai_configs_updated_at" on public."ai_configs";
drop trigger "ai_knowledge_documents_updated_at" on public."ai_knowledge_documents";
drop trigger "set_updated_at" on public."automations";
drop trigger "broadcast_recipients_aggregate" on public."broadcast_recipients";
drop trigger "set_updated_at" on public."broadcasts";
drop trigger "set_updated_at" on public."contacts";
drop trigger "on_conversation_assigned" on public."conversations";
drop trigger "enforce_conversation_assignee_membership" on public."conversations";
drop trigger "set_updated_at" on public."conversations";
drop trigger "conversations_stamp_closed_at" on public."conversations";
drop trigger "deals_stamp_closed_at" on public."deals";
drop trigger "set_updated_at" on public."deals";
drop trigger "set_updated_at" on public."flows";
drop trigger "set_updated_at" on public."message_templates";
drop trigger "messages_track_conversation_times" on public."messages";
drop trigger "enforce_profile_privilege_columns" on public."profiles";
drop trigger "set_updated_at" on public."profiles";
drop trigger "set_updated_at" on public."quick_replies";
drop trigger "set_updated_at" on public."whatsapp_config";
drop function public."_bcast_bump"(bid uuid, col text, delta integer);
drop function public."_bcast_cols_for_status"(s text);
drop function public."acquire_broadcast_delivery_lease"(p_broadcast_id uuid);
drop function public."broadcast_delivery_in_flight"(p_broadcast_id uuid);
drop function public."broadcast_recipient_aggregate_trigger"();
drop function public."bump_conversation_on_inbound"(p_conversation_id uuid, p_last_message_text text);
drop function public."claim_ai_reply_slot"(conversation_id uuid, max_replies integer);
drop function public."create_broadcast_with_recipients"(p_account_id uuid, p_user_id uuid, p_name text, p_template_name text, p_template_language text, p_total_recipients integer, p_contact_ids uuid[], p_template_params jsonb);
drop function public."dashboard_overview"(p_days integer, p_tz text);
drop function public."enforce_account_identity_columns"();
drop function public."enforce_conversation_assignee_membership"();
drop function public."enforce_profile_privilege_columns"();
drop function public."filter_contacts_by_tags"(p_tag_ids uuid[], p_search text, p_limit integer, p_offset integer);
drop function public."handle_new_user"();
drop function public."increment_automation_execution_count"(p_automation_id uuid);
drop function public."increment_flow_execution_count"(p_flow_id uuid);
drop function public."is_account_member"(target_account_id uuid, min_role account_role_enum);
drop function public."list_timed_out_flow_runs"(p_now timestamp with time zone, p_limit integer);
drop function public."match_ai_knowledge_fts"(p_account_id uuid, p_query text, p_match_count integer);
drop function public."match_ai_knowledge_semantic"(p_account_id uuid, p_query_embedding text, p_match_count integer);
drop function public."merge_duplicate_contacts"();
drop function public."merge_duplicate_conversations"();
drop function public."notify_conversation_assigned"();
drop function public."peek_invitation"(p_token_hash text);
drop function public."recompute_broadcast_counts"(bid uuid);
drop function public."record_webhook_failure"(endpoint_id uuid, max_failures integer);
drop function public."redeem_invitation"(p_token_hash text);
drop function public."remove_account_member"(p_user_id uuid);
drop function public."renew_broadcast_delivery_lease"(p_broadcast_id uuid, p_held timestamp with time zone);
drop function public."replace_flow_graph"(p_flow_id uuid, p_nodes jsonb, p_flow jsonb);
drop function public."replace_flow_nodes"(p_flow_id uuid, p_nodes jsonb);
drop function public."set_member_role"(p_user_id uuid, p_new_role account_role_enum);
drop function public."stamp_conversation_closed_at"();
drop function public."stamp_deal_closed_at"();
drop function public."touch_presence"(p_status text);
drop function public."track_conversation_message_times"();
drop function public."transfer_account_ownership"(p_new_owner_user_id uuid);
drop function public."update_ai_configs_updated_at"();
drop function public."update_ai_knowledge_documents_updated_at"();
drop function public."update_updated_at_column"();
drop table public."account_invitations",
  public."accounts",
  public."ai_configs",
  public."ai_knowledge_chunks",
  public."ai_knowledge_documents",
  public."ai_usage_log",
  public."api_keys",
  public."automation_logs",
  public."automation_pending_executions",
  public."automation_steps",
  public."automations",
  public."broadcast_recipients",
  public."broadcasts",
  public."contact_custom_values",
  public."contact_notes",
  public."contact_tags",
  public."contacts",
  public."conversations",
  public."custom_fields",
  public."deals",
  public."flow_nodes",
  public."flow_run_events",
  public."flow_runs",
  public."flows",
  public."member_presence",
  public."message_reactions",
  public."message_templates",
  public."messages",
  public."notifications",
  public."pending_message_statuses",
  public."pipeline_stages",
  public."pipelines",
  public."profiles",
  public."quick_replies",
  public."tags",
  public."webhook_endpoints",
  public."whatsapp_config";
drop type public.account_role_enum;
-- Giftoori-only customer accounts; the seller's existing admin account is excluded.
create table public.gstore_customer_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text not null check(length(email)<=320),
 display_name text not null default '' check(length(display_name)<=120),
 verified_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.gstore_customer_accounts enable row level security;
revoke all on public.gstore_customer_accounts from public, anon, authenticated;
grant select on public.gstore_customer_accounts to authenticated;
create policy gstore_customer_accounts_read on public.gstore_customer_accounts for select to authenticated
 using(user_id=(select auth.uid()) or gstore_private.is_admin());
-- Never derive privileges from customer-provided metadata. Only the separate existing allowlist gives admin access.
create function gstore_private.sync_customer_account() returns trigger
 language plpgsql security definer set search_path='' as $$
 begin
  if new.email is null or exists(select 1 from gstore_private.admins where email=lower(new.email)) then return new; end if;
  insert into public.gstore_customer_accounts(user_id,email,display_name,verified_at,created_at)
  values(new.id,new.email,left(trim(coalesce(new.raw_user_meta_data->>'display_name','')),120),new.email_confirmed_at,coalesce(new.created_at,now()))
  on conflict(user_id) do update set email=excluded.email,display_name=excluded.display_name,verified_at=excluded.verified_at;
  return new;
 end $$;
revoke all on function gstore_private.sync_customer_account() from public, anon, authenticated;
create trigger gstore_auth_customer_sync after insert or update of email,email_confirmed_at,raw_user_meta_data
 on auth.users for each row execute function gstore_private.sync_customer_account();
update public.gstore_settings set customer_auth_ready=true where id=1;
notify pgrst,'reload schema';
commit;
