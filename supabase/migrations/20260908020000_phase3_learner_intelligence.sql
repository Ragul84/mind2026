-- MindGains Phase 3: canonical concepts, idempotent learner evidence, transparent
-- mastery, recovery, bounded recommendations and post-mock diagnosis.
-- Additive only. No historical backfill is executed by this migration.

create extension if not exists pgcrypto;

create or replace function public.normalize_learning_key(p_value text)
returns text language sql immutable parallel safe as $$
  select trim(both '-' from regexp_replace(
    regexp_replace(lower(coalesce(p_value,'')), '&', ' and ', 'g'),
    '[^a-z0-9]+', '-', 'g'
  ));
$$;

create table if not exists public.learning_nodes (
  id uuid primary key default gen_random_uuid(),
  node_key text not null unique,
  kind text not null check (kind in ('exam','curriculum','class','subject','chapter','topic','concept')),
  display_name text not null,
  parent_id uuid references public.learning_nodes(id) on delete restrict,
  status text not null default 'active' check (status in ('active','merged','archived')),
  canonical_id uuid references public.learning_nodes(id) on delete restrict,
  metadata jsonb not null default '{}'::jsonb,
  taxonomy_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(node_key) between 2 and 240),
  check (kind <> 'concept' or status <> 'merged' or canonical_id is not null)
);
create index if not exists learning_nodes_parent_kind_idx on public.learning_nodes(parent_id,kind,status);

create table if not exists public.learning_node_aliases (
  id bigint generated always as identity primary key,
  node_id uuid not null references public.learning_nodes(id) on delete cascade,
  source_system text not null default 'editorial',
  alias text not null,
  alias_key text not null,
  context_key text not null default '',
  created_at timestamptz not null default now(),
  unique(source_system,alias_key,context_key)
);
create index if not exists learning_node_aliases_node_idx on public.learning_node_aliases(node_id);

create table if not exists public.learning_node_mappings (
  id uuid primary key default gen_random_uuid(),
  node_id uuid not null references public.learning_nodes(id) on delete cascade,
  source_system text not null,
  source_key text not null,
  mapping_status text not null check (mapping_status in ('verified','inferred','unresolved')),
  confidence numeric(4,3) not null default 1 check (confidence between 0 and 1),
  mapping_source text not null check (mapping_source in ('editorial','question_metadata','textbook','pyq','assisted')),
  evidence jsonb not null default '{}'::jsonb,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_system,source_key,node_id)
);
create index if not exists learning_node_mappings_lookup_idx on public.learning_node_mappings(source_system,source_key,mapping_status,confidence desc);

create table if not exists public.assessment_question_catalog (
  question_id text primary key,
  question_snapshot jsonb not null,
  family_key text,
  subject text,
  topic text,
  difficulty text,
  trust_status text not null default 'legacy_unverified',
  source_type text,
  provenance_verified boolean not null default false,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(question_snapshot)='object'),
  check (octet_length(question_snapshot::text)<=100000)
);
create index if not exists assessment_question_catalog_recovery_idx on public.assessment_question_catalog(trust_status,subject,topic,difficulty);

create table if not exists public.question_concept_mappings (
  question_id text not null,
  concept_id uuid not null references public.learning_nodes(id) on delete cascade,
  mapping_status text not null check (mapping_status in ('verified','inferred','unresolved')),
  confidence numeric(4,3) not null default 1 check (confidence between 0 and 1),
  mapping_source text not null check (mapping_source in ('editorial','question_metadata','textbook','pyq','assisted')),
  is_primary boolean not null default false,
  evidence jsonb not null default '{}'::jsonb,
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(question_id,concept_id)
);
create index if not exists question_concept_mappings_concept_idx on public.question_concept_mappings(concept_id,mapping_status,confidence desc,question_id);

create table if not exists public.learning_object_refs (
  id uuid primary key default gen_random_uuid(),
  concept_id uuid not null references public.learning_nodes(id) on delete cascade,
  object_type text not null check (object_type in ('TEXTBOOK_CHUNK','LESSON','STUDYLAB_ARTIFACT','QUESTION','PYQ','FLASHCARD','MIGA_EXPLANATION','RECOVERY_QUIZ')),
  object_id text not null,
  label text not null,
  verified boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(concept_id,object_type,object_id)
);
create index if not exists learning_object_refs_concept_idx on public.learning_object_refs(concept_id,verified desc,object_type);

create table if not exists public.learner_evidence_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  external_event_id text not null,
  event_type text not null check (event_type in ('QUESTION_ATTEMPTED','CONCEPT_REVIEWED','LESSON_COMPLETED','REMEDIATION_STARTED','REMEDIATION_COMPLETED','RETEST_PASSED','RETEST_FAILED','RETENTION_CHECK_PASSED','RETENTION_CHECK_FAILED')),
  source text not null check (source in ('quiz_hub','quick_sprint','test_series','pyq','recovery','revision','lesson')),
  source_session_id text,
  source_attempt_id uuid,
  question_id text,
  result text not null check (result in ('correct','incorrect','skipped','reviewed')),
  explicit_confidence text check (explicit_confidence is null or explicit_confidence in ('sure','unsure','guess')),
  response_ms int check (response_ms is null or response_ms between 0 and 86400000),
  difficulty text,
  retention_kind text check (retention_kind is null or retention_kind in ('immediate','delayed')),
  question_family text,
  engine_version text not null default 'mastery_v1',
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(user_id,external_event_id),
  check (length(external_event_id) between 3 and 300),
  check (octet_length(metadata::text)<=20000)
);
create index if not exists learner_evidence_events_user_time_idx on public.learner_evidence_events(user_id,occurred_at desc);
create index if not exists learner_evidence_events_question_idx on public.learner_evidence_events(user_id,question_id,occurred_at desc) where question_id is not null;
create index if not exists learner_evidence_events_attempt_idx on public.learner_evidence_events(source_attempt_id) where source_attempt_id is not null;

create table if not exists public.learner_event_concepts (
  event_id uuid not null references public.learner_evidence_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  concept_id uuid not null references public.learning_nodes(id) on delete cascade,
  mapping_status text not null check (mapping_status in ('verified','inferred','unresolved')),
  mapping_confidence numeric(4,3) not null check (mapping_confidence between 0 and 1),
  evidence_weight numeric(5,3) not null check (evidence_weight between 0 and 3),
  created_at timestamptz not null default now(),
  primary key(event_id,concept_id)
);
create index if not exists learner_event_concepts_state_idx on public.learner_event_concepts(user_id,concept_id,event_id);

