-- Assessment V2 Phase 1 — bookmarks + exposures (additive only).
-- Do not DELETE or truncate live Redis pools from this migration.

create table if not exists public.question_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  exam text,
  subject text,
  topic text,
  redis_key text,
  created_at timestamptz not null default now(),
  unique (user_id, question_id)
);

create table if not exists public.question_exposures (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null,
  exam text,
  subject text,
  topic text,
  redis_key text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  incorrect_count integer not null default 0 check (incorrect_count >= 0),
  last_result text,
  last_response_ms integer,
  difficulty text,
  updated_at timestamptz not null default now(),
  unique (user_id, question_id)
);

create index if not exists question_exposures_user_last_result_idx
  on public.question_exposures (user_id, last_result);

create index if not exists question_exposures_user_attempt_count_idx
  on public.question_exposures (user_id, attempt_count);

create index if not exists question_bookmarks_user_created_idx
  on public.question_bookmarks (user_id, created_at desc);

alter table public.question_bookmarks enable row level security;
alter table public.question_exposures enable row level security;

-- Own-row policies (idempotent via drop+create)
drop policy if exists "question_bookmarks select own" on public.question_bookmarks;
drop policy if exists "question_bookmarks insert own" on public.question_bookmarks;
drop policy if exists "question_bookmarks update own" on public.question_bookmarks;
drop policy if exists "question_bookmarks delete own" on public.question_bookmarks;

create policy "question_bookmarks select own" on public.question_bookmarks
  for select to authenticated using (user_id = auth.uid());
create policy "question_bookmarks insert own" on public.question_bookmarks
  for insert to authenticated with check (user_id = auth.uid());
create policy "question_bookmarks update own" on public.question_bookmarks
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "question_bookmarks delete own" on public.question_bookmarks
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "question_exposures select own" on public.question_exposures;
drop policy if exists "question_exposures insert own" on public.question_exposures;
drop policy if exists "question_exposures update own" on public.question_exposures;
drop policy if exists "question_exposures delete own" on public.question_exposures;

create policy "question_exposures select own" on public.question_exposures
  for select to authenticated using (user_id = auth.uid());
create policy "question_exposures insert own" on public.question_exposures
  for insert to authenticated with check (user_id = auth.uid());
create policy "question_exposures update own" on public.question_exposures
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "question_exposures delete own" on public.question_exposures
  for delete to authenticated using (user_id = auth.uid());
