# Panduan simulasi backend portal orang tua Brembo Academy

## Status

Migration SQL disiapkan untuk tugas sekolah dan **belum dijalankan** di Supabase. Tidak ada tabel atau data yang diubah. Migration ini menambah workflow undangan, persetujuan akun, permintaan relasi wali–siswa, dan RLS pada `student_credential`. Ia tidak membaca atau memakai `public.account.password`.

## Apa arti “tampilkan semua data”

Pada simulasi ini, admin dapat membaca semua baris dan kolom `public.student_credential`. Wali yang sudah disetujui hanya dapat membaca semua kolom milik siswa yang hubungannya sudah disetujui admin. Wali pending/rejected, wali tanpa tautan, dan pengunjung publik tidak dapat membaca data siswa. Jadi “semua” berarti semua detail siswa yang terhubung bagi wali tersebut—bukan semua siswa sekolah.

Tabel siswa yang diaudit memiliki `nis`, `nisn`, nama, gender, tempat/tanggal lahir, agama, asal, dan nomor telepon. Semua itu tetap data pribadi. Untuk demonstrasi, gunakan siswa, akun email, NIS/NISN, tanggal lahir, dan nomor telepon sintetis. Jangan memakai data siswa nyata pada presentasi, gambar layar, atau akun yang dibagikan.

## Alur demonstrasi

1. Wali mengirim permintaan tautan registrasi dengan alamat email pribadi. Endpoint/table hanya menerima permintaan baru; wali tidak dapat membaca antrean.
2. Admin meninjau permintaan. Untuk email yang belum memiliki akun Auth, admin mengirim undangan melalui Supabase Auth. Jika akun Auth sudah ada, RPC admin menautkannya sebagai wali tanpa membuat akun atau mengirim undangan duplikat. Token undangan tidak disimpan di database aplikasi.
3. Akun baru menjadi akun wali hanya jika trigger menemukan undangan email pribadi yang telah disetujui. Pendaftaran staf yang memakai allowlist domain lama tetap berjalan; akun Auth lama tidak otomatis dianggap wali. Setelah email dikonfirmasi, akun aplikasi wali masih berstatus `pending`.
4. Admin menyetujui akun wali. Verifikasi email dan persetujuan portal adalah dua gerbang terpisah.
5. Wali mengajukan tautan ke siswa menggunakan NIS. Permintaan belum terhubung ke tabel siswa sampai admin memverifikasinya.
6. Admin menyetujui tautan. Database mencatat hubungan pada `guardian_students`; query wali sekarang dapat membaca seluruh kolom hanya untuk NIS yang tertaut.

Permintaan link registrasi, persetujuan akun, dan persetujuan tautan siswa adalah tiga keputusan admin terpisah, sesuai alur yang diminta. Jika tugas cukup dengan lebih sedikit langkah, ini bisa disederhanakan sebelum membuat antarmuka admin.

## Menyiapkan demo di Supabase

1. Pastikan `public.student_credential` masih memiliki `nis` bertipe `bigint` sebagai primary key, seperti hasil audit. Jika perlu, jalankan `supabase/audit_schema.sql` dan `supabase/audit_auth_triggers.sql` di SQL Editor; keduanya hanya membaca metadata, bukan data siswa atau sumber fungsi. Jangan jalankan migration awal `20261201170000_academy_auth_courses.sql` lagi.
2. Tinjau `supabase/migrations/20261203190000_parent_portal_simulation.sql`. Migration mempertahankan dua trigger allowlist email lama untuk staf; hanya akun wali dengan metadata yang ditetapkan trigger undangan tepercaya yang boleh memakai email pribadi. Tidak ada backfill semua pengguna Auth menjadi wali.
3. Jalankan migration secara manual melalui SQL Editor hanya pada project yang memang digunakan untuk simulasi. Script ini belum pernah dijalankan.
4. Tetapkan admin pertama secara tepercaya. Jika akun Auth admin sudah ada dan email terkonfirmasi, jalankan query bootstrap berkomentar di bagian akhir migration dengan mengganti placeholder email. Jika belum ada, buat permintaan undangan owner-approved melalui SQL Editor, daftarkan dan konfirmasi email itu, lalu tambahkan UUID pengguna ke `academy_admins`. Jangan berikan role admin lewat metadata yang dapat ditulis browser atau formulir publik.
5. Buat permintaan tes wali dengan email yang bisa menerima verifikasi. Untuk akun baru, kirim undangan dari Supabase Dashboard. Untuk email yang sudah terdaftar di Auth, persetujuan menautkan akun itu sebagai wali; gunakan login/pemulihan kata sandi biasa dan pastikan email terverifikasi.
6. Gunakan baris siswa sintetis. Migration sengaja tidak menambahkan atau mengubah data siswa karena constraint wajib/unik lain di tabel belum dikonfirmasi.
7. Uji login admin, signup staf memakai domain yang diizinkan dan ditolak, wali baru dengan undangan yang disetujui, email pribadi tanpa undangan, akun Auth lama yang ditautkan, wali pending, wali approved tanpa link, wali approved dengan link, dan wali lain tanpa link. Jangan memakai SQL Editor sebagai bukti RLS: SQL Editor berjalan dengan hak pemilik database dan dapat melewati RLS. Uji melalui sesi aplikasi/API yang mewakili tiap pengguna.

## Objek database yang ditambahkan

- `academy_admins`: daftar ID Auth admin yang hanya dapat diatur oleh pemilik database.
- `guardian_registration_requests`: antrean permintaan undangan sebelum ada akun.
- `guardian_accounts`: status `pending`, `approved`, atau `rejected` untuk akun Auth wali.
- `guardian_student_requests`: permintaan penautan siswa dengan NIS yang menunggu verifikasi.
- `guardian_students`: tautan wali–siswa aktif yang dibuat hanya setelah admin menyetujui.
- RPC admin untuk meninjau permintaan registrasi, akun wali, serta tautan siswa, ditambah RPC terbatas untuk menampilkan email akun wali hanya kepada admin.

Auth tetap menangani password dan verifikasi email. SQL tidak menggunakan password kustom. Kolom siswa tidak disalin ke tabel relasi; RLS mengecek tautan terhadap `student_credential` langsung.

## Batasan demonstrasi

Script SQL belum diuji terhadap instance Supabase milik Anda dan belum diterapkan. Ia hanya memakai kunci `student_credential.nis` yang telah muncul pada audit sebelumnya. Sebelum menjalankan, pastikan lagi skema itu tidak berubah. Pendaftaran permintaan publik perlu pembatasan spam/CAPTCHA sebelum dipakai sungguhan. Antarmuka portal wali/admin tersedia di frontend; pengiriman undangan untuk akun baru tetap dilakukan manual melalui Supabase Dashboard, tanpa service-role key di browser.