create table if not exists public.learner_concept_states (
  user_id uuid not null references auth.users(id) on delete cascade,
  concept_id uuid not null references public.learning_nodes(id) on delete cascade,
  state text not null check (state in ('UNSEEN','INTRODUCED','LEARNING','WEAK','DEVELOPING','PROFICIENT','MASTERED','AT_RISK','DUE_FOR_REVIEW')),
  mastery_score smallint not null check (mastery_score between 0 and 100),
  confidence_score smallint not null check (confidence_score between 0 and 100),
  confidence_band text not null check (confidence_band in ('insufficient','emerging','established')),
  exposure_count int not null default 0,
  attempt_count int not null default 0,
  correct_count int not null default 0,
  incorrect_count int not null default 0,
  repeat_error_count int not null default 0,
  retention_pass_count int not null default 0,
  retention_fail_count int not null default 0,
  weighted_accuracy numeric(5,4),
  recent_accuracy numeric(5,4),
  average_response_ms int,
  recent_response_ms int,
  last_seen_at timestamptz,
  last_correct_at timestamptz,
  last_wrong_at timestamptz,
  next_review_at timestamptz,
  diagnostic jsonb not null default '{}'::jsonb,
  algorithm_version text not null default 'mastery_v1',
  updated_at timestamptz not null default now(),
  primary key(user_id,concept_id)
);
create index if not exists learner_concept_states_due_idx on public.learner_concept_states(user_id,next_review_at,state);
create index if not exists learner_concept_states_weak_idx on public.learner_concept_states(user_id,state,mastery_score,confidence_score desc);

create table if not exists public.learner_mistake_signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.learner_evidence_events(id) on delete cascade,
  concept_id uuid references public.learning_nodes(id) on delete cascade,
  category text not null check (category in ('KNOWLEDGE_GAP','CONCEPT_CONFUSION','CARELESS_ERROR','CALCULATION_ERROR','MISREAD_QUESTION','TIME_PRESSURE','GUESS','UNKNOWN')),
  signal_type text not null check (signal_type in ('MISTAKE','HIGH_CONFIDENCE_ERROR','POSSIBLE_REPEAT_CONFUSION')),
  classification_source text not null check (classification_source in ('deterministic','learner_selected','rule_based','ai_inferred')),
  confidence numeric(4,3) not null check (confidence between 0 and 1),
  learner_confirmed boolean,
  explanation text,
  created_at timestamptz not null default now(),
  unique(event_id,concept_id,category)
);
create index if not exists learner_mistake_signals_user_concept_idx on public.learner_mistake_signals(user_id,concept_id,created_at desc);

create table if not exists public.recovery_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  concept_id uuid not null references public.learning_nodes(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','in_progress','retest_due','completed','dismissed')),
  reason_codes text[] not null default '{}',
  reason_summary text not null,
  priority smallint not null check (priority between 0 and 100),
  task_plan jsonb not null,
  due_at timestamptz not null default now(),
  delayed_retest_at timestamptz,
  source_attempt_id uuid,
  experiment_key text,
  experiment_variant text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(task_plan)='array')
);
create unique index if not exists recovery_tasks_one_active_idx on public.recovery_tasks(user_id,concept_id) where status in ('queued','in_progress','retest_due');
create index if not exists recovery_tasks_queue_idx on public.recovery_tasks(user_id,status,due_at,priority desc);

create table if not exists public.recovery_sessions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.recovery_tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  phase text not null check (phase in ('practice','immediate_retest','delayed_retention')),
  status text not null default 'in_progress' check (status in ('in_progress','passed','failed','abandoned')),
  question_ids text[] not null,
  answers jsonb not null default '{}'::jsonb,
  correct_count int,
  total_count int not null,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  unique(task_id,phase,started_at)
);
create index if not exists recovery_sessions_user_idx on public.recovery_sessions(user_id,started_at desc);

create table if not exists public.learner_action_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  external_event_id text not null,
  action_type text not null check (action_type in ('recommended','accepted','completed','dismissed')),
  recommendation_kind text not null,
  object_type text,
  object_id text,
  experiment_key text,
  experiment_variant text,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  unique(user_id,external_event_id)
);
create index if not exists learner_action_events_metrics_idx on public.learner_action_events(action_type,recommendation_kind,occurred_at desc);

