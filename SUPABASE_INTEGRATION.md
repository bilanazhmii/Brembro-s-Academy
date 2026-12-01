# Integrasi Supabase — Brembo Academy

Portal menggunakan satu akun Supabase Auth untuk setiap orang. Email dikelola oleh Supabase Auth (`auth.users`); kursus dan pendaftaran berada di database Postgres dan dilindungi Row Level Security (RLS). ID pengguna dari sesi Auth mengikat setiap pendaftaran ke pemiliknya. Email tidak disalin ke tabel profil publik.

## Menghubungkan aplikasi ke Supabase

Atur dua environment variable berikut di Vercel untuk semua environment yang dipakai, dan di `.env.local` saat development:

- `NEXT_PUBLIC_SUPABASE_URL` — Project URL Supabase.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — publishable key dari project. `NEXT_PUBLIC_SUPABASE_ANON_KEY` juga diterima untuk proyek yang masih memakai nama key lama.

`app/api/supabase/config/route.js` hanya mengembalikan URL dan publishable/anon key. Key tersebut memang dapat diketahui browser; RLS-lah yang membatasi akses. **Jangan** menambahkan `service_role`, secret key, password database, atau token Management API ke variabel `NEXT_PUBLIC_*` maupun repositori. Contoh nama variabel tersedia di `.env.example`.

Setelah mengatur variabel di Vercel, redeploy agar fungsi Next.js memakai konfigurasi tersebut. Aktifkan konfirmasi email di Supabase Auth dan masukkan domain produksi/preview portal pada pengaturan URL/redirect Auth sebelum digunakan.

## Batasi pendaftaran ke email internal

Migration membuat `public.allowed_email_domains` dan trigger database yang menolak pembuatan akun bila domain email belum diizinkan. Daftar ini kosong secara sengaja (fail-closed), jadi pendaftaran akun tetap tertolak sampai pengelola mengizinkan domain perusahaan. Di Supabase SQL Editor, ganti contoh berikut dengan domain yang benar, tanpa tanda `@`:

```sql
insert into public.allowed_email_domains (domain)
values ('perusahaan.co.id')
on conflict (domain) do nothing;
```

Tambahkan satu baris untuk tiap domain resmi. Tabel tersebut tidak dapat dibaca atau diubah dari browser; hanya pemilik proyek/pengelola database yang mengaturnya. Jangan mengandalkan validasi domain di JavaScript sebagai kontrol keamanan.

## Membuat schema

Terapkan `supabase/migrations/20261201170000_academy_auth_courses.sql` satu kali pada project Supabase, memakai Supabase SQL Editor atau Supabase CLI. Migration membuat:

- profil minimal yang terikat ke `auth.users`; email tetap dikelola oleh Supabase Auth;
- tabel `courses` dengan judul, deskripsi, format, tanggal, kapasitas, dan status publikasi;
- tabel `course_enrollments` dengan pemilik `user_id` dan batas satu pendaftaran per orang per kursus;
- kebijakan RLS agar pengguna hanya dapat membaca profil dan pendaftarannya sendiri; kursus hanya terbaca setelah login;
- RPC `register_for_course(p_course_id uuid)` yang memeriksa login, status publikasi, kapasitas, dan pendaftaran ganda di database secara atomik.

Contoh menambahkan kursus sebagai pengelola di SQL Editor:

```sql
insert into public.courses (title, description, format, start_date, capacity, is_published)
values (
  'Pengenalan Sistem Rem',
  'Pengantar komponen dan prosedur pemeriksaan.',
  'Workshop',
  '2027-02-15T09:00:00+07:00',
  20,
  true
);
```

Kapasitas `NULL` berarti tidak dibatasi. Pendaftaran baru bisa diproses setelah kursus dipublikasikan. Aplikasi belum menyediakan dashboard admin untuk membuat atau mengubah kursus; kelola kursus melalui akses tepercaya Supabase sampai alur admin terverifikasi dibuat.

## Vercel Connect dan batas izin

Vercel Connect `getToken`/`startAuthorization` meminta token akses ke API pengelolaan Supabase atas nama suatu subject; ini **bukan** login peserta portal. Daftar scope seperti `projects:write`, `secrets:read`, `environment:write`, `edge_functions:write`, dan `storage:write` memberi kewenangan manajemen yang tidak diperlukan untuk melihat kursus atau mendaftar. Portal ini tidak meminta scope Connect luas dan tidak mengirim token Connect ke browser. Gunakan integrasi/env Supabase standar Vercel untuk URL dan publishable key; gunakan Supabase Auth + RLS untuk transaksi peserta. Jika nanti ada kebutuhan otomatisasi pengelolaan project Supabase, buat jalur admin/server terpisah dengan izin minimum yang spesifik.

## Yang harus dipastikan sebelum peluncuran

1. Masukkan domain perusahaan yang benar ke `allowed_email_domains`.
2. Aktifkan verifikasi email dan uji sign-up dengan satu email yang diizinkan serta satu yang ditolak.
3. Terapkan migration, masukkan kursus, lalu uji dua akun berbeda: masing-masing hanya boleh membaca pendaftarannya sendiri.
4. Jangan menambahkan key service-role ke frontend. Jangan mempercayai role yang dikirim browser; fitur admin harus menggunakan peran yang diverifikasi server/database.
5. Tentukan kebijakan pembatalan, penghapusan akun, dan retensi data sebelum portal dipakai luas.
