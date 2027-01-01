-- Optional tables for Exam Builder: shared saved AI/Forecast papers & Admin custom blueprint questions.
-- Run once in Supabase SQL Editor.

create table if not exists public.generated_exams (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null,
  mode text not null,
  payload jsonb not null,
  creator_id uuid references auth.users(id) on delete set null,
  creator_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.blueprint_questions (
  id uuid primary key default gen_random_uuid(),
  blueprint_id text not null,
  slot_index integer not null,
  pattern text not null,
  years integer[] not null default '{}',
  q text not null,
  answer text not null,
  created_at timestamptz not null default now()
);

alter table public.generated_exams enable row level security;
alter table public.blueprint_questions enable row level security;

drop policy if exists "Anyone reads generated exams" on public.generated_exams;
create policy "Anyone reads generated exams" on public.generated_exams for select using (true);
drop policy if exists "Members save generated exams" on public.generated_exams;
create policy "Members save generated exams" on public.generated_exams
  for insert to authenticated with check (auth.uid() = creator_id and public.is_not_banned());

drop policy if exists "Anyone reads blueprint questions" on public.blueprint_questions;
create policy "Anyone reads blueprint questions" on public.blueprint_questions for select using (true);
drop policy if exists "Admin adds blueprint questions" on public.blueprint_questions;
create policy "Admin adds blueprint questions" on public.blueprint_questions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on table public.generated_exams to anon, authenticated;
grant insert on table public.generated_exams to authenticated;
grant select on table public.blueprint_questions to anon, authenticated;
grant insert, update, delete on table public.blueprint_questions to authenticated;
