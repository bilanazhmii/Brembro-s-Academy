-- Brembo Academy: parent portal backend simulation.
-- PREPARED ONLY. Review and run manually in Supabase SQL Editor; this file has NOT been executed.
-- Assumes existing public.student_credential(nis bigint primary key) and existing Supabase Auth.
-- Demo scope: admins can read every student row; an approved guardian can read every column
-- for linked student rows only. Use synthetic records for class demonstrations, never real
-- student records in screenshots, slides, exports, or shared test accounts.

begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- A trusted, owner-managed list of admin Auth IDs. There is intentionally no public role setter.
create table if not exists public.academy_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);

-- A guardian requests an invitation before sign-up. The database never stores an invite token.
create table if not exists public.guardian_registration_requests (
  id uuid primary key default gen_random_uuid(),
  requested_email text not null check (
    requested_email = lower(btrim(requested_email))
    and length(requested_email) <= 320
    and position('@' in requested_email) > 1
    and position('.' in split_part(requested_email, '@', 2)) > 1
  ),
  requester_name text check (requester_name is null or length(requester_name) <= 160),
  requester_phone text check (requester_phone is null or length(requester_phone) <= 40),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'claimed')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 1000),
  claimed_user_id uuid references auth.users (id) on delete set null,
  claimed_at timestamptz,
  constraint guardian_registration_review_fields check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status <> 'pending' and reviewed_at is not null)
  ),
  constraint guardian_registration_claim_fields check (
    (status = 'claimed' and claimed_user_id is not null and claimed_at is not null)
    or (status <> 'claimed' and claimed_user_id is null and claimed_at is null)
  )
);

alter table public.guardian_registration_requests
  drop constraint if exists guardian_registration_requests_claimed_user_id_key;

create unique index if not exists guardian_registration_active_email_uidx
  on public.guardian_registration_requests (requested_email)
  where status in ('pending', 'approved');

create index if not exists guardian_registration_queue_idx
  on public.guardian_registration_requests (requested_at desc)
  where status = 'pending';

-- Application-level approval is distinct from Supabase email confirmation.
create table if not exists public.guardian_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 1000),
  constraint guardian_account_review_fields check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status <> 'pending' and reviewed_by is not null and reviewed_at is not null)
  )
);

-- A guardian may request a link to a NIS. The submitted NIS is not an FK until an admin
-- approves it, so the public request path does not reveal whether a student exists.
create table if not exists public.guardian_student_requests (
  id uuid primary key default gen_random_uuid(),
  guardian_user_id uuid not null references auth.users (id) on delete cascade,
  student_nis bigint not null,
  relationship text not null default 'wali' check (length(relationship) <= 40),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 1000),
  constraint guardian_student_request_review_fields check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status <> 'pending' and reviewed_by is not null and reviewed_at is not null)
  )
);

create unique index if not exists guardian_student_one_pending_request_uidx
  on public.guardian_student_requests (guardian_user_id, student_nis)
  where status = 'pending';

create index if not exists guardian_student_requests_queue_idx
  on public.guardian_student_requests (requested_at desc)
  where status = 'pending';

-- Only an admin approval creates an active guardian-to-student relationship.
create table if not exists public.guardian_students (
  guardian_user_id uuid not null references auth.users (id) on delete cascade,
  student_nis bigint not null references public.student_credential (nis) on delete restrict,
  relationship text not null default 'wali' check (length(relationship) <= 40),
  linked_at timestamptz not null default now(),
  linked_by uuid references auth.users (id) on delete set null,
  primary key (guardian_user_id, student_nis)
);

create index if not exists guardian_students_student_nis_idx
  on public.guardian_students (student_nis);

-- Keep only newly created guardian Auth accounts pending until admin review.
create or replace function private.create_pending_guardian_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if lower(coalesce(new.raw_app_meta_data ->> 'portal_role', '')) = 'guardian' then
    insert into public.guardian_accounts (user_id, status)
    values (new.id, 'pending')
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$function$;

-- Mark an approved email as a guardian before Auth insertion, but do not claim the
-- request yet: claimed_user_id references auth.users and the new row is not there
-- until the BEFORE trigger returns.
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

  if invitation_id is null then
    return new;
  end if;

  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('portal_role', 'guardian');

  return new;
end;
$function$;

-- Claim the invitation only after the new Auth row exists, satisfying the FK.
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

