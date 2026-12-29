alter table public.gstore_delivery_zones add column public_contact text not null default '' check(length(public_contact)<=160);
CREATE OR REPLACE FUNCTION gstore_private.delivery_check(p_pin text, p_fresh boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare z public.gstore_delivery_zones%rowtype;
begin
 if p_pin is null or p_pin !~ '^[1-9][0-9]{5}$' then return jsonb_build_object('eligible',false); end if;
 select * into z from public.gstore_delivery_zones where enabled and p_pin::integer between pin_start and pin_end and (not coalesce(p_fresh,false) or fresh)
 order by pin_end-pin_start, max_days, id limit 1;
 if not found then return jsonb_build_object('eligible',false); end if;
 return jsonb_build_object('eligible',true,'contact',nullif(trim(z.public_contact),''),'min_days',z.min_days,'max_days',z.max_days) ||
 (select case when z.auto_approve and auto_approval and delivery_fee is not null and upi_ready and requests_open
 then jsonb_build_object('automatic',true,'fee',coalesce(z.fee_override,delivery_fee)) else jsonb_build_object('automatic',false) end
 from public.gstore_settings where id=1);
end $function$
;
notify pgrst,'reload schema';
