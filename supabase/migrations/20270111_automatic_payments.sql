-- A verified merchant notification or server-verified capture is required.
-- No API key, inbox contents or customer email stored in the job scheduler.
create extension if not exists pg_net;
create table gstore_private.payment_worker (
 id int primary key check(id=1), actor uuid not null default gen_random_uuid(),
 mailbox text, payee text, key_hash bytea, enabled boolean not null default false,
 installed_at timestamptz not null default now(), checked_at timestamptz, probed_at timestamptz,
 state text not null default 'configuration_required', ticket bytea, expires timestamptz, started boolean default false
);
insert into gstore_private.payment_worker(id) values(1);
create table gstore_private.payment_proofs(
 sale_id uuid primary key references public.gstore_sales(id), provider text not null,
 reference text not null unique, receipt text not null unique, amount bigint not null check(amount>0),
 credited_at timestamptz not null, verified_at timestamptz not null default now()
);
alter table gstore_private.payment_worker enable row level security;
alter table gstore_private.payment_proofs enable row level security;
revoke all on gstore_private.payment_worker,gstore_private.payment_proofs from public,anon,authenticated;
-- The document trigger runs without an interactive seller only on a verified transition.
CREATE OR REPLACE FUNCTION gstore_private.seller_issue_bill(p_sale uuid, p_kind text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.gstore_sales%rowtype; seller public.gstore_seller_profile%rowtype; uid uuid:=auth.uid(); bid uuid;
begin
 if uid is null and pg_trigger_depth()>0 and exists(select 1 from gstore_private.payment_proofs where sale_id=p_sale) then
  select actor into uid from gstore_private.payment_worker where id=1;
 elsif uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if p_kind not in ('order_summary','receipt','shipping_receipt') then raise exception 'Unknown document type'; end if;
 select * into s from public.gstore_sales where id=p_sale for update;
 if not found then raise exception 'Order not found'; end if;
 select id into bid from public.gstore_bills where sale_id=p_sale and kind=p_kind;
 if found then return bid; end if;
 if s.status='awaiting_payment' then raise exception 'Verify the payment before issuing documents';end if;
 if p_kind='shipping_receipt' and (s.shipping_paid=0 or s.shipping_refunded) then raise exception 'Verify shipping payment first';end if;
 if s.status='cancelled' then raise exception 'Cannot issue a new bill for a cancelled order'; end if;
 if p_kind='receipt' and s.payment<>'paid' then raise exception 'Record verified payment before issuing a receipt'; end if;
 select * into seller from public.gstore_seller_profile where id=1;
 if not found or length(trim(seller.address))<5 or length(trim(seller.contact))<3 then raise exception 'Complete seller billing profile in Settings first'; end if;
 insert into public.gstore_bills(sale_id,kind,snapshot,created_by)
 values(s.id,p_kind,jsonb_build_object('seller',jsonb_build_object('name',seller.seller_name,'address',seller.address,'contact',seller.contact),'customer',s.customer_snapshot,'items',s.items||coalesce(s.customer_snapshot->'packaging','[]'::jsonb),'order_no',s.order_no,'subtotal',s.subtotal,'discount',s.discount,'shipping',s.shipping,'total',s.total,'shipping_paid',s.shipping_paid,'shipping_utr',s.shipping_utr,'payment',s.payment,'payment_reference',s.payment_reference,'order_created_at',s.created_at),uid)
 returning id into bid;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'bill_issued',p_kind,uid);
 return bid;
end $function$
;