-- A changed email also needs an approved request; an unchanged email is unaffected.
create or replace function private.authorize_guardian_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  invitation_id uuid;
begin
  if lower(coalesce(new.email, '')) = lower(coalesce(old.email, '')) then
    return new;
  end if;

  if exists (
    select 1 from public.academy_admins as admin
    where admin.user_id = new.id
  ) then
    return new;
  end if;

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

  if invitation_id is null then
    raise exception using
      errcode = '23514',
      message = 'An approved email-change request is required';
  end if;

  update public.guardian_registration_requests
     set status = 'claimed',
         claimed_user_id = new.id,
         claimed_at = now()
   where id = invitation_id;

  return new;
end;
$function$;

-- Preserve the legacy allowlist for staff. The invite trigger name sorts before the
-- legacy trigger name, so only a trusted, approved guardian invite can set this metadata.
create or replace function public.enforce_allowed_email_domain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  email_domain text;
begin
  if lower(coalesce(new.raw_app_meta_data ->> 'portal_role', '')) = 'guardian' then
    return new;
  end if;

  email_domain := lower(split_part(coalesce(new.email, ''), '@', 2));

  if email_domain = '' or not exists (
    select 1
    from public.allowed_email_domains as allowed
    where allowed.domain = email_domain
  ) then
    raise exception using
      errcode = '23514',
      message = 'Email domain is not allowed for Brembo Academy';
  end if;

  return new;
end;
$function$;

-- Recreate only this migration's own triggers; leave both legacy allowlist triggers enabled.
drop trigger if exists academy_require_approved_guardian_invitation on auth.users;
drop trigger if exists academy_claim_approved_guardian_invitation on auth.users;
drop trigger if exists academy_authorize_guardian_email_change on auth.users;
drop trigger if exists academy_create_pending_guardian_account on auth.users;

create trigger academy_require_approved_guardian_invitation
before insert on auth.users
for each row execute function private.consume_approved_guardian_invitation();

create trigger academy_claim_approved_guardian_invitation
after insert on auth.users
for each row execute function private.claim_approved_guardian_invitation();

create trigger academy_authorize_guardian_email_change
before update of email on auth.users
for each row execute function private.authorize_guardian_email_change();

create trigger academy_create_pending_guardian_account
after insert on auth.users
for each row execute function private.create_pending_guardian_account();

create or replace function private.is_academy_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.academy_admins as admin
    where admin.user_id = (select auth.uid())
  );
$function$;

-- Admin-only view of guardian emails. Auth emails are never exposed via a direct table grant.
create or replace function public.admin_list_guardians()
returns table (
  user_id uuid,
  email text,
  email_confirmed boolean,
  status text,
  created_at timestamptz,
  reviewed_at timestamptz,
  review_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if not private.is_academy_admin() then
    raise exception using errcode = '42501', message = 'Admin access required';
  end if;

  return query
  select users.id,
         users.email::text,
         users.email_confirmed_at is not null,
         guardian.status,
         guardian.created_at,
         guardian.reviewed_at,
         guardian.review_note
    from auth.users as users
    join public.guardian_accounts as guardian on guardian.user_id = users.id
   where not exists (
     select 1 from public.academy_admins as admin where admin.user_id = users.id
   )
   order by guardian.created_at desc;
end;
$function$;

revoke all on function public.admin_list_guardians() from public, anon;
grant execute on function public.admin_list_guardians() to authenticated;

create or replace function private.is_approved_guardian()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.guardian_accounts as guardian
    where guardian.user_id = (select auth.uid())
      and guardian.status = 'approved'
  );
$function$;

