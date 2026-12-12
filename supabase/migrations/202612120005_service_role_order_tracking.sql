-- The public tracking Edge Function only returns an order when its hashed
-- high-entropy tracking token matches. The secret key stays server-side.
grant select on table public.orders to service_role;
