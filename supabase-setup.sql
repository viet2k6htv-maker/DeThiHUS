-- Run this in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run more than once.
-- Admin email configured below: viet9a1k57@gmail.com

-- 1. User profiles table (mirrors auth.users so Admin can view & ban/unban accounts)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  banned boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Automatically create a profile whenever someone signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    case when lower(new.email) = 'viet9a1k57@gmail.com' then 'admin' else 'user' end
  )
  on conflict (id) do update
    set email = excluded.email,
        role = case when lower(excluded.email) = 'viet9a1k57@gmail.com' then 'admin' else public.profiles.role end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles if any accounts were created before running this script
insert into public.profiles (id, email, name, role, created_at)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
  case when lower(u.email) = 'viet9a1k57@gmail.com' then 'admin' else 'user' end,
  u.created_at
from auth.users u
on conflict (id) do update
  set role = case when lower(excluded.email) = 'viet9a1k57@gmail.com' then 'admin' else public.profiles.role end;

-- Helper functions for RLS policies
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and not banned
  );
$$;

create or replace function public.is_not_banned()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and not banned
  );
$$;

drop policy if exists "Users read own profile or admin reads all" on public.profiles;
create policy "Users read own profile or admin reads all" on public.profiles
  for select to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Admin can update profiles" on public.profiles;
create policy "Admin can update profiles" on public.profiles
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 2. Exams table (with pending/approved moderation)
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject_code text not null,
  semester text not null,
  year text not null,
  exam_type text not null,
  description text,
  file_path text not null,
  file_name text not null,
  uploader_id uuid not null references auth.users(id) on delete cascade,
  uploader_name text,
  status text not null default 'pending' check (status in ('pending', 'approved')),
  created_at timestamptz not null default now()
);

alter table public.exams add column if not exists status text not null default 'pending';
alter table public.exams enable row level security;

drop policy if exists "Anyone can view exams" on public.exams;
drop policy if exists "View approved, own, or admin all" on public.exams;
create policy "View approved, own, or admin all" on public.exams
  for select
  using (status = 'approved' or auth.uid() = uploader_id or public.is_admin());

drop policy if exists "Logged-in users can add their own exams" on public.exams;
drop policy if exists "Active users can upload exams" on public.exams;
create policy "Active users can upload exams" on public.exams
  for insert to authenticated
  with check (
    auth.uid() = uploader_id
    and public.is_not_banned()
    and (status = 'pending' or public.is_admin())
  );

drop policy if exists "Admin can update exams" on public.exams;
create policy "Admin can update exams" on public.exams
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Owners can delete their exams" on public.exams;
drop policy if exists "Owners or admin can delete exams" on public.exams;
create policy "Owners or admin can delete exams" on public.exams
  for delete to authenticated
  using (auth.uid() = uploader_id or public.is_admin());

-- 3. Public storage bucket for exam files
insert into storage.buckets (id, name, public)
values ('exams', 'exams', true)
on conflict (id) do nothing;

drop policy if exists "Anyone can read exam files" on storage.objects;
create policy "Anyone can read exam files" on storage.objects
  for select using (bucket_id = 'exams');

drop policy if exists "Logged-in users can upload to their folder" on storage.objects;
create policy "Logged-in users can upload to their folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'exams'
    and public.is_not_banned()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Owners can delete their files" on storage.objects;
drop policy if exists "Owners or admin can delete files" on storage.objects;
create policy "Owners or admin can delete files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'exams'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

-- 4. Explicit table & function grants for Supabase API roles (anon / authenticated)
grant usage on schema public to anon, authenticated;
grant select on table public.exams to anon, authenticated;
grant insert, update, delete on table public.exams to authenticated;
grant select on table public.profiles to anon, authenticated;
grant update (banned, role, name) on table public.profiles to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_not_banned() to anon, authenticated;
