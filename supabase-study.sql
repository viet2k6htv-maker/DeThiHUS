-- Study / revision feature. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- Safe to run more than once.

-- Per-question progress: the latest result for each question a member answered.
create table if not exists public.study_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  set_id text not null,
  question_id text not null,
  last_correct boolean not null,
  wrong_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, set_id, question_id)
);

-- One row per finished session (score history).
create table if not exists public.study_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  set_id text not null,
  mode text not null,
  score integer not null,
  total integer not null,
  created_at timestamptz not null default now()
);

create index if not exists study_attempts_user_set_idx on public.study_attempts (user_id, set_id, created_at desc);

alter table public.study_progress enable row level security;
alter table public.study_attempts enable row level security;

drop policy if exists "Members manage own progress" on public.study_progress;
create policy "Members manage own progress" on public.study_progress
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Members read own attempts" on public.study_attempts;
create policy "Members read own attempts" on public.study_attempts
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Members add own attempts" on public.study_attempts;
create policy "Members add own attempts" on public.study_attempts
  for insert to authenticated
  with check (auth.uid() = user_id);

grant select, insert, update, delete on table public.study_progress to authenticated;
grant select, insert on table public.study_attempts to authenticated;
