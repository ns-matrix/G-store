-- Correct the default trading name without changing custom profiles or past bills.
alter table public.gstore_seller_profile alter column seller_name set default 'G-store';
update public.gstore_seller_profile set seller_name='G-store',updated_at=now()
where id=1 and seller_name='G store';
