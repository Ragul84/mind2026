-- One row per day a learner opened the app. Feeds the real Mon-Sun dots in the day-streak popup
-- (the streak count alone can't show which days were active, because one missed day is forgiven).
create table if not exists public.user_active_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.user_active_days enable row level security;

drop policy if exists "own active days read" on public.user_active_days;
create policy "own active days read" on public.user_active_days
  for select using (auth.uid() = user_id);

drop policy if exists "own active days insert" on public.user_active_days;
create policy "own active days insert" on public.user_active_days
  for insert with check (auth.uid() = user_id);
