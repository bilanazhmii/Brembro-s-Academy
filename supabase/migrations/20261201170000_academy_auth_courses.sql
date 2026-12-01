-- Brembo Academy: per-person Supabase Auth accounts and row-level protected course data.
-- Apply this migration using the Supabase SQL Editor or Supabase CLI.

create table public.allowed_email_domains (
  domain text primary key check (
    domain = lower(domain)
    and position('@' in domain) = 0
    and position('.' in domain) > 0
  ),
  created_at timestamptz not null default now()
);

alter table public.allowed_email_domains enable row level security;
revoke all on public.allowed_email_domains from anon, authenticated;

create or replace function public.enforce_allowed_email_domain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  email_domain text;
begin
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

create trigger enforce_brembo_academy_email_domain
before insert on auth.users
for each row execute function public.enforce_allowed_email_domain();

create trigger enforce_brembo_academy_email_domain_update
before update of email on auth.users
for each row execute function public.enforce_allowed_email_domain();

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create or replace function public.create_academy_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '')
  )
  on conflict (user_id) do nothing;

  return new;
end;
$function$;

create trigger create_brembo_academy_profile
 after insert on auth.users
 for each row execute function public.create_academy_profile();

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  format text,
  start_date timestamptz,
  capacity integer check (capacity is null or capacity >= 0),
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);

create index courses_published_start_date_idx
  on public.courses (start_date asc nulls last)
  where is_published = true;

create table public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete restrict,
  user_id uuid not null references auth.users (id) on delete cascade,
  registered_at timestamptz not null default now(),
  constraint course_enrollments_one_per_user unique (course_id, user_id)
);

create index course_enrollments_user_id_idx
  on public.course_enrollments (user_id, registered_at desc);

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.course_enrollments enable row level security;

create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can update their own display name"
  on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Signed-in users can read published courses"
  on public.courses for select to authenticated
  using (is_published = true);

create policy "Users can read their own enrollments"
  on public.course_enrollments for select to authenticated
  using (user_id = (select auth.uid()));

-- No direct client insert/update/delete grants are given for enrollments.
grant select, update (display_name) on public.profiles to authenticated;
grant select on public.courses to authenticated;
grant select on public.course_enrollments to authenticated;

create or replace function public.register_for_course(p_course_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid;
  course_capacity integer;
  enrollment_count bigint;
begin
  current_user_id := auth.uid();
  if current_user_id is null then
    return jsonb_build_object('status', 'unauthenticated');
  end if;

  -- Lock the course row so concurrent signups cannot overrun its capacity.
  select course.capacity
    into course_capacity
    from public.courses as course
   where course.id = p_course_id
     and course.is_published = true
   for update;

  if not found then
    return jsonb_build_object('status', 'unavailable');
  end if;

  if exists (
    select 1
      from public.course_enrollments as enrollment
     where enrollment.course_id = p_course_id
       and enrollment.user_id = current_user_id
  ) then
    return jsonb_build_object('status', 'already_registered');
  end if;

  select count(*)
    into enrollment_count
    from public.course_enrollments as enrollment
   where enrollment.course_id = p_course_id;

  if course_capacity is not null and enrollment_count >= course_capacity then
    return jsonb_build_object('status', 'full');
  end if;

  insert into public.course_enrollments (course_id, user_id)
  values (p_course_id, current_user_id);

  return jsonb_build_object('status', 'registered');
end;
$function$;

revoke all on function public.register_for_course(uuid) from public, anon;
grant execute on function public.register_for_course(uuid) to authenticated;
