-- Customer storefronts may read only products that admins made visible.
grant select on table public.products to anon;

drop policy if exists "Anyone can read visible products" on public.products;
create policy "Anyone can read visible products"
  on public.products for select to anon
  using (is_visible = true);
