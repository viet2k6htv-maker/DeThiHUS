-- Admin edits for documents shipped in catalog.json. Run once in Supabase SQL Editor.
create table if not exists public.exam_meta (
  file text primary key,
  title text,
  subject_code text,
  exam_type text,
  semester text,
  year text,
  updated_at timestamptz not null default now()
);
alter table public.exam_meta enable row level security;
drop policy if exists "Anyone reads exam meta" on public.exam_meta;
create policy "Anyone reads exam meta" on public.exam_meta for select using (true);
drop policy if exists "Admin writes exam meta" on public.exam_meta;
create policy "Admin writes exam meta" on public.exam_meta for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select on table public.exam_meta to anon, authenticated;
grant insert, update, delete on table public.exam_meta to authenticated;
grant update (title, subject_code, exam_type, semester, year) on table public.exams to authenticated;
