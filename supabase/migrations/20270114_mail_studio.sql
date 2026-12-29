-- Private recipient lists and per-recipient delivery. Order mail never uses marketing consent.
create table gstore_private.news_contacts(
 email text primary key, consent_at timestamptz, added_by uuid, blocked boolean not null default false
);
create table gstore_private.news_runs(
 id uuid primary key, creator uuid not null, created_at timestamptz not null default now(),
 scheduled timestamptz not null default now(), content jsonb not null, cancelled boolean not null default false
);
create table gstore_private.news_outbox(
 id uuid primary key default gen_random_uuid(), run uuid references gstore_private.news_runs(id) not null,
 email text not null, token uuid not null unique default gen_random_uuid(), unique(run,email),
 state text not null default 'queued' check(state in ('queued','sending','sent','failed','skipped')),
 touched timestamptz not null default now(), lease uuid
);
create index news_queue on gstore_private.news_outbox(state,touched);
alter table gstore_private.news_contacts enable row level security;
alter table gstore_private.news_runs enable row level security;
alter table gstore_private.news_outbox enable row level security;
revoke all on gstore_private.news_contacts,gstore_private.news_runs,gstore_private.news_outbox from public,anon,authenticated;

create function gstore_private.news_preference() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.verified_at is not null and new.marketing_opt_in is distinct from old.marketing_opt_in then
  insert into gstore_private.news_contacts(email,blocked) values(lower(trim(new.email)),not new.marketing_opt_in)
   on conflict(email) do update set blocked=excluded.blocked;
 end if;
 return new;
end $$;
revoke all on function gstore_private.news_preference() from public,anon,authenticated;
create trigger gstore_news_change after update of marketing_opt_in on public.gstore_customer_accounts
 for each row execute function gstore_private.news_preference();

create function gstore_private.news_audience(src text) returns table(address text)
 language sql stable security definer set search_path='' as $$
 with accounts as (select lower(trim(email)) as addr, bool_and(marketing_opt_in and verified_at is not null) as opted
 from public.gstore_customer_accounts group by 1)
 select coalesce(a.addr,c.email) from accounts a full join gstore_private.news_contacts c on c.email=a.addr
 where not coalesce(c.blocked,false) and (a.addr is null or a.opted)
 and ((src in ('all','subscribers') and a.opted) or (src in ('all','imported') and c.consent_at is not null))
$$;
revoke all on function gstore_private.news_audience(text) from public,anon,authenticated;

