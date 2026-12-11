-- MindGains Assessment V2 - Phase 2: serious Test Series + analytics.
-- Additive to Phase 1. Frozen answer keys remain service-side. All ranked scoring
-- is computed by PostgreSQL against the immutable test-version snapshot.

create table if not exists public.test_series (
  id uuid primary key default gen_random_uuid(),
  exam text not null,
  target_year int,
  title text not null,
  description text not null default '',
  series_type text not null default 'complete'
    check (series_type in ('complete','foundation','sectional','ca','mixed')),
  language text not null default 'en',
  status text not null default 'draft'
    check (status in ('draft','published','archived')),
  availability text not null default 'always'
    check (availability in ('always','scheduled')),
  starts_at timestamptz,
  ends_at timestamptz,
  sort_order int not null default 0,
  syllabus_coverage jsonb not null default '[]'::jsonb,
  test_count int not null default 0 check (test_count >= 0),
  total_duration_min int not null default 0 check (total_duration_min >= 0),
  is_free boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (availability <> 'scheduled' or (starts_at is not null and ends_at is not null and ends_at > starts_at))
);

create index if not exists test_series_catalog_idx
  on public.test_series (exam, language, status, sort_order);

create table if not exists public.test_blueprints (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  exam text not null,
  title text not null,
  question_count int not null check (question_count > 0),
  duration_min int not null check (duration_min > 0),
  marks_per_question numeric not null default 1 check (marks_per_question > 0),
  negative_mark numeric not null default 0 check (negative_mark >= 0),
  sectional_timing boolean not null default false,
  sections jsonb not null default '[]'::jsonb,
  subject_distribution jsonb not null default '{}'::jsonb,
  topic_distribution jsonb not null default '{}'::jsonb,
  difficulty_distribution jsonb not null default '{}'::jsonb,
  format_distribution jsonb not null default '{}'::jsonb,
  pyq_inspired_share numeric not null default 0 check (pyq_inspired_share between 0 and 1),
  current_affairs_share numeric not null default 0 check (current_affairs_share between 0 and 1),
  static_vs_current jsonb not null default '{}'::jsonb,
  provenance_requirements jsonb not null default '{}'::jsonb,
  exclusion_rules jsonb not null default '{}'::jsonb,
  min_qa_status text not null default 'legacy_unverified'
    check (min_qa_status in ('legacy_unverified','verified','gold')),
  duplicate_family_limit int not null default 2 check (duplicate_family_limit > 0),
  historical_weighting boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tests (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.test_series(id) on delete cascade,
  slug text not null,
  title text not null,
  description text not null default '',
  instructions text not null default '',
  test_type text not null check (test_type in (
    'topic','chapter','subject','sectional','mini_mock','full_mock',
    'pyq_paper','current_affairs','revision'
  )),
  language text not null default 'en',
  sort_order int not null default 0,
  status text not null default 'draft'
    check (status in ('draft','published','archived')),
  creation_mode text not null check (creation_mode in ('frozen','blueprint')),
  blueprint_id uuid references public.test_blueprints(id) on delete set null,
  mock_config_exam_id text,
  question_count int not null default 0 check (question_count >= 0),
  duration_min int not null default 0 check (duration_min >= 0),
  max_marks numeric not null default 0 check (max_marks >= 0),
  marks_per_question numeric not null default 1 check (marks_per_question > 0),
  negative_mark numeric not null default 0 check (negative_mark >= 0),
  sectional_timing boolean not null default false,
  sections_layout jsonb not null default '[]'::jsonb,
  ca_cadence text check (ca_cadence is null or ca_cadence in ('daily','weekly','monthly')),
  rank_eligible boolean not null default false,
  rank_policy text not null default 'first_attempt'
    check (rank_policy in ('first_attempt','best_attempt')),
  published_version int,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (series_id, slug),
  check (not rank_eligible or creation_mode = 'frozen'),
  check (not rank_eligible or rank_policy = 'first_attempt'),
  check (test_type <> 'current_affairs' or ca_cadence is not null)
);

create index if not exists tests_series_catalog_idx
  on public.tests (series_id, status, sort_order);

create table if not exists public.test_versions (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id) on delete cascade,
  version int not null check (version >= 1),
  status text not null default 'draft'
    check (status in ('draft','published','superseded')),
  published_at timestamptz,
  question_ids text[] not null default '{}',
  -- Private payload: includes answer keys and review explanations.
  question_snapshot jsonb not null default '[]'::jsonb,
  marking_rules jsonb not null default '{}'::jsonb,
  duration_min int not null check (duration_min > 0),
  blueprint_snapshot jsonb,
  validation_report jsonb not null default '{}'::jsonb,
  content_hash text not null,
  created_at timestamptz not null default now(),
  unique (test_id, version),
  unique (test_id, content_hash),
  check (jsonb_typeof(question_snapshot) = 'array'),
  check (cardinality(question_ids) = jsonb_array_length(question_snapshot))
);

create unique index if not exists test_versions_one_published_idx
  on public.test_versions (test_id) where status = 'published';
create index if not exists test_versions_test_status_idx
  on public.test_versions (test_id, status, version desc);

-- Editorially pre-generated variants for unlimited blueprint practice. These
-- are unranked and are never readable directly by app clients.
create table if not exists public.test_blueprint_paper_variants (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id) on delete cascade,
  test_version_id uuid not null references public.test_versions(id) on delete cascade,
  variant_no int not null check (variant_no > 0),
  question_ids text[] not null,
  question_snapshot jsonb not null,
  content_hash text not null,
  validation_report jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (test_version_id, variant_no),
  unique (test_version_id, content_hash),
  check (jsonb_typeof(question_snapshot) = 'array'),
  check (cardinality(question_ids) = jsonb_array_length(question_snapshot))
);