create or replace function private.can_read_student(p_student_nis bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.is_academy_admin()
      or (
        private.is_approved_guardian()
        and exists (
          select 1
          from public.guardian_students as link
          where link.guardian_user_id = (select auth.uid())
            and link.student_nis = p_student_nis
        )
      );
$function$;

-- Admin-only RPC: approve/reject the initial request and retain review metadata.
create or replace function public.admin_review_registration_request(
  p_request_id uuid,
  p_approved boolean,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  next_status text;
  existing_user_id uuid;
begin
  if not private.is_academy_admin() then
    raise exception using errcode = '42501', message = 'Admin access required';
  end if;

  next_status := case when p_approved then 'approved' else 'rejected' end;
  update public.guardian_registration_requests
     set status = next_status,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000)
   where id = p_request_id
     and status = 'pending';

  if not found then
    raise exception using errcode = 'P0002', message = 'Request not found or already reviewed';
  end if;

  if p_approved then
    select users.id
      into existing_user_id
      from auth.users as users
      join public.guardian_registration_requests as request
        on request.requested_email = lower(coalesce(users.email, ''))
     where request.id = p_request_id
     for update of users;

    if existing_user_id is not null then
      update auth.users as users
         set raw_app_meta_data = coalesce(users.raw_app_meta_data, '{}'::jsonb)
           || jsonb_build_object('portal_role', 'guardian')
       where users.id = existing_user_id;

      insert into public.guardian_accounts as existing_guardian (user_id, status)
      values (existing_user_id, 'pending')
      on conflict (user_id) do update
        set status = 'pending', reviewed_by = null, reviewed_at = null, review_note = null
        where existing_guardian.status = 'rejected';

      update public.guardian_registration_requests
         set status = 'claimed', claimed_user_id = existing_user_id, claimed_at = now()
       where id = p_request_id;
      return 'claimed';
    end if;
  end if;

  return next_status;
end;
$function$;

-- Admin-only RPC: approve/reject an Auth account after email confirmation.
create or replace function public.admin_review_guardian_account(
  p_guardian_user_id uuid,
  p_approved boolean,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  next_status text;
begin
  if not private.is_academy_admin() then
    raise exception using errcode = '42501', message = 'Admin access required';
  end if;

  if p_approved and not exists (
    select 1 from auth.users as users
    where users.id = p_guardian_user_id and users.email_confirmed_at is not null
  ) then
    raise exception using errcode = '42501', message = 'Guardian email must be confirmed before approval';
  end if;

  next_status := case when p_approved then 'approved' else 'rejected' end;
  update public.guardian_accounts
     set status = next_status,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000)
   where user_id = p_guardian_user_id
     and status = 'pending';

  if not found then
    raise exception using errcode = 'P0002', message = 'Guardian not found or already reviewed';
  end if;

  return next_status;
end;
$function$;

-- Admin-only RPC: verify the requested student and atomically create the active link.
create or replace function public.admin_review_guardian_student_request(
  p_request_id uuid,
  p_approved boolean,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  request_guardian uuid;
  request_nis bigint;
  request_status text;
  next_status text;
begin
  if not private.is_academy_admin() then
    raise exception using errcode = '42501', message = 'Admin access required';
  end if;

  select request.guardian_user_id, request.student_nis, request.status
    into request_guardian, request_nis, request_status
    from public.guardian_student_requests as request
   where request.id = p_request_id
   for update;

  if not found or request_status <> 'pending' then
    raise exception using errcode = 'P0002', message = 'Request not found or already reviewed';
  end if;

  next_status := case when p_approved then 'approved' else 'rejected' end;

  if p_approved then
    if not exists (
      select 1 from public.guardian_accounts as guardian
      where guardian.user_id = request_guardian and guardian.status = 'approved'
    ) then
      raise exception using errcode = '42501', message = 'Guardian account is not approved';
    end if;

    if not exists (
      select 1 from public.student_credential as student
      where student.nis = request_nis
    ) then
      raise exception using errcode = 'P0002', message = 'Student record not found';
    end if;

    insert into public.guardian_students (guardian_user_id, student_nis, relationship, linked_by)
    select request.guardian_user_id, request.student_nis, request.relationship, (select auth.uid())
      from public.guardian_student_requests as request
     where request.id = p_request_id
    on conflict (guardian_user_id, student_nis) do nothing;
  end if;

  update public.guardian_student_requests
     set status = next_status,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = left(nullif(btrim(coalesce(p_note, '')), ''), 1000)
   where id = p_request_id;

  return next_status;
end;
$function$;

-- RLS on all new relationship and approval tables.
alter table public.academy_admins enable row level security;
alter table public.guardian_registration_requests enable row level security;
alter table public.guardian_accounts enable row level security;
alter table public.guardian_student_requests enable row level security;
alter table public.guardian_students enable row level security;
alter table public.student_credential enable row level security;

-- Remove same-named policies on rerun, then create the intended least-privilege policies.
drop policy if exists academy_admins_read_admins on public.academy_admins;
create policy academy_admins_read_admins
  on public.academy_admins for select to authenticated
  using ((select private.is_academy_admin()));

drop policy if exists guardian_registration_admin_read on public.guardian_registration_requests;
create policy guardian_registration_admin_read
  on public.guardian_registration_requests for select to authenticated
  using ((select private.is_academy_admin()));

drop policy if exists guardian_registration_public_insert on public.guardian_registration_requests;
create policy guardian_registration_public_insert
  on public.guardian_registration_requests for insert to anon, authenticated
  with check (
    status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and claimed_user_id is null
    and claimed_at is null
  );

drop policy if exists guardian_accounts_self_or_admin_read on public.guardian_accounts;
create policy guardian_accounts_self_or_admin_read
  on public.guardian_accounts for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_academy_admin()));

