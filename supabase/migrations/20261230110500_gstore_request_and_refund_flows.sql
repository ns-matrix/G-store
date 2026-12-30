alter table gstore_private.mail_rules drop constraint mail_rules_stage_check, drop constraint mail_rules_kind_check,
add check(stage in ('request','confirmed','shipped','delivered','cancelled','refunded')),
add check(kind in ('request','thanks','tracking','paid','review','cancel','refund')),
add check((stage='request')=(kind='request') and (stage='cancelled')=(kind='cancel') and (stage='refunded')=(kind='refund'));
create or replace function gstore_private.queue_flow() returns trigger language plpgsql security definer set search_path='' as $$
declare dest text; event_type text; refund boolean:=false;
begin
 if tg_table_name='gstore_order_requests' then
 dest:=new.email;event_type:='request';
 else
 dest:=new.customer_snapshot->>'email';event_type:=new.status;
 if tg_op='UPDATE' then
 refund:=new.payment='refunded' and old.payment is distinct from new.payment;
 if old.status=new.status then event_type:=null;end if;
 end if;
 end if;
 if dest is null then return new;end if;
 insert into gstore_private.mail_activity(id,sale,kind,recipient,state,due,rule_id)
 select gen_random_uuid(),new.id,r.kind,dest,'scheduled',now()+make_interval(hours=>r.delay_hours),r.id
 from gstore_private.mail_rules r where r.active and (r.stage=event_type or refund and r.stage='refunded')
 and (r.audience='all' or r.audience='cod' and new.payment_method='cod' or r.audience='prepaid' and new.payment_method<>'cod'
 or r.audience='subscribers' and exists(select 1 from public.gstore_customer_accounts a where lower(a.email)=lower(dest) and marketing_opt_in and verified_at is not null))
 order by r.created_at on conflict do nothing;
 return new;
end $$;
drop trigger gstore_queue_flow on public.gstore_sales;
create trigger gstore_queue_flow after insert or update of status,payment on public.gstore_sales for each row execute function gstore_private.queue_flow();
create trigger gstore_request_flow after insert on public.gstore_order_requests for each row execute function gstore_private.queue_flow();
create or replace function public.gstore_flow_worker(p_key text,p_ticket text,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare j gstore_private.mail_activity%rowtype; s public.gstore_sales%rowtype; r gstore_private.mail_rules%rowtype;
begin
 if auth.uid() is not null or not exists(select 1 from gstore_private.payment_worker where id=1 and started and key_hash=sha256(convert_to(p_key,'UTF8')) and ticket=sha256(convert_to(p_ticket,'UTF8')) and expires>clock_timestamp()) then raise exception 'Unavailable';end if;
 if p_action='claim' then
 select * into j from gstore_private.mail_activity where state='scheduled' and due<=now() order by due limit 1 for update skip locked;
 if not found then return null;end if;
 select * into s from public.gstore_sales where id=j.sale;
 select * into r from gstore_private.mail_rules where id=j.rule_id;
 if r.active and j.kind='request' and exists(select 1 from public.gstore_order_requests q where q.id=j.sale and q.email=j.recipient and q.status not in ('closed','cancelled') and (r.audience<>'subscribers' or exists(select 1 from public.gstore_customer_accounts a where lower(a.email)=lower(q.email) and a.marketing_opt_in and a.verified_at is not null))) then
 update gstore_private.mail_activity set state='sending' where id=j.id;
 return jsonb_build_object('id',j.id,'kind',j.kind,'order',jsonb_build_object('customer_snapshot',jsonb_build_object('email',j.recipient)));
 end if;
 if not r.active or s.id is null or (j.kind not in ('refund','cancel') and (s.returned_at is not null or s.status='cancelled' or s.payment='refunded' or s.shipping_refunded))
 or (j.kind='refund' and s.payment<>'refunded') or (j.kind='cancel' and s.status<>'cancelled') or s.customer_snapshot->>'email' is distinct from j.recipient
 or (j.kind='paid' and s.payment<>'paid') or (j.kind='tracking' and s.parcel_code is null)
 or (r.audience='subscribers' and not exists(select 1 from public.gstore_customer_accounts where lower(email)=lower(j.recipient) and marketing_opt_in and verified_at is not null)) then
 update gstore_private.mail_activity set state='cancelled' where id=j.id;return null;end if;
 update gstore_private.mail_activity set state='sending' where id=j.id;
 return jsonb_build_object('id',j.id,'kind',j.kind,'order',jsonb_build_object('customer_snapshot',jsonb_build_object('email',j.recipient,'name',s.customer_snapshot->>'name'),'order_no',s.order_no,'status',s.status,'delivery_stage',s.delivery_stage,'parcel_message',s.parcel_message,'parcel_code',s.parcel_code,'total',s.total,'payment',s.payment));
 elsif p_action='finish' then
 update gstore_private.mail_activity set state=case when p_data->>'ok'='true' then 'accepted' else 'unconfirmed' end,sent_at=case when p_data->>'ok'='true' then now() end,subject=p_data->>'subject',body=p_data->>'body' where id=(p_data->>'id')::uuid and rule_id is not null and state='sending';
 end if;return null;
end $$;