create table if not exists public.learner_recompute_jobs (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid references auth.users(id) on delete set null,
  dry_run boolean not null default true,
  status text not null default 'queued' check (status in ('queued','running','completed','failed')),
  cursor_user_id uuid,
  processed_users int not null default 0,
  processed_events bigint not null default 0,
  updated_states bigint not null default 0,
  failures jsonb not null default '[]'::jsonb,
  options jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.learner_intelligence_metrics (
  id bigint generated always as identity primary key,
  event_name text not null check (event_name in ('mastery_updated','evidence_ingested','duplicate_evidence','evidence_ingestion_failed','recovery_generated','recovery_started','recovery_completed','retest_passed','retest_failed','recommendation_accepted','recommendation_completed')),
  user_id uuid references auth.users(id) on delete set null,
  concept_id uuid references public.learning_nodes(id) on delete set null,
  correlation_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists learner_intelligence_metrics_event_time_idx on public.learner_intelligence_metrics(event_name,created_at desc);

-- Learners can read their own derived model and recovery records. Writes are
-- constrained to security-definer RPCs so invariants and idempotency hold.
alter table public.learning_nodes enable row level security;
alter table public.learning_node_aliases enable row level security;
alter table public.learning_node_mappings enable row level security;
alter table public.assessment_question_catalog enable row level security;
alter table public.question_concept_mappings enable row level security;
alter table public.learning_object_refs enable row level security;
alter table public.learner_evidence_events enable row level security;
alter table public.learner_event_concepts enable row level security;
alter table public.learner_concept_states enable row level security;
alter table public.learner_mistake_signals enable row level security;
alter table public.recovery_tasks enable row level security;
alter table public.recovery_sessions enable row level security;
alter table public.learner_action_events enable row level security;
alter table public.learner_recompute_jobs enable row level security;
alter table public.learner_intelligence_metrics enable row level security;

create policy "learning nodes authenticated read" on public.learning_nodes for select to authenticated using (status='active');
create policy "learning aliases authenticated read" on public.learning_node_aliases for select to authenticated using (true);
create policy "learning mappings authenticated read" on public.learning_node_mappings for select to authenticated using (mapping_status='verified');
create policy "question concept verified read" on public.question_concept_mappings for select to authenticated using (mapping_status='verified');
create policy "learning object verified read" on public.learning_object_refs for select to authenticated using (verified);
create policy "learner evidence own read" on public.learner_evidence_events for select to authenticated using (auth.uid()=user_id);
create policy "learner event concepts own read" on public.learner_event_concepts for select to authenticated using (auth.uid()=user_id);
create policy "learner concept state own read" on public.learner_concept_states for select to authenticated using (auth.uid()=user_id);
create policy "learner mistake signals own read" on public.learner_mistake_signals for select to authenticated using (auth.uid()=user_id);
create policy "recovery tasks own read" on public.recovery_tasks for select to authenticated using (auth.uid()=user_id);
create policy "recovery sessions own read" on public.recovery_sessions for select to authenticated using (auth.uid()=user_id);
create policy "learner action events own read" on public.learner_action_events for select to authenticated using (auth.uid()=user_id);

grant select on public.learning_nodes,public.learning_node_aliases,public.learning_node_mappings,
  public.question_concept_mappings,public.learning_object_refs,public.learner_evidence_events,
  public.learner_event_concepts,public.learner_concept_states,public.learner_mistake_signals,
  public.recovery_tasks,public.recovery_sessions,public.learner_action_events to authenticated;
grant select on public.question_exposures,public.question_bookmarks to authenticated;

-- Private recompute for one concept. Review due-ness is layered over mastery;
-- inactivity alone never lowers the numeric mastery score.
create or replace function public.private_recompute_learner_concept_state(p_user uuid,p_concept uuid,p_now timestamptz default now())
returns public.learner_concept_states language plpgsql security definer set search_path=public as $$
declare
  v public.learner_concept_states%rowtype;
  n int; c int; w int; s int; sessions int; days int; repeats int; retention_pass int; retention_fail int;
  weighted numeric; recent numeric; confidence int; score int; band text; base_state text; last_seen timestamptz; interval_days int; due_at timestamptz;
begin
  with e as (
    select le.*,lec.evidence_weight,
      row_number() over(order by le.occurred_at) seq
    from public.learner_evidence_events le join public.learner_event_concepts lec on lec.event_id=le.id
    where le.user_id=p_user and lec.concept_id=p_concept and lec.mapping_status<>'unresolved'
  ), agg as (
    select count(*)::int n,
      count(*) filter(where result='correct')::int c,
      count(*) filter(where result='incorrect')::int w,
      count(*) filter(where result='skipped')::int s,
      count(distinct coalesce(source_session_id,source||':'||occurred_at::date::text))::int sessions,
      count(distinct occurred_at::date)::int days,
      count(*) filter(where result='correct' and retention_kind='delayed')::int retention_pass,
      count(*) filter(where result='incorrect' and retention_kind='delayed')::int retention_fail,
      coalesce(sum(case when result='correct' then evidence_weight else 0 end)/nullif(sum(case when result in ('correct','incorrect') then evidence_weight else 0 end),0),0) weighted,
      coalesce(count(*) filter(where result='correct' and occurred_at>=p_now-interval '30 days')::numeric/nullif(count(*) filter(where result in ('correct','incorrect') and occurred_at>=p_now-interval '30 days'),0),0) recent,
      max(occurred_at) last_seen,
      max(occurred_at) filter(where result='correct') last_correct,
      max(occurred_at) filter(where result='incorrect') last_wrong,
      avg(response_ms) filter(where result in ('correct','incorrect') and response_ms is not null)::int avg_ms,
      (array_agg(response_ms order by occurred_at desc) filter(where response_ms is not null))[1] recent_ms
    from e
  ) select * into n,c,w,s,sessions,days,retention_pass,retention_fail,weighted,recent,last_seen,v.last_correct_at,v.last_wrong_at,v.average_response_ms,v.recent_response_ms from agg;
  if coalesce(n,0)=0 then
    delete from public.learner_concept_states where user_id=p_user and concept_id=p_concept;
    return null;
  end if;
  select greatest(0,count(*)-count(distinct question_id))::int into repeats
    from public.learner_evidence_events le join public.learner_event_concepts lec on lec.event_id=le.id
    where le.user_id=p_user and lec.concept_id=p_concept and le.result='incorrect';
  score:=greatest(0,least(100,round(100*(0.62*weighted+0.23*recent+0.15*(case when retention_pass+retention_fail>0 then retention_pass::numeric/(retention_pass+retention_fail) else weighted end))-least(18,repeats*4))::int));
  confidence:=greatest(0,least(100,round(100*(0.38*least(1,n::numeric/20)+0.24*least(1,sessions::numeric/5)+0.23*least(1,days::numeric/4)+0.15*coalesce((select count(*) filter(where lec.mapping_status='verified')::numeric/nullif(count(*),0) from public.learner_event_concepts lec join public.learner_evidence_events le on le.id=lec.event_id where le.user_id=p_user and lec.concept_id=p_concept),0)))::int));
  band:=case when confidence>=65 then 'established' when confidence>=35 then 'emerging' else 'insufficient' end;
  base_state:=case when n<2 then 'INTRODUCED' when (score<45 and n>=3) or (repeats>=1 and n>=2) then 'WEAK' when score<50 then 'LEARNING' when score<70 then 'DEVELOPING' when score<85 or band='insufficient' then 'PROFICIENT' when band='established' and retention_pass>=2 and days>=4 and (select count(*) from public.learner_event_concepts lec join public.learner_evidence_events le on le.id=lec.event_id where le.user_id=p_user and lec.concept_id=p_concept and lec.mapping_status='verified')>=4 then 'MASTERED' else 'PROFICIENT' end;
  interval_days:=case base_state when 'WEAK' then 1 when 'LEARNING' then 2 when 'DEVELOPING' then 5 when 'PROFICIENT' then 14 when 'MASTERED' then 35 else 3 end;
  interval_days:=greatest(1,round(interval_days*(1-least(0.45,repeats*0.08)))::int);
  due_at:=last_seen+make_interval(days=>interval_days);
  if due_at<=p_now and base_state in ('MASTERED','PROFICIENT') then base_state:='DUE_FOR_REVIEW'; end if;
  if due_at<=p_now and retention_fail>retention_pass and base_state='DUE_FOR_REVIEW' then base_state:='AT_RISK'; end if;
  insert into public.learner_concept_states(user_id,concept_id,state,mastery_score,confidence_score,confidence_band,exposure_count,attempt_count,correct_count,incorrect_count,repeat_error_count,retention_pass_count,retention_fail_count,weighted_accuracy,recent_accuracy,average_response_ms,recent_response_ms,last_seen_at,last_correct_at,last_wrong_at,next_review_at,diagnostic,algorithm_version,updated_at)
  values(p_user,p_concept,base_state,score,confidence,band,n,c+w,c,w,repeats,retention_pass,retention_fail,weighted,recent,v.average_response_ms,v.recent_response_ms,last_seen,v.last_correct_at,v.last_wrong_at,due_at,
    jsonb_build_object('evidence_count',n,'independent_sessions',sessions,'independent_days',days,'correct',c,'incorrect',w,'skipped',s,'repeat_errors',repeats,'delayed_retention_passes',retention_pass,'delayed_retention_failures',retention_fail,'explanation',case when base_state='WEAK' then format('%s/%s recent attempts were correct; %s repeat errors.',c,c+w,repeats) when base_state='DUE_FOR_REVIEW' then 'Demonstrated learning is due for another retrieval check.' else format('%s trusted events across %s independent days.',n,days) end), 'mastery_v1',p_now)
  on conflict(user_id,concept_id) do update set state=excluded.state,mastery_score=excluded.mastery_score,confidence_score=excluded.confidence_score,confidence_band=excluded.confidence_band,exposure_count=excluded.exposure_count,attempt_count=excluded.attempt_count,correct_count=excluded.correct_count,incorrect_count=excluded.incorrect_count,repeat_error_count=excluded.repeat_error_count,retention_pass_count=excluded.retention_pass_count,retention_fail_count=excluded.retention_fail_count,weighted_accuracy=excluded.weighted_accuracy,recent_accuracy=excluded.recent_accuracy,average_response_ms=excluded.average_response_ms,recent_response_ms=excluded.recent_response_ms,last_seen_at=excluded.last_seen_at,last_correct_at=excluded.last_correct_at,last_wrong_at=excluded.last_wrong_at,next_review_at=excluded.next_review_at,diagnostic=excluded.diagnostic,algorithm_version=excluded.algorithm_version,updated_at=excluded.updated_at
  returning * into v;
  insert into public.learner_intelligence_metrics(event_name,user_id,concept_id,metadata) values('mastery_updated',p_user,p_concept,jsonb_build_object('state',v.state,'score',v.mastery_score,'confidence_band',v.confidence_band,'algorithm_version',v.algorithm_version));
  return v;
end;
$$;

create or replace function public.record_learner_question_event(
  p_external_event_id text,p_question_id text,p_source text,p_source_session_id text,p_result text,
  p_exam text default null,p_subject text default null,p_topic text default null,p_difficulty text default null,
  p_response_ms int default null,p_explicit_confidence text default null,p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_event uuid; v_inserted boolean:=false; m record; v_weight numeric;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if p_source not in ('quiz_hub','quick_sprint','pyq','revision') then raise exception 'unsupported client evidence source'; end if;
  if p_result not in ('correct','incorrect','skipped') then raise exception 'invalid result'; end if;
  if p_explicit_confidence is not null and p_explicit_confidence not in ('sure','unsure','guess') then raise exception 'invalid confidence'; end if;
  insert into public.learner_evidence_events(user_id,external_event_id,event_type,source,source_session_id,question_id,result,explicit_confidence,response_ms,difficulty,metadata)
  values(v_user,left(p_external_event_id,300),'QUESTION_ATTEMPTED',p_source,left(p_source_session_id,200),left(p_question_id,240),p_result,p_explicit_confidence,least(86400000,greatest(0,p_response_ms)),p_difficulty,coalesce(p_metadata,'{}'))
  on conflict(user_id,external_event_id) do nothing returning id into v_event;
  v_inserted:=v_event is not null;
  if not v_inserted then select id into v_event from public.learner_evidence_events where user_id=v_user and external_event_id=p_external_event_id; insert into public.learner_intelligence_metrics(event_name,user_id,correlation_id) values('duplicate_evidence',v_user,left(p_external_event_id,300)); return jsonb_build_object('accepted',true,'duplicate',true,'event_id',v_event); end if;
  for m in select * from public.question_concept_mappings where question_id=p_question_id and (mapping_status='verified' or (mapping_status='inferred' and confidence>=0.75)) loop
    v_weight:=(case p_difficulty when 'hard' then 1.2 when 'easy' then 0.8 else 1 end)*(case p_source when 'pyq' then 0.95 when 'quiz_hub' then 0.8 when 'quick_sprint' then 0.8 else 0.65 end)*(case when m.mapping_status='verified' then 1 else least(0.8,m.confidence) end);
    insert into public.learner_event_concepts(event_id,user_id,concept_id,mapping_status,mapping_confidence,evidence_weight) values(v_event,v_user,m.concept_id,m.mapping_status,m.confidence,v_weight) on conflict do nothing;
    perform public.private_recompute_learner_concept_state(v_user,m.concept_id,now());
    if p_result='incorrect' then
      insert into public.learner_mistake_signals(user_id,event_id,concept_id,category,signal_type,classification_source,confidence,explanation)
      values(v_user,v_event,m.concept_id,case when p_explicit_confidence='guess' then 'GUESS' else 'UNKNOWN' end,case when p_explicit_confidence='sure' then 'HIGH_CONFIDENCE_ERROR' else 'MISTAKE' end,'deterministic',1,case when p_explicit_confidence='sure' then 'Learner explicitly marked the incorrect answer as sure.' when p_explicit_confidence='guess' then 'Learner explicitly marked the answer as a guess.' else 'Wrong answer recorded; cause is not established.' end) on conflict do nothing;
    end if;
  end loop;
  -- Preserve Phase 1 serving history atomically. One idempotent event updates it once.
  insert into public.question_exposures(user_id,question_id,exam,subject,topic,first_seen_at,last_seen_at,attempt_count,correct_count,incorrect_count,last_result,last_response_ms,difficulty,updated_at)
  values(v_user,p_question_id,p_exam,p_subject,p_topic,now(),now(),1,case when p_result='correct' then 1 else 0 end,case when p_result='incorrect' then 1 else 0 end,p_result,p_response_ms,p_difficulty,now())
  on conflict(user_id,question_id) do update set exam=coalesce(excluded.exam,question_exposures.exam),subject=coalesce(excluded.subject,question_exposures.subject),topic=coalesce(excluded.topic,question_exposures.topic),last_seen_at=now(),attempt_count=question_exposures.attempt_count+1,correct_count=question_exposures.correct_count+excluded.correct_count,incorrect_count=question_exposures.incorrect_count+excluded.incorrect_count,last_result=excluded.last_result,last_response_ms=excluded.last_response_ms,difficulty=coalesce(excluded.difficulty,question_exposures.difficulty),updated_at=now();
  insert into public.learner_intelligence_metrics(event_name,user_id,correlation_id,metadata) values('evidence_ingested',v_user,left(p_external_event_id,300),jsonb_build_object('source',p_source,'mapped_concepts',(select count(*) from public.learner_event_concepts where event_id=v_event)));
  return jsonb_build_object('accepted',true,'duplicate',false,'event_id',v_event,'mapped_concepts',(select count(*) from public.learner_event_concepts where event_id=v_event));
end;
$$;

-- Ingest the Phase 2 server-scored response rows exactly once. This never updates
-- question_exposures because submit_test_series_attempt already owns that ledger.
create or replace function public.private_ingest_test_attempt_evidence(p_attempt uuid)
returns int language plpgsql security definer set search_path=public as $$
declare a public.test_attempts%rowtype; r record; m record; eid uuid; inserted_count int:=0; weight numeric;
begin
  select * into a from public.test_attempts where id=p_attempt and status in ('submitted','auto_submitted');
  if not found then return 0; end if;
  for r in select * from public.test_attempt_question_responses where attempt_id=p_attempt loop
    insert into public.learner_evidence_events(user_id,external_event_id,event_type,source,source_session_id,source_attempt_id,question_id,result,response_ms,difficulty,metadata,occurred_at)
    values(a.user_id,'test_attempt:'||p_attempt::text||':'||r.question_id,'QUESTION_ATTEMPTED','test_series',p_attempt::text,p_attempt,r.question_id,case when r.is_skipped then 'skipped' when r.is_correct then 'correct' else 'incorrect' end,r.response_ms,r.difficulty,jsonb_build_object('marks_awarded',r.marks_awarded,'subject',r.subject,'topic',r.topic,'speed_band',r.speed_band),coalesce(a.submitted_at,now()))
    on conflict(user_id,external_event_id) do nothing returning id into eid;
    if eid is null then continue; end if;
    inserted_count:=inserted_count+1;
    for m in select * from public.question_concept_mappings where question_id=r.question_id and (mapping_status='verified' or (mapping_status='inferred' and confidence>=0.75)) loop
      weight:=(case r.difficulty when 'hard' then 1.2 when 'easy' then 0.8 else 1 end)*(case when m.mapping_status='verified' then 1 else least(0.8,m.confidence) end);
      insert into public.learner_event_concepts(event_id,user_id,concept_id,mapping_status,mapping_confidence,evidence_weight) values(eid,a.user_id,m.concept_id,m.mapping_status,m.confidence,weight) on conflict do nothing;
      perform public.private_recompute_learner_concept_state(a.user_id,m.concept_id,now());
      if r.is_correct=false then insert into public.learner_mistake_signals(user_id,event_id,concept_id,category,signal_type,classification_source,confidence,explanation) values(a.user_id,eid,m.concept_id,'UNKNOWN','MISTAKE','deterministic',1,'Server-scored wrong answer; cause is not established.') on conflict do nothing; end if;
    end loop;
  end loop;
  return inserted_count;
end;
$$;

create or replace function public.private_phase3_attempt_submit_trigger()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.status='in_progress' and new.status in ('submitted','auto_submitted') then
    perform public.private_ingest_test_attempt_evidence(new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists phase3_ingest_submitted_attempt on public.test_attempts;
create trigger phase3_ingest_submitted_attempt after update of status on public.test_attempts
for each row execute function public.private_phase3_attempt_submit_trigger();

-- Historical PYQ frequency is an importance/prioritisation input only. It is
-- deliberately kept out of private_recompute_learner_concept_state so a
-- frequently asked concept never appears more mastered than the evidence says.
-- Editorial ingestion may store a normalized 0..1 value as evidence.importance_01.
create or replace function public.private_concept_pyq_importance(p_concept uuid)
returns numeric language sql stable security definer set search_path=public as $$
  select coalesce(max(
    case
      when m.mapping_status='verified'
        and m.mapping_source='pyq'
        and coalesce(m.evidence->>'importance_01','') ~ '^(0(\.\d+)?|1(\.0+)?)$'
      then greatest(0,least(1,(m.evidence->>'importance_01')::numeric))
      else 0
    end
  ),0)
  from public.learning_node_mappings m
  where m.node_id=p_concept;
$$;

create or replace function public.ensure_learner_recovery_queue(p_limit int default 10)
returns int language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); n int;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  insert into public.recovery_tasks(user_id,concept_id,reason_codes,reason_summary,priority,task_plan,due_at,experiment_key,experiment_variant)
  select s.user_id,s.concept_id,array_remove(array[case when s.repeat_error_count>=2 then 'repeat_errors' end,case when s.next_review_at<=now() then 'review_due' end,case when s.state in ('WEAK','AT_RISK') then 'weak_state' end],null),
    case when s.repeat_error_count>=2 then format('You have missed this concept repeatedly (%s repeat errors).',s.repeat_error_count) when s.state='DUE_FOR_REVIEW' then 'This concept is due for another retrieval check.' else 'Based on your recent attempts, this concept needs another review.' end,
    least(100,(case s.state when 'AT_RISK' then 45 when 'WEAK' then 38 when 'DUE_FOR_REVIEW' then 28 else 15 end)+least(20,s.repeat_error_count*6)+least(15,greatest(0,extract(day from now()-coalesce(s.next_review_at,now()))::int))+round(12*public.private_concept_pyq_importance(s.concept_id))::int),
    jsonb_build_array(jsonb_build_object('step','understand'),jsonb_build_object('step','practice','count',case when s.repeat_error_count>=2 then 5 else 3 end),jsonb_build_object('step','immediate_retest','count',2),jsonb_build_object('step','delayed_retention','count',2)),now(),'recovery_question_count_v1',case when mod(abs(hashtext(s.user_id::text||s.concept_id::text)),2)=0 then '3_question' else '5_question' end
  from public.learner_concept_states s
  where s.user_id=v_user and (s.state in ('WEAK','AT_RISK') or s.next_review_at<=now())
    and exists(select 1 from public.question_concept_mappings qcm join public.assessment_question_catalog q on q.question_id=qcm.question_id where qcm.concept_id=s.concept_id and qcm.mapping_status='verified' and qcm.confidence>=0.9 and q.trust_status in ('validated','verified'))
  order by s.repeat_error_count desc,s.next_review_at asc nulls last limit greatest(1,least(50,p_limit))
  on conflict(user_id,concept_id) where status in ('queued','in_progress','retest_due') do update set priority=excluded.priority,reason_codes=excluded.reason_codes,reason_summary=excluded.reason_summary,updated_at=now();
  get diagnostics n=row_count;
  if n>0 then insert into public.learner_intelligence_metrics(event_name,user_id,metadata) values('recovery_generated',v_user,jsonb_build_object('tasks_touched',n)); end if;
  return n;
end;
$$;

create or replace function public.confirm_mistake_category(p_signal_id uuid,p_category text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if p_category not in ('KNOWLEDGE_GAP','CONCEPT_CONFUSION','CARELESS_ERROR','CALCULATION_ERROR','MISREAD_QUESTION','TIME_PRESSURE','GUESS','UNKNOWN') then raise exception 'invalid mistake category'; end if;
  update public.learner_mistake_signals set category=p_category,classification_source='learner_selected',confidence=1,learner_confirmed=true where id=p_signal_id and user_id=auth.uid();
  return found;
end;
$$;

create or replace function public.record_learner_action(
  p_external_event_id text,
  p_action_type text,
  p_recommendation_kind text,
  p_object_type text default null,
  p_object_id text default null,
  p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if p_action_type not in ('recommended','accepted','completed','dismissed') then raise exception 'invalid action type'; end if;
  if nullif(trim(p_external_event_id),'') is null or length(p_external_event_id)>240 then raise exception 'invalid event id'; end if;
  if nullif(trim(p_recommendation_kind),'') is null or length(p_recommendation_kind)>80 then raise exception 'invalid recommendation kind'; end if;
  if octet_length(coalesce(p_metadata,'{}')::text)>10000 then raise exception 'metadata too large'; end if;
  insert into public.learner_action_events(user_id,external_event_id,action_type,recommendation_kind,object_type,object_id,metadata)
  values(v_user,p_external_event_id,p_action_type,p_recommendation_kind,nullif(trim(p_object_type),''),nullif(trim(p_object_id),''),coalesce(p_metadata,'{}'))
  on conflict(user_id,external_event_id) do nothing returning id into v_id;
  if v_id is not null and p_action_type in ('accepted','completed') then
    insert into public.learner_intelligence_metrics(event_name,user_id,correlation_id,metadata)
    values(case when p_action_type='accepted' then 'recommendation_accepted' else 'recommendation_completed' end,v_user,p_external_event_id,jsonb_build_object('kind',p_recommendation_kind,'object_type',p_object_type,'object_id',p_object_id));
  end if;
  return jsonb_build_object('accepted',v_id is not null,'duplicate',v_id is null);
end;
$$;

create or replace function public.get_learner_mastery_summary(p_limit int default 30,p_due_only boolean default false)
returns jsonb language sql security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('concept_id',s.concept_id,'concept_key',n.node_key,'name',n.display_name,'state',s.state,'mastery_score',s.mastery_score,'confidence_score',s.confidence_score,'confidence_band',s.confidence_band,'next_review_at',s.next_review_at,'reason',s.diagnostic->>'explanation','diagnostic',s.diagnostic,'textbook_reference',(select jsonb_build_object('label',o.label,'object_id',o.object_id,'verified',o.verified) from public.learning_object_refs o where o.concept_id=s.concept_id and o.object_type='TEXTBOOK_CHUNK' and o.verified order by o.created_at limit 1)) order by case s.state when 'AT_RISK' then 1 when 'WEAK' then 2 when 'DUE_FOR_REVIEW' then 3 else 4 end,s.next_review_at nulls last),'[]'::jsonb)
  from (select * from public.learner_concept_states where user_id=auth.uid() and (not p_due_only or next_review_at<=now() or state in ('WEAK','AT_RISK')) order by case state when 'AT_RISK' then 1 when 'WEAK' then 2 when 'DUE_FOR_REVIEW' then 3 else 4 end,next_review_at nulls last limit greatest(1,least(100,p_limit))) s join public.learning_nodes n on n.id=s.concept_id;
$$;

create or replace function public.get_recovery_queue(p_limit int default 10)
returns jsonb language sql security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'status',r.status,'priority',r.priority,'reason',r.reason_summary,'due_at',r.due_at,'task_plan',r.task_plan,'concept',jsonb_build_object('concept_id',n.id,'concept_key',n.node_key,'name',n.display_name,'state',s.state,'mastery_score',s.mastery_score,'confidence_band',s.confidence_band,'reason',s.diagnostic->>'explanation','textbook_reference',(select jsonb_build_object('label',o.label,'object_id',o.object_id,'verified',o.verified) from public.learning_object_refs o where o.concept_id=n.id and o.object_type='TEXTBOOK_CHUNK' and o.verified order by o.created_at limit 1))) order by r.priority desc,r.due_at),'[]'::jsonb)
  from (select * from public.recovery_tasks where user_id=auth.uid() and status in ('queued','in_progress','retest_due') order by priority desc,due_at limit greatest(1,least(50,p_limit))) r join public.learning_nodes n on n.id=r.concept_id join public.learner_concept_states s on s.user_id=r.user_id and s.concept_id=r.concept_id;
