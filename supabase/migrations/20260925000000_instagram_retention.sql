-- Retention for Instagram MindGainsAI data, matching the public privacy policy
-- (mindgains.ai/privacy): interaction records kept up to 12 months; one-time
-- link tokens, quota reservations and cached media summaries removed once expired.

create or replace function public.purge_instagram_expired_data()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.instagram_link_tokens where expires_at < now() - interval '1 day';
  delete from public.instagram_media_intelligence where expires_at < now();
  delete from public.instagram_usage_reservations where usage_date < current_date - 2;
  -- Cascades to any remaining usage reservations for these interactions.
  delete from public.instagram_interactions where created_at < now() - interval '12 months';
  -- Unlinked identities with no activity in 12 months. Linked identities are
  -- removed through account deletion or unlinking instead.
  delete from public.instagram_identities i
  where i.mindgains_user_id is null
    and i.updated_at < now() - interval '12 months'
    and not exists (select 1 from public.instagram_interactions x where x.instagram_scoped_user_id = i.instagram_scoped_user_id);
$$;

revoke all on function public.purge_instagram_expired_data() from public, anon, authenticated;

select cron.unschedule('mindgains-instagram-retention')
where exists (select 1 from cron.job where jobname = 'mindgains-instagram-retention');

select cron.schedule(
  'mindgains-instagram-retention',
  '15 21 * * *', -- daily, 02:45 IST
  $$select public.purge_instagram_expired_data();$$
);
