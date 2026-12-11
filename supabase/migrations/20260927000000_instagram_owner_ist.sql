-- Which creator's post a student tagged us under (for creator insights), and
-- daily limits that reset at midnight IST instead of midnight UTC.

alter table public.instagram_interactions
  add column if not exists media_owner_username text,
  add column if not exists media_permalink text;

create index if not exists instagram_interactions_owner_idx
  on public.instagram_interactions(media_owner_username) where media_owner_username is not null;

create or replace function public.reserve_instagram_usage(p_interaction_id uuid, p_instagram_user_id text, p_mindgains_user_id uuid, p_anonymous_limit integer, p_linked_free_limit integer, p_pro_limit integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_tier text := 'anonymous'; v_limit integer; v_used integer; v_existing uuid; v_today date := (now() at time zone 'Asia/Kolkata')::date;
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