$$;

create or replace function public.start_recovery_session(p_task_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_user uuid:=auth.uid(); t public.recovery_tasks%rowtype; phase_name text; q_count int; ids text[]; sid uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  select * into t from public.recovery_tasks where id=p_task_id and user_id=v_user and status in ('queued','in_progress','retest_due') for update;
  if not found then raise exception 'recovery task unavailable'; end if;
  select id,phase into sid,phase_name from public.recovery_sessions where task_id=t.id and user_id=v_user and status='in_progress' order by started_at desc limit 1;
  if sid is not null then
    return jsonb_build_object('session_id',sid,'phase',phase_name,'task_id',t.id,'concept_id',t.concept_id,'concept_name',(select display_name from public.learning_nodes where id=t.concept_id),'reason',t.reason_summary,'verified_source',(select jsonb_build_object('label',label,'object_id',object_id) from public.learning_object_refs where concept_id=t.concept_id and object_type='TEXTBOOK_CHUNK' and verified order by created_at limit 1),'questions',(select coalesce(jsonb_agg(q.question_snapshot-array['answer_index','answer_key','correct_answer','explanation','why_correct','why_wrong']::text[] order by x.pos),'[]'::jsonb) from public.recovery_sessions rs cross join unnest(rs.question_ids) with ordinality x(qid,pos) join public.assessment_question_catalog q on q.question_id=x.qid where rs.id=sid));
  end if;
  phase_name:=case when t.status='retest_due' then 'delayed_retention' else 'immediate_retest' end;
  q_count:=case when t.experiment_variant='3_question' then 3 else 5 end;
  with candidates as (
    select q.question_id,coalesce(q.family_key,q.question_id) family_key,
      exists(select 1 from public.learner_evidence_events e where e.user_id=v_user and e.question_id=q.question_id) seen,
      row_number() over(partition by coalesce(q.family_key,q.question_id) order by q.question_id) family_rank
    from public.question_concept_mappings m join public.assessment_question_catalog q on q.question_id=m.question_id
    where m.concept_id=t.concept_id and m.mapping_status='verified' and m.confidence>=0.9 and q.trust_status in ('validated','verified')
  ) select array_agg(question_id order by seen,abs(hashtext(v_user::text||p_task_id::text||question_id))) into ids from (select * from candidates where family_rank=1 order by seen,abs(hashtext(v_user::text||p_task_id::text||question_id)) limit q_count) picked;
  if coalesce(array_length(ids,1),0)<3 then raise exception 'insufficient verified recovery question supply'; end if;
  insert into public.recovery_sessions(task_id,user_id,phase,question_ids,total_count) values(t.id,v_user,phase_name,ids,array_length(ids,1)) returning id into sid;
  update public.recovery_tasks set status='in_progress',updated_at=now() where id=t.id;
  insert into public.learner_intelligence_metrics(event_name,user_id,concept_id,correlation_id,metadata) values('recovery_started',v_user,t.concept_id,sid::text,jsonb_build_object('phase',phase_name,'question_count',array_length(ids,1),'experiment_variant',t.experiment_variant));
  return jsonb_build_object('session_id',sid,'phase',phase_name,'task_id',t.id,'concept_id',t.concept_id,'concept_name',(select display_name from public.learning_nodes where id=t.concept_id),'reason',t.reason_summary,'verified_source',(select jsonb_build_object('label',label,'object_id',object_id) from public.learning_object_refs where concept_id=t.concept_id and object_type='TEXTBOOK_CHUNK' and verified order by created_at limit 1),'questions',(select coalesce(jsonb_agg(q.question_snapshot-array['answer_index','answer_key','correct_answer','explanation','why_correct','why_wrong']::text[] order by x.pos),'[]'::jsonb) from unnest(ids) with ordinality x(qid,pos) join public.assessment_question_catalog q on q.question_id=x.qid));
end;
$$;

create or replace function public.submit_recovery_session(p_session_id uuid,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_user uuid:=auth.uid(); s public.recovery_sessions%rowtype; t public.recovery_tasks%rowtype; qid text; selected int; correct_idx int; ok boolean; n_correct int:=0; eid uuid; m record; pass boolean; review jsonb:='[]'::jsonb; retention text;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if jsonb_typeof(coalesce(p_answers,'{}'))<>'object' or octet_length(coalesce(p_answers,'{}')::text)>50000 then raise exception 'invalid answers'; end if;
  select * into s from public.recovery_sessions where id=p_session_id and user_id=v_user for update;
  if not found then raise exception 'recovery session unavailable'; end if;
  select * into t from public.recovery_tasks where id=s.task_id and user_id=v_user for update;
  if s.status<>'in_progress' then return jsonb_build_object('session_id',s.id,'status',s.status,'correct_count',s.correct_count,'total_count',s.total_count); end if;
  retention:=case when s.phase='delayed_retention' then 'delayed' else 'immediate' end;
  foreach qid in array s.question_ids loop
    select (question_snapshot->>'answer_index')::int into correct_idx from public.assessment_question_catalog where question_id=qid;
    selected:=case when jsonb_typeof(p_answers->qid)='number' then (p_answers->>qid)::int else null end;
    ok:=selected is not null and selected=correct_idx;
    if ok then n_correct:=n_correct+1; end if;
    insert into public.learner_evidence_events(user_id,external_event_id,event_type,source,source_session_id,question_id,result,retention_kind,metadata)
    values(v_user,'recovery:'||s.id::text||':'||qid,case when retention='delayed' then case when ok then 'RETENTION_CHECK_PASSED' else 'RETENTION_CHECK_FAILED' end else case when ok then 'RETEST_PASSED' else 'RETEST_FAILED' end end,'recovery',s.id::text,qid,case when ok then 'correct' else 'incorrect' end,retention,jsonb_build_object('task_id',t.id,'phase',s.phase))
    on conflict(user_id,external_event_id) do nothing returning id into eid;
    if eid is not null then
      for m in select * from public.question_concept_mappings where question_id=qid and concept_id=t.concept_id and mapping_status='verified' and confidence>=0.9 loop
        insert into public.learner_event_concepts(event_id,user_id,concept_id,mapping_status,mapping_confidence,evidence_weight) values(eid,v_user,m.concept_id,m.mapping_status,m.confidence,case when retention='delayed' then 1.35 else 1.1 end) on conflict do nothing;
      end loop;
    end if;
    review:=review||jsonb_build_array((select jsonb_build_object('question_id',qid,'selected_index',selected,'correct_index',correct_idx,'is_correct',ok,'explanation',question_snapshot->>'explanation','why_correct',question_snapshot->>'why_correct','source_refs',case when provenance_verified then question_snapshot->'source_refs' else '[]'::jsonb end) from public.assessment_question_catalog where question_id=qid));
  end loop;
  pass:=n_correct::numeric/s.total_count>=0.7;
  update public.recovery_sessions set answers=p_answers,correct_count=n_correct,status=case when pass then 'passed' else 'failed' end,submitted_at=now() where id=s.id;
  perform public.private_recompute_learner_concept_state(v_user,t.concept_id,now());
  if s.phase='delayed_retention' then update public.recovery_tasks set status=case when pass then 'completed' else 'queued' end,completed_at=case when pass then now() else null end,due_at=case when pass then due_at else now()+interval '1 day' end,updated_at=now() where id=t.id;
  elsif pass then update public.recovery_tasks set status='retest_due',delayed_retest_at=now()+interval '7 days',due_at=now()+interval '7 days',updated_at=now() where id=t.id;
  else update public.recovery_tasks set status='queued',due_at=now()+interval '1 day',updated_at=now() where id=t.id; end if;
  insert into public.learner_intelligence_metrics(event_name,user_id,concept_id,correlation_id,metadata) values(case when s.phase='delayed_retention' then 'recovery_completed' when pass then 'retest_passed' else 'retest_failed' end,v_user,t.concept_id,s.id::text,jsonb_build_object('phase',s.phase,'passed',pass,'correct_count',n_correct,'total_count',s.total_count,'experiment_variant',t.experiment_variant));
  insert into public.learner_action_events(user_id,external_event_id,action_type,recommendation_kind,object_type,object_id,experiment_key,experiment_variant,metadata)
  values(v_user,'recovery_session:'||s.id::text||':completed','completed','recovery_quiz','RECOVERY_QUIZ',t.id::text,t.experiment_key,t.experiment_variant,jsonb_build_object('phase',s.phase,'passed',pass,'correct_count',n_correct,'total_count',s.total_count))
  on conflict(user_id,external_event_id) do nothing;
  if found then
    insert into public.learner_intelligence_metrics(event_name,user_id,concept_id,correlation_id,metadata)
    values('recommendation_completed',v_user,t.concept_id,s.id::text,jsonb_build_object('kind','recovery_quiz','phase',s.phase,'passed',pass));
  end if;
  return jsonb_build_object('session_id',s.id,'status',case when pass then 'passed' else 'failed' end,'correct_count',n_correct,'total_count',s.total_count,'passed',pass,'next_step',case when pass and s.phase<>'delayed_retention' then 'delayed_retention' when pass then 'complete' else 'review_again' end,'review',review);
end;
$$;

create or replace function public.get_miga_learner_context(p_concept_id uuid default null)
returns jsonb language sql security definer set search_path=public as $$
  with scoped as (select s.*,n.display_name,n.node_key from public.learner_concept_states s join public.learning_nodes n on n.id=s.concept_id where s.user_id=auth.uid() and (p_concept_id is null or s.concept_id=p_concept_id)), recent_mock as (select id,test_id,net_score,max_marks,accuracy,submitted_at,subject_scores from public.test_attempts where user_id=auth.uid() and status in ('submitted','auto_submitted') order by submitted_at desc limit 1)
  select jsonb_build_object('schema_version','miga_learner_context_v1','generated_at',now(),'top_weak_concepts',coalesce((select jsonb_agg(jsonb_build_object('concept_id',concept_id,'name',display_name,'state',state,'reason',diagnostic->>'explanation') order by mastery_score) from (select * from scoped where state in ('WEAK','AT_RISK') order by mastery_score limit 5) x),'[]'::jsonb),'due_reviews',coalesce((select jsonb_agg(jsonb_build_object('concept_id',concept_id,'name',display_name,'due_at',next_review_at,'state',state) order by next_review_at) from (select * from scoped where next_review_at<=now() order by next_review_at limit 5) x),'[]'::jsonb),'recent_assessment_summary',(select to_jsonb(recent_mock)-'subject_scores'||jsonb_build_object('subject_scores',subject_scores) from recent_mock),'current_recovery_task',(select jsonb_build_object('task_id',r.id,'concept_id',r.concept_id,'reason',r.reason_summary,'status',r.status,'task_plan',r.task_plan) from public.recovery_tasks r where r.user_id=auth.uid() and r.status in ('in_progress','retest_due','queued') order by case r.status when 'in_progress' then 1 when 'retest_due' then 2 else 3 end,r.priority desc limit 1),'relevant_sources',coalesce((select jsonb_agg(jsonb_build_object('concept_id',o.concept_id,'label',o.label,'object_type',o.object_type,'object_id',o.object_id)) from (select distinct o.* from public.learning_object_refs o join scoped s on s.concept_id=o.concept_id where o.verified order by o.created_at desc limit 5) o),'[]'::jsonb));
$$;

create or replace function public.get_daily_intelligence_queue(p_limit int default 5,p_time_budget_min int default 20)
returns jsonb language sql security definer set search_path=public as $$
  with candidates as (
    select 'recovery:'||r.id::text id,'recovery_quiz' kind,r.concept_id object_id,n.display_name title,r.reason_summary reason,r.priority::numeric score,coalesce((r.task_plan->1->>'count')::int,3)*2 estimated_minutes,n.metadata->>'subject' subject
    from public.recovery_tasks r join public.learning_nodes n on n.id=r.concept_id where r.user_id=auth.uid() and r.status in ('queued','in_progress','retest_due') and r.due_at<=now()
    union all
    select 'review:'||s.concept_id::text,'review_concept',s.concept_id,n.display_name,coalesce(s.diagnostic->>'explanation','Another retrieval attempt is due.'),(case s.state when 'AT_RISK' then 82 when 'WEAK' then 74 else 58 end)::numeric,5,n.metadata->>'subject'
    from public.learner_concept_states s join public.learning_nodes n on n.id=s.concept_id where s.user_id=auth.uid() and s.next_review_at<=now() and not exists(select 1 from public.recovery_tasks r where r.user_id=s.user_id and r.concept_id=s.concept_id and r.status in ('queued','in_progress','retest_due'))
    union all
    select 'test:'||t.id::text,'scheduled_test',t.id,t.title,'A published test in your active series is available.',55::numeric,t.duration_min,ts.exam
    from public.tests t join public.test_series ts on ts.id=t.series_id where t.status='published' and ts.status='published' and (ts.availability='always' or now() between ts.starts_at and ts.ends_at) and not exists(select 1 from public.test_attempts a where a.test_id=t.id and a.user_id=auth.uid() and a.status in ('submitted','auto_submitted'))
  ), diversified as (
    select *,row_number() over(partition by coalesce(subject,'general') order by score desc) subject_rank from candidates where estimated_minutes<=greatest(5,p_time_budget_min)
  ) select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'object_id',object_id,'title',title,'reason',reason,'score',round(score),'estimated_minutes',estimated_minutes) order by score desc),'[]'::jsonb) from (select * from diversified where subject_rank<=2 order by score desc limit greatest(1,least(10,p_limit))) x;
