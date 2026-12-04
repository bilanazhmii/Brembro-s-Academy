-- ============================================================================
-- Brembo Academy — akun demo siap login (admin + wali)
-- Jalankan SELURUH file ini di Supabase SQL Editor.
--
-- Perbaikan penting: trigger BEFORE INSERT hanya memberi metadata portal_role.
-- Klaim undangan dilakukan oleh trigger AFTER INSERT, sesudah auth.users ada,
-- sehingga FK guardian_registration_requests_claimed_user_id_fkey valid.
-- Skrip ini memasang perbaikan itu sebelum membuat akun.
--
-- Skrip idempoten. Jika dijalankan ulang, kata sandi demo baru akan dibuat;
-- salin nilai password_demo_only dari hasil query terakhir.
-- Jangan kirim/commit hasil password itu ke GitHub.
-- PENTING: penyisipan langsung ke auth.users/auth.identities adalah teknik
-- seeding internal yang tidak didukung sebagai API produksi. Gunakan hanya
-- untuk simulasi ini; aplikasi nyata harus membuat pengguna via Supabase Auth
-- Admin API dari backend tepercaya atau melalui Dashboard.
-- ============================================================================

-- 0. Prasyarat: domain email staf di allowlist dan hash bcrypt tersedia.
create extension if not exists pgcrypto;
set search_path = public, extensions;

insert into public.allowed_email_domains (domain)
values ('gmail.com')
on conflict (domain) do nothing;

-- 1. Perbaiki trigger undangan pada database yang mungkin telah menjalankan
--    migration lama. Pada BEFORE INSERT jangan set claimed_user_id karena FK
--    auth.users belum memiliki baris NEW.
create or replace function private.consume_approved_guardian_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  invitation_id uuid;
begin
  select request.id
    into invitation_id
    from public.guardian_registration_requests as request
   where request.requested_email = lower(btrim(coalesce(new.email, '')))
     and request.status = 'approved'
     and request.claimed_user_id is null
   order by request.requested_at asc
   limit 1
   for update;

  if invitation_id is not null then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('portal_role', 'guardian');
  end if;

  return new;
end;
$function$;

create or replace function private.claim_approved_guardian_invitation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  invitation_id uuid;
begin
  if lower(coalesce(new.raw_app_meta_data ->> 'portal_role', '')) <> 'guardian' then
    return new;
  end if;

  select request.id
    into invitation_id
    from public.guardian_registration_requests as request
   where request.requested_email = lower(btrim(coalesce(new.email, '')))
     and request.status = 'approved'
     and request.claimed_user_id is null
   order by request.requested_at asc
   limit 1
   for update;

  if invitation_id is not null then
    update public.guardian_registration_requests
       set status = 'claimed',
           claimed_user_id = new.id,
           claimed_at = now()
     where id = invitation_id;
  end if;

  return new;
end;
$function$;

drop trigger if exists academy_require_approved_guardian_invitation on auth.users;
drop trigger if exists academy_claim_approved_guardian_invitation on auth.users;
create trigger academy_require_approved_guardian_invitation
before insert on auth.users
for each row execute function private.consume_approved_guardian_invitation();
create trigger academy_claim_approved_guardian_invitation
after insert on auth.users
for each row execute function private.claim_approved_guardian_invitation();

-- 2. Hasilkan kredensial secara acak saat skrip berjalan, bukan menyimpan
--    kata sandi tetap di file yang nanti di-push ke repository.
create temporary table if not exists demo_login_credentials (
  email text primary key,
  password text not null
) on commit preserve rows;
truncate table pg_temp.demo_login_credentials;

insert into pg_temp.demo_login_credentials (email, password)
values
  ('bilaniumn1@gmail.com', 'Demo-' || encode(gen_random_bytes(24), 'hex') || '!a7'),
  ('wali.demo.brembo@gmail.com', 'Demo-' || encode(gen_random_bytes(24), 'hex') || '!a7');

-- 3. Helper untuk membuat atau memperbarui akun Supabase Auth terkonfirmasi.
create or replace function pg_temp.ensure_demo_auth_user(
  p_email text,
  p_password text,
  p_portal_role text
)
returns uuid
language plpgsql
as $fn$
declare
  v_email   text := lower(btrim(p_email));
  v_user_id uuid;
  v_id_type text;
  v_meta    jsonb;