create function gstore_private.claim_automatic_mail() returns jsonb language plpgsql security definer set search_path='' as $function$
declare job gstore_private.order_mail%rowtype; result jsonb;
begin
 select m.* into job from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id
 where m.created_at >= (select installed_at from gstore_private.payment_worker where id=1)
 and m.attempts<10 and (m.event<>'payment_due' or s.hold_until>now()) and m.sent_at is null and m.retry_at<=now() and s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded'
 and not exists(select 1 from gstore_private.order_mail earlier where earlier.sale_id=m.sale_id and earlier.sent_at is null and earlier.created_at<m.created_at)
 order by m.created_at limit 1 for update of m skip locked;
 if not found then return null; end if;
 update gstore_private.order_mail set lease=gen_random_uuid(),attempts=attempts+1,retry_at=now()+interval '5 minutes' where id=job.id returning * into job;
 select jsonb_build_object('id',job.id,'lease',job.lease,'event',job.event,'request_id',r.id,'email',r.email,'order_no',s.order_no,
 'total',s.total,'shipping',s.shipping,'method',s.payment_method,'tracking',s.shipping_reference,'status',s.status,
 'bills',case when job.event='payment_due' then jsonb_build_array(gstore_private.payment_document(s.id)) else coalesce((select jsonb_agg(jsonb_build_object('kind',b.kind,'bill_no',b.bill_no,'issued_at',b.issued_at,'snapshot',b.snapshot)) from public.gstore_bills b
 where b.sale_id=s.id and ((job.event='confirmed' and (b.kind='order_summary' or b.kind=case when s.payment_method='cod' then 'shipping_receipt' else 'receipt' end)) or (job.event='collected' and b.kind='receipt'))),'[]'::jsonb) end)
 into result from public.gstore_sales s join public.gstore_order_requests r on s.website_request_id=r.id where s.id=job.sale_id;
 return result;
end $function$
;
revoke all on function gstore_private.claim_automatic_mail() from public,anon,authenticated;

create function gstore_private.settle_order(p_sale uuid,p_provider text,p_reference text,p_amount bigint,p_at timestamptz,p_receipt text)
returns boolean language plpgsql security definer set search_path='' as $$
declare s public.gstore_sales%rowtype; w gstore_private.payment_worker%rowtype; cod boolean; u public.gstore_upi_payment_submissions%rowtype;
begin
 select * into strict w from gstore_private.payment_worker where id=1;
 select * into s from public.gstore_sales where id=p_sale for update;
 if not found or not s.auto_checkout or s.website_request_id is null or s.created_at<w.installed_at or s.payment<>'unpaid'
    or s.status<>'awaiting_payment' or s.shipping_refunded or s.shipping_paid<>0 or not w.enabled or p_at is null or p_at<s.created_at or p_at>now()+interval '1 minute' then return false;end if;
 cod:=s.payment_method='cod';
 if p_amount is distinct from (case when cod then s.shipping else s.total end)::bigint*100 or p_amount<100 then return false;end if;
 if p_provider='famapp' then
  if p_reference !~ '^[0-9]{12}$' or p_receipt !~ '^[a-f0-9]{64}$' or s.gateway_order is not null or s.gateway_payment is not null
   or not exists(select 1 from public.gstore_seller_profile where id=1 and upi_id=w.payee and upi_id like '%@fam')
   or exists(select 1 from public.gstore_sales where payment_reference=p_reference or shipping_utr=p_reference)
   or (select count(*) from public.gstore_upi_payment_submissions where reference=p_reference)<>1 then return false;end if;
  select * into u from public.gstore_upi_payment_submissions where sale_id=s.id and reference=p_reference and status='pending' for update;
  if not found or u.amount*100<>p_amount or u.created_at<now()-interval '24 hours' or p_at>u.created_at+interval '5 minutes'
    or not exists(select 1 from public.gstore_order_requests r where r.id=s.website_request_id and r.customer_id=u.customer_id) then return false;end if;
 elsif p_provider='razorpay' then
  if s.gateway_payment is distinct from p_reference or s.gateway_order is null or p_reference !~ '^pay_[A-Za-z0-9]+$' then return false;end if;
 else return false;end if;
 if not exists(select 1 from public.gstore_seller_profile where id=1 and length(trim(address))>=5 and length(trim(contact))>=3) then return false;end if;
 insert into gstore_private.payment_proofs(sale_id,provider,reference,receipt,amount,credited_at)
 values(s.id,p_provider,p_reference,p_receipt,p_amount,p_at) on conflict do nothing;
 if not found then return false;end if;
 if p_provider='famapp' then
  update public.gstore_upi_payment_submissions set status='verified',reviewed_at=now(),review_note='Automatically matched to the incoming FamApp credit' where id=u.id;
 end if;
 if cod then
  update public.gstore_sales set status='confirmed',shipping_paid=shipping,shipping_utr=p_reference,hold_until=null,updated_at=now() where id=s.id;
 else
  update public.gstore_sales set status='confirmed',payment='paid',payment_reference=p_reference,hold_until=null,updated_at=now() where id=s.id;
 end if;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,case when cod then 'verify_shipping' else 'paid' end,'Automatic verification · '||p_provider||' · '||p_reference,w.actor);
 return true;
