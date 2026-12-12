-- Checkout Edge Function uses service_role to read trusted catalog prices.
-- Keep customer-facing roles unable to read or modify the catalog directly.
grant select on table public.products to service_role;
