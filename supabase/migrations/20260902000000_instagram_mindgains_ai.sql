-- Server-owned Instagram integration state. No client policies are granted.
create table if not exists public.instagram_identities (
  id uuid primary key default gen_random_uuid(),
  instagram_scoped_user_id text not null unique,
  username text,
  mindgains_user_id uuid references auth.users(id) on delete set null,
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists instagram_identities_one_link_per_user
  on public.instagram_identities(mindgains_user_id) where mindgains_user_id is not null;

create table if not exists public.instagram_interactions (
  id uuid primary key default gen_random_uuid(),
  external_event_id text not null unique,
  instagram_scoped_user_id text not null,
  mindgains_user_id uuid references auth.users(id) on delete set null,
  surface text not null check (surface in ('comment', 'dm')),
  comment_id text,
  media_id text,
  raw_prompt text not null,
  normalized_prompt text not null,
  intent text,
  media_required boolean not null default false,
  media_access_state text,
  media_cache_hit boolean not null default false,
  response_status text not null default 'received' check (response_status in ('received', 'processing', 'sent', 'failed', 'ignored', 'limited')),
  reply_id text,
  usage_counted boolean not null default false,
  provider text,
  model text,
  latency_ms integer,
  error_category text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists instagram_interactions_identity_day_idx on public.instagram_interactions(instagram_scoped_user_id, created_at desc);
create index if not exists instagram_interactions_media_idx on public.instagram_interactions(media_id) where media_id is not null;

create table if not exists public.instagram_usage_reservations (
  interaction_id uuid primary key references public.instagram_interactions(id) on delete cascade,
  instagram_scoped_user_id text not null,
  usage_date date not null default current_date,
  tier text not null check (tier in ('anonymous', 'free', 'pro')),
  status text not null default 'reserved' check (status in ('reserved', 'sent', 'released')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists instagram_usage_reservations_lookup_idx on public.instagram_usage_reservations(instagram_scoped_user_id, usage_date, status);

create table if not exists public.instagram_media_intelligence (
  platform text not null default 'instagram',
  media_id text not null,
  media_type text,
  summary text,
  transcript text,
  spoken_claims jsonb not null default '[]'::jsonb,
  visible_text jsonb not null default '[]'::jsonb,
  topics jsonb not null default '[]'::jsonb,
  educational_concepts jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  provider text not null,
  model text,
  analyzed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key(platform, media_id)
);

create table if not exists public.instagram_link_tokens (
  id uuid primary key default gen_random_uuid(),
  instagram_scoped_user_id text not null references public.instagram_identities(instagram_scoped_user_id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.instagram_identities enable row level security;
alter table public.instagram_interactions enable row level security;
alter table public.instagram_usage_reservations enable row level security;
alter table public.instagram_media_intelligence enable row level security;
alter table public.instagram_link_tokens enable row level security;

-- An atomic reservation prevents concurrent webhooks from exceeding the quota;
-- it becomes billable only when mark_instagram_interaction_sent succeeds.
create or replace function public.reserve_instagram_usage(p_interaction_id uuid, p_instagram_user_id text, p_mindgains_user_id uuid, p_anonymous_limit integer, p_linked_free_limit integer, p_pro_limit integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_tier text := 'anonymous'; v_limit integer; v_used integer; v_existing uuid; v_today date := current_date;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  if p_mindgains_user_id is not null then
    select case when subscription_tier::text in ('pro','pro_monthly','pro_annual') then 'pro' else 'free' end into v_tier from public.user_profiles where id = p_mindgains_user_id;
    v_tier := coalesce(v_tier, 'free');
  end if;
  v_limit := greatest(0, case v_tier when 'pro' then p_pro_limit when 'free' then p_linked_free_limit else p_anonymous_limit end);
  perform pg_advisory_xact_lock(hashtext(p_instagram_user_id || ':' || v_today::text));
  select interaction_id into v_existing from public.instagram_usage_reservations where interaction_id = p_interaction_id;
  if v_existing is not null then return jsonb_build_object('allowed', true, 'tier', v_tier, 'limit', v_limit); end if;
  update public.instagram_usage_reservations set status = 'released' where instagram_scoped_user_id = p_instagram_user_id and usage_date = v_today and status = 'reserved' and expires_at < now();
  select count(*) into v_used from public.instagram_usage_reservations where instagram_scoped_user_id = p_instagram_user_id and usage_date = v_today and status in ('reserved','sent');
  if v_used >= v_limit then return jsonb_build_object('allowed', false, 'tier', v_tier, 'used', v_used, 'limit', v_limit); end if;
  insert into public.instagram_usage_reservations(interaction_id, instagram_scoped_user_id, usage_date, tier, expires_at) values (p_interaction_id, p_instagram_user_id, v_today, v_tier, now() + interval '10 minutes');
  return jsonb_build_object('allowed', true, 'tier', v_tier, 'used', v_used, 'limit', v_limit);
end $$;

create or replace function public.mark_instagram_interaction_sent(p_interaction_id uuid, p_reply_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Service role required'; end if;
  update public.instagram_usage_reservations set status = 'sent', sent_at = now() where interaction_id = p_interaction_id and status = 'reserved';
  update public.instagram_interactions set response_status = 'sent', reply_id = p_reply_id, usage_counted = true, updated_at = now() where id = p_interaction_id;
end $$;
revoke all on function public.reserve_instagram_usage(uuid,text,uuid,integer,integer,integer) from public;
revoke all on function public.mark_instagram_interaction_sent(uuid,text) from public;
grant execute on function public.reserve_instagram_usage(uuid,text,uuid,integer,integer,integer) to service_role;
grant execute on function public.mark_instagram_interaction_sent(uuid,text) to service_role;
