# Integrasi Supabase — Brembo Academy

Portal menggunakan satu akun Supabase Auth untuk setiap orang. Email dikelola oleh Supabase Auth (`auth.users`); kursus dan pendaftaran berada di database Postgres dan dilindungi Row Level Security (RLS). ID pengguna dari sesi Auth mengikat setiap pendaftaran ke pemiliknya. Email tidak disalin ke tabel profil publik.

## Menghubungkan aplikasi ke Supabase

Atur dua environment variable berikut di Vercel untuk semua environment yang dipakai, dan di `.env.local` saat development:

- `NEXT_PUBLIC_SUPABASE_URL` — Project URL Supabase.
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — publishable key dari project. `NEXT_PUBLIC_SUPABASE_ANON_KEY` juga diterima untuk proyek yang masih memakai nama key lama.

`app/api/supabase/config/route.js` hanya mengembalikan URL dan publishable/anon key. Key tersebut memang dapat diketahui browser; RLS-lah yang membatasi akses. **Jangan** menambahkan `service_role`, secret key, password database, atau token Management API ke variabel `NEXT_PUBLIC_*` maupun repositori. Contoh nama variabel tersedia di `.env.example`.

Setelah mengatur variabel di Vercel, redeploy agar fungsi Next.js memakai konfigurasi tersebut. Aktifkan konfirmasi email di Supabase Auth dan masukkan domain produksi/preview portal pada pengaturan URL/redirect Auth sebelum digunakan.

## Pendaftaran staf dengan allowlist domain

Migration awal membuat `public.allowed_email_domains` dan trigger database yang menolak signup staf bila domain email belum diizinkan. Aturan ini tetap dipertahankan oleh migration portal wali. Daftar domain kosong secara sengaja (fail-closed), jadi pendaftaran staf tertolak sampai pengelola mengizinkan domain perusahaan. Di Supabase SQL Editor, ganti contoh berikut dengan domain yang benar, tanpa tanda `@`:

```sql
insert into public.allowed_email_domains (domain)
values ('perusahaan.co.id')
on conflict (domain) do nothing;
```

Tambahkan satu baris untuk tiap domain resmi. Tabel tersebut tidak dapat dibaca atau diubah dari browser; hanya pemilik proyek/pengelola database yang mengaturnya. Jangan mengandalkan validasi domain di JavaScript sebagai kontrol keamanan.

## Portal orang tua/wali

Orang tua memakai email pribadi melalui halaman `/wali/daftar` untuk meminta link registrasi; mereka tidak membuat akun wali publik secara langsung. Setelah admin menyetujui alamat email, akun baru diundang dari Supabase Dashboard → Authentication → Users. Trigger database hanya menandai akun sebagai wali jika alamat itu memiliki permintaan yang telah disetujui. Bila email sudah memiliki akun Auth, persetujuan admin menautkan akun yang ada sebagai wali tanpa membuat akun atau mengirim undangan duplikat. Email harus terverifikasi, lalu admin tetap menyetujui status akun wali.

Halaman `/wali/login` dan `/wali/portal` menangani login, pemulihan kata sandi, permintaan tautan NIS, serta data siswa yang telah ditautkan dan disetujui. Halaman `/admin/login` dan `/admin/portal` terpisah; admin hanya ditetapkan lewat daftar `academy_admins` oleh pemilik database. Portal wali/admin menggunakan Supabase Auth dan RLS, bukan Vercel Connect atau secret key di browser.

## Membuat schema

Terapkan `supabase/migrations/20261201170000_academy_auth_courses.sql` satu kali pada project Supabase, memakai Supabase SQL Editor atau Supabase CLI. Migration membuat:

- profil minimal yang terikat ke `auth.users`; email tetap dikelola oleh Supabase Auth;
- tabel `courses` dengan judul, deskripsi, format, tanggal, kapasitas, dan status publikasi;
- tabel `course_enrollments` dengan pemilik `user_id` dan batas satu pendaftaran per orang per kursus;
- kebijakan RLS agar pengguna hanya dapat membaca profil dan pendaftarannya sendiri; kursus hanya terbaca setelah login;
- RPC `register_for_course(p_course_id uuid)` yang memeriksa login, status publikasi, kapasitas, dan pendaftaran ganda di database secara atomik.

Untuk menambah portal wali, tinjau lalu jalankan `supabase/migrations/20261203190000_parent_portal_simulation.sql` setelah migration awal. Script portal disiapkan saja dan **belum dijalankan**. Script mempertahankan allowlist staf, tidak mengubah tabel/password lama, dan tidak otomatis menganggap pengguna Auth lama sebagai wali. Lihat `BACKEND_SIMULATION_GUIDE.md` untuk bootstrap admin serta skenario uji.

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

Kapasitas `NULL` berarti tidak dibatasi. Pendaftaran baru bisa diproses setelah kursus dipublikasikan. Portal admin saat ini menangani undangan wali, persetujuan akun, dan tautan NIS; dashboard untuk membuat atau mengubah kursus belum tersedia, jadi kelola kursus melalui akses tepercaya Supabase.

## Vercel Connect dan batas izin

Vercel Connect `getToken`/`startAuthorization` meminta token akses ke API pengelolaan Supabase atas nama suatu subject; ini **bukan** login peserta portal. Daftar scope seperti `projects:write`, `secrets:read`, `environment:write`, `edge_functions:write`, dan `storage:write` memberi kewenangan manajemen yang tidak diperlukan untuk melihat kursus atau mendaftar. Portal ini tidak meminta scope Connect luas dan tidak mengirim token Connect ke browser. Gunakan integrasi/env Supabase standar Vercel untuk URL dan publishable key; gunakan Supabase Auth + RLS untuk transaksi peserta. Jika nanti ada kebutuhan otomatisasi pengelolaan project Supabase, buat jalur admin/server terpisah dengan izin minimum yang spesifik.

## Yang harus dipastikan sebelum peluncuran

1. Masukkan domain staf yang benar ke `allowed_email_domains`.
2. Aktifkan verifikasi email dan uji signup staf dengan domain yang diizinkan serta ditolak, kemudian uji undangan wali khusus dengan email yang disetujui.
3. Terapkan migration portal secara manual hanya setelah meninjau `BACKEND_SIMULATION_GUIDE.md`; uji akun Auth lama dan pastikan akun tersebut tidak otomatis menjadi wali.
4. Masukkan kursus, lalu uji dua akun peserta berbeda: masing-masing hanya boleh membaca pendaftarannya sendiri.
5. Jangan menambahkan key service-role ke frontend. Jangan mempercayai role yang dikirim browser; fitur admin harus menggunakan peran yang diverifikasi server/database.
6. Tentukan kebijakan pembatalan, penghapusan akun, dan retensi data sebelum portal dipakai luas.