create table if not exists public.test_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  series_id uuid not null references public.test_series(id) on delete cascade,
  test_id uuid not null references public.tests(id) on delete cascade,
  test_version_id uuid not null references public.test_versions(id) on delete restrict,
  version int not null,
  attempt_number int not null check (attempt_number > 0),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  duration_sec int not null default 0 check (duration_sec >= 0),
  status text not null default 'in_progress'
    check (status in ('in_progress','submitted','auto_submitted','abandoned')),
  server_deadline_at timestamptz not null,
  answers jsonb not null default '{}'::jsonb,
  current_question_index int not null default 0 check (current_question_index >= 0),
  marked_question_ids text[] not null default '{}',
  active_section_index int not null default 0 check (active_section_index >= 0),
  section_deadline_at timestamptz,
  locked_section_ids text[] not null default '{}',
  last_heartbeat_at timestamptz not null default now(),
  correctness jsonb not null default '{}'::jsonb,
  gross_marks numeric not null default 0,
  negative_marks numeric not null default 0 check (negative_marks >= 0),
  net_score numeric not null default 0,
  max_marks numeric not null default 0 check (max_marks >= 0),
  section_scores jsonb not null default '[]'::jsonb,
  subject_scores jsonb not null default '[]'::jsonb,
  topic_scores jsonb not null default '[]'::jsonb,
  speed_bands jsonb not null default '{}'::jsonb,
  attempted int not null default 0 check (attempted >= 0),
  correct int not null default 0 check (correct >= 0),
  wrong int not null default 0 check (wrong >= 0),
  skipped int not null default 0 check (skipped >= 0),
  accuracy numeric not null default 0 check (accuracy between 0 and 1),
  percentage numeric not null default 0,
  is_rank_counting boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, test_id, version, attempt_number)
);

create unique index if not exists test_attempts_one_live_idx
  on public.test_attempts (user_id, test_id, version) where status = 'in_progress';
create index if not exists test_attempts_user_test_idx
  on public.test_attempts (user_id, test_id, attempt_number desc);
create index if not exists test_attempts_rank_idx
  on public.test_attempts (test_id, version, net_score desc, duration_sec asc, submitted_at asc, id)
  where is_rank_counting and status in ('submitted','auto_submitted');
create index if not exists test_attempts_series_user_idx
  on public.test_attempts (user_id, series_id, submitted_at desc);

create table if not exists public.test_attempt_question_responses (
  attempt_id uuid not null references public.test_attempts(id) on delete cascade,
  question_id text not null,
  position int not null check (position >= 0),
  section_key text not null default 'main',
  subject text not null default 'Unclassified',
  topic text not null default 'Unclassified',
  difficulty text,
  selected_index int,
  correct_index int not null,
  is_correct boolean,
  is_skipped boolean not null,
  response_ms int check (response_ms is null or response_ms >= 0),
  changed_count int not null default 0 check (changed_count >= 0),
  marked_for_review boolean not null default false,
  marks_awarded numeric not null default 0,
  speed_band text check (speed_band is null or speed_band in (
    'fast_correct','slow_correct','fast_wrong','slow_wrong'
  )),
  created_at timestamptz not null default now(),
  primary key (attempt_id, question_id),
  unique (attempt_id, position)
);

-- Exact generated paper used by an attempt. Frozen attempts read the immutable
-- test_versions snapshot and therefore do not duplicate it here.
create table if not exists public.test_attempt_papers (
  attempt_id uuid primary key references public.test_attempts(id) on delete cascade,
  variant_id uuid references public.test_blueprint_paper_variants(id) on delete restrict,
  question_ids text[] not null,
  question_snapshot jsonb not null,
  content_hash text not null,
  created_at timestamptz not null default now(),
  check (jsonb_typeof(question_snapshot) = 'array'),
  check (cardinality(question_ids) = jsonb_array_length(question_snapshot))
);

create index if not exists test_responses_topic_idx
  on public.test_attempt_question_responses (topic, is_correct, created_at desc);
create index if not exists test_responses_subject_idx
  on public.test_attempt_question_responses (subject, is_correct, created_at desc);

create table if not exists public.learner_readiness_signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam text not null,
  signal_key text not null,
  signal_value numeric not null default 0,
  evidence_count int not null default 0 check (evidence_count >= 0),
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, exam, signal_key)
);

comment on table public.learner_readiness_signals is
  'Phase 3 input only. Phase 2 must not display a synthetic readiness percentage.';
comment on column public.test_versions.question_snapshot is
  'Private immutable paper with answer keys. Never grant direct client SELECT.';

create or replace function public.protect_published_test_content()
returns trigger language plpgsql set search_path=public as $$
begin
  if tg_table_name='test_versions' then
    if tg_op='DELETE' and (old.status='published' or exists(select 1 from public.test_attempts where test_version_id=old.id)) then
      raise exception 'published or attempted test versions cannot be deleted';
    end if;
    if tg_op='UPDATE' and (old.status='published' or exists(select 1 from public.test_attempts where test_version_id=old.id)) and (
      new.question_ids is distinct from old.question_ids or
      new.question_snapshot is distinct from old.question_snapshot or
      new.marking_rules is distinct from old.marking_rules or
      new.duration_min is distinct from old.duration_min or
      new.blueprint_snapshot is distinct from old.blueprint_snapshot or
      new.content_hash is distinct from old.content_hash
    ) then raise exception 'published or attempted test content is immutable; create a new version'; end if;
  elsif tg_table_name='test_blueprint_paper_variants' then
    if exists(select 1 from public.test_versions v where v.id=old.test_version_id and v.status in ('published','superseded'))
      or exists(select 1 from public.test_attempt_papers p where p.variant_id=old.id) then
      raise exception 'published or attempted blueprint variants are immutable';
    end if;
  end if;
  return case when tg_op='DELETE' then old else new end;
