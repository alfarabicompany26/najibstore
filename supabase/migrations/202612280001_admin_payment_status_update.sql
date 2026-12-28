-- Allow authenticated admins to update payment status through the dashboard.
-- Row access is still restricted by the existing admin-only RLS policy.
grant update (payment_status) on table public.orders to authenticated;
