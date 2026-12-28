# NajibStore

Toko statis NajibStore dengan katalog produk, checkout, pelacakan pesanan, dan dashboard admin. Repo ini adalah sumber utama untuk kode yang dikembangkan dan dipublikasikan.

Salinan lama yang sebelumnya ada di folder induk sudah dipindahkan ke `../najibstore-archive/legacy-root-copy/` di komputer lokal. Arsip tersebut tidak ikut dipublikasikan dari repo ini.

## Peta proyek

| Lokasi | Isi |
| --- | --- |
| `index.html`, `style.css`, `script.js` | Halaman toko dan logika storefront |
| `admin.html`, `admin.css`, `admin.js` | Dashboard admin pesanan dan katalog |
| `assets/images/` | Foto produk, banner, ulasan, logo, dan QRIS |
| `supabase/functions/` | Edge Functions `create-order` dan `track-order` |
| `supabase/migrations/` | Perubahan skema dan kebijakan database, berurutan menurut nama file |
| `supabase/config.toml` | Konfigurasi lokal Supabase CLI |

## Menjalankan halaman lokal

Jalankan server web statis dari folder repo, misalnya dengan ekstensi Live Server di VS Code. Buka `index.html` untuk toko atau `admin.html` untuk dashboard. Dashboard memerlukan koneksi Supabase dan sesi admin yang valid.

## Memperbarui database dan Edge Functions

Pasang Supabase CLI, lalu tautkan repo ke project Supabase yang benar:

```powershell
supabase login
supabase link --project-ref <project-ref>
supabase migration list --linked
```

Periksa daftar migrasi terlebih dahulu. Untuk menerapkan migrasi lokal yang belum ada di project tertaut:

```powershell
supabase db push
```

Deploy ulang Edge Functions setelah mengubah kodenya:

```powershell
supabase functions deploy create-order
supabase functions deploy track-order
```

Jangan masukkan `service_role` key atau rahasia server ke file storefront, dashboard, atau Git. Frontend menggunakan publishable key; rahasia server hanya boleh disimpan sebagai Supabase secrets.

## Alur perubahan

1. Edit file di repo ini, bukan salinan di folder induk.
2. Periksa perubahan dengan `git status` dan `git diff`.
3. Commit perubahan lokal, lalu push branch `main` jika memang siap dipublikasikan.
4. Perubahan HTML/CSS/JS tidak menerapkan migrasi database. Jalankan `supabase migration list --linked` dan deploy migrasi atau function secara terpisah jika ada perubahan backend.
