\set ON_ERROR_STOP on

insert into auth.users(id,email) values
  ('00000000-0000-4000-8000-000000000001','one@test.local'),
  ('00000000-0000-4000-8000-000000000002','two@test.local'),
  ('00000000-0000-4000-8000-000000000003','three@test.local');

insert into public.test_series(id,exam,target_year,title,status,test_count,total_duration_min)
values ('10000000-0000-4000-8000-000000000001','upsc',2027,'SQL Verification Series','published',1,10);

insert into public.tests(
  id,series_id,slug,title,test_type,status,creation_mode,question_count,duration_min,
  max_marks,marks_per_question,negative_mark,rank_eligible,rank_policy,published_version,
  sections_layout
) values (
  '20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',
  'frozen-01','Frozen SQL Test','full_mock','published','frozen',3,10,6,2,0.5,true,
  'first_attempt',1,'[{"id":"main","name":"Main","count":3}]'::jsonb
);

insert into public.test_versions(
  id,test_id,version,status,published_at,question_ids,question_snapshot,marking_rules,
  duration_min,validation_report,content_hash
) values (
  '30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  1,'published',now(),array['sql-q1','sql-q2','sql-q3'],
  '[
    {"id":"sql-q1","question":"Q1","options":["A","B","C","D"],"answer_index":1,"sectionId":"main","subject":"Polity","topic":"Rights","difficulty":"easy","explanation":"Q1 explanation","trust_status":"verified","source_type":"textbook"},
    {"id":"sql-q2","question":"Q2","options":["A","B","C","D"],"answer_index":0,"sectionId":"main","subject":"Economy","topic":"Inflation","difficulty":"medium","explanation":"Q2 explanation","trust_status":"verified","source_type":"textbook"},
    {"id":"sql-q3","question":"Q3","options":["A","B","C","D"],"answer_index":2,"sectionId":"main","subject":"History","topic":"Modern India","difficulty":"hard","explanation":"Q3 explanation","trust_status":"verified","source_type":"pyq"}
  ]'::jsonb,
  '{"marks_per_question":2,"negative_mark":0.5,"max_marks":6,"sectional_timing":false,"sections":[{"id":"main","name":"Main","count":3}]}'::jsonb,
  10,'{"ok":true}'::jsonb,'sql-fixture-v1'
);

insert into public.tests(
  id,series_id,slug,title,test_type,status,creation_mode,question_count,duration_min,
  max_marks,marks_per_question,negative_mark,sectional_timing,rank_eligible,rank_policy,published_version,
  sections_layout
) values (
  '20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001',
  'sectional-01','Section Timer SQL Test','sectional','published','frozen',4,2,4,1,0,true,false,
  'first_attempt',1,'[{"id":"s1","name":"Paper I","count":2,"durationMin":1},{"id":"s2","name":"Paper II","count":2,"durationMin":1}]'::jsonb
);

insert into public.test_versions(
  id,test_id,version,status,published_at,question_ids,question_snapshot,marking_rules,
  duration_min,validation_report,content_hash
) values (
  '30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002',
  1,'published',now(),array['sec-q1','sec-q2','sec-q3','sec-q4'],
  '[
    {"id":"sec-q1","question":"S1Q1","options":["A","B"],"answer_index":0,"sectionId":"s1","subject":"A","topic":"A","explanation":"E"},
    {"id":"sec-q2","question":"S1Q2","options":["A","B"],"answer_index":1,"sectionId":"s1","subject":"A","topic":"B","explanation":"E"},
    {"id":"sec-q3","question":"S2Q1","options":["A","B","C"],"answer_index":2,"sectionId":"s2","subject":"B","topic":"C","explanation":"E"},
    {"id":"sec-q4","question":"S2Q2","options":["A","B"],"answer_index":1,"sectionId":"s2","subject":"B","topic":"D","explanation":"E"}
  ]'::jsonb,
  '{"marks_per_question":1,"negative_mark":0,"max_marks":4,"sectional_timing":true,"sections":[{"id":"s1","name":"Paper I","count":2,"durationMin":1},{"id":"s2","name":"Paper II","count":2,"durationMin":1}]}'::jsonb,
  2,'{"ok":true}'::jsonb,'sql-sectional-v1'
);