create function public.gstore_news_stop(p_token uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare addr text;
begin
 select email into addr from gstore_private.news_outbox where token=p_token;
 if not found then return false;end if;
 update public.gstore_customer_accounts set marketing_opt_in=false where lower(trim(email))=addr and marketing_opt_in;
 insert into gstore_private.news_contacts(email,blocked) values(addr,true) on conflict(email) do update set blocked=true;
 update gstore_private.news_outbox set state='skipped' where email=addr and state='queued';
 return true;
end $$;
revoke all on function public.gstore_news_stop(uuid) from public;
grant execute on function public.gstore_news_stop(uuid) to anon,authenticated;

create function public.gstore_campaign(p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare src text:=p_data->>'audience'; n integer; rid uuid; product jsonb; content jsonb; title text:=trim(p_data->>'subject'); body text:=trim(p_data->>'body'); kind text:=p_data->>'template';
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 if p_action='import' then
  if p_data->>'permission' is distinct from 'true' or jsonb_typeof(p_data->'emails') is distinct from 'array' or jsonb_array_length(p_data->'emails') not between 1 and 1000 then raise exception 'Confirm permission and provide 1–1000 email addresses.';end if;
  if exists(select 1 from jsonb_array_elements_text(p_data->'emails') a where a is null or length(a)>254 or a!~* '^[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,63}$') then raise exception 'Check the email list.';end if;
  insert into gstore_private.news_contacts(email,consent_at,added_by)
    select distinct lower(a),now(),auth.uid() from jsonb_array_elements_text(p_data->'emails') a
    where not exists(select 1 from public.gstore_customer_accounts where lower(email)=lower(a) and (not marketing_opt_in or verified_at is null))
    on conflict(email) do nothing;
  get diagnostics n=row_count;
  return jsonb_build_object('added',n);
 elsif p_action='retry' then
  update gstore_private.news_outbox m set state='queued',touched=now() from gstore_private.news_runs r
   where m.run=r.id and not r.cancelled and r.id=(p_data->>'id')::uuid and m.state='failed';
  return 'true'::jsonb;
 elsif p_action='cancel' then
  update gstore_private.news_runs set cancelled=true where id=(p_data->>'id')::uuid;
  update gstore_private.news_outbox set state='skipped' where run=(p_data->>'id')::uuid and state='queued';
  return 'true'::jsonb;
 elsif p_action='queue' then
  rid:=(p_data->>'id')::uuid;
  if coalesce(src,'') not in ('all','subscribers','imported') or coalesce(kind,'') not in ('launch','offer','news')
    or length(coalesce(title,'')) not between 2 and 110 or title ~ '[[:cntrl:]]' or length(coalesce(body,'')) not between 5 and 1500
    or p_data->>'confirmed' is distinct from 'true' then raise exception 'Check the subject, message and audience.';end if;
  if kind='launch' or coalesce(p_data->>'sku','')<>'' then
   select jsonb_build_object('name',name,'slug',slug,'price',price,'image',images[1]) into product from public.gstore_products
    where sku=p_data->>'sku' and status='published' and verified;
   if product is null then raise exception 'Choose a published product.';end if;
  end if;
  content:=jsonb_build_object('audience',src,'subject',title,'body',body,'template',kind,'product',product);
  insert into gstore_private.news_runs(id,creator,content,scheduled) values(rid,auth.uid(),content,coalesce(nullif(p_data->>'scheduled','')::timestamptz,now())) on conflict do nothing;
  if not found then return jsonb_build_object('queued',(select count(*) from gstore_private.news_outbox where run=rid));end if;
  insert into gstore_private.news_outbox(run,email) select rid,address from gstore_private.news_audience(src);
  get diagnostics n=row_count;
  if n=0 or n is distinct from (p_data->>'expected')::integer then raise exception 'Audience changed or empty. Refresh and review the count.';end if;
  return jsonb_build_object('queued',n);
 elsif p_action='status' then
  return jsonb_build_object('subscribers',(select count(*) from gstore_private.news_audience('subscribers')),
   'imported',(select count(*) from gstore_private.news_audience('imported')),'all',(select count(*) from gstore_private.news_audience('all')),
   'runs',coalesce((select jsonb_agg(to_jsonb(x) order by created_at desc) from (
    select r.id,r.scheduled,r.created_at,r.content->>'subject' as subject,r.cancelled,
     count(*) filter(where m.state='sent') sent,count(*) filter(where m.state in ('queued','sending')) pending,
     count(*) filter(where m.state='failed') failed,count(*) filter(where m.state='skipped') skipped
    from gstore_private.news_runs r join gstore_private.news_outbox m on m.run=r.id group by r.id order by r.created_at desc limit 20)x),'[]'::jsonb));
 end if;
 raise exception 'Unknown action';
end $$;
revoke all on function public.gstore_campaign(text,jsonb) from public,anon;
grant execute on function public.gstore_campaign(text,jsonb) to authenticated;

-- Older printed order numbers need the buyer's email. The random ID alone suffices.
create function public.gstore_lookup_order(p_order text,p_email text) returns jsonb language sql stable security definer set search_path='' as $$
 select public.gstore_track_parcel(s.parcel_code) from public.gstore_sales s join public.gstore_order_requests r on r.id=s.website_request_id
 where length(p_order)<=18 and upper(p_order)='GT-'||lpad(s.order_no::text,greatest(6,length(s.order_no::text)),'0')
 and lower(trim(r.email))=lower(trim(p_email)) and length(trim(p_email)) between 5 and 254
$$;
revoke all on function public.gstore_lookup_order(text,text) from public;
grant execute on function public.gstore_lookup_order(text,text) to anon,authenticated;

create or replace function public.gstore_payment_worker(p_key text,p_ticket text,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare w gstore_private.payment_worker%rowtype; sid uuid; ref text; js jsonb; probe boolean;
begin
 select * into w from gstore_private.payment_worker where id=1 and
  key_hash=sha256(convert_to(p_key,'UTF8')) and ticket=sha256(convert_to(p_ticket,'UTF8')) and expires>clock_timestamp() for update;
 if not found or auth.uid() is not null then raise exception 'Worker unavailable' using errcode='42501';end if;
 if p_action='start' and not w.started then
  probe:=w.probed_at is null or w.probed_at<now()-interval '30 minutes' or w.state<>'ready';
  update gstore_private.payment_worker set started=true where id=1;
  select coalesce(jsonb_agg(x.reference),'[]'::jsonb) into js from (
   select u.reference from public.gstore_upi_payment_submissions u join public.gstore_sales s on s.id=u.sale_id
   where w.enabled and u.status='pending' and s.created_at>=w.installed_at and s.auto_checkout and s.status='awaiting_payment'
   and u.created_at>now()-interval '24 hours' and u.reference ~ '^[0-9]{12}$' order by u.created_at desc limit 100
  )x;
  return jsonb_build_object('refs',js,'mailbox',w.mailbox,'probe',probe,'campaigns',exists(select 1 from gstore_private.news_outbox where state in ('queued','sending')));
 elsif not w.started then raise exception 'Job not started';
 elsif p_action='credit' then
  ref:=p_data->>'utr';
  select sale_id into sid from public.gstore_upi_payment_submissions where status='pending' and reference=ref;
  if not found then return 'false'::jsonb;end if;
  return to_jsonb(gstore_private.settle_order(sid,'famapp',ref,(p_data->>'amount')::bigint,(p_data->>'at')::timestamptz,p_data->>'receipt'));
 elsif p_action='claim' then
  return gstore_private.claim_automatic_mail();
 elsif p_action='sent' then
  update gstore_private.order_mail set sent_at=now(),lease=null where id=(p_data->>'id')::uuid and lease=(p_data->>'lease')::uuid and sent_at is null;
  if not found then raise exception 'Mail lease expired';end if;
  return 'true'::jsonb;
 elsif p_action='campaign_claim' then
  update gstore_private.news_outbox set state='failed',lease=null where state='sending' and touched<now()-interval '10 minutes';
  if (select count(*) from gstore_private.news_outbox where state in ('sent','sending') and touched>now()-interval '24 hours')>=150 then return null;end if;
  update gstore_private.news_outbox m set state='skipped' where state='queued' and not exists(select 1 from gstore_private.news_audience('all') a where a.address=m.email);
  select m.id into sid from gstore_private.news_outbox m join gstore_private.news_runs r on m.run=r.id
   where m.state='queued' and r.scheduled<=now() and not r.cancelled order by r.created_at,m.id limit 1 for update of m skip locked;
  if not found then return null;end if;
  update gstore_private.news_outbox set state='sending',lease=gen_random_uuid(),touched=now() where id=sid;
  return (select r.content||jsonb_build_object('id',m.id,'lease',m.lease,'email',m.email,'token',m.token)
    from gstore_private.news_outbox m join gstore_private.news_runs r on m.run=r.id where m.id=sid);
 elsif p_action in ('campaign_sent','campaign_failed') then
  update gstore_private.news_outbox set state=case when p_action='campaign_sent' then 'sent' else 'failed' end,lease=null,touched=now()
    where id=(p_data->>'id')::uuid and lease=(p_data->>'lease')::uuid and state='sending';
  return to_jsonb(found);
 elsif p_action='finish' and p_data->>'state' in ('ready','configuration_required','verification_unavailable','mail_unavailable','connection_failed') then
  update gstore_private.payment_worker set state=p_data->>'state',checked_at=now(),ticket=null,expires=null,
    probed_at=case when p_data->>'state'='ready' and (probed_at is null or probed_at<now()-interval '30 minutes' or state<>'ready') then now() else probed_at end where id=1;
  return 'true'::jsonb;
 else raise exception 'Unknown worker action';end if;
end $$;
create or replace function gstore_private.request_payment_sync() returns void language plpgsql security definer set search_path='' as $$
declare w gstore_private.payment_worker%rowtype; nonce text;
begin
 select * into w from gstore_private.payment_worker where id=1 for update skip locked;
 if not found or w.key_hash is null or w.expires>clock_timestamp() then return;end if;
 if w.checked_at is not null and w.state<>'ready' and w.checked_at>now()-interval '5 minutes' then return;end if;
 if w.probed_at>now()-interval '30 minutes' and w.state='ready' and
  not exists(select 1 from public.gstore_upi_payment_submissions u join public.gstore_sales s on s.id=u.sale_id where w.enabled and s.auto_checkout and s.created_at>=w.installed_at and u.status='pending' and u.created_at>now()-interval '24 hours' and u.reference ~ '^[0-9]{12}$')
  and not exists(select 1 from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id where m.created_at>=w.installed_at and m.sent_at is null and m.retry_at<=now() and m.attempts<10 and s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded')
  and not exists(select 1 from gstore_private.news_outbox where (state='queued' and exists(select 1 from gstore_private.news_runs r where r.id=run and r.scheduled<=now())) or (state='sending' and touched<now()-interval '10 minutes'))
 then return;end if;
 nonce:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 update gstore_private.payment_worker set ticket=sha256(convert_to(nonce,'UTF8')),expires=clock_timestamp()+interval '58 seconds',started=false where id=1;
 perform net.http_post(url:='https://g-store-bice.vercel.app/api/payment-sync',body:=jsonb_build_object('ticket',nonce),timeout_milliseconds:=55000);
end $$;
notify pgrst,'reload schema';

alter table public.gstore_sales add column returned_at timestamptz;
create function public.gstore_seller_return(p_sale uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 update public.gstore_sales set returned_at=now(),updated_at=now() where id=p_sale and status='delivered' and returned_at is null;
 if not found then raise exception 'Refresh and choose a delivered order.';end if;
end $$;
create function public.gstore_mail_log(p_sale uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('event',event,'sent_at',sent_at,'attempts',attempts) order by created_at desc),'[]') from gstore_private.order_mail where sale_id=p_sale);
end $$;
revoke all on function public.gstore_mail_log(uuid),public.gstore_seller_return(uuid) from public,anon;
grant execute on function public.gstore_mail_log(uuid),public.gstore_seller_return(uuid) to authenticated;
create policy gstore_protect_published on public.gstore_capture_jobs as restrictive for delete to authenticated using(status<>'published');

create or replace function public.gstore_track_parcel(p_code text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('status',case when s.returned_at is not null then 'returned' when s.payment='refunded' or s.shipping_refunded then 'cancelled' else s.status end,'stage',case when s.status='shipped' then s.delivery_stage end,
  'eta_from',s.eta_from,'eta_to',s.eta_to,
  'message',case when s.payment<>'refunded' and not s.shipping_refunded and s.status in ('confirmed','packing','packed','shipped') then s.parcel_message else '' end,
  'events',coalesce((select jsonb_agg(jsonb_build_object('type',e.event_type,'at',e.created_at) order by e.created_at,e.id)
    from public.gstore_sale_events e where e.sale_id=s.id and e.event_type in ('packing','packed','shipped','in_transit','out_for_delivery','attempted','delayed','delivered','cancelled','shipment_update')),'[]'::jsonb)||case when s.returned_at is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('type','returned','at',s.returned_at)) end)
 from public.gstore_sales s where length(p_code)<=40 and s.parcel_code=upper(translate(p_code,' -','')) and s.status<>'awaiting_payment'
$$;
notify pgrst,'reload schema';
create or replace function public.gstore_dispatch_day(p_day date,p_scope text,p_sale uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare lo timestamptz:=p_day::timestamp at time zone 'Asia/Kolkata'; hi timestamptz:=(p_day+1)::timestamp at time zone 'Asia/Kolkata';
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 if p_scope='monthly' then
  lo:=date_trunc('month',p_day::timestamp) at time zone 'Asia/Kolkata';
  hi:=(date_trunc('month',p_day::timestamp)+interval '1 month') at time zone 'Asia/Kolkata';
  p_scope:='issued';
 end if;
 if p_day is null or p_scope not in ('issued','ordered','ready','single') or p_scope is null then raise exception 'Select a date and list.';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
 'id',s.id,'order_no',s.order_no,'customer_snapshot',s.customer_snapshot,'status',s.status,'payment',s.payment,
 'payment_method',s.payment_method,'shipping',s.shipping,'shipping_paid',s.shipping_paid,'shipping_refunded',s.shipping_refunded,
 'total',s.total,'tracking',s.parcel_code,'courier',s.courier,'ref',s.shipping_reference,'qty',(select sum((i->>'qty')::int) from jsonb_array_elements(s.items)i),
 'bills',coalesce((select jsonb_agg(jsonb_build_object('bill_no',b.bill_no,'kind',b.kind,'snapshot',b.snapshot,'issued_at',b.issued_at))
 from public.gstore_bills b where b.sale_id=s.id and (p_scope<>'issued' or b.issued_at<hi)),'[]'::jsonb),
 'received',coalesce((select sum(case when b.kind='shipping_receipt' then s.shipping_paid else s.total-s.shipping_paid end)
 from public.gstore_bills b where b.sale_id=s.id and b.kind in ('shipping_receipt','receipt') and b.issued_at>=lo and b.issued_at<hi),0)
 ) order by s.order_no),'[]'::jsonb) from public.gstore_sales s where
 case p_scope when 'issued' then exists(select 1 from public.gstore_bills b where b.sale_id=s.id and b.issued_at>=lo and b.issued_at<hi)
 when 'ordered' then s.created_at>=lo and s.created_at<hi
 when 'ready' then s.status in ('confirmed','packing','packed') and s.payment<>'refunded' and not s.shipping_refunded
 when 'single' then s.id=p_sale else false end);
end $$;
notify pgrst,'reload schema';
