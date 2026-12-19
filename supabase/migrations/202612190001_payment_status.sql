-- Riwayat lama tidak memiliki status pembayaran yang tercatat.
alter table public.orders add column if not exists payment_status text not null default 'LEGACY';
alter table public.orders alter column payment_status set default 'UNPAID';
alter table public.orders add constraint orders_payment_status_values
  check (payment_status in ('LEGACY', 'UNPAID', 'WAITING_VERIFICATION', 'PAID'));
