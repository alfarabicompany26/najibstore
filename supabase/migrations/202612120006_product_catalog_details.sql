-- Add the display fields currently hardcoded in script.js to the product table.
-- Product IDs stay stable so existing cart, order, and wishlist references keep working.
alter table public.products
  add column if not exists category text not null default 'Lainnya',
  add column if not exists old_price_rupiah integer not null default 0
    check (old_price_rupiah >= 0),
  add column if not exists sold_count integer not null default 0
    check (sold_count >= 0),
  add column if not exists rating numeric(2, 1) not null default 0
    check (rating >= 0 and rating <= 5),
  add column if not exists discount_label text not null default '',
  add column if not exists badge text not null default '',
  add column if not exists image_path text not null default '',
  add column if not exists description text not null default '',
  add column if not exists is_visible boolean not null default true;

-- Give new products an ID automatically while keeping the current IDs 1–20 intact.
create sequence if not exists public.products_id_seq;
select setval(
  'public.products_id_seq'::regclass,
  greatest(coalesce((select max(id) + 1 from public.products), 1), 1),
  false
);
alter sequence public.products_id_seq owned by public.products.id;
alter table public.products
  alter column id set default nextval('public.products_id_seq'::regclass);

-- Initial display data copied from the existing storefront catalog.
-- Trusted name, checkout price, and availability are left untouched.
update public.products as product set
  category = catalog.category,
  old_price_rupiah = catalog.old_price_rupiah,
  sold_count = catalog.sold_count,
  rating = catalog.rating,
  discount_label = catalog.discount_label,
  badge = catalog.badge,
  image_path = catalog.image_path,
  description = catalog.description,
  is_visible = true
from (values
  (1, 'Original', 25000, 2, 4.9, '32%', 'terlaris', 'ameraloud.jpg', 'Aroma khas Oud manis kayu dengan sentuhan rempah lembut. Non-alkohol, tahan 12+ jam. Cocok untuk sholat dan bepergian.'),
  (2, 'Premium', 30000, 4, 4.9, '29%', 'terlaris', 'Haramainoud.jpg', 'Aroma Oud mewah dipadu dengan wangi segar khas Arab. Kemasan 12ml tahan seharian.'),
  (3, 'Original', 25000, 3, 4.8, '28%', '', 'DALAL.jpg', 'Wangi manis vanila berpadu dengan karamel dan jeruk segar. Sangat lembut dan tidak bikin pusing.'),
  (4, 'Original', 27000, 2, 5.0, '30%', 'baru', 'kasturikijang.jpg', 'Minyak Kasturi Kijang murni dengan aroma tajam & berkarakter. Sangat dianjurkan untuk dipakai  beribadah.'),
  (5, 'Original', 25000, 1, 4.9, '29%', '', 'blackoud.jpg', 'Kombinasi harum rempah maskulin & kayu gaharu hitam. Memberikan kesan gagah dan elegan.'),
  (6, 'Reguler', 15000, 7, 4.9, '30%', 'terlaris', 'minyak.jpg', 'Pilihan aroma reguler variatif (bisa request via catatan WA). Harum segar dan ekonomis.'),
  (7, 'Premium', 30000, 2, 4.9, '27%', 'baru', 'khamrahnoir.jpg', 'Aroma manis kayu manis dan vanila gelap yang hangat dan mewah.'),
  (8, 'Premium', 34000, 3, 4.9, '30%', '', 'alharamain.jpg', 'Parfum Timur Tengah favorit dengan keharuman bungaan dan kayu yang tahan lama.'),
  (9, 'Original', 25000, 10, 5.0, '33%', '', 'redrose.jpg', 'Aroma mawar merah segar yang murni dan menenangkan.'),
  (10, 'Premium', 35000, 5, 4.9, '25%', 'baru', 'khamrahdubai.jpg', 'Sentuhan aroma khas sultan Dubai yang rempah manis dan mewah.'),
  (11, 'Premium', 28000, 1, 4.9, '21%', '', 'muskmadawi.jpg', 'Perpaduan musk lembut dan buah peach segar khas parfum Madawi.'),
  (12, 'Premium', 35000, 4, 4.9, '22%', '', 'muskmakkah.jpg', 'Aroma khas tanah suci Makkah yang menyejukkan hati.'),
  (13, 'Reguler', 25000, 3, 4.8, '25%', '', 'hajaraswad.jpg', 'Aroma legendaris Hajar Aswad yang kuat, tegas, dan tahan lama.'),
  (14, 'Original', 25000, 2, 5.0, '23%', '', 'bubblegum.jpg', 'Aroma permen karet yang manis, ceria, dan disukai anak muda.'),
  (15, 'Original', 25000, 2, 5.0, '23%', '', 'misktahara.jpg', 'Misk putih kental dengan wangi lembut, bersih, dan higienis.'),
  (16, 'Original', 25000, 2, 5.0, '23%', '', 'bakhor.jpg', 'Aroma asap kayu bakhoor tradisi Arab yang khas dan khusyu.'),
  (17, 'Lainnya', 10000, 2, 5.0, '23%', '', 'siwak.jpg', 'Kayu siwak asli untuk menjaga kebersihan mulut sesuai sunnah.'),
  (18, 'Lainnya', 120000, 1, 5.0, '23%', '', 'kaoslp.jpg', 'Kaos band distro bahan katun combbed nyaman ukuran L.'),
  (19, 'Premium', 309000, 1, 5.0, '23%', '', 'mykonos1.jpg', 'Mykonos parfum yang sering dibilang goib, wanginya sangat segar dan tentu tahan lama,gas order sekarang! keburu Goib!'),
  (20, 'Premium', 229000, 1, 5.0, '23%', '', 'mykonos2.jpg', 'Mykonos parfum yang sering dibilang goib, wanginya sangat segar dan tentu tahan lama,gas order sekarang! keburu Goib!.')
) as catalog(id, category, old_price_rupiah, sold_count, rating, discount_label, badge, image_path, description)
where product.id = catalog.id;