create temp table phase2_test_ids(name text primary key,id uuid not null);
grant select,insert on phase2_test_ids to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);

do $$
declare v_start jsonb; v_resume_start jsonb; v_session jsonb; v_submit jsonb; v_repeat_submit jsonb; v_id uuid; blocked boolean:=false;
begin
  begin
    perform 1 from public.test_versions limit 1;
  exception when insufficient_privilege then blocked:=true;
  end;
  if not blocked then raise exception 'authenticated client could read private frozen answer table'; end if;

  v_start:=public.start_test_series_attempt('20000000-0000-4000-8000-000000000001');
  v_id:=(v_start->>'attempt_id')::uuid;
  if jsonb_path_exists(v_start,'$.paper[*].answer_index') then raise exception 'answer key leaked before submit'; end if;
  if (v_start->>'is_rank_counting')::boolean is not true then raise exception 'first frozen attempt should rank'; end if;
  v_resume_start:=public.start_test_series_attempt('20000000-0000-4000-8000-000000000001');
  if (v_resume_start->>'attempt_id')::uuid<>v_id or (v_resume_start->>'resumed')::boolean is not true then raise exception 'start was not idempotent for in-progress attempt'; end if;
  blocked:=false;
  begin
    perform public.get_test_series_attempt_review(v_id);
  exception when others then blocked:=true;
  end;
  if not blocked then raise exception 'review exposed answers before submission'; end if;
  perform public.save_test_series_progress(v_id,'{"sql-q1":{"selected":1,"response_ms":10000},"sql-q2":{"selected":2,"response_ms":20000}}'::jsonb,1,array['sql-q2']);
  v_session:=public.get_test_series_attempt(v_id);
  if v_session->'answers'->'sql-q1'->>'selected'<>'1' then raise exception 'resume did not preserve answers'; end if;
  v_submit:=public.submit_test_series_attempt(v_id,'{"sql-q1":{"selected":1,"response_ms":10000},"sql-q2":{"selected":2,"response_ms":20000}}'::jsonb,false);
  if (v_submit->'attempt'->>'net_score')::numeric<>1.5 then raise exception 'negative marking incorrect: %',v_submit; end if;
  if (v_submit->'attempt'->>'correct')::int<>1 or (v_submit->'attempt'->>'wrong')::int<>1 or (v_submit->'attempt'->>'skipped')::int<>1 then raise exception 'result counts incorrect'; end if;
  if jsonb_array_length(v_submit->'attempt'->'subject_scores')<>3 then raise exception 'subject analytics missing'; end if;
  if jsonb_array_length(public.get_test_series_attempt_review(v_id))<>3 then raise exception 'review rows missing'; end if;
  v_repeat_submit:=public.submit_test_series_attempt(v_id,'{"sql-q1":{"selected":0}}'::jsonb,false);
  if (v_repeat_submit->'attempt'->>'net_score')::numeric<>1.5 then raise exception 'repeated submit was not idempotent'; end if;
  insert into phase2_test_ids values ('user1-first',v_id);

  v_start:=public.start_test_series_attempt('20000000-0000-4000-8000-000000000001');
  if (v_start->>'attempt_number')::int<>2 or (v_start->>'is_rank_counting')::boolean then raise exception 'retake rank policy incorrect'; end if;
end $$;

