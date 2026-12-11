-- Holding area for the PreTest-bundle PYQ import. Nothing here is read by the app.
-- Rows are reviewed here, then promoted into the live PYQ tables in a separate, explicit step.
create table if not exists public.pyq_import_staging (
  id              text primary key,          -- 'pretest:<bundle id>:<exam>'
  bundle_id       text not null,             -- original bundle id (P0, H12, ...)
  exam            text not null,             -- 'UPSC' | 'TNPSC'
  years           int[] not null,
  papers          text[] not null,           -- paper labels this question appeared in
  paper_tag       text,
  paper_qno       int,
  subject         text not null,
  question_text   text not null,
  options         jsonb not null,            -- 4 or 5 strings, original order
  answer_index    int not null,
  answer_text     text not null,
  match_status    text not null default 'new', -- 'new' | 'possible_duplicate' (fuzzy hit in our bank)
  review_status   text not null default 'pending', -- 'pending' | 'approved' | 'rejected'
  review_note     text,
  imported_at     timestamptz not null default now()
);
create index if not exists pyq_import_staging_exam_idx on public.pyq_import_staging (exam, review_status);

-- Subject tags proposed for our existing untagged questions. Applied only after review.
create table if not exists public.pyq_tag_proposals (
  our_id          text primary key,
  bundle_id       text not null,
  proposed_subject text not null,
  review_status   text not null default 'pending',
  created_at      timestamptz not null default now()
);

-- Service role only: no anon/authenticated access.
alter table public.pyq_import_staging enable row level security;
alter table public.pyq_tag_proposals enable row level security;
revoke all on public.pyq_import_staging from anon, authenticated;
revoke all on public.pyq_tag_proposals from anon, authenticated;
