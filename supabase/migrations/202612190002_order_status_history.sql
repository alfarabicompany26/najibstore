-- Tambahkan tahap siap dikirim dan riwayat perubahan tanpa menghapus pesanan.
begin;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in (
  'menunggu_konfirmasi', 'diproses', 'siap_dikirim', 'dikirim', 'selesai', 'dibatalkan'
));

alter table public.orders add column if not exists status_history jsonb not null default '[]'::jsonb;

-- Nilai lama tetap dipertahankan untuk pesanan yang sudah tersimpan.
alter table public.orders drop constraint if exists orders_payment_status_values;
alter table public.orders add constraint orders_payment_status_values check (
  payment_status in ('LEGACY', 'UNPAID', 'WAITING_VERIFICATION', 'PAID', 'FAILED', 'EXPIRED')
);

create or replace function public.record_order_status_history()
returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    new.status_history := old.status_history || jsonb_build_array(jsonb_build_object(
      'type', 'order', 'from', old.status, 'to', new.status, 'at', now()
    ));
  end if;
  if new.payment_status is distinct from old.payment_status then
    new.status_history := new.status_history || jsonb_build_array(jsonb_build_object(
      'type', 'payment', 'from', old.payment_status, 'to', new.payment_status, 'at', now()
    ));
  end if;
  return new;
end;
$$;

drop trigger if exists order_status_history on public.orders;
create trigger order_status_history before update of status, payment_status on public.orders
for each row execute function public.record_order_status_history();

commit;