$$;

create or replace function public.get_post_mock_diagnosis(p_attempt_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_result jsonb;
begin
  if not exists(select 1 from public.test_attempts where id=p_attempt_id and user_id=v_user and status in ('submitted','auto_submitted')) then raise exception 'attempt unavailable'; end if;
  with wrongs as (select r.*,qcm.concept_id,n.display_name,coalesce((select count(*) from public.learner_evidence_events e join public.learner_event_concepts ec on ec.event_id=e.id where e.user_id=v_user and ec.concept_id=qcm.concept_id and e.result='incorrect' and e.source_attempt_id is distinct from p_attempt_id),0) previous_errors from public.test_attempt_question_responses r join public.question_concept_mappings qcm on qcm.question_id=r.question_id and qcm.mapping_status='verified' join public.learning_nodes n on n.id=qcm.concept_id where r.attempt_id=p_attempt_id and r.is_correct=false), opportunities as (select concept_id,display_name,sum(abs(marks_awarded)) marks_lost,count(distinct question_id) question_count,max(previous_errors) previous_errors from wrongs group by concept_id,display_name), easy_gate as (select case when count(*) filter(where difficulty is not null)>0 and count(*) filter(where difficulty is not null)::numeric/count(*)>=0.8 then count(*) filter(where difficulty='easy' and (is_correct=false or is_skipped)) else null end value from public.test_attempt_question_responses where attempt_id=p_attempt_id), baselines as (select r.subject,count(*) n,avg(r.response_ms) current_ms,(select avg(old.response_ms) from public.test_attempt_question_responses old join public.test_attempts oa on oa.id=old.attempt_id where oa.user_id=v_user and old.subject=r.subject and old.attempt_id<>p_attempt_id and old.is_correct and old.response_ms is not null) baseline_ms from public.test_attempt_question_responses r where r.attempt_id=p_attempt_id and r.is_correct and r.response_ms is not null group by r.subject), leakage as (select subject,round(100*(current_ms-baseline_ms)/nullif(baseline_ms,0))::int pct,n from baselines where n>=5 and baseline_ms is not null and current_ms>baseline_ms*1.15)
  select jsonb_build_object('attempt_id',p_attempt_id,'opportunities',coalesce((select jsonb_agg(jsonb_build_object('concept_id',o.concept_id,'concept_name',o.display_name,'marks_lost',o.marks_lost,'question_count',o.question_count,'previous_error_count',o.previous_errors,'reason',case when o.previous_errors>0 then format('%s marks were lost on a concept with %s previous error%s.',o.marks_lost,o.previous_errors,case when o.previous_errors=1 then '' else 's' end) else format('%s marks were lost on this concept in this test.',o.marks_lost) end,'recovery_task_id',(select id from public.recovery_tasks r where r.user_id=v_user and r.concept_id=o.concept_id and r.status in ('queued','in_progress','retest_due') limit 1)) order by o.marks_lost desc,o.previous_errors desc) from (select * from opportunities order by marks_lost desc,previous_errors desc limit 5) o),'[]'::jsonb),'marks_lost_on_repeated_concepts',coalesce((select sum(marks_lost) from opportunities where previous_errors>0),0),'easy_questions_missed',(select value from easy_gate),'time_leakage',coalesce((select jsonb_agg(jsonb_build_object('subject',subject,'percent_slower',pct,'evidence_count',n) order by pct desc) from leakage),'[]'::jsonb)) into v_result;
  return v_result;
end;
$$;

create or replace view public.learner_recovery_metrics_daily as
select date_trunc('day',s.submitted_at) as metric_day,
  t.experiment_key,t.experiment_variant,s.phase,
  count(*) completed_sessions,
  count(*) filter(where s.status='passed') passed_sessions,
  round(count(*) filter(where s.status='passed')::numeric/nullif(count(*),0),4) pass_rate
from public.recovery_sessions s join public.recovery_tasks t on t.id=s.task_id
where s.submitted_at is not null group by 1,2,3,4;
revoke all on public.learner_recovery_metrics_daily from public,anon,authenticated;
grant select on public.learner_recovery_metrics_daily to service_role;

revoke all on function public.private_recompute_learner_concept_state(uuid,uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.private_ingest_test_attempt_evidence(uuid) from public,anon,authenticated;
grant execute on function public.private_recompute_learner_concept_state(uuid,uuid,timestamptz) to service_role;
grant execute on function public.private_ingest_test_attempt_evidence(uuid) to service_role;
revoke all on function public.record_learner_question_event(text,text,text,text,text,text,text,text,text,int,text,jsonb) from public,anon,authenticated;
revoke all on function public.ensure_learner_recovery_queue(int) from public,anon,authenticated;
revoke all on function public.get_learner_mastery_summary(int,boolean) from public,anon,authenticated;
revoke all on function public.get_recovery_queue(int) from public,anon,authenticated;
revoke all on function public.start_recovery_session(uuid) from public,anon,authenticated;
revoke all on function public.submit_recovery_session(uuid,jsonb) from public,anon,authenticated;
revoke all on function public.get_miga_learner_context(uuid) from public,anon,authenticated;
revoke all on function public.get_daily_intelligence_queue(int,int) from public,anon,authenticated;
revoke all on function public.get_post_mock_diagnosis(uuid) from public,anon,authenticated;
revoke all on function public.confirm_mistake_category(uuid,text) from public,anon,authenticated;
revoke all on function public.record_learner_action(text,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_learner_question_event(text,text,text,text,text,text,text,text,text,int,text,jsonb) to authenticated;
grant execute on function public.ensure_learner_recovery_queue(int) to authenticated;
grant execute on function public.get_learner_mastery_summary(int,boolean) to authenticated;
grant execute on function public.get_recovery_queue(int) to authenticated;
grant execute on function public.start_recovery_session(uuid) to authenticated;
grant execute on function public.submit_recovery_session(uuid,jsonb) to authenticated;
grant execute on function public.get_miga_learner_context(uuid) to authenticated;
grant execute on function public.get_daily_intelligence_queue(int,int) to authenticated;
grant execute on function public.get_post_mock_diagnosis(uuid) to authenticated;
grant execute on function public.confirm_mistake_category(uuid,text) to authenticated;
grant execute on function public.record_learner_action(text,text,text,text,text,jsonb) to authenticated;

comment on table public.learner_evidence_events is 'Immutable, idempotent learner evidence. One real interaction equals one event.';
comment on table public.learner_concept_states is 'Recomputable Mastery V1 projection; evidence tables remain authoritative.';
comment on column public.learner_concept_states.mastery_score is 'Rounded transparent mastery estimate. Never includes PYQ frequency/importance.';
comment on table public.assessment_question_catalog is 'Private validated question supply used for recovery; RLS exposes no rows to app clients.';
