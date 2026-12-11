-- MindGains Phase 4: one progressive evidence resolver for every product
-- surface. It never upgrades Quiz Hub route evidence into concept certainty.

alter table public.learner_intelligence_metrics
  drop constraint if exists learner_intelligence_metrics_event_name_check;
alter table public.learner_intelligence_metrics
  add constraint learner_intelligence_metrics_event_name_check check (event_name in (
    'mastery_updated','evidence_ingested','duplicate_evidence','evidence_ingestion_failed',
    'recovery_generated','recovery_started','recovery_completed','retest_passed','retest_failed',
    'recommendation_accepted','recommendation_completed','phase4_context_resolved',
    'phase4_action_rejected','phase4_notification_selected','phase4_study_lab_mapped'
  ));

create or replace function public.private_resolve_progressive_context(
  p_user uuid,
  p_surface text default 'home',
  p_limit int default 5
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  v_result jsonb;
begin
  if p_user is null then raise exception 'user required'; end if;
  if p_surface not in ('home','miga_chat','live2d','lesson','daily_dose','study_lab','quick_sprint','quiz_hub','test_series','pyq','recovery','notification') then
    raise exception 'unsupported intelligence surface';
  end if;

  with recursive
  identity_ctx as (
    select primary_exam,primary_curriculum,class_level
    from public.user_study_context where user_id=p_user
  ),
  state_base as (
    select s.*,n.kind,n.node_key,n.display_name,n.parent_id,n.metadata,
      p.display_name parent_name,p.kind parent_kind,p.parent_id grandparent_id,
      gp.display_name grandparent_name,gp.kind grandparent_kind
    from public.learner_concept_states s
    join public.learning_nodes n on n.id=s.concept_id and n.status='active'
    left join public.learning_nodes p on p.id=n.parent_id
    left join public.learning_nodes gp on gp.id=p.parent_id
    where s.user_id=p_user
  ),
  evidence as (
    select ec.concept_id,
      count(*) filter(where ec.mapping_status='verified' and ec.mapping_confidence>=0.9) verified_events,
      count(*) filter(where ec.mapping_status='inferred' and ec.mapping_confidence>=0.75) inferred_events,
      count(distinct coalesce(e.source_session_id,e.external_event_id)) independent_sessions,
      count(distinct (e.occurred_at at time zone 'Asia/Kolkata')::date) independent_days,
      count(*) filter(where e.retention_kind='delayed' and e.result='correct') delayed_passes,
      count(*) filter(where e.retention_kind='delayed' and e.result='incorrect') delayed_failures,
      (array_agg(e.id order by e.occurred_at desc))[1:8] supporting_event_ids
    from public.learner_event_concepts ec
    join public.learner_evidence_events e on e.id=ec.event_id and e.user_id=p_user
    where ec.user_id=p_user
    group by ec.concept_id
  ),
  resolved as (
    select b.*,
      case
        when b.kind='concept' and coalesce(e.verified_events,0)>0 and (coalesce(e.delayed_passes,0)+coalesce(e.delayed_failures,0)>0 or (e.verified_events>=3 and e.independent_sessions>=2 and e.independent_days>=2)) then 5
        when b.kind='concept' and coalesce(e.verified_events,0)>0 then 4
        when b.kind='concept' and coalesce(e.inferred_events,0)>0 then 3
        when b.kind='topic' then 2
        when b.kind='subject' then 1
        else 0
      end evidence_tier,
      coalesce(e.verified_events,0) verified_events,coalesce(e.inferred_events,0) inferred_events,
      coalesce(e.independent_sessions,0) independent_sessions,coalesce(e.independent_days,0) independent_days,
      coalesce(e.delayed_passes,0) delayed_passes,coalesce(e.delayed_failures,0) delayed_failures,
      coalesce(e.supporting_event_ids,'{}'::uuid[]) supporting_event_ids,
      case when b.kind='concept' then b.display_name end concept_name,
      case when b.kind='topic' then b.display_name when b.parent_kind='topic' then b.parent_name end topic_name,
      case when b.kind='subject' then b.display_name when b.parent_kind='subject' then b.parent_name when b.grandparent_kind='subject' then b.grandparent_name else b.metadata->>'subject' end subject_name
    from state_base b left join evidence e on e.concept_id=b.concept_id
  ),
  claims as (
    select r.*,
      case when r.state in ('DUE_FOR_REVIEW','AT_RISK') then 'due_review' when r.state in ('PROFICIENT','MASTERED') then 'strength' else 'needs_attention' end claim_type,
      case r.evidence_tier when 5 then 'longitudinal' when 4 then 'concept_verified' when 3 then 'concept_inferred' when 2 then 'topic' when 1 then 'subject' else 'cold_start' end claim_scope,
      case r.evidence_tier when 5 then 'longitudinal' when 4 then 'specific' when 3 then 'qualified' when 2 then 'broad' when 1 then 'broad' else 'generic' end wording_strength,
      case
        when r.evidence_tier=5 and r.state in ('DUE_FOR_REVIEW','AT_RISK') then format('You previously demonstrated this concept, and another retention check is now due.')
        when r.evidence_tier=5 then format('This is supported across %s independent learning sessions.',r.independent_sessions)
        when r.evidence_tier=4 and r.state in ('WEAK','AT_RISK') then format('%s needs another focused review.',r.concept_name)
        when r.evidence_tier=3 then format('You may need more practice with %s.',r.concept_name)
        when r.evidence_tier=2 then format('%s needs more practice based on your recent attempts.',r.topic_name)
        when r.evidence_tier=1 then format('%s has been weaker in your recent practice.',r.subject_name)
        else 'Continue planned syllabus learning to build a stronger learning signal.'
      end safe_reason
    from resolved r
  ),
  claim_json as (
    select jsonb_build_object(
      'id','claim:'||concept_id::text,'type',claim_type,'node_id',concept_id,'state',state,
      'subject',subject_name,'topic',topic_name,'concept',concept_name,
      'evidence_tier',evidence_tier,'scope',claim_scope,'wording_strength',wording_strength,
      'confidence',round(confidence_score::numeric/100,2),'supporting_event_ids',to_jsonb(supporting_event_ids),
      'reason',safe_reason,'updated_at',updated_at,
      'verified_source',(select jsonb_build_object('label',o.label,'object_id',o.object_id) from public.learning_object_refs o where o.concept_id=claims.concept_id and o.verified and o.object_type='TEXTBOOK_CHUNK' order by o.created_at desc limit 1)
    ) payload,
    case state when 'AT_RISK' then 100 when 'WEAK' then 92 when 'DUE_FOR_REVIEW' then 86 when 'LEARNING' then 65 when 'DEVELOPING' then 45 when 'PROFICIENT' then 25 else 15 end priority
    from claims
    where evidence_tier>0
    order by priority desc,next_review_at nulls last
    limit greatest(1,least(20,p_limit*3))
  ),
  action_candidates as (
    select 'recovery:'||r.id::text id,'START_RECOVERY' action_type,n.display_name title,
      r.reason_summary reason,coalesce((r.task_plan->1->>'count')::int,3)*2 estimated_minutes,4 evidence_tier,
      jsonb_build_object('recoveryTaskId',r.id) target,
      case when r.status='in_progress' then 120 when r.status='retest_due' then 115 else 105 end priority,true unfinished
    from public.recovery_tasks r join public.learning_nodes n on n.id=r.concept_id
    where r.user_id=p_user and r.status in ('queued','in_progress','retest_due') and r.due_at<=now()
    union all
    select 'attempt:'||a.id::text,'OPEN_TEST',t.title,'Continue your in-progress standardized test.',greatest(1,ceil(extract(epoch from (a.server_deadline_at-now()))/60)::int),0,
      jsonb_build_object('attemptId',a.id,'testId',a.test_id),125,true
    from public.test_attempts a join public.tests t on t.id=a.test_id
    where a.user_id=p_user and a.status='in_progress' and a.server_deadline_at>now()
    union all
    select 'lesson:'||lp.lesson_id::text,'CONTINUE_LESSON','Continue your lesson','You started this lesson and have not completed it yet.',8,0,
      jsonb_build_object('lessonId',lp.lesson_id::text),90,true
    from public.lesson_progress lp
    where lp.user_id=p_user and lp.status='unlocked' and lp.updated_at>now()-interval '30 days'
      and lp.lesson_id=(select lp2.lesson_id from public.lesson_progress lp2 where lp2.user_id=p_user and lp2.status='unlocked' and lp2.updated_at>now()-interval '30 days' order by lp2.updated_at desc limit 1)
    union all
    select 'studylab:'||s.id,'OPEN_STUDY_LAB',s.title,'Continue material you recently added to Study Lab.',10,0,
      jsonb_build_object('studyLabSessionId',s.id),80,true
    from public.study_lab_sessions s
    where s.user_id=p_user and s.updated_at>now()-interval '30 days'
      and s.id=(select s2.id from public.study_lab_sessions s2 where s2.user_id=p_user and s2.updated_at>now()-interval '30 days' order by s2.updated_at desc limit 1)
  ),
  priority_topic as (
    select * from claims where evidence_tier in (1,2,3,4,5) and state in ('WEAK','AT_RISK','DUE_FOR_REVIEW','LEARNING') order by case state when 'AT_RISK' then 1 when 'WEAK' then 2 when 'DUE_FOR_REVIEW' then 3 else 4 end,updated_at desc limit 1
  ),
  recommended as (
    select * from action_candidates
    union all
    select 'practice:'||p.concept_id::text,'START_PRACTICE',coalesce(p.topic_name,p.concept_name,p.subject_name,'Recommended practice'),p.safe_reason,5,p.evidence_tier,
      jsonb_strip_nulls(jsonb_build_object('examId',p.metadata->>'quiz_exam_id','subjectId',p.metadata->>'quiz_subject_id','topicId',p.metadata->>'quiz_topic_id')),75,false
    from priority_topic p
    where coalesce(p.metadata->>'quiz_exam_id','')<>''
    union all
    select 'sprint:'||p.concept_id::text,'START_QUICK_SPRINT','Smart Quick Sprint',
      'A balanced Sprint will include this priority area without dropping wider syllabus coverage.',5,p.evidence_tier,
      jsonb_strip_nulls(jsonb_build_object('examId',p.metadata->>'quiz_exam_id','subjectId',p.metadata->>'quiz_subject_id','topicId',p.metadata->>'quiz_topic_id')),70,false
    from priority_topic p
    where coalesce(p.metadata->>'quiz_exam_id','')<>''
    union all
    select 'pyq:'||p.concept_id::text,'OPEN_PYQ','Practise verified PYQs',
      'This area is frequently tested historically and currently needs practice.',10,p.evidence_tier,'{}'::jsonb,68,false
    from priority_topic p
    where p.evidence_tier>=4 and public.private_concept_pyq_importance(p.concept_id)>0
    union all
    select 'test:'||t.id::text,'OPEN_TEST',t.title,'A published test in your series is available.',t.duration_min,0,jsonb_build_object('testId',t.id),60,false
    from public.tests t join public.test_series ts on ts.id=t.series_id
    where t.status='published' and ts.status='published' and (ts.availability='always' or now() between ts.starts_at and ts.ends_at)
      and not exists(select 1 from public.test_attempts a where a.user_id=p_user and a.test_id=t.id and a.status in ('submitted','auto_submitted'))
      and t.id=(select t2.id from public.tests t2 join public.test_series ts2 on ts2.id=t2.series_id where t2.status='published' and ts2.status='published' and (ts2.availability='always' or now() between ts2.starts_at and ts2.ends_at) and not exists(select 1 from public.test_attempts a2 where a2.user_id=p_user and a2.test_id=t2.id and a2.status in ('submitted','auto_submitted')) order by ts2.sort_order,t2.sort_order limit 1)
    union all
    select 'cold-start:'||coalesce((select primary_exam from identity_ctx),'general'),'START_QUICK_SPRINT',
      case when (select primary_exam from identity_ctx) is null then 'Start a Quick Sprint' else 'Start a '||upper((select primary_exam from identity_ctx))||' Quick Sprint' end,
      'Build learning evidence while covering your syllabus.',5,0,jsonb_strip_nulls(jsonb_build_object('examId',(select primary_exam from identity_ctx))),20,false
  ),
  ranked_actions as (
    select *,row_number() over(order by priority desc,id) rank_no from recommended
  ),
  today as (
    select count(*) filter(where event_type='QUESTION_ATTEMPTED') questions_attempted,
      count(*) filter(where event_type='QUESTION_ATTEMPTED' and result='correct') correct,
      count(*) filter(where event_type in ('REMEDIATION_COMPLETED','RETENTION_CHECK_PASSED')) recoveries_completed,
      count(*) filter(where event_type='LESSON_COMPLETED') lessons_completed
    from public.learner_evidence_events
    where user_id=p_user and occurred_at>=(date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
  ),
  week as (
    select count(*) filter(where event_type='QUESTION_ATTEMPTED') questions_attempted,
      count(*) filter(where event_type='QUESTION_ATTEMPTED' and result='correct') correct,
      count(*) filter(where event_type in ('REMEDIATION_COMPLETED','RETENTION_CHECK_PASSED')) recoveries_completed,
      count(*) filter(where event_type='LESSON_COMPLETED') lessons_completed
    from public.learner_evidence_events
    where user_id=p_user and occurred_at>=now()-interval '7 days'
  ),
  recent_assessment as (
    select jsonb_build_object('attempt_id',a.id,'test_id',a.test_id,'title',t.title,'net_score',a.net_score,'max_marks',a.max_marks,'accuracy',a.accuracy,'submitted_at',a.submitted_at)
    payload from public.test_attempts a join public.tests t on t.id=a.test_id
    where a.user_id=p_user and a.status in ('submitted','auto_submitted') order by a.submitted_at desc limit 1
  )
  select jsonb_build_object(
    'schema_version','progressive_learner_context_v1','generated_at',now(),'surface',p_surface,
    'identity',jsonb_build_object('exam',(select primary_exam from identity_ctx),'curriculum',(select primary_curriculum from identity_ctx),'class_level',(select class_level from identity_ctx),'language',null,'study_goal',(select primary_exam from identity_ctx),'daily_time_budget_minutes',null),
    'claims',coalesce((select jsonb_agg(payload order by priority desc) from claim_json),'[]'::jsonb),
    'primary_action',(select jsonb_build_object('id',id,'type',action_type,'title',title,'reason',reason,'estimated_minutes',estimated_minutes,'evidence_tier',evidence_tier,'target',target) from ranked_actions where rank_no=1),
    'secondary_actions',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',action_type,'title',title,'reason',reason,'estimated_minutes',estimated_minutes,'evidence_tier',evidence_tier,'target',target) order by rank_no) from ranked_actions where rank_no between 2 and 4),'[]'::jsonb),
    'unfinished',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',action_type,'title',title,'reason',reason,'estimated_minutes',estimated_minutes,'evidence_tier',evidence_tier,'target',target) order by priority desc) from ranked_actions where unfinished),'[]'::jsonb),
    'today',jsonb_build_object('questions_attempted',coalesce((select questions_attempted from today),0),'correct',coalesce((select correct from today),0),'recoveries_completed',coalesce((select recoveries_completed from today),0),'lessons_completed',coalesce((select lessons_completed from today),0)),
    'week',jsonb_build_object('questions_attempted',coalesce((select questions_attempted from week),0),'correct',coalesce((select correct from week),0),'recoveries_completed',coalesce((select recoveries_completed from week),0),'lessons_completed',coalesce((select lessons_completed from week),0)),
    'recent_assessment',(select payload from recent_assessment)
  ) into v_result;

  if random()<0.05 then
    insert into public.learner_intelligence_metrics(event_name,user_id,metadata)
    values('phase4_context_resolved',p_user,jsonb_build_object('surface',p_surface,'top_evidence_tier',coalesce((v_result->'claims'->0->>'evidence_tier')::int,0),'schema_version','progressive_learner_context_v1'));
  end if;
  return v_result;
end;
$$;

create or replace function public.get_progressive_learner_context(p_surface text default 'home',p_limit int default 5)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  return public.private_resolve_progressive_context(v_user,p_surface,greatest(1,least(10,p_limit)));
end;
$$;

revoke all on function public.private_resolve_progressive_context(uuid,text,int) from public,anon,authenticated;
grant execute on function public.private_resolve_progressive_context(uuid,text,int) to service_role;
revoke all on function public.get_progressive_learner_context(text,int) from public,anon;
grant execute on function public.get_progressive_learner_context(text,int) to authenticated;

comment on function public.private_resolve_progressive_context(uuid,text,int) is
'Canonical Phase 4 evidence resolver. Route/topic evidence remains tier 2 and never becomes verified concept evidence.';

-- Generated Study Lab/lesson objects can be connected to the learning graph,
-- but clients cannot mark them verified. Only service/editorial workflows may
-- promote trust after validation.
create or replace function public.register_learning_object_reference(
  p_concept_id uuid,
  p_object_type text,
  p_object_id text,
  p_label text,
  p_metadata jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if p_object_type not in ('LESSON','STUDYLAB_ARTIFACT','FLASHCARD','MIGA_EXPLANATION') then
    raise exception 'unsupported learner-created object type';
  end if;
  if not exists(select 1 from public.learning_nodes where id=p_concept_id and status='active') then
    raise exception 'unknown learning node';
  end if;
  if nullif(trim(p_object_id),'') is null or length(p_object_id)>240 then raise exception 'invalid object id'; end if;
  if nullif(trim(p_label),'') is null or length(p_label)>160 then raise exception 'invalid label'; end if;
  if octet_length(coalesce(p_metadata,'{}')::text)>10000 then raise exception 'metadata too large'; end if;
  insert into public.learning_object_refs(concept_id,object_type,object_id,label,verified,metadata)
  values(p_concept_id,p_object_type,trim(p_object_id),trim(p_label),false,
    jsonb_strip_nulls(coalesce(p_metadata,'{}')||jsonb_build_object('created_by_user',v_user)))
  on conflict(concept_id,object_type,object_id) do update
    set label=excluded.label,metadata=public.learning_object_refs.metadata||excluded.metadata
    where public.learning_object_refs.metadata->>'created_by_user'=v_user::text
  returning id into v_id;
  if v_id is null then
    raise exception 'learning object belongs to another learner or is editorially managed';
  end if;
  return v_id;
end;
$$;

revoke all on function public.register_learning_object_reference(uuid,text,text,text,jsonb) from public,anon;
grant execute on function public.register_learning_object_reference(uuid,text,text,text,jsonb) to authenticated;

-- Non-assessment completion is useful for continuity and the daily story, but
-- it is deliberately not attached to a concept state. Completing a lesson is
-- engagement evidence, not proof that retrieval succeeded.
create or replace function public.record_learner_activity_event(
  p_external_event_id text,
  p_event_type text,
  p_object_type text,
  p_object_id text,
  p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_id uuid;
begin
  if v_user is null then raise exception 'not authenticated'; end if;
  if p_event_type not in ('LESSON_COMPLETED','CONCEPT_REVIEWED') then raise exception 'unsupported activity event'; end if;
  if nullif(trim(p_external_event_id),'') is null or length(p_external_event_id)>240 then raise exception 'invalid event id'; end if;
  if nullif(trim(p_object_id),'') is null or length(p_object_id)>240 then raise exception 'invalid object id'; end if;
  if octet_length(coalesce(p_metadata,'{}')::text)>10000 then raise exception 'metadata too large'; end if;
  insert into public.learner_evidence_events(
    user_id,external_event_id,event_type,source,source_session_id,result,metadata
  ) values(
    v_user,trim(p_external_event_id),p_event_type,
    case when p_event_type='LESSON_COMPLETED' then 'lesson' else 'revision' end,
    trim(p_object_id),'reviewed',
    jsonb_strip_nulls(coalesce(p_metadata,'{}')||jsonb_build_object('object_type',left(trim(p_object_type),60),'object_id',trim(p_object_id)))
  ) on conflict(user_id,external_event_id) do nothing returning id into v_id;
  return jsonb_build_object('accepted',v_id is not null,'duplicate',v_id is null);
end;
$$;

revoke all on function public.record_learner_activity_event(text,text,text,text,jsonb) from public,anon;
grant execute on function public.record_learner_activity_event(text,text,text,text,jsonb) to authenticated;

create or replace function public.resolve_study_lab_candidates(p_labels text[])
returns jsonb language sql security definer set search_path=public as $$
  with input as (
    select left(trim(label),160) label,public.normalize_learning_key(label) label_key
    from unnest(coalesce(p_labels,'{}'::text[])) label
    where nullif(trim(label),'') is not null
    limit 20
  ), matched as (
    select distinct on (i.label)
      i.label,n.id node_id,n.display_name canonical_label,
      'inferred'::text mapping_status,0.750::numeric confidence
    from input i
    left join public.learning_node_aliases a on a.alias_key=i.label_key
    left join public.learning_nodes n on n.id=coalesce(a.node_id,(
      select n2.id from public.learning_nodes n2
      where n2.status='active' and public.normalize_learning_key(n2.display_name)=i.label_key
      order by case n2.kind when 'concept' then 1 when 'topic' then 2 when 'subject' then 3 else 4 end
      limit 1
    )) and n.status='active'
    order by i.label,n.id nulls last
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'label',label,'canonical_node_id',node_id,'canonical_label',canonical_label,
    'mapping_status',case when node_id is null then 'unresolved' else mapping_status end,
    'confidence',case when node_id is null then 0 else confidence end
  )),'[]'::jsonb) from matched;
$$;

revoke all on function public.resolve_study_lab_candidates(text[]) from public,anon;
grant execute on function public.resolve_study_lab_candidates(text[]) to authenticated;

-- Operational/editorial health only. This is intentionally service-only and
-- never exposed as learner mastery. A concept is recovery-ready only with at
-- least three validated, verified, distinct question families.
create or replace view public.concept_recovery_supply_health
with (security_invoker=true) as
select
  n.id concept_id,
  n.node_key,
  n.display_name,
  count(distinct q.question_id) filter (
    where m.mapping_status='verified' and m.confidence>=0.9
      and q.trust_status in ('validated','verified')
  ) verified_questions,
  count(distinct coalesce(q.family_key,q.question_id)) filter (
    where m.mapping_status='verified' and m.confidence>=0.9
      and q.trust_status in ('validated','verified')
  ) distinct_families,
  count(distinct o.id) filter (where o.object_type='TEXTBOOK_CHUNK' and o.verified) verified_sources,
  (
    count(distinct coalesce(q.family_key,q.question_id)) filter (
      where m.mapping_status='verified' and m.confidence>=0.9
        and q.trust_status in ('validated','verified')
    ) >= 3
  ) recovery_eligible
from public.learning_nodes n
left join public.question_concept_mappings m on m.concept_id=n.id
left join public.assessment_question_catalog q on q.question_id=m.question_id
left join public.learning_object_refs o on o.concept_id=n.id
where n.kind='concept' and n.status='active'
group by n.id,n.node_key,n.display_name;

revoke all on public.concept_recovery_supply_health from public,anon,authenticated;
grant select on public.concept_recovery_supply_health to service_role;
