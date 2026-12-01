# Kontrak integrasi Supabase — Brembo Academy

Frontend ini menggunakan Next.js App Router dan siap di-deploy sebagai proyek Next.js di Vercel. Bagian autentikasi dan katalog kursus baru aktif setelah project Supabase, tabel, kebijakan akses, dan konfigurasi publiknya tersedia.

## Konfigurasi frontend

Isi `url` dan `anonKey` pada `public/supabase-config.js` menggunakan Project URL dan anon/publishable key dari Supabase. Keduanya akan dikirim ke browser, jadi gunakan hanya key publik. Jangan pernah menaruh `service_role` key atau password database di file frontend atau di repositori.

SDK dimuat dari jsDelivr hanya jika konfigurasi lengkap tersedia. Untuk menghindari ketergantungan CDN, saat ini dibutuhkan akses browser ke `cdn.jsdelivr.net`.

## Kontrak tabel yang diharapkan

Frontend mengharapkan tabel `courses` dengan kolom:

- `id` (UUID), `title` (teks), `description` (teks)
- `format` (teks, opsional), `start_date` (tanggal/waktu, opsional)
- `is_published` (boolean)

Frontend membaca kursus yang `is_published = true`, diurutkan berdasarkan `start_date`.

Pendaftaran dilakukan melalui fungsi database `register_for_course(p_course_id uuid)`, bukan insert langsung dari browser. Fungsi itu semestinya mewajibkan pengguna terautentikasi, memeriksa kursus masih terbuka dan kapasitas tersedia, serta mencegah pendaftaran ganda secara atomik. Backend dapat mengembalikan respons aman seperti `{ "status": "registered" }` atau `{ "status": "already_registered" }`.

## Keamanan sebelum penggunaan nyata

- Karena portal ini untuk internal, batasi pembuatan akun ke domain email perusahaan atau alur undangan di Supabase Auth. Pemeriksaan domain di browser saja tidak cukup sebagai kontrol akses.
- Aktifkan RLS pada tabel yang terekspos melalui Supabase API.
- Batasi baca profil dan pendaftaran agar pengguna hanya dapat melihat/mengelola datanya sendiri; admin memakai peran yang diverifikasi di sisi database.
- Jangan mempercayai role yang dikirim dari browser. Jangan menaruh `service_role` key di frontend.
- Terapkan pembatasan kapasitas dan pendaftaran ganda di database, bukan hanya di antarmuka.
- Tentukan aturan konfirmasi email, penghapusan akun, pembatalan, serta retensi data sebelum peluncuran.

## Integrasi yang perlu diselaraskan

Kontrak di atas adalah asumsi awal untuk frontend, bukan schema yang sudah dibuat. Jika schema atau nama RPC yang Anda pilih berbeda, sesuaikan pemanggilan di `public/script.js` atau beri tahu saya agar saya sesuaikan. Belum ada backend Supabase yang dibuat atau diuji.