do $$
declare v_start jsonb; v_advance jsonb; v_session jsonb; v_submit jsonb; v_id uuid;
begin
  v_start:=public.start_test_series_attempt('20000000-0000-4000-8000-000000000002');
  v_id:=(v_start->>'attempt_id')::uuid;
  perform public.save_test_series_progress(v_id,'{"sec-q1":{"selected":0},"sec-q3":{"selected":0}}'::jsonb,0,'{}');
  v_session:=public.get_test_series_attempt(v_id);
  if v_session->'answers'?'sec-q3' then raise exception 'future section answer was accepted'; end if;
  v_advance:=public.advance_test_series_section(v_id,0);
  if (v_advance->>'active_section_index')::int<>1 then raise exception 'section did not advance'; end if;
  perform public.save_test_series_progress(v_id,'{"sec-q1":{"selected":1},"sec-q3":{"selected":2}}'::jsonb,2,'{}');
  v_session:=public.get_test_series_attempt(v_id);
  if v_session->'answers'->'sec-q1'->>'selected'<>'0' then raise exception 'locked section answer was mutated'; end if;
  if v_session->'answers'->'sec-q3'->>'selected'<>'2' then raise exception 'active section answer was not saved'; end if;
  v_submit:=public.submit_test_series_attempt(v_id,'{"sec-q1":{"selected":1},"sec-q2":{"selected":1},"sec-q3":{"selected":2},"sec-q4":{"selected":1}}'::jsonb,false);
  if (v_submit->'attempt'->>'net_score')::numeric<>3 then raise exception 'section-scoped submit was incorrect: %',v_submit; end if;
  if (v_submit->'attempt'->>'skipped')::int<>1 then raise exception 'locked unanswered question was changed during submit'; end if;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$
declare v_start jsonb; v_submit jsonb; v_id uuid;
begin
  v_start:=public.start_test_series_attempt('20000000-0000-4000-8000-000000000001');
  v_id:=(v_start->>'attempt_id')::uuid;
  v_submit:=public.submit_test_series_attempt(v_id,'{"sql-q1":{"selected":1},"sql-q2":{"selected":0},"sql-q3":{"selected":2}}'::jsonb,false);
  if (v_submit->'attempt'->>'net_score')::numeric<>6 then raise exception 'perfect score incorrect'; end if;
  if (v_submit->'rank'->>'rank')::int<>1 or (v_submit->'rank'->>'total_participants')::int<>2 then raise exception 'AIR calculation incorrect: %',v_submit->'rank'; end if;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
do $$
declare v_start jsonb; v_id uuid;
begin
  v_start:=public.start_test_series_attempt('20000000-0000-4000-8000-000000000001');
  v_id:=(v_start->>'attempt_id')::uuid;
  perform public.save_test_series_progress(v_id,'{"sql-q1":{"selected":1}}'::jsonb,0,'{}');
  insert into phase2_test_ids values ('expired',v_id);
end $$;

reset role;
update public.test_attempts set server_deadline_at=now()-interval '1 second'
where id=(select id from phase2_test_ids where name='expired');

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);
do $$
declare v_submit jsonb; v_id uuid;
begin
  select id into v_id from phase2_test_ids where name='expired';
  v_submit:=public.submit_test_series_attempt(v_id,'{"sql-q1":{"selected":0},"sql-q2":{"selected":0}}'::jsonb,true);
  if (v_submit->'attempt'->>'net_score')::numeric<>2 then raise exception 'expired submit accepted late answer changes: %',v_submit; end if;
  if v_submit->'attempt'->>'status'<>'auto_submitted' then raise exception 'expired attempt not auto-submitted'; end if;
end $$;

reset role;
do $$
declare blocked boolean:=false;
begin
  begin
    update public.test_versions set question_snapshot='[]'::jsonb
    where id='30000000-0000-4000-8000-000000000001';
  exception when others then blocked:=true;
  end;
  if not blocked then raise exception 'published/attempted version content was mutable'; end if;
end $$;

select 'PASS: Phase 2 SQL runtime, privacy, idempotency, scoring, resume, sectional locking, ranking, expiry and immutability checks' as result;
