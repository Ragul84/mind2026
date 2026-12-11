-- Circle scheduled quizzes: digital homework. A teacher picks a real Quiz
-- Hub topic (no AI — question pool already exists), a question count, and a
-- start time; every student gets notified when it's created, again ~5 minutes
-- before it starts, and again the moment it goes live; after it's done the
-- teacher gets a results leaderboard. The question set is snapshotted at
-- creation time (not re-pulled per student) so every learner sees the exact
-- same quiz and scores are comparable.

create table if not exists public.learning_circle_quizzes (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.learning_circles(id) on delete cascade,
  creator_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 120),
  topic_label text not null check (char_length(trim(topic_label)) between 1 and 200),
  questions jsonb not null,
  question_count integer not null check (question_count between 1 and 50),
  starts_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'completed')),
  notify_5min_sent boolean not null default false,
  notify_start_sent boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.learning_circle_quiz_attempts (
  quiz_id uuid not null references public.learning_circle_quizzes(id) on delete cascade,
  learner_user_id uuid not null references auth.users(id) on delete cascade,
  correct_count integer not null check (correct_count >= 0),
  total_count integer not null check (total_count > 0),
  score numeric(6,2) not null check (score >= 0),
  completed_at timestamptz not null default now(),
  primary key (quiz_id, learner_user_id)
);

create index if not exists learning_circle_quizzes_circle_idx on public.learning_circle_quizzes(circle_id, starts_at desc);
create index if not exists learning_circle_quiz_attempts_quiz_idx on public.learning_circle_quiz_attempts(quiz_id, score desc);

alter table public.learning_circle_quizzes enable row level security;
alter table public.learning_circle_quiz_attempts enable row level security;

create policy "circle quizzes visible to circle members" on public.learning_circle_quizzes
  for select to authenticated using (public.is_learning_circle_member(circle_id));
create policy "circle quiz attempts visible to owner and teacher" on public.learning_circle_quiz_attempts
  for select to authenticated using (
    learner_user_id = auth.uid()
    or exists (
      select 1 from public.learning_circle_quizzes q
      where q.id = quiz_id and public.is_learning_circle_teacher(q.circle_id)
    )
  );

create or replace function public.create_learning_circle_quiz(
  p_circle_id uuid, p_title text, p_topic_label text, p_questions jsonb,
  p_question_count integer, p_starts_at timestamptz
) returns public.learning_circle_quizzes
language plpgsql security definer set search_path = public as $$
declare v_quiz public.learning_circle_quizzes;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not public.is_learning_circle_teacher(p_circle_id) then raise exception 'Only a teacher can schedule a class quiz'; end if;
  if p_starts_at < now() - interval '2 minutes' then raise exception 'Start time must be now or in the future'; end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) < 1 then raise exception 'No questions were picked up for this topic'; end if;

  insert into public.learning_circle_quizzes(circle_id, creator_user_id, title, topic_label, questions, question_count, starts_at)
  values (p_circle_id, auth.uid(), trim(p_title), trim(p_topic_label), p_questions, p_question_count, p_starts_at)
  returning * into v_quiz;

  insert into public.learning_circle_notifications(user_id, circle_id, kind, title, body, payload)
  select m.user_id, p_circle_id, 'quiz_scheduled', 'New class quiz scheduled',
    v_quiz.title || ' — ' || to_char(v_quiz.starts_at at time zone 'Asia/Kolkata', 'FMDD Mon, HH12:MI AM'),
    jsonb_build_object('quiz_id', v_quiz.id)
  from public.learning_circle_members m where m.circle_id = p_circle_id and m.role = 'student';

  return v_quiz;
end $$;

create or replace function public.get_learning_circle_quizzes(p_circle_id uuid)
returns table(
  id uuid, title text, topic_label text, question_count integer, starts_at timestamptz,
  status text, my_correct_count integer, my_total_count integer, my_score numeric,
  attempt_count bigint, created_at timestamptz
) language sql stable security definer set search_path = public as $$
  select q.id, q.title, q.topic_label, q.question_count, q.starts_at, q.status,
    a.correct_count, a.total_count, a.score,
    (select count(*) from public.learning_circle_quiz_attempts x where x.quiz_id = q.id),
    q.created_at
  from public.learning_circle_quizzes q
  left join public.learning_circle_quiz_attempts a on a.quiz_id = q.id and a.learner_user_id = auth.uid()
  where q.circle_id = p_circle_id and public.is_learning_circle_member(p_circle_id)
  order by q.starts_at desc;
$$;

