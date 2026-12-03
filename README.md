# Brembo Academy

Portal pelatihan Brembo Academy, dimigrasikan ke Next.js App Router untuk deployment di Vercel. Tampilan portal dipertahankan; login per pengguna dan pendaftaran kursus memakai Supabase Auth serta RLS.

## Menjalankan lokal

Gunakan Node.js 20.9 atau lebih baru dan pnpm 10.23.0:

```bash
pnpm install
pnpm dev
```

Build dan jalankan versi produksi lokal:

```bash
pnpm build
pnpm start
```

Untuk menghubungkan Supabase, salin `.env.example` ke `.env.local`, lalu isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` dari project Anda.

## Struktur utama

- `app/layout.jsx` — metadata, font, dan pemuatan skrip browser.
- `app/page.jsx` — halaman prerendered dari markup di `content/site.html`.
- `app/globals.css` — stylesheet visual portal.
- `app/api/supabase/config/route.js` — mengirim URL dan publishable/anon key yang aman untuk browser.
- `app/wali/` — login, permintaan registrasi, callback undangan, dan portal orang tua.
- `app/admin/` — login khusus admin dan antrean persetujuan wali/NIS.
- `app/lib/` — klien Supabase browser dan formatter data portal.
- `content/site.html` — sumber markup halaman; skrip di dalam sumber tidak dieksekusi.
- `public/script.js` — interaksi katalog, autentikasi, dan pendaftaran.
- `supabase/migrations/` — schema akun, allowlist domain, kursus, pendaftaran, dan kebijakan RLS.
- `supabase/audit_*.sql` — pemeriksaan metadata schema dan trigger Auth secara read-only.
- `SUPABASE_INTEGRATION.md` — langkah setup dan catatan keamanan.
- `BACKEND_SIMULATION_GUIDE.md` — urutan penerapan SQL, bootstrap admin, alur persetujuan, dan skenario uji.

## Vercel

Hubungkan repository sebagai proyek Next.js di Vercel, lalu atur `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` pada Project Settings. Build menggunakan `pnpm build` dan Vercel mendeteksi Next.js secara otomatis. Migration portal wali hanya berupa file untuk ditinjau dan dijalankan manual di Supabase SQL Editor; database tidak diubah oleh build/deploy. Isi allowlist domain untuk pendaftaran staf. Jangan commit `.env.local`, `service_role` key, atau password database.