end;
$$;

drop trigger if exists test_versions_immutable_trigger on public.test_versions;
create trigger test_versions_immutable_trigger before update or delete on public.test_versions
for each row execute function public.protect_published_test_content();
drop trigger if exists test_variants_immutable_trigger on public.test_blueprint_paper_variants;
create trigger test_variants_immutable_trigger before update or delete on public.test_blueprint_paper_variants
for each row execute function public.protect_published_test_content();

alter table public.test_series enable row level security;
alter table public.test_blueprints enable row level security;
alter table public.tests enable row level security;
alter table public.test_versions enable row level security;
alter table public.test_attempts enable row level security;
alter table public.test_attempt_question_responses enable row level security;
alter table public.test_blueprint_paper_variants enable row level security;
alter table public.test_attempt_papers enable row level security;
alter table public.learner_readiness_signals enable row level security;

drop policy if exists "test_series_public_read" on public.test_series;
create policy "test_series_public_read" on public.test_series
  for select to authenticated, anon using (
    status = 'published' and
    (availability = 'always' or (starts_at <= now() and ends_at > now()))
  );

drop policy if exists "tests_public_read" on public.tests;
create policy "tests_public_read" on public.tests
  for select to authenticated, anon using (
    status = 'published' and exists (
      select 1 from public.test_series s where s.id = series_id and s.status = 'published'
        and (s.availability = 'always' or (s.starts_at <= now() and s.ends_at > now()))
    )
  );

drop policy if exists "test_attempts_select_own" on public.test_attempts;
create policy "test_attempts_select_own" on public.test_attempts
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "test_responses_select_own_submitted" on public.test_attempt_question_responses;
create policy "test_responses_select_own_submitted" on public.test_attempt_question_responses
  for select to authenticated using (exists (
    select 1 from public.test_attempts a where a.id = attempt_id and a.user_id = auth.uid()
      and a.status in ('submitted','auto_submitted')
  ));

drop policy if exists "readiness_select_own" on public.learner_readiness_signals;
create policy "readiness_select_own" on public.learner_readiness_signals
  for select to authenticated using (user_id = auth.uid());

revoke all on public.test_blueprints, public.test_versions,
  public.test_blueprint_paper_variants, public.test_attempt_papers from anon, authenticated;
revoke insert, update, delete on public.test_series, public.tests from anon, authenticated;
revoke insert, update, delete on public.test_attempts from anon, authenticated;
revoke all on public.test_attempt_question_responses from anon, authenticated;
grant select on public.test_series, public.tests to anon, authenticated, service_role;
grant select on public.test_attempts to authenticated, service_role;
grant select on public.test_attempt_question_responses to authenticated, service_role;
grant all on public.test_series, public.tests, public.test_blueprints, public.test_versions,
  public.test_blueprint_paper_variants, public.test_attempts, public.test_attempt_papers,
  public.test_attempt_question_responses, public.learner_readiness_signals
  to service_role;

create or replace function public.private_sanitized_test_paper(p_snapshot jsonb)
returns jsonb language sql immutable security definer set search_path = public as $$
  select coalesce(jsonb_agg(
    q - array[
      'answer_index','answer_key','correct_index','correct_answer','answer',
      'explanation','explanation_why','explanation_trap','why_correct','why_wrong',
      'textbook_citation','source_refs'
    ]::text[] order by ord
  ), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_snapshot, '[]'::jsonb)) with ordinality as x(q, ord);
$$;
revoke all on function public.private_sanitized_test_paper(jsonb) from public, anon, authenticated;

