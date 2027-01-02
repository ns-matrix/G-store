-- Seller-only recovery: verified payment evidence and sequential fulfilment.
create or replace function gstore_private.manual_order_update(p_sale uuid,p_action text,p_expected timestamptz,p_reference text,p_amount numeric,p_courier text,p_reason text)
returns void language plpgsql security definer set search_path='' as $fn$
declare s public.gstore_sales%rowtype; u public.gstore_upi_payment_submissions%rowtype; buyer uuid; uid uuid:=auth.uid(); ref text:=trim(coalesce(p_reference,'')); reason text:=trim(coalesce(p_reason,'')); carrier text:=trim(coalesce(p_courier,'')); expected_amount numeric; action_name text:=p_action;
begin
 if uid is null or not gstore_private.is_admin() then raise exception 'Store administrator required' using errcode='42501'; end if;
 if length(reason) not between 5 and 250 or length(ref)>180 then raise exception 'Provide a reason (5–250 characters) and valid reference';end if;
 select * into s from public.gstore_sales where id=p_sale for update;
 if not found then raise exception 'Order not found';end if;
 if p_expected is distinct from s.updated_at then raise exception 'Order changed. Refresh and review before saving.';end if;
 if s.status in ('cancelled','delivered') or s.returned_at is not null or s.payment='refunded' or s.shipping_refunded then raise exception 'Closed order cannot be advanced';end if;
 if p_action='payment' then
  if s.payment<>'unpaid' then raise exception 'Payment already recorded';end if;
  expected_amount:=case when s.payment_method='cod' and s.status='awaiting_payment' then s.shipping when s.payment_method='cod' then s.total-s.shipping_paid else s.total end;
  if p_amount is distinct from expected_amount or expected_amount<=0 then raise exception 'Verify the exact outstanding amount';end if;
  action_name:=case when s.payment_method='cod' and s.status='awaiting_payment' then 'verify_shipping' else 'paid' end;
  if length(ref)<3 then raise exception 'Enter the verified payment reference';end if;
  if s.gateway_payment is not null and s.status='awaiting_payment' then
   action_name:='approve_capture';
  elsif s.gateway_order is not null and s.status='awaiting_payment' then
   raise exception 'An online gateway payment is active. Reconcile it with the gateway first.';
  elsif s.website_request_id is not null and (s.payment_method='upi_manual' or action_name='verify_shipping') then
   if ref !~ '^[A-Za-z0-9-]{6,80}$' then raise exception 'Enter a valid UPI bank reference (6–80 characters)';end if;
   select * into u from public.gstore_upi_payment_submissions where sale_id=p_sale for update;
   if found and u.status='verified' then raise exception 'Payment already verified; reconcile the order first';end if;
   if u.status='pending' and (upper(u.reference)<>upper(ref) or u.amount<>expected_amount) then raise exception 'A different reference is awaiting review. Reject it with a reason first.';end if;
   if u.id is null or u.status='rejected' then
    select customer_id into buyer from public.gstore_order_requests where id=s.website_request_id;
    if buyer is null then raise exception 'Customer account not found';end if;
    insert into public.gstore_upi_payment_submissions(sale_id,customer_id,reference,amount,status)
    values(p_sale,buyer,ref,expected_amount,'pending')
    on conflict(sale_id) do update set reference=excluded.reference,amount=excluded.amount,status='pending',reviewed_at=null,reviewed_by=null,review_note='';
   end if;
  end if;
  perform gstore_private.seller_change_sale(p_sale,action_name,ref);
 elsif p_action in ('packing','packed') then
  perform gstore_private.seller_change_sale(p_sale,p_action,'');
 elsif p_action='shipped' then
  if s.website_request_id is not null then
   perform public.gstore_shipment_update(p_sale,'shipped',carrier,ref,null,'');
  else
   perform gstore_private.seller_change_sale(p_sale,'shipped',ref);
  end if;
 elsif p_action='out_for_delivery' then
  if s.website_request_id is null then raise exception 'Shipment tracking is available for website orders';end if;
  perform public.gstore_shipment_update(p_sale,'out_for_delivery',carrier,ref,null,'');
 elsif p_action='delivered' then
  -- Explicit recovery after actual handover, with evidence and reason, not a fabricated OTP.
  if s.status<>'shipped' or s.payment<>'paid' or (s.website_request_id is not null and s.auto_checkout and s.delivery_stage<>'out_for_delivery') then raise exception 'Dispatch, out-for-delivery and payment must be recorded before delivery';end if;
  if length(ref)<5 then raise exception 'Enter proof of handover (courier confirmation or receipt reference)';end if;
  delete from gstore_private.delivery_codes where sale_id=p_sale;
  update public.gstore_sales set status='delivered',updated_at=now() where id=p_sale;
  insert into public.gstore_sale_events(sale_id,event_type,detail,actor) values(p_sale,'delivered','Manual handover confirmed by seller',uid);
 else raise exception 'Unsupported manual action';end if;
 insert into public.gstore_sale_events(sale_id,event_type,detail,actor)
 values(p_sale,'manual_status_update',left(p_action||' · '||reason||case when ref<>'' then ' · Reference: '||ref else '' end,500),uid);
end
$fn$;
revoke all on function gstore_private.manual_order_update(uuid,text,timestamptz,text,numeric,text,text) from public,anon;
grant execute on function gstore_private.manual_order_update(uuid,text,timestamptz,text,numeric,text,text) to authenticated;
create or replace function public.gstore_manual_order_update(p_sale uuid,p_action text,p_expected timestamptz,p_reference text,p_amount numeric,p_courier text,p_reason text)
returns void language sql security invoker set search_path='' as $$select gstore_private.manual_order_update(p_sale,p_action,p_expected,p_reference,p_amount,p_courier,p_reason)$$;
revoke all on function public.gstore_manual_order_update(uuid,text,timestamptz,text,numeric,text,text) from public,anon;
grant execute on function public.gstore_manual_order_update(uuid,text,timestamptz,text,numeric,text,text) to authenticated;
