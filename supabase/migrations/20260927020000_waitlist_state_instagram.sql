-- The /get early-access form sends `state`, which the table never had, so every
-- signup from it failed. Also store the student's Instagram username: registered
-- handles get more daily @mindgains_ai answers (see instagram-webhook).

alter table public.waitlist
  add column if not exists state text,
  add column if not exists instagram_handle text;

create index if not exists waitlist_instagram_handle_idx
  on public.waitlist (lower(instagram_handle)) where instagram_handle is not null;
