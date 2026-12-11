\set ON_ERROR_STOP on

insert into auth.users(id,email) values
('00000000-0000-4000-8000-000000000001','phase3@test.local')
on conflict(id) do nothing;

insert into public.learning_nodes(id,node_key,kind,display_name,metadata) values
('40000000-0000-4000-8000-000000000001','concept:polity:article-32-constitutional-remedies','concept','Article 32 / Constitutional Remedies','{"subject":"Polity","topic":"Fundamental Rights"}');
insert into public.learning_nodes(id,node_key,kind,display_name,metadata) values
('40000000-0000-4000-8000-000000000002','topic:upsc:polity:fundamental-rights','topic','Fundamental Rights','{"subject":"Polity"}');
insert into public.learning_node_mappings(node_id,source_system,source_key,mapping_status,confidence,mapping_source,evidence,verified_at) values
('40000000-0000-4000-8000-000000000002','quiz_route','upsc:polity:fundamental-rights','verified',1,'editorial','{"scope":"route_only"}',now());

insert into public.assessment_question_catalog(question_id,question_snapshot,family_key,subject,topic,difficulty,trust_status,source_type,provenance_verified) values
('sql-q1','{"id":"sql-q1","question":"Which Article guarantees constitutional remedies?","options":["21","32","44","226"],"answer_index":1,"explanation":"Article 32 guarantees the right to constitutional remedies.","source_refs":[{"label":"NCERT XI · Indian Constitution at Work","tier":"verified"}]}'::jsonb,'article-number','Polity','Fundamental Rights','easy','verified','textbook',true),
('rec-q1','{"id":"rec-q1","question":"Article 32 directly concerns which right?","options":["Equality","Constitutional remedies","Education","Property"],"answer_index":1,"explanation":"It protects constitutional remedies."}'::jsonb,'meaning','Polity','Fundamental Rights','easy','verified','textbook',true),
('rec-q2','{"id":"rec-q2","question":"For Article 32, a citizen ordinarily approaches which court?","options":["Supreme Court","District Court","Tribunal","Gram Sabha"],"answer_index":0,"explanation":"Article 32 empowers the Supreme Court."}'::jsonb,'court','Polity','Fundamental Rights','medium','verified','textbook',true),
('rec-q3','{"id":"rec-q3","question":"Article 32 is itself classified as what?","options":["Directive Principle","Fundamental Right","Duty","Statute"],"answer_index":1,"explanation":"The right to constitutional remedies is a Fundamental Right."}'::jsonb,'classification','Polity','Fundamental Rights','medium','verified','textbook',true),
('rec-q4','{"id":"rec-q4","question":"Which writ protects against unlawful detention?","options":["Mandamus","Habeas corpus","Certiorari","Prohibition"],"answer_index":1,"explanation":"Habeas corpus tests unlawful detention."}'::jsonb,'writ-habeas','Polity','Fundamental Rights','hard','verified','textbook',true),
('rec-q5','{"id":"rec-q5","question":"Who called Article 32 the heart and soul of the Constitution?","options":["Nehru","Ambedkar","Rajendra Prasad","Patel"],"answer_index":1,"explanation":"Dr B. R. Ambedkar used this description."}'::jsonb,'ambedkar','Polity','Fundamental Rights','medium','verified','textbook',true);

insert into public.question_concept_mappings(question_id,concept_id,mapping_status,confidence,mapping_source,is_primary,verified_at)
select q,'40000000-0000-4000-8000-000000000001','verified',1,'editorial',true,now() from unnest(array['sql-q1','rec-q1','rec-q2','rec-q3','rec-q4','rec-q5']) q;
insert into public.learning_object_refs(concept_id,object_type,object_id,label,verified) values
('40000000-0000-4000-8000-000000000001','TEXTBOOK_CHUNK','fixture-ncert-article32','NCERT XI · Indian Constitution at Work',true);

