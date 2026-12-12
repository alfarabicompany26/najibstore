-- Authenticated sessions can use the products table; the existing admin-only
-- RLS policy is still required before any admin can read or change its rows.
grant select, insert, update, delete on table public.products to authenticated;
grant usage, select on sequence public.products_id_seq to authenticated;

-- Public product photos can be downloaded by URL. Only admins may upload files,
-- and the bucket does not expose a public file-listing policy.
insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
) values (
  'najibstore-product-images',
  'najibstore-product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "NajibStore admins upload product images" on storage.objects;
create policy "NajibStore admins upload product images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'najibstore-product-images'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
