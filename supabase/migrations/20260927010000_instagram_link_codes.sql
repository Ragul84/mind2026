-- Link an Instagram account by public comment: the app shows a short code and
-- the student comments "@mindgains_ai link <code>" on any post. Needs no DMs.

create table if not exists public.instagram_link_codes (
  code text primary key,
  mindgains_user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists instagram_link_codes_user_idx on public.instagram_link_codes(mindgains_user_id);
alter table public.instagram_link_codes enable row level security;

-- Keep the retention job (cron "mindgains-instagram-retention") covering the new table.
create or replace function public.purge_instagram_expired_data()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.instagram_link_tokens where expires_at < now() - interval '1 day';
  delete from public.instagram_link_codes where expires_at < now() - interval '1 day';
  delete from public.instagram_media_intelligence where expires_at < now();
  delete from public.instagram_usage_reservations where usage_date < current_date - 2;
  delete from public.instagram_interactions where created_at < now() - interval '12 months';
  delete from public.instagram_identities i
  where i.mindgains_user_id is null
    and i.updated_at < now() - interval '12 months'
    and not exists (select 1 from public.instagram_interactions x where x.instagram_scoped_user_id = i.instagram_scoped_user_id);
$$;
