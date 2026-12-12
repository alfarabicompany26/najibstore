-- The browser admin uses the publishable key plus a signed-in admin session.
-- Grants allow the API operation; the existing RLS policies still decide which
-- rows an admin may access. Restrict updates to the order status column only.
revoke all on table public.orders, public.order_items
  from public, anon, authenticated;

grant usage on schema public to authenticated;
grant select on table public.orders, public.order_items to authenticated;
grant update (status) on table public.orders to authenticated;