begin
  v_meta := jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'));
  if p_portal_role is not null then
    v_meta := v_meta || jsonb_build_object('portal_role', p_portal_role);
  end if;

  select users.id into v_user_id
    from auth.users as users
   where lower(users.email) = v_email
   limit 1;

  if v_user_id is null then
    v_user_id := gen_random_uuid();
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, created_at, updated_at,
      raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token,
      email_change, email_change_token_new
    ) values (
      '00000000-0000-0000-0000-000000000000',
      v_user_id, 'authenticated', 'authenticated', v_email,
      crypt(p_password, gen_salt('bf')),
      now(), now(), now(), v_meta,
      jsonb_build_object('demo_account', true),
      '', '', '', ''
    );
  else
    update auth.users as users
       set encrypted_password = crypt(p_password, gen_salt('bf')),
           email_confirmed_at = coalesce(users.email_confirmed_at, now()),
           updated_at = now(),
           raw_app_meta_data = case
             when p_portal_role is null
               then (coalesce(users.raw_app_meta_data, '{}'::jsonb) - 'portal_role') || v_meta
             else coalesce(users.raw_app_meta_data, '{}'::jsonb) || v_meta
           end
     where users.id = v_user_id;
  end if;

  -- Supabase Auth schema varies slightly by version; add the email identity
  -- only when it is missing and use the installed type for identities.id.
  if not exists (
    select 1 from auth.identities as identities
     where identities.user_id = v_user_id
       and identities.provider = 'email'
  ) then
    select columns.data_type into v_id_type
      from information_schema.columns as columns
     where columns.table_schema = 'auth'
       and columns.table_name = 'identities'
       and columns.column_name = 'id';

    if exists (
      select 1 from information_schema.columns as columns
       where columns.table_schema = 'auth'
         and columns.table_name = 'identities'
         and columns.column_name = 'provider_id'
    ) then
      execute format(
        'insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
         values (%L::%s, %L, %L, %L::jsonb, %L, now(), now(), now())',
        case when v_id_type = 'uuid' then gen_random_uuid()::text else gen_random_uuid()::text end,
        v_id_type,
        v_user_id::text,
        v_user_id::text,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email)::text,
        'email'
      );
    else
      execute format(
        'insert into auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
         values (%L::%s, %L, %L::jsonb, %L, now(), now(), now())',
        case when v_id_type = 'uuid' then gen_random_uuid()::text else v_user_id::text end,
        v_id_type,
        v_user_id::text,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email)::text,
        'email'
      );
    end if;
  end if;

  return v_user_id;
end;
$fn$;

-- 4. Admin.
do $admin$
declare
  v_email text := 'bilaniumn1@gmail.com';
  v_password text;
  v_admin_id uuid;
begin
  select credentials.password into v_password
    from pg_temp.demo_login_credentials as credentials
   where credentials.email = v_email;

  v_admin_id := pg_temp.ensure_demo_auth_user(v_email, v_password, null);

  -- Permintaan bootstrap admin lama mungkin dikenali trigger sebagai undangan
  -- wali. Hapus penanda portal_role setelah membership admin dibuat.
  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'portal_role'
   where id = v_admin_id;

  insert into public.academy_admins (user_id)
  values (v_admin_id)
  on conflict (user_id) do nothing;

  delete from public.guardian_accounts where user_id = v_admin_id;
end;
$admin$;

-- 5. Wali demo disetujui dan ditautkan ke NIS pertama bila tersedia.
do $guardian$
declare
  v_email text := 'wali.demo.brembo@gmail.com';
  v_password text;
  v_admin_id uuid;
  v_wali_id uuid;
  v_nis bigint;
begin
  select credentials.password into v_password
    from pg_temp.demo_login_credentials as credentials
   where credentials.email = v_email;

  select admins.user_id into v_admin_id
    from public.academy_admins as admins
    join auth.users as users on users.id = admins.user_id
   where lower(users.email) = 'bilaniumn1@gmail.com'
   limit 1;

  if v_admin_id is null then
    raise exception 'Akun admin demo tidak berhasil disiapkan; hentikan proses wali.';
  end if;

  v_wali_id := pg_temp.ensure_demo_auth_user(v_email, v_password, 'guardian');

  if exists (select 1 from public.guardian_accounts where user_id = v_wali_id) then
    update public.guardian_accounts
       set status = 'approved',
           reviewed_by = v_admin_id,
           reviewed_at = now(),
           review_note = 'Akun demo untuk presentasi simulasi backend'
     where user_id = v_wali_id;
  else
    insert into public.guardian_accounts (user_id, status, reviewed_by, reviewed_at, review_note)
    values (v_wali_id, 'approved', v_admin_id, now(), 'Akun demo untuk presentasi simulasi backend');
  end if;

  select credential.nis into v_nis
    from public.student_credential as credential
   order by credential.nis
   limit 1;

  if v_nis is not null then
    insert into public.guardian_students (guardian_user_id, student_nis, relationship, linked_by)
    values (v_wali_id, v_nis, 'wali', v_admin_id)
    on conflict (guardian_user_id, student_nis) do nothing;
  end if;
end;
$guardian$;

-- 6. Hasil akhir: salin password_demo_only dari output ini untuk login.
--    File SQL yang di-push tidak berisi kata sandi tetap.
select
  users.email,
  credentials.password as password_demo_only,
  users.email_confirmed_at is not null as email_terkonfirmasi,
  exists (
    select 1 from public.academy_admins as admins where admins.user_id = users.id
  ) as admin,
  coalesce(accounts.status, '-') as status_wali,
  (
    select count(*) from public.guardian_students as links
     where links.guardian_user_id = users.id
  ) as jumlah_siswa_tertaut
from auth.users as users
join pg_temp.demo_login_credentials as credentials
  on credentials.email = lower(users.email)
left join public.guardian_accounts as accounts on accounts.user_id = users.id
where lower(users.email) in ('bilaniumn1@gmail.com', 'wali.demo.brembo@gmail.com')
order by users.email;
