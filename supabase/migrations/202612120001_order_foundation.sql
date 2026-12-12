-- NajibStore: katalog harga dan dasar pesanan.
-- Cocok untuk database yang sudah dibuat lewat SQL Editor dengan tabel orders
-- dan order_items sederhana, maupun project baru yang memakai migrasi ini.

create sequence if not exists public.order_code_seq;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique default (
    'NS-' || lpad(nextval('public.order_code_seq')::text, 8, '0')
  ),
  customer_name text not null,
  customer_address text not null,
  status text not null default 'menunggu_konfirmasi'
    check (status in (
      'menunggu_konfirmasi', 'diproses', 'dikirim', 'selesai', 'dibatalkan'
    )),
  total_rupiah integer not null check (total_rupiah >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_name text not null,
  price_each_rupiah integer not null check (price_each_rupiah >= 0),
  quantity integer not null check (quantity > 0)
);

create table if not exists public.products (
  id bigint primary key,
  name text not null,
  price_rupiah integer not null check (price_rupiah >= 0),
  is_available boolean not null default true
);

-- Kolom tambahan untuk pesanan yang dibuat backend. Aman untuk tabel orders
-- yang sudah dibuat sebelumnya lewat SQL Editor.
alter table public.orders
  add column if not exists tracking_token_hash text unique,
  add column if not exists subtotal_rupiah integer not null default 0
    check (subtotal_rupiah >= 0),
  add column if not exists discount_rupiah integer not null default 0
    check (discount_rupiah >= 0),
  add column if not exists voucher_code text,
  add column if not exists courier text,
  add column if not exists payment_method text;

create index if not exists order_items_order_id_idx
  on public.order_items(order_id);
create index if not exists orders_created_at_idx
  on public.orders(created_at desc);
create index if not exists orders_status_idx
  on public.orders(status);

-- Harga tepercaya yang dipakai fungsi checkout. Harga katalog pada browser
-- tidak pernah diterima sebagai nilai transaksi.
insert into public.products (id, name, price_rupiah, is_available) values
  (1, 'AMER AL-OUDH 6ml Roll on Original parfum', 20000, true),
  (2, 'HARAMAIN OUD 12ml Roll on PREMIUM PARFUM', 25000, true),
  (3, 'DALAL 6ml Roll on original parfum', 20000, true),
  (4, 'KASTURI KIJANG 6ml Roll on Original parfum', 20000, true),
  (5, 'BLACK OUD 6ml Roll on Original parfum', 20000, true),
  (6, 'Parfum Roll on 6ml Reguler (request)', 12000, true),
  (7, 'KHAMRAH NOIR 12ML Roll on PREMIUM PARFUM', 25000, true),
  (8, 'AL HARAMAIN 6ML Roll on PREMIUM PARFUM', 25000, false),
  (9, 'RED ROSE 6ml Roll on Original parfum', 20000, false),
  (10, 'KHAMRAH DUBAI 12ML Roll on PREMIUM parfum', 25000, true),
  (11, 'MUSK MADAWI 12ML Roll on PREMIUM parfum', 25000, true),
  (12, 'MUSK MAKKAH 6ML Roll on PREMIUM', 25000, false),
  (13, 'HAJAR ASWAD 6Ml Roll on Original parfum', 20000, false),
  (14, 'BUBBLEGUM 6ML Roll on Original parfum', 20000, false),
  (15, 'MISK THAHARA 6ML Roll on Original parfum', 20000, false),
  (16, 'BAKHOR 6ML Roll on Original parfum', 20000, false),
  (17, 'SIWAK Asli Miswak 12cm', 5000, false),
  (18, 'KAOS BAND METAL LINKIN PARK SIZE L', 108000, false),
  (19, 'Mykonos - California Club Extrait De Parfum 50ml - Default', 220000, true),
  (20, 'Mykonos - Bonfire Vanilla Extrait de Parfum 50ml - Default', 159000, true)
on conflict (id) do update set
  name = excluded.name,
  price_rupiah = excluded.price_rupiah,
  is_available = excluded.is_available;

alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Admin role harus ditetapkan lewat app_metadata oleh pemilik project.
create policy "Admins can manage products"
  on public.products for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can manage orders"
  on public.orders for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "Admins can manage order items"
  on public.order_items for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Satu transaksi database: order dan seluruh item berhasil bersama-sama,
-- atau semuanya batal. Hanya service role server yang boleh memanggil fungsi ini.
create or replace function public.create_order_with_items(
  p_customer_name text,
  p_customer_address text,
  p_courier text,
  p_payment_method text,
  p_subtotal_rupiah integer,
  p_discount_rupiah integer,
  p_voucher_code text,
  p_total_rupiah integer,
  p_tracking_token_hash text,
  p_items jsonb
)
returns table (created_order_id uuid, created_order_code text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order_code text;
begin
  if p_total_rupiah <> p_subtotal_rupiah - p_discount_rupiah then
    raise exception 'Order total does not match';
  end if;

  insert into public.orders (
    customer_name, customer_address, courier, payment_method,
    subtotal_rupiah, discount_rupiah, voucher_code, total_rupiah,
    tracking_token_hash
  ) values (
    p_customer_name, p_customer_address, p_courier, p_payment_method,
    p_subtotal_rupiah, p_discount_rupiah, p_voucher_code, p_total_rupiah,
    p_tracking_token_hash
  )
  returning id, order_code into v_order_id, v_order_code;

  insert into public.order_items (
    order_id, product_name, price_each_rupiah, quantity
  )
  select
    v_order_id,
    item ->> 'product_name',
    (item ->> 'price_each_rupiah')::integer,
    (item ->> 'quantity')::integer
  from jsonb_array_elements(p_items) as items(item);

  return query select v_order_id, v_order_code;
end;
$$;

revoke all on function public.create_order_with_items(
  text, text, text, text, integer, integer, text, integer, text, jsonb
) from public, anon, authenticated;
grant execute on function public.create_order_with_items(
  text, text, text, text, integer, integer, text, integer, text, jsonb
) to service_role;