-- Returns the question set only once a quiz has actually gone live — a
-- student can't peek at a scheduled quiz's questions before it starts.
create or replace function public.get_learning_circle_quiz_questions(p_quiz_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_quiz public.learning_circle_quizzes;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_quiz from public.learning_circle_quizzes where id = p_quiz_id;
  if v_quiz.id is null or not public.is_learning_circle_member(v_quiz.circle_id) then raise exception 'Quiz not found'; end if;
  if v_quiz.status = 'scheduled' then raise exception 'This quiz has not started yet'; end if;
  return v_quiz.questions;
end $$;

create or replace function public.submit_learning_circle_quiz_attempt(
  p_quiz_id uuid, p_correct_count integer, p_total_count integer, p_score numeric
) returns void language plpgsql security definer set search_path = public as $$
declare v_quiz public.learning_circle_quizzes;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_quiz from public.learning_circle_quizzes where id = p_quiz_id;
  if v_quiz.id is null then raise exception 'Quiz not found'; end if;
  if v_quiz.status = 'scheduled' then raise exception 'This quiz has not started yet'; end if;
  if not exists (select 1 from public.learning_circle_members where circle_id = v_quiz.circle_id and user_id = auth.uid() and role = 'student') then
    raise exception 'Only a student in this class can submit this quiz';
  end if;
  insert into public.learning_circle_quiz_attempts(quiz_id, learner_user_id, correct_count, total_count, score)
  values (p_quiz_id, auth.uid(), greatest(0, p_correct_count), greatest(1, p_total_count), greatest(0, p_score))
  on conflict (quiz_id, learner_user_id) do update set
    correct_count = excluded.correct_count, total_count = excluded.total_count,
    score = excluded.score, completed_at = now();
end $$;

create or replace function public.get_learning_circle_quiz_results(p_quiz_id uuid)
returns table(learner_user_id uuid, full_name text, correct_count integer, total_count integer, score numeric, completed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.learner_user_id, coalesce(p.full_name, 'MindGains learner'), a.correct_count, a.total_count, a.score, a.completed_at
  from public.learning_circle_quiz_attempts a
  join public.learning_circle_quizzes q on q.id = a.quiz_id
  left join public.user_profiles p on p.id = a.learner_user_id
  where a.quiz_id = p_quiz_id and public.is_learning_circle_teacher(q.circle_id)
  order by a.score desc, a.completed_at asc;
$$;

-- Runs every minute via cron below. Deliberately cheap: two small index
-- scans, only touches rows near their reminder/start boundary.
create or replace function public.tick_learning_circle_quiz_reminders()
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.learning_circle_notifications(user_id, circle_id, kind, title, body, payload)
  select m.user_id, q.circle_id, 'quiz_starting_soon', 'Quiz starting in 5 minutes',
    q.title, jsonb_build_object('quiz_id', q.id)
  from public.learning_circle_quizzes q
  join public.learning_circle_members m on m.circle_id = q.circle_id and m.role = 'student'
  where q.status = 'scheduled' and not q.notify_5min_sent
    and q.starts_at <= now() + interval '5 minutes';

  update public.learning_circle_quizzes set notify_5min_sent = true
  where status = 'scheduled' and not notify_5min_sent and starts_at <= now() + interval '5 minutes';

  insert into public.learning_circle_notifications(user_id, circle_id, kind, title, body, payload)
  select m.user_id, q.circle_id, 'quiz_live', 'Quiz is live now',
    q.title || ' — open it and start.', jsonb_build_object('quiz_id', q.id)
  from public.learning_circle_quizzes q
  join public.learning_circle_members m on m.circle_id = q.circle_id and m.role = 'student'
  where q.status = 'scheduled' and not q.notify_start_sent and q.starts_at <= now();

  update public.learning_circle_quizzes set status = 'live', notify_start_sent = true
  where status = 'scheduled' and not notify_start_sent and starts_at <= now();
end $$;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'mindgains-circle-quiz-reminders') then
    perform cron.unschedule('mindgains-circle-quiz-reminders');
  end if;
end $$;

select cron.schedule(
  'mindgains-circle-quiz-reminders',
  '* * * * *',
  $$select public.tick_learning_circle_quiz_reminders();$$
);

alter table public.learning_circle_notifications
  drop constraint if exists learning_circle_notifications_kind_check;
alter table public.learning_circle_notifications
  add constraint learning_circle_notifications_kind_check check (kind in (
    'assignment_published', 'assignment_due', 'assignment_completed',
    'progress_link_requested', 'progress_link_approved',
    'quiz_scheduled', 'quiz_starting_soon', 'quiz_live'
  ));

revoke all on function public.create_learning_circle_quiz(uuid, text, text, jsonb, integer, timestamptz) from public;
revoke all on function public.get_learning_circle_quizzes(uuid) from public;
revoke all on function public.get_learning_circle_quiz_questions(uuid) from public;
revoke all on function public.submit_learning_circle_quiz_attempt(uuid, integer, integer, numeric) from public;
revoke all on function public.get_learning_circle_quiz_results(uuid) from public;
grant execute on function public.create_learning_circle_quiz(uuid, text, text, jsonb, integer, timestamptz), public.get_learning_circle_quizzes(uuid), public.get_learning_circle_quiz_questions(uuid), public.submit_learning_circle_quiz_attempt(uuid, integer, integer, numeric), public.get_learning_circle_quiz_results(uuid) to authenticated;
