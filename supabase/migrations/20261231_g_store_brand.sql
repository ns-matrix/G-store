-- Change the store default only. Preserve custom seller names and issued documents.
alter table public.gstore_seller_profile alter column seller_name set default 'G store';
update public.gstore_seller_profile set seller_name='G store',updated_at=now()
where id=1 and seller_name in ('SNEHFETTI','Giftoori');
