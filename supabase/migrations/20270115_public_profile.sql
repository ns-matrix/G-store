-- Public information only. Existing settings RLS limits updates to administrators.
alter table public.gstore_settings
 add column public_name text not null default 'G-store' check(length(trim(public_name)) between 2 and 80),
 add column public_email text not null default 'ns077751@gmail.com' check(length(public_email)<=150 and public_email ~ '^[A-Za-z0-9._+-]+@[a-zA-Z0-9.-]+[.][A-Za-z]{2,}$'),
 add column public_hours text not null default '24/7' check(length(trim(public_hours)) between 2 and 100),
 add column public_address text not null default 'Powai, Ghatkopar, Mumbai 400072, Maharashtra, India' check(length(trim(public_address)) between 5 and 240),
 add column public_domain text not null default 'g-store.co.in' check(length(public_domain)<=150 and public_domain ~ '^[a-z0-9-]+([.][a-z0-9-]+)+$'),
 add column return_days integer not null default 7 check(return_days between 1 and 365),
 add column return_terms text not null default 'Contact support with your order number and the reason for the return. We will share the next steps before you send the item back.' check(length(trim(return_terms)) between 10 and 900);
grant update(public_name, public_email, public_hours, public_address, public_domain, return_days, return_terms) on public.gstore_settings to authenticated;
update public.gstore_settings set delivery_terms='Delivery is available for eligible PIN codes in Mumbai Suburban district. Review the delivery fee and estimate before payment.' where id=1 and delivery_terms='Powai  poliace station , ghatkopar , andheri';