create or replace function public.private_attempt_rank(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_a public.test_attempts%rowtype;
  v_rank int;
  v_total int := 0;
  v_percentile numeric;
begin
  select * into v_a from public.test_attempts where id = p_attempt_id;
  if not found then raise exception 'attempt not found'; end if;
  if v_a.is_rank_counting and v_a.status in ('submitted','auto_submitted') then
    select count(*)::int into v_total from public.test_attempts
    where test_id = v_a.test_id and version = v_a.version
      and is_rank_counting and status in ('submitted','auto_submitted');
    select 1 + count(*)::int into v_rank from public.test_attempts a
    where a.test_id = v_a.test_id and a.version = v_a.version
      and a.is_rank_counting and a.status in ('submitted','auto_submitted') and (
        a.net_score > v_a.net_score or
        (a.net_score = v_a.net_score and a.duration_sec < v_a.duration_sec) or
        (a.net_score = v_a.net_score and a.duration_sec = v_a.duration_sec and a.submitted_at < v_a.submitted_at) or
        (a.net_score = v_a.net_score and a.duration_sec = v_a.duration_sec and a.submitted_at = v_a.submitted_at and a.id < v_a.id)
      );
    v_percentile := case when v_total = 1 then 100
      else round(((v_total - v_rank)::numeric / greatest(v_total - 1, 1)::numeric) * 100, 2) end;
  end if;
  return jsonb_build_object('rank',v_rank,'percentile',v_percentile,
    'total_participants',v_total,'is_rank_counting',v_a.is_rank_counting);
end;
$$;
revoke all on function public.private_attempt_rank(uuid) from public, anon, authenticated;

create or replace function public.get_test_series_attempt_result(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_a public.test_attempts%rowtype;
  v_test public.tests%rowtype;
  v_rank jsonb;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  select * into v_a from public.test_attempts where id=p_attempt_id and user_id=v_user;
  if not found then raise exception 'attempt not found'; end if;
  if v_a.status not in ('submitted','auto_submitted') then raise exception 'attempt not submitted'; end if;
  select * into v_test from public.tests where id=v_a.test_id;
  v_rank := public.private_attempt_rank(p_attempt_id);
  return jsonb_build_object(
    'attempt',to_jsonb(v_a)-array['answers','correctness']::text[],
    'test',to_jsonb(v_test)-array['metadata','blueprint_id']::text[],
    'rank',v_rank
  );
end;
$$;

create or replace function public.start_test_series_attempt(p_test_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_test public.tests%rowtype;
  v_series public.test_series%rowtype;
  v_ver public.test_versions%rowtype;
  v_existing public.test_attempts%rowtype;
  v_attempt_no int;
  v_attempt_id uuid;
  v_deadline timestamptz;
  v_rank_counting boolean := false;
  v_snapshot jsonb;
  v_variant public.test_blueprint_paper_variants%rowtype;
  v_variant_count int := 0;
  v_section_deadline timestamptz;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_test_id::text, 0));
  select * into v_test from public.tests where id=p_test_id and status='published';
  if not found then raise exception 'test unavailable'; end if;
  select * into v_series from public.test_series where id=v_test.series_id and status='published';
  if not found then raise exception 'series unavailable'; end if;
  if v_series.availability='scheduled' and not (v_series.starts_at<=now() and v_series.ends_at>now()) then
    raise exception 'series outside availability window';
  end if;
  if v_test.published_version is null then raise exception 'test has no published version'; end if;
  select * into v_ver from public.test_versions
    where test_id=p_test_id and version=v_test.published_version and status='published';
  if not found then raise exception 'published version unavailable'; end if;

  select * into v_existing from public.test_attempts
    where user_id=v_user and test_id=p_test_id and version=v_ver.version and status='in_progress'
    order by started_at desc limit 1;
  if found then
    select coalesce(ap.question_snapshot,v_ver.question_snapshot) into v_snapshot
    from (select 1) seed left join public.test_attempt_papers ap on ap.attempt_id=v_existing.id;
    return jsonb_build_object(
      'attempt_id',v_existing.id,'attempt_number',v_existing.attempt_number,
      'server_deadline_at',v_existing.server_deadline_at,'is_rank_counting',v_existing.is_rank_counting,
      'server_now',now(),
      'version',v_existing.version,'resumed',true,'answers',v_existing.answers,
      'current_question_index',v_existing.current_question_index,
      'marked_question_ids',to_jsonb(v_existing.marked_question_ids),
      'active_section_index',v_existing.active_section_index,
      'section_deadline_at',v_existing.section_deadline_at,
      'locked_section_ids',to_jsonb(v_existing.locked_section_ids),
      'paper',public.private_sanitized_test_paper(v_snapshot),
      'marking_rules',v_ver.marking_rules,
      'test',to_jsonb(v_test)-array['metadata','blueprint_id']::text[]
    );
  end if;

  select coalesce(max(attempt_number),0)+1 into v_attempt_no
  from public.test_attempts where user_id=v_user and test_id=p_test_id;
  if v_test.creation_mode='blueprint' then
    select count(*)::int into v_variant_count from public.test_blueprint_paper_variants
      where test_version_id=v_ver.id;
    if v_variant_count=0 then raise exception 'blueprint test has no validated paper variants'; end if;
    select * into v_variant from public.test_blueprint_paper_variants
      where test_version_id=v_ver.id order by variant_no
      offset mod(v_attempt_no-1,v_variant_count) limit 1;
    v_snapshot:=v_variant.question_snapshot;
  else
    v_snapshot:=v_ver.question_snapshot;
  end if;
  v_rank_counting := v_test.rank_eligible and v_test.creation_mode='frozen'
    and v_test.rank_policy='first_attempt' and v_attempt_no=1;
  v_deadline := now()+make_interval(mins=>v_ver.duration_min);
  if coalesce((v_ver.marking_rules->>'sectional_timing')::boolean,false) then
    v_section_deadline := least(
      v_deadline,
      now()+make_interval(mins=>greatest(coalesce((v_ver.marking_rules->'sections'->0->>'durationMin')::int,1),1))
    );
  end if;
  insert into public.test_attempts (
    user_id,series_id,test_id,test_version_id,version,attempt_number,
    server_deadline_at,section_deadline_at,max_marks,is_rank_counting
  ) values (
    v_user,v_test.series_id,v_test.id,v_ver.id,v_ver.version,v_attempt_no,v_deadline,v_section_deadline,
    coalesce((v_ver.marking_rules->>'max_marks')::numeric,v_test.max_marks),v_rank_counting
  ) returning id into v_attempt_id;
  if v_test.creation_mode='blueprint' then
    insert into public.test_attempt_papers(attempt_id,variant_id,question_ids,question_snapshot,content_hash)
    values(v_attempt_id,v_variant.id,v_variant.question_ids,v_variant.question_snapshot,v_variant.content_hash);
  end if;
  return jsonb_build_object(
    'attempt_id',v_attempt_id,'attempt_number',v_attempt_no,'server_deadline_at',v_deadline,
    'server_now',now(),
    'is_rank_counting',v_rank_counting,'version',v_ver.version,'resumed',false,
    'answers','{}'::jsonb,'current_question_index',0,'marked_question_ids','[]'::jsonb,
    'active_section_index',0,'section_deadline_at',v_section_deadline,'locked_section_ids','[]'::jsonb,
    'paper',public.private_sanitized_test_paper(v_snapshot),
    'marking_rules',v_ver.marking_rules,
    'test',to_jsonb(v_test)-array['metadata','blueprint_id']::text[]
  );
end;
$$;

create or replace function public.save_test_series_progress(
  p_attempt_id uuid,p_answers jsonb,p_current_question_index int,
  p_marked_question_ids text[] default '{}'
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid:=auth.uid();
  v_a public.test_attempts%rowtype;
  v_ver public.test_versions%rowtype;
  v_key text;
  v_question_ids text[];
  v_snapshot jsonb;
  v_q jsonb;
  v_qid text;
  v_section_id text;
  v_active_section_id text;
  v_safe_answers jsonb := '{}'::jsonb;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if jsonb_typeof(coalesce(p_answers,'{}'::jsonb))<>'object' then raise exception 'answers must be an object'; end if;
  if octet_length(coalesce(p_answers,'{}'::jsonb)::text)>200000 then raise exception 'answers payload too large'; end if;
  select * into v_a from public.test_attempts where id=p_attempt_id for update;
  if not found or v_a.user_id<>v_user then raise exception 'attempt not found'; end if;
  if v_a.status<>'in_progress' then return jsonb_build_object('saved',false,'status',v_a.status); end if;
  if now() >= v_a.server_deadline_at then
    return jsonb_build_object('saved',false,'status','expired','server_now',now(),
      'server_deadline_at',v_a.server_deadline_at);
  end if;
  select * into v_ver from public.test_versions where id=v_a.test_version_id;
  select coalesce(ap.question_snapshot,v_ver.question_snapshot),
    coalesce(ap.question_ids,v_ver.question_ids) into v_snapshot,v_question_ids
    from (select 1) seed left join public.test_attempt_papers ap on ap.attempt_id=v_a.id;
  for v_key in select jsonb_object_keys(coalesce(p_answers,'{}'::jsonb)) loop
    if not (v_key=any(v_question_ids)) then raise exception 'unknown question id'; end if;
  end loop;
  if coalesce((v_ver.marking_rules->>'sectional_timing')::boolean,false) then
    v_active_section_id:=v_ver.marking_rules->'sections'->v_a.active_section_index->>'id';
    for v_q in select value from jsonb_array_elements(v_snapshot) loop
      v_qid:=v_q->>'id';
      v_section_id:=coalesce(v_q->>'sectionId','main');
      if v_section_id=v_active_section_id
        and not (v_section_id=any(v_a.locked_section_ids))
        and (v_a.section_deadline_at is null or now()<v_a.section_deadline_at) then
        if p_answers?v_qid then v_safe_answers:=v_safe_answers||jsonb_build_object(v_qid,p_answers->v_qid); end if;
      elsif v_a.answers?v_qid then
        v_safe_answers:=v_safe_answers||jsonb_build_object(v_qid,v_a.answers->v_qid);
      end if;
    end loop;
  else
    v_safe_answers:=coalesce(p_answers,'{}'::jsonb);
  end if;
  update public.test_attempts set answers=v_safe_answers,
    current_question_index=greatest(0,least(p_current_question_index,greatest(cardinality(v_question_ids)-1,0))),
    marked_question_ids=coalesce(p_marked_question_ids,'{}'),last_heartbeat_at=now(),updated_at=now()
  where id=p_attempt_id;
  return jsonb_build_object('saved',true,'server_now',now(),'server_deadline_at',v_a.server_deadline_at);
end;
$$;

create or replace function public.get_test_series_attempt(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid:=auth.uid();
  v_a public.test_attempts%rowtype;
  v_ver public.test_versions%rowtype;
  v_test public.tests%rowtype;
  v_snapshot jsonb;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  select * into v_a from public.test_attempts where id=p_attempt_id and user_id=v_user;
  if not found then raise exception 'attempt not found'; end if;
  select * into v_ver from public.test_versions where id=v_a.test_version_id;
  select * into v_test from public.tests where id=v_a.test_id;
  select coalesce(ap.question_snapshot,v_ver.question_snapshot) into v_snapshot
    from (select 1) seed left join public.test_attempt_papers ap on ap.attempt_id=v_a.id;
  return jsonb_build_object(
    'attempt_id',v_a.id,'attempt_number',v_a.attempt_number,'status',v_a.status,
    'server_deadline_at',v_a.server_deadline_at,'server_now',now(),'version',v_a.version,
    'answers',v_a.answers,'current_question_index',v_a.current_question_index,
    'marked_question_ids',to_jsonb(v_a.marked_question_ids),
    'active_section_index',v_a.active_section_index,'section_deadline_at',v_a.section_deadline_at,
    'locked_section_ids',to_jsonb(v_a.locked_section_ids),
    'paper',public.private_sanitized_test_paper(v_snapshot),
    'marking_rules',v_ver.marking_rules,
    'test',to_jsonb(v_test)-array['metadata','blueprint_id']::text[]
  );
end;
$$;

create or replace function public.submit_test_series_attempt(
  p_attempt_id uuid,p_answers jsonb,p_auto boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid:=auth.uid();
  v_a public.test_attempts%rowtype;
  v_ver public.test_versions%rowtype;
  v_q jsonb;
  v_qid text;
  v_detail jsonb;
  v_selected int;
  v_correct int;
  v_skipped boolean;
  v_ok boolean;
  v_marks numeric;
  v_neg numeric;
  v_gross numeric:=0;
  v_negative numeric:=0;
  v_attempted int:=0;
  v_correct_count int:=0;
  v_wrong int:=0;
  v_total int:=0;
  v_duration int;
  v_status text;
  v_section jsonb;
  v_subject jsonb;
  v_topic jsonb;
  v_bands jsonb;
  v_snapshot jsonb;
  v_exam text;
  v_safe_answers jsonb := '{}'::jsonb;
  v_section_id text;
  v_active_section_id text;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if jsonb_typeof(coalesce(p_answers,'{}'::jsonb))<>'object' then raise exception 'answers must be an object'; end if;
  if octet_length(coalesce(p_answers,'{}'::jsonb)::text)>200000 then raise exception 'answers payload too large'; end if;
  select * into v_a from public.test_attempts where id=p_attempt_id for update;
  if not found or v_a.user_id<>v_user then raise exception 'attempt not found'; end if;
  if v_a.status<>'in_progress' then return public.get_test_series_attempt_result(p_attempt_id); end if;
  select * into v_ver from public.test_versions where id=v_a.test_version_id;
  select exam into v_exam from public.test_series where id=v_a.series_id;
  select coalesce(ap.question_snapshot,v_ver.question_snapshot) into v_snapshot
    from (select 1) seed left join public.test_attempt_papers ap on ap.attempt_id=v_a.id;
  if now()>=v_a.server_deadline_at then
    v_safe_answers:=v_a.answers;
  elsif coalesce((v_ver.marking_rules->>'sectional_timing')::boolean,false) then
    v_active_section_id:=v_ver.marking_rules->'sections'->v_a.active_section_index->>'id';
    for v_q in select value from jsonb_array_elements(v_snapshot) loop
      v_qid:=v_q->>'id';
      v_section_id:=coalesce(v_q->>'sectionId','main');
      if v_section_id=v_active_section_id
        and not (v_section_id=any(v_a.locked_section_ids))
        and (v_a.section_deadline_at is null or now()<v_a.section_deadline_at) then
        if p_answers?v_qid then v_safe_answers:=v_safe_answers||jsonb_build_object(v_qid,p_answers->v_qid); end if;
      elsif v_a.answers?v_qid then
        v_safe_answers:=v_safe_answers||jsonb_build_object(v_qid,v_a.answers->v_qid);
      end if;
    end loop;
  else
    v_safe_answers:=coalesce(p_answers,'{}'::jsonb);
  end if;
  v_marks:=(v_ver.marking_rules->>'marks_per_question')::numeric;
  v_neg:=coalesce((v_ver.marking_rules->>'negative_mark')::numeric,0);
  delete from public.test_attempt_question_responses where attempt_id=p_attempt_id;

  for v_q in select value from jsonb_array_elements(v_snapshot) loop
    v_total:=v_total+1;
    v_qid:=v_q->>'id';
    if v_qid is null or v_qid='' then raise exception 'invalid frozen question id'; end if;
    v_correct:=(v_q->>'answer_index')::int;
    v_detail:=coalesce(v_safe_answers->v_qid,'{}'::jsonb);
    if v_detail?'selected' and jsonb_typeof(v_detail->'selected')='number' then
      v_selected:=(v_detail->>'selected')::int;
      if v_selected<0 or v_selected>=jsonb_array_length(v_q->'options') then raise exception 'invalid selected option'; end if;
      v_skipped:=false; v_ok:=v_selected=v_correct; v_attempted:=v_attempted+1;
      if v_ok then v_correct_count:=v_correct_count+1; v_gross:=v_gross+v_marks;
      else v_wrong:=v_wrong+1; v_negative:=v_negative+v_neg; end if;
    else
      v_selected:=null; v_skipped:=true; v_ok:=null;
    end if;
    insert into public.test_attempt_question_responses (
      attempt_id,question_id,position,section_key,subject,topic,difficulty,
      selected_index,correct_index,is_correct,is_skipped,response_ms,
      changed_count,marked_for_review,marks_awarded
    ) values (
      p_attempt_id,v_qid,v_total-1,coalesce(v_q->>'sectionId','main'),
      coalesce(nullif(v_q->>'subject',''),'Unclassified'),coalesce(nullif(v_q->>'topic',''),'Unclassified'),
      v_q->>'difficulty',v_selected,v_correct,v_ok,v_skipped,
      case when jsonb_typeof(v_detail->'response_ms')='number' then least(86400000,greatest(0,(v_detail->>'response_ms')::int)) else null end,
      case when jsonb_typeof(v_detail->'changed_count')='number' then least(100,greatest(0,(v_detail->>'changed_count')::int)) else 0 end,
      case when jsonb_typeof(v_detail->'marked')='boolean' then (v_detail->>'marked')::boolean else false end,
      case when v_skipped then 0 when v_ok then v_marks else -v_neg end
    );
    insert into public.question_exposures(
      user_id,question_id,exam,subject,topic,redis_key,first_seen_at,last_seen_at,
      attempt_count,correct_count,incorrect_count,last_result,last_response_ms,difficulty,updated_at
    ) values (
      v_user,v_qid,v_exam,v_q->>'subject',v_q->>'topic',v_q->>'redis_key',now(),now(),1,
      case when v_ok then 1 else 0 end,case when v_ok=false then 1 else 0 end,
      case when v_skipped then 'skipped' when v_ok then 'correct' else 'incorrect' end,
      case when jsonb_typeof(v_detail->'response_ms')='number' then least(86400000,greatest(0,(v_detail->>'response_ms')::int)) else null end,
      v_q->>'difficulty',now()
    ) on conflict(user_id,question_id) do update set
      exam=coalesce(excluded.exam,question_exposures.exam),subject=coalesce(excluded.subject,question_exposures.subject),
      topic=coalesce(excluded.topic,question_exposures.topic),redis_key=coalesce(excluded.redis_key,question_exposures.redis_key),
      last_seen_at=now(),attempt_count=question_exposures.attempt_count+1,
      correct_count=question_exposures.correct_count+excluded.correct_count,
      incorrect_count=question_exposures.incorrect_count+excluded.incorrect_count,
      last_result=excluded.last_result,last_response_ms=excluded.last_response_ms,
      difficulty=coalesce(excluded.difficulty,question_exposures.difficulty),updated_at=now();
  end loop;

  with med as (
    select subject,percentile_cont(0.5) within group(order by response_ms)::int threshold_ms
    from public.test_attempt_question_responses
    where attempt_id=p_attempt_id and not is_skipped and response_ms is not null group by subject
  )
  update public.test_attempt_question_responses r set speed_band=case
    when r.is_correct and r.response_ms<=coalesce(m.threshold_ms,60000) then 'fast_correct'
    when r.is_correct then 'slow_correct'
    when not r.is_correct and r.response_ms<=coalesce(m.threshold_ms,60000) then 'fast_wrong'
    else 'slow_wrong' end
  from med m where r.attempt_id=p_attempt_id and r.subject=m.subject
    and not r.is_skipped and r.response_ms is not null;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.dimension),'[]'::jsonb) into v_section from (
    select section_key dimension,count(*) filter(where not is_skipped)::int attempted,
      count(*) filter(where is_correct)::int correct,count(*) filter(where is_correct=false)::int incorrect,
      count(*) filter(where is_skipped)::int skipped,
      coalesce(round(count(*) filter(where is_correct)::numeric/nullif(count(*) filter(where not is_skipped),0),4),0) accuracy,
      round(sum(marks_awarded),3) net_marks,round(avg(response_ms) filter(where not is_skipped))::int avg_response_ms
    from public.test_attempt_question_responses where attempt_id=p_attempt_id group by section_key
  ) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.dimension),'[]'::jsonb) into v_subject from (
    select subject dimension,count(*) filter(where not is_skipped)::int attempted,
      count(*) filter(where is_correct)::int correct,count(*) filter(where is_correct=false)::int incorrect,
      count(*) filter(where is_skipped)::int skipped,
      coalesce(round(count(*) filter(where is_correct)::numeric/nullif(count(*) filter(where not is_skipped),0),4),0) accuracy,
      round(sum(marks_awarded),3) net_marks,round(avg(response_ms) filter(where not is_skipped))::int avg_response_ms
    from public.test_attempt_question_responses where attempt_id=p_attempt_id group by subject
  ) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.dimension),'[]'::jsonb) into v_topic from (
    select topic dimension,count(*) filter(where not is_skipped)::int attempted,
      count(*) filter(where is_correct)::int correct,count(*) filter(where is_correct=false)::int incorrect,
      count(*) filter(where is_skipped)::int skipped,
      coalesce(round(count(*) filter(where is_correct)::numeric/nullif(count(*) filter(where not is_skipped),0),4),0) accuracy,
      round(sum(marks_awarded),3) net_marks,round(avg(response_ms) filter(where not is_skipped))::int avg_response_ms
    from public.test_attempt_question_responses where attempt_id=p_attempt_id group by topic
  ) x;
  select jsonb_build_object(
    'fast_correct',count(*) filter(where speed_band='fast_correct'),
    'slow_correct',count(*) filter(where speed_band='slow_correct'),
    'fast_wrong',count(*) filter(where speed_band='fast_wrong'),
    'slow_wrong',count(*) filter(where speed_band='slow_wrong')
  ) into v_bands from public.test_attempt_question_responses where attempt_id=p_attempt_id;

  v_duration:=least(v_ver.duration_min*60,greatest(0,extract(epoch from (now()-v_a.started_at))::int));
  v_status:=case when p_auto or now()>=v_a.server_deadline_at then 'auto_submitted' else 'submitted' end;
  update public.test_attempts set answers=v_safe_answers,
    correctness=(select coalesce(jsonb_object_agg(question_id,is_correct),'{}'::jsonb) from public.test_attempt_question_responses where attempt_id=p_attempt_id),
    gross_marks=v_gross,negative_marks=v_negative,net_score=v_gross-v_negative,max_marks=v_total*v_marks,
    section_scores=v_section,subject_scores=v_subject,topic_scores=v_topic,speed_bands=v_bands,
    attempted=v_attempted,correct=v_correct_count,wrong=v_wrong,skipped=v_total-v_attempted,
    accuracy=case when v_attempted>0 then v_correct_count::numeric/v_attempted else 0 end,
    percentage=case when v_total*v_marks>0 then (v_gross-v_negative)/(v_total*v_marks) else 0 end,
    duration_sec=v_duration,submitted_at=now(),status=v_status,updated_at=now()
  where id=p_attempt_id;
  return public.get_test_series_attempt_result(p_attempt_id);