insert into public.test_series(id,exam,target_year,title,status,test_count,total_duration_min)
values ('10000000-0000-4000-8000-000000000001','upsc',2027,'Phase 3 SQL Series','published',1,10);
insert into public.tests(id,series_id,slug,title,test_type,status,creation_mode,question_count,duration_min,max_marks,marks_per_question,negative_mark,rank_eligible,rank_policy,published_version,sections_layout)
values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','phase3-01','Polity Recovery Test','full_mock','published','frozen',1,10,2,2,0.66,true,'first_attempt',1,'[{"id":"main","name":"Main","count":1}]');
insert into public.test_versions(id,test_id,version,status,published_at,question_ids,question_snapshot,marking_rules,duration_min,validation_report,content_hash)
values ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',1,'published',now(),array['sql-q1'],'[{"id":"sql-q1","question":"Which Article guarantees constitutional remedies?","options":["21","32","44","226"],"answer_index":1,"sectionId":"main","subject":"Polity","topic":"Fundamental Rights","difficulty":"easy","explanation":"Article 32."}]','{"marks_per_question":2,"negative_mark":0.66,"max_marks":2,"sectional_timing":false,"sections":[{"id":"main","name":"Main","count":1}]}',10,'{"ok":true}','phase3-fixture-v1');

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);

do $$
declare r jsonb; r2 jsonb; action1 jsonb; action2 jsonb; blocked boolean:=false;
begin
  r:=public.record_learner_question_event('quiz:session-1:0:sql-q1','sql-q1','quiz_hub','session-1','incorrect','upsc','Polity','Fundamental Rights','easy',12000,'sure','{}');
  if (r->>'duplicate')::boolean then raise exception 'first evidence was duplicate'; end if;
  r2:=public.record_learner_question_event('quiz:session-1:0:sql-q1','sql-q1','quiz_hub','session-1','incorrect','upsc','Polity','Fundamental Rights','easy',12000,'sure','{}');
  if not (r2->>'duplicate')::boolean then raise exception 'duplicate evidence was accepted twice'; end if;
  if (select count(*) from public.learner_evidence_events where external_event_id='quiz:session-1:0:sql-q1')<>1 then raise exception 'event idempotency failed'; end if;
  if (select attempt_count from public.question_exposures where user_id=auth.uid() and question_id='sql-q1')<>1 then raise exception 'Phase 1 exposure was double counted'; end if;
  if not exists(select 1 from public.learner_mistake_signals where signal_type='HIGH_CONFIDENCE_ERROR') then raise exception 'explicit sure wrong signal missing'; end if;
  r:=public.record_learner_question_event('quiz:route-session:unmapped','route-only-question','quiz_hub','route-session','incorrect','upsc','Polity','Fundamental Rights','medium',9000,null,'{"quiz_route_key":"upsc:polity:fundamental-rights"}');
  if not exists(select 1 from public.learner_event_concepts ec join public.learner_evidence_events e on e.id=ec.event_id where e.external_event_id='quiz:route-session:unmapped' and ec.concept_id='40000000-0000-4000-8000-000000000002' and ec.mapping_status='inferred') then raise exception 'safe Quiz route fallback evidence missing'; end if;
  action1:=public.record_learner_action('test-action:accepted','accepted','recovery_quiz','RECOVERY_QUIZ','fixture-task','{"surface":"sql_test"}');
  action2:=public.record_learner_action('test-action:accepted','accepted','recovery_quiz','RECOVERY_QUIZ','fixture-task','{"surface":"sql_test"}');
  if not (action1->>'accepted')::boolean or not (action2->>'duplicate')::boolean then raise exception 'action idempotency failed'; end if;
  if (select count(*) from public.learner_action_events where external_event_id='test-action:accepted')<>1 then raise exception 'action event missing or duplicated'; end if;
  begin perform 1 from public.assessment_question_catalog limit 1; exception when insufficient_privilege then blocked:=true; end;
  if not blocked then raise exception 'private recovery answers are readable'; end if;
end $$;

