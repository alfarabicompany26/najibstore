-- Rate limit sederhana: maksimal 5 checkout per alamat jaringan setiap 10 menit.
create table if not exists public.checkout_rate_limits (
  ip_hash text primary key check (length(ip_hash) = 64),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 1 and 6)
);

create index if not exists checkout_rate_limits_window_idx
  on public.checkout_rate_limits(window_started_at);

alter table public.checkout_rate_limits enable row level security;

create or replace function public.consume_checkout_rate_limit(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_request_count integer;
begin
  if p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid rate limit key';
  end if;

  v_window := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / 600) * 600
  );

  delete from public.checkout_rate_limits
  where window_started_at < v_window - interval '24 hours';

  insert into public.checkout_rate_limits as limits (
    ip_hash, window_started_at, request_count
  ) values (
    p_ip_hash, v_window, 1
  )
  on conflict (ip_hash) do update set
    window_started_at = excluded.window_started_at,
    request_count = case
      when limits.window_started_at < excluded.window_started_at then 1
      else least(limits.request_count + 1, 6)
    end
  returning request_count into v_request_count;

  return v_request_count <= 5;
end;
$$;

revoke all on function public.consume_checkout_rate_limit(text)
  from public, anon, authenticated;
grant execute on function public.consume_checkout_rate_limit(text)
  to service_role;
