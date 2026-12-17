-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.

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
  created_at timestamptz not null default now()
);

alter table public.exams enable row level security;

create policy "Anyone can view exams" on public.exams
  for select using (true);
create policy "Logged-in users can add their own exams" on public.exams
  for insert to authenticated with check (auth.uid() = uploader_id);
create policy "Owners can delete their exams" on public.exams
  for delete to authenticated using (auth.uid() = uploader_id);

-- Public storage bucket for the files
insert into storage.buckets (id, name, public)
values ('exams', 'exams', true)
on conflict (id) do nothing;

create policy "Anyone can read exam files" on storage.objects
  for select using (bucket_id = 'exams');
create policy "Logged-in users can upload to their folder" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'exams' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Owners can delete their files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'exams' and (storage.foldername(name))[1] = auth.uid()::text);