end $$;
revoke all on function gstore_private.settle_order(uuid,text,text,bigint,timestamptz,text) from public,anon,authenticated;
create or replace function public.gstore_rzp(p_action text,p_actor uuid default null,p_sale uuid default null,p_order text default null,p_payment text default null,p_amount bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.gstore_sales%rowtype; due bigint; enabled boolean;
begin
 if p_action in ('enable','disable') then
  if not exists(select 1 from auth.users u join gstore_private.admins a on a.email=lower(u.email) where u.id=p_actor and u.email_confirmed_at is not null) then raise exception 'Seller required';end if;
  update public.gstore_settings set razorpay_enabled=(p_action='enable') where id=1;
  return jsonb_build_object('enabled',p_action='enable');
 end if;
 if p_action='capture' then
  select * into s from public.gstore_sales where gateway_order=p_order and auto_checkout for update;
 else
  select x.* into s from public.gstore_sales x join public.gstore_order_requests r on x.website_request_id=r.id where x.id=p_sale and r.customer_id=p_actor and x.auto_checkout for update of x;
 end if;
 if not found then raise exception 'Order unavailable';end if;
 due:=case when s.payment_method='cod' then s.shipping else s.total end*100;
 if due<100 then raise exception 'Invalid amount';end if;
 if p_action='capture' then
  if p_payment is null or p_payment !~ '^pay_[A-Za-z0-9]+$' or p_order is null or s.gateway_order is distinct from p_order or p_amount is distinct from due then raise exception 'Payment mismatch';end if;
  if s.gateway_payment is not null and s.gateway_payment<>p_payment then raise exception 'Conflicting credit'; end if;
  if s.gateway_payment is null then
   update public.gstore_sales set gateway_payment=p_payment,gateway_received_at=now(),hold_until=null,updated_at=now() where id=s.id;
   insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(s.id,'gateway_capture',p_payment||case when s.status='cancelled' then ' · late payment requires reconciliation' else ' · gateway verified' end,s.created_by);
   if s.status='awaiting_payment' and s.hold_until>now() then
    perform gstore_private.settle_order(s.id,'razorpay',p_payment,p_amount,now(),p_payment);
   end if;
  end if;
  return jsonb_build_object('received',true,'confirmed',exists(select 1 from public.gstore_sales where id=s.id and status='confirmed'));
 end if;
 if s.status<>'awaiting_payment' or s.payment<>'unpaid' or s.gateway_payment is not null or s.hold_until is null or s.hold_until<=now() or exists(select 1 from public.gstore_upi_payment_submissions where sale_id=s.id and status in ('pending','verified')) then raise exception 'No payment due';end if;
 select razorpay_enabled into enabled from public.gstore_settings where id=1 for share;
 if p_action='bind' and s.gateway_order is null then
  if not enabled or p_order is null or p_order !~ '^order_[A-Za-z0-9]+$' or p_amount is distinct from due then raise exception 'Order changed';end if;
  update public.gstore_sales set gateway_order=p_order,updated_at=now() where id=s.id returning * into s;
 elsif p_action not in ('bind','read') then raise exception 'Unknown action';end if;
 return jsonb_build_object('order',s.gateway_order,'amount',due,'enabled',enabled);
end $$;


-- The database issues a one-use ticket. Vercel must independently authenticate with a server-only key.
create function public.gstore_payment_worker(p_key text,p_ticket text,p_action text,p_data jsonb)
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
  return jsonb_build_object('refs',js,'mailbox',w.mailbox,'probe',probe);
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
 elsif p_action='finish' and p_data->>'state' in ('ready','configuration_required','verification_unavailable','mail_unavailable','connection_failed') then
  update gstore_private.payment_worker set state=p_data->>'state',checked_at=now(),ticket=null,expires=null,
    probed_at=case when p_data->>'state'='ready' and (probed_at is null or probed_at<now()-interval '30 minutes' or state<>'ready') then now() else probed_at end where id=1;
  return 'true'::jsonb;
 else raise exception 'Unknown worker action';end if;
end $$;
revoke all on function public.gstore_payment_worker(text,text,text,jsonb) from public,authenticated,anon;
grant execute on function public.gstore_payment_worker(text,text,text,jsonb) to anon;

create function public.gstore_automation(p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not gstore_private.is_admin() then raise exception 'Seller required' using errcode='42501';end if;
 if p_action in ('pause','resume') then
  update gstore_private.payment_worker set enabled=p_action='resume' where id=1;
 elsif p_action='test' then
  update gstore_private.payment_worker set probed_at=null,checked_at=null where id=1;
 elsif p_action<>'status' then raise exception 'Unknown setting';end if;
 return (select jsonb_build_object('enabled',enabled,'state',state,'checked',checked_at,'probe',probed_at,
  'payee_ok',exists(select 1 from public.gstore_seller_profile where id=1 and upi_id=w.payee),
  'verified',(select count(*) from gstore_private.payment_proofs)) from gstore_private.payment_worker w where id=1);
end $$;
revoke all on function public.gstore_automation(text) from public,anon;
grant execute on function public.gstore_automation(text) to authenticated;

create function gstore_private.request_payment_sync() returns void language plpgsql security definer set search_path='' as $$
declare w gstore_private.payment_worker%rowtype; nonce text;
begin
 select * into w from gstore_private.payment_worker where id=1 for update skip locked;
 if not found or w.key_hash is null or w.expires>clock_timestamp() then return;end if;
 if w.checked_at is not null and w.state<>'ready' and w.checked_at>now()-interval '5 minutes' then return;end if;
 if w.probed_at>now()-interval '30 minutes' and w.state='ready' and
  not exists(select 1 from public.gstore_upi_payment_submissions u join public.gstore_sales s on s.id=u.sale_id where w.enabled and s.auto_checkout and s.created_at>=w.installed_at and u.status='pending' and u.created_at>now()-interval '24 hours' and u.reference ~ '^[0-9]{12}$')
  and not exists(select 1 from gstore_private.order_mail m join public.gstore_sales s on s.id=m.sale_id where m.created_at>=w.installed_at and m.sent_at is null and m.retry_at<=now() and m.attempts<10 and s.status<>'cancelled' and not s.shipping_refunded and s.payment<>'refunded')
 then return;end if;
 nonce:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 update gstore_private.payment_worker set ticket=sha256(convert_to(nonce,'UTF8')),expires=clock_timestamp()+interval '58 seconds',started=false where id=1;
 perform net.http_post(url:='https://g-store-bice.vercel.app/api/payment-sync',body:=jsonb_build_object('ticket',nonce),timeout_milliseconds:=55000);
end $$;
revoke all on function gstore_private.request_payment_sync() from public,anon,authenticated;
select cron.schedule('gstore-payment-sync','* * * * *','select gstore_private.request_payment_sync()');
notify pgrst,'reload schema';
