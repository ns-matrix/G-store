create table gstore_private.mail_rules(
 id uuid primary key default gen_random_uuid(), stage text not null check(stage in ('confirmed','shipped','delivered')),
 audience text not null check(audience in ('all','cod','prepaid','subscribers')),
 delay_hours int not null check(delay_hours between 0 and 720),
 kind text not null check(kind in ('thanks','tracking','review','paid')),
 active boolean not null default false, created_at timestamptz default now(),
 check(kind<>'review' or (stage='delivered' and audience='subscribers')));
create table gstore_private.mail_activity(
 id uuid primary key, sale uuid not null, kind text not null, recipient text not null, subject text, body text,
 state text not null, created_at timestamptz default now(), due timestamptz default now(), sent_at timestamptz,
 rule_id uuid references gstore_private.mail_rules(id), unique(sale,kind,rule_id));
revoke all on gstore_private.mail_rules,gstore_private.mail_activity from public,anon,authenticated;
create unique index mail_activity_once on gstore_private.mail_activity(sale,kind) where rule_id is not null and state<>'cancelled';
create function gstore_private.queue_flow() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.status=new.status then return new; end if;
 if new.customer_snapshot->>'email' is null then return new; end if;
 insert into gstore_private.mail_activity(id,sale,kind,recipient,state,due,rule_id)
 select gen_random_uuid(),new.id,r.kind,new.customer_snapshot->>'email','scheduled',now()+make_interval(hours=>r.delay_hours),r.id
 from gstore_private.mail_rules r where r.active and r.stage=new.status
 and (r.audience='all' or r.audience='cod' and new.payment_method='cod' or r.audience='prepaid' and new.payment_method<>'cod'
 or r.audience='subscribers' and exists(select 1 from public.gstore_customer_accounts a where lower(a.email)=lower(new.customer_snapshot->>'email') and marketing_opt_in and verified_at is not null))
 order by r.created_at on conflict do nothing;
 return new;
end $$;
create trigger gstore_queue_flow after insert or update of status on public.gstore_sales for each row execute function gstore_private.queue_flow();
create function public.gstore_studio(p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare x uuid; v jsonb;
begin
 if public.gstore_is_admin() is not true then raise exception 'Seller required';end if;
 x:=(p_data->>'id')::uuid;
 case p_action
 when 'rules' then return coalesce((select jsonb_agg(r order by created_at desc) from gstore_private.mail_rules r),'[]');
 when 'add' then
 insert into gstore_private.mail_rules(stage,audience,delay_hours,kind) values(p_data->>'stage',p_data->>'audience',(p_data->>'delay')::int,p_data->>'kind') returning id into x;
 when 'toggle' then
 update gstore_private.mail_rules set active=(p_data->>'active')::boolean where id=x;
 if not found then raise exception 'Rule not found';end if;
 update gstore_private.mail_activity set state='cancelled' where rule_id=x and state='scheduled' and not (p_data->>'active')::boolean;
 when 'reserve' then
 insert into gstore_private.mail_activity(id,sale,kind,recipient,subject,body,state)
 values(x,(p_data->>'sale')::uuid,p_data->>'kind',p_data->>'recipient',p_data->>'subject',p_data->>'body','sending');
 when 'finish' then
 update gstore_private.mail_activity set state=case when p_data->>'result'='accepted' then 'accepted' else 'unconfirmed' end,sent_at=case when p_data->>'result'='accepted' then now() end where id=x and rule_id is null and state='sending';
 when 'body' then return (select to_jsonb(m) from gstore_private.mail_activity m where id=x);
 when 'history' then
 select coalesce(jsonb_agg(z),'[]') into v from (
 select m.id,m.created_at,m.sent_at,m.kind,m.recipient,m.subject,m.state,s.order_no,m.body is not null as preview,m.due
 from gstore_private.mail_activity m left join public.gstore_sales s on s.id=m.sale
 union all select m.id,m.created_at,m.sent_at,m.event,null,null,case when m.sent_at is not null then 'sent' when attempts>0 then 'pending verification' else 'queued' end,s.order_no,false,null
 from gstore_private.order_mail m left join public.gstore_sales s on s.id=m.sale_id
 union all select o.id,r.created_at,null,'campaign',o.email,r.content->>'subject',o.state,null,false,r.scheduled from gstore_private.news_outbox o join gstore_private.news_runs r on r.id=o.run
 order by created_at desc,id limit 50 offset greatest(0,coalesce((p_data->>'offset')::int,0))) z;
 return v;
 else raise exception 'Invalid action';end case;
 return to_jsonb(x);
end $$;
revoke all on function public.gstore_studio(text,jsonb) from public,anon;
grant execute on function public.gstore_studio(text,jsonb) to authenticated;
create function public.gstore_flow_worker(p_key text,p_ticket text,p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare j gstore_private.mail_activity%rowtype; s public.gstore_sales%rowtype; r gstore_private.mail_rules%rowtype;
begin
 if auth.uid() is not null or not exists(select 1 from gstore_private.payment_worker where id=1 and started and key_hash=sha256(convert_to(p_key,'UTF8')) and ticket=sha256(convert_to(p_ticket,'UTF8')) and expires>clock_timestamp()) then raise exception 'Unavailable';end if;
 if p_action='claim' then
 select * into j from gstore_private.mail_activity where state='scheduled' and due<=now() order by due limit 1 for update skip locked;
 if not found then return null;end if;
 select * into s from public.gstore_sales where id=j.sale;
 select * into r from gstore_private.mail_rules where id=j.rule_id;
 if not r.active or s.id is null or s.returned_at is not null or s.status='cancelled' or s.payment='refunded' or s.shipping_refunded or s.customer_snapshot->>'email' is distinct from j.recipient
 or (j.kind='paid' and s.payment<>'paid') or (j.kind='tracking' and s.parcel_code is null)
 or (r.audience='subscribers' and not exists(select 1 from public.gstore_customer_accounts where lower(email)=lower(j.recipient) and marketing_opt_in and verified_at is not null)) then
 update gstore_private.mail_activity set state='cancelled' where id=j.id;return null;end if;
 update gstore_private.mail_activity set state='sending' where id=j.id;
 return jsonb_build_object('id',j.id,'kind',j.kind,'order',jsonb_build_object('customer_snapshot',jsonb_build_object('email',j.recipient,'name',s.customer_snapshot->>'name'),'order_no',s.order_no,'status',s.status,'delivery_stage',s.delivery_stage,'parcel_message',s.parcel_message,'parcel_code',s.parcel_code,'total',s.total,'payment',s.payment));
 elsif p_action='finish' then
 update gstore_private.mail_activity set state=case when p_data->>'ok'='true' then 'accepted' else 'unconfirmed' end,sent_at=case when p_data->>'ok'='true' then now() end,subject=p_data->>'subject',body=p_data->>'body' where id=(p_data->>'id')::uuid and rule_id is not null and state='sending';
 end if;return null;
end $$;
revoke all on function public.gstore_flow_worker(text,text,text,jsonb) from public;
grant execute on function public.gstore_flow_worker(text,text,text,jsonb) to anon;
do $$
declare src text;
begin
 select pg_get_functiondef(oid) into strict src from pg_proc where proname='gstore_campaign' and pronamespace='public'::regnamespace;
 execute replace(src,'''launch'',''offer'',''news''','''launch'',''offer'',''news'',''trending''');
end $$;
