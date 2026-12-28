-- Limit the update to the previous default. Issued bill snapshots are immutable.
alter table public.gstore_seller_profile alter column seller_name set default 'SNEHFETTI';
update public.gstore_seller_profile set seller_name='SNEHFETTI',updated_at=now()
where id=1 and seller_name='Giftoori';