drop policy if exists guardian_student_requests_self_or_admin_read on public.guardian_student_requests;
create policy guardian_student_requests_self_or_admin_read
  on public.guardian_student_requests for select to authenticated
  using (guardian_user_id = (select auth.uid()) or (select private.is_academy_admin()));

drop policy if exists guardian_student_requests_approved_guardian_insert on public.guardian_student_requests;
create policy guardian_student_requests_approved_guardian_insert
  on public.guardian_student_requests for insert to authenticated
  with check (
    guardian_user_id = (select auth.uid())
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and (select private.is_approved_guardian())
  );

drop policy if exists guardian_students_self_or_admin_read on public.guardian_students;
create policy guardian_students_self_or_admin_read
  on public.guardian_students for select to authenticated
  using (guardian_user_id = (select auth.uid()) or (select private.is_academy_admin()));

drop policy if exists student_credential_admin_or_linked_guardian_read on public.student_credential;
create policy student_credential_admin_or_linked_guardian_read
  on public.student_credential for select to authenticated
  using ((select private.can_read_student(nis)));

-- Explicit grants. RLS determines which rows are visible; no public student data or direct status writes.
revoke all on public.academy_admins, public.guardian_registration_requests,
  public.guardian_accounts, public.guardian_student_requests, public.guardian_students
  from anon, authenticated;

grant select on public.academy_admins, public.guardian_accounts,
  public.guardian_student_requests, public.guardian_students to authenticated;

grant insert (requested_email, requester_name, requester_phone)
  on public.guardian_registration_requests to anon, authenticated;
grant select on public.guardian_registration_requests to authenticated;
grant insert (guardian_user_id, student_nis, relationship)
  on public.guardian_student_requests to authenticated;

grant select on public.student_credential to authenticated;
revoke all on public.student_credential from anon;

revoke all on function private.create_pending_guardian_account() from public, anon, authenticated;
revoke all on function private.consume_approved_guardian_invitation() from public, anon, authenticated;
revoke all on function private.authorize_guardian_email_change() from public, anon, authenticated;
grant execute on function private.is_academy_admin() to authenticated;
grant execute on function private.is_approved_guardian() to authenticated;
grant execute on function private.can_read_student(bigint) to authenticated;

revoke all on function public.admin_review_registration_request(uuid, boolean, text) from public, anon;
revoke all on function public.admin_review_guardian_account(uuid, boolean, text) from public, anon;
revoke all on function public.admin_review_guardian_student_request(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_registration_request(uuid, boolean, text) to authenticated;
grant execute on function public.admin_review_guardian_account(uuid, boolean, text) to authenticated;
grant execute on function public.admin_review_guardian_student_request(uuid, boolean, text) to authenticated;

-- BOOTSTRAP ADMIN (run separately after reviewing this migration):
-- If an Auth user already exists and has confirmed their email, add only that user's UUID:
-- insert into public.academy_admins (user_id)
-- select id from auth.users
-- where lower(email) = lower('ADMIN_EMAIL_HERE') and email_confirmed_at is not null
-- on conflict (user_id) do nothing;
-- If no Auth user exists, first insert an owner-approved request in SQL Editor, then register
-- and confirm that exact email before adding its UUID as admin. Example owner-only bootstrap:
-- insert into public.guardian_registration_requests
--   (requested_email, requester_name, status, reviewed_at, review_note)
-- values
--   ('admin@example.test', 'Admin simulasi', 'approved', now(), 'Owner bootstrap');
-- Never expose admin self-registration. The example email must be replaced before execution.

commit;

-- SIMULATION BEHAVIOR:
-- 1) An unauthenticated user can submit only an email-specific registration request.
-- 2) An admin approves it and sends an invitation through the Supabase Auth dashboard.
-- 3) The Auth trigger consumes the approved request; Supabase verifies the email.
-- 4) An admin separately approves the guardian account.
-- 5) The guardian requests access using NIS; an admin verifies and approves the link.
-- 6) An admin can read every student row; a guardian can read all columns only for linked students.
-- No fake student rows are inserted by this migration. Seed only synthetic test data after checking
-- all NOT NULL/unique constraints in student_credential. The legacy account.password table is untouched.
