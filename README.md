# Brembo Academy

Portal pelatihan Brembo Academy, dimigrasikan ke Next.js App Router untuk deployment di Vercel. Tampilan, stylesheet, katalog area, dan interaksi yang ada dipertahankan sebagai fondasi migrasi.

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

## Struktur utama

- `app/layout.jsx` — metadata, font, dan pemuatan skrip browser.
- `app/page.jsx` — halaman prerendered dari markup di `content/site.html`.
- `app/globals.css` — stylesheet visual portal yang telah ada.
- `content/site.html` — sumber markup halaman; skrip di dalam sumber tidak dieksekusi.
- `public/script.js` — interaksi katalog, autentikasi, dan pendaftaran.
- `public/supabase-config.js` — URL dan key publik Supabase.
- `SUPABASE_INTEGRATION.md` — kontrak schema/RPC dan catatan keamanan Supabase.

## Vercel

Hubungkan repository ini sebagai proyek Next.js di Vercel; build menggunakan perintah `pnpm build` dan Vercel mendeteksi Next.js secara otomatis. Jangan commit rahasia, `service_role` key, atau password database. Supabase belum dikonfigurasi dan frontend belum mengklaim bahwa login/pendaftaran sudah aktif.
