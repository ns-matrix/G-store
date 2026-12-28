-- A website request is converted through the same reservation function as an offline sale.
alter table public.gstore_sales drop constraint gstore_sales_payment_method_check,
 add constraint gstore_sales_payment_method_check check(payment_method in ('manual','cod','upi_manual','razorpay'));