do $$
declare started jsonb; submitted jsonb; aid uuid;
begin
  started:=public.start_test_series_attempt('20000000-0000-4000-8000-000000000001'); aid:=(started->>'attempt_id')::uuid;
  submitted:=public.submit_test_series_attempt(aid,'{"sql-q1":{"selected":0,"response_ms":8000}}',false);
  if (submitted->'attempt'->>'wrong')<>'1' then raise exception 'server scoring fixture failed'; end if;
  if (select count(*) from public.learner_evidence_events where source_attempt_id=aid)<>1 then raise exception 'test submission did not ingest exactly one event'; end if;
  perform public.submit_test_series_attempt(aid,'{}',false);
  if (select count(*) from public.learner_evidence_events where source_attempt_id=aid)<>1 then raise exception 'repeated submit double counted evidence'; end if;
end $$;

do $$
declare created int; queue jsonb; started jsonb; submitted jsonb; answers jsonb:='{}'; q jsonb;
begin
  created:=public.ensure_learner_recovery_queue(10);
  queue:=public.get_recovery_queue(10);
  if jsonb_array_length(queue)<>1 then raise exception 'recovery task not'; end if;
  started:=public.start_recovery_session((queue->0->>'id')::uuid);
  if jsonb_array_length(started->'questions')<3 then raise exception 'recovery quiz too small'; end if;
  if jsonb_path_exists(started,'$.questions[*].answer_index') then raise exception 'recovery answer leaked'; end if;
  if (select cardinality(question_ids) from public.recovery_sessions where id=(started->>'session_id')::uuid) < 3 then raise exception 'recovery selection was not persisted'; end if;
  for q in select value from jsonb_array_elements(started->'questions') loop
    answers:=answers||jsonb_build_object(q->>'id',case q->>'id' when 'rec-q1' then 1 when 'rec-q2' then 0 when 'rec-q3' then 1 when 'rec-q4' then 1 when 'rec-q5' then 1 when 'sql-q1' then 1 else 0 end);
  end loop;
  submitted:=public.submit_recovery_session((started->>'session_id')::uuid,answers);
  if not (submitted->>'passed')::boolean or submitted->>'next_step'<>'delayed_retention' then raise exception 'immediate recovery result wrong'; end if;
  if (select status from public.recovery_tasks where id=(queue->0->>'id')::uuid)<>'retest_due' then raise exception 'delayed retest was not scheduled'; end if;
  if not exists(select 1 from public.learner_action_events where external_event_id='recovery_session:'||(started->>'session_id')||':completed' and action_type='completed') then raise exception 'recovery completion action missing'; end if;
end $$;

do $$
declare summary jsonb; context jsonb; diagnosis jsonb; actions jsonb;
begin
  summary:=public.get_learner_mastery_summary(10,false);
  if jsonb_array_length(summary)<1 then raise exception 'mastery summary missing'; end if;
  if summary->0->>'state'='MASTERED' then raise exception 'immediate recovery incorrectly mastered concept'; end if;
  context:=public.get_miga_learner_context('40000000-0000-4000-8000-000000000001');
  if context->>'schema_version'<>'miga_learner_context_v1' then raise exception 'bounded Miga context missing'; end if;
  diagnosis:=public.get_post_mock_diagnosis((select id from public.test_attempts where user_id=auth.uid() and status='submitted' limit 1));
  if jsonb_array_length(diagnosis->'opportunities')<>1 then raise exception 'post-mock opportunity missing'; end if;
  if (diagnosis->>'marks_lost_on_repeated_concepts')::numeric<=0 then raise exception 'previous-error marks were not identified'; end if;
  actions:=public.get_daily_intelligence_queue(5,20);
  if jsonb_typeof(actions)<>'array' then raise exception 'daily intelligence queue invalid'; end if;
end $$;

reset role;
do $$ begin
  if (select count(*) from public.learner_intelligence_metrics where event_name='recommendation_accepted' and correlation_id='test-action:accepted')<>1 then raise exception 'recommendation acceptance metric missing or duplicated'; end if;
end $$;
select 'PHASE3_SQL_TESTS_PASSED' as result;