end;
$$;

create or replace function public.advance_test_series_section(
  p_attempt_id uuid,p_expected_section_index int
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid:=auth.uid();
  v_a public.test_attempts%rowtype;
  v_ver public.test_versions%rowtype;
  v_sections jsonb;
  v_current_id text;
  v_next int;
  v_next_duration int;
  v_deadline timestamptz;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  select * into v_a from public.test_attempts where id=p_attempt_id for update;
  if not found or v_a.user_id<>v_user then raise exception 'attempt not found'; end if;
  if v_a.status<>'in_progress' then return jsonb_build_object('done',true,'status',v_a.status); end if;
  select * into v_ver from public.test_versions where id=v_a.test_version_id;
  if not coalesce((v_ver.marking_rules->>'sectional_timing')::boolean,false) then raise exception 'test is not section timed'; end if;
  v_sections:=coalesce(v_ver.marking_rules->'sections','[]'::jsonb);
  if p_expected_section_index<>v_a.active_section_index then
    return jsonb_build_object('done',false,'active_section_index',v_a.active_section_index,
      'section_deadline_at',v_a.section_deadline_at,'locked_section_ids',to_jsonb(v_a.locked_section_ids));
  end if;
  v_current_id:=v_sections->v_a.active_section_index->>'id';
  v_next:=v_a.active_section_index+1;
  if v_next>=jsonb_array_length(v_sections) then
    update public.test_attempts set locked_section_ids=array_append(locked_section_ids,v_current_id),updated_at=now()
      where id=p_attempt_id and not (v_current_id=any(locked_section_ids));
    return jsonb_build_object('done',true,'active_section_index',v_a.active_section_index,
      'locked_section_ids',to_jsonb(array_append(v_a.locked_section_ids,v_current_id)));
  end if;
  v_next_duration:=greatest(coalesce((v_sections->v_next->>'durationMin')::int,1),1);
  v_deadline:=least(v_a.server_deadline_at,now()+make_interval(mins=>v_next_duration));
  update public.test_attempts set active_section_index=v_next,section_deadline_at=v_deadline,
    locked_section_ids=case when v_current_id=any(locked_section_ids) then locked_section_ids else array_append(locked_section_ids,v_current_id) end,
    updated_at=now() where id=p_attempt_id;
  return jsonb_build_object('done',false,'active_section_index',v_next,'section_deadline_at',v_deadline,
    'locked_section_ids',to_jsonb(case when v_current_id=any(v_a.locked_section_ids) then v_a.locked_section_ids else array_append(v_a.locked_section_ids,v_current_id) end));
end;
$$;

create or replace function public.get_test_series_attempt_review(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid:=auth.uid();
  v_a public.test_attempts%rowtype;
  v_ver public.test_versions%rowtype;
  v_snapshot jsonb;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  select * into v_a from public.test_attempts where id=p_attempt_id and user_id=v_user;
  if not found or v_a.status not in ('submitted','auto_submitted') then raise exception 'review unavailable'; end if;
  select * into v_ver from public.test_versions where id=v_a.test_version_id;
  select coalesce(ap.question_snapshot,v_ver.question_snapshot) into v_snapshot
    from (select 1) seed left join public.test_attempt_papers ap on ap.attempt_id=v_a.id;
  return (
    select coalesce(jsonb_agg(z.q||jsonb_build_object(
      'position',r.position,'selected_index',r.selected_index,'correct_index',r.correct_index,'is_correct',r.is_correct,
      'is_skipped',r.is_skipped,'response_ms',r.response_ms,'changed_count',r.changed_count,
      'marked_for_review',r.marked_for_review,'marks_awarded',r.marks_awarded,'speed_band',r.speed_band
    ) order by r.position),'[]'::jsonb)
    from public.test_attempt_question_responses r
    join lateral (
      select value q from jsonb_array_elements(v_snapshot)
      where value->>'id'=r.question_id
    ) z on true where r.attempt_id=p_attempt_id
  );
end;
$$;

create or replace function public.get_test_series_progress(p_series_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user uuid:=auth.uid();
begin
  if v_user is null then
    return jsonb_build_object('completed',0,'total',(
      select count(*) from public.tests where series_id=p_series_id and status='published'
    ),'average_score',null,'recent_score',null,'best_percentile',null);
  end if;
  return (
    with published as (
      select id from public.tests where series_id=p_series_id and status='published'
    ), submitted as (
      select distinct on (a.test_id) a.* from public.test_attempts a join published p on p.id=a.test_id
      where a.user_id=v_user and a.status in ('submitted','auto_submitted')
      order by a.test_id,a.attempt_number desc
    )
    select jsonb_build_object(
      'completed',(select count(*) from submitted),'total',(select count(*) from published),
      'average_score',(select round(avg(percentage)*100,1) from submitted),
      'recent_score',(select round(percentage*100,1) from submitted order by submitted_at desc limit 1),
      'best_percentile',(
        select max((public.private_attempt_rank(a.id)->>'percentile')::numeric)
        from public.test_attempts a
        where a.user_id=v_user and a.series_id=p_series_id and a.is_rank_counting
          and a.status in ('submitted','auto_submitted')
      )
    )
  );
end;
$$;

revoke all on function public.start_test_series_attempt(uuid) from public,anon,authenticated;
revoke all on function public.save_test_series_progress(uuid,jsonb,int,text[]) from public,anon,authenticated;
revoke all on function public.get_test_series_attempt(uuid) from public,anon,authenticated;
revoke all on function public.submit_test_series_attempt(uuid,jsonb,boolean) from public,anon,authenticated;
revoke all on function public.advance_test_series_section(uuid,int) from public,anon,authenticated;
revoke all on function public.get_test_series_attempt_result(uuid) from public,anon,authenticated;
revoke all on function public.get_test_series_attempt_review(uuid) from public,anon,authenticated;
revoke all on function public.get_test_series_progress(uuid) from public,anon,authenticated;
grant execute on function public.start_test_series_attempt(uuid) to authenticated;
grant execute on function public.save_test_series_progress(uuid,jsonb,int,text[]) to authenticated;
grant execute on function public.get_test_series_attempt(uuid) to authenticated;
grant execute on function public.submit_test_series_attempt(uuid,jsonb,boolean) to authenticated;
grant execute on function public.advance_test_series_section(uuid,int) to authenticated;
grant execute on function public.get_test_series_attempt_result(uuid) to authenticated;
grant execute on function public.get_test_series_attempt_review(uuid) to authenticated;
grant execute on function public.get_test_series_progress(uuid) to anon, authenticated;
