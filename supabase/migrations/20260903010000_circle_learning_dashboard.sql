-- MindGains Circle learning layer.
-- Shared data is intentionally limited to progress signals and assignments. It never
-- grants access to MIGA chats, answer text, uploaded material, or private notes.

create table if not exists public.learning_circle_assignments (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.learning_circles(id) on delete cascade,
  creator_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 120),
  instructions text null check (char_length(coalesce(instructions, '')) <= 800),
  topic text null check (char_length(coalesce(topic, '')) <= 160),
  subject text null check (char_length(coalesce(subject, '')) <= 80),
  quiz_route text null check (char_length(coalesce(quiz_route, '')) <= 500),
  due_at timestamptz null,
  published_at timestamptz not null default now(),
  archived_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.learning_circle_assignment_progress (
  assignment_id uuid not null references public.learning_circle_assignments(id) on delete cascade,
  learner_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'assigned' check (status in ('assigned', 'started', 'completed')),
  score numeric(5,2) null check (score is null or (score >= 0 and score <= 100)),
  started_at timestamptz null,
  completed_at timestamptz null,
  updated_at timestamptz not null default now(),
  primary key (assignment_id, learner_user_id)
);

-- A parent or mentor must be explicitly approved by the learner before seeing any
-- learner-level signals. Teacher/student membership in a class is the class opt-in.
create table if not exists public.learning_circle_progress_links (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.learning_circles(id) on delete cascade,
  viewer_user_id uuid not null references auth.users(id) on delete cascade,
  learner_user_id uuid not null references auth.users(id) on delete cascade,
  viewer_role text not null check (viewer_role in ('parent', 'mentor')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'revoked')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz null,
  unique (circle_id, viewer_user_id, learner_user_id)
);

create table if not exists public.learning_circle_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  circle_id uuid null references public.learning_circles(id) on delete cascade,
  kind text not null check (kind in ('assignment_published', 'assignment_due', 'assignment_completed', 'progress_link_requested', 'progress_link_approved')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  body text not null check (char_length(trim(body)) between 1 and 400),
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists learning_circle_assignments_circle_idx on public.learning_circle_assignments(circle_id, published_at desc) where archived_at is null;
create index if not exists learning_circle_assignment_progress_learner_idx on public.learning_circle_assignment_progress(learner_user_id, status, updated_at desc);
create index if not exists learning_circle_progress_links_learner_idx on public.learning_circle_progress_links(learner_user_id, status);
create index if not exists learning_circle_notifications_user_idx on public.learning_circle_notifications(user_id, read_at, created_at desc);

alter table public.learning_circle_assignments enable row level security;
alter table public.learning_circle_assignment_progress enable row level security;
alter table public.learning_circle_progress_links enable row level security;
alter table public.learning_circle_notifications enable row level security;

create or replace function public.is_learning_circle_teacher(p_circle_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.learning_circle_members
    where circle_id = p_circle_id and user_id = auth.uid() and role = 'teacher'
  );
$$;

-- Keep the original member directory useful for invitations while removing its
-- former unrestricted progress fields. Progress is now returned only by the
-- role/consent-gated dashboard RPC below.
create or replace function public.get_learning_circle_members(p_circle_id uuid)
returns table(user_id uuid, full_name text, avatar_url text, role text, primary_exam text, class_level integer, total_xp integer, due_revision_count bigint)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(p.full_name, 'MindGains learner'), p.avatar_url, m.role,
    null::text, null::integer, 0::integer, 0::bigint
  from public.learning_circle_members m
  left join public.user_profiles p on p.id = m.user_id
  where m.circle_id = p_circle_id and public.is_learning_circle_member(p_circle_id)
  order by m.joined_at asc;
$$;

create or replace function public.can_view_circle_learner(p_circle_id uuid, p_learner_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() = p_learner_user_id
    or (
      public.is_learning_circle_teacher(p_circle_id)
      and exists (select 1 from public.learning_circle_members where circle_id = p_circle_id and user_id = p_learner_user_id and role = 'student')
    )
    or exists (
      select 1 from public.learning_circle_progress_links l
      where l.circle_id = p_circle_id and l.viewer_user_id = auth.uid()
        and l.learner_user_id = p_learner_user_id and l.status = 'approved'
    );
$$;

create or replace function public.create_learning_circle_assignment(
  p_circle_id uuid, p_title text, p_instructions text default null,
  p_topic text default null, p_subject text default null, p_quiz_route text default null,
  p_due_at timestamptz default null
) returns public.learning_circle_assignments
language plpgsql security definer set search_path = public as $$
declare v_assignment public.learning_circle_assignments;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not public.is_learning_circle_teacher(p_circle_id) then raise exception 'Only a teacher can create a class assignment'; end if;
  if p_due_at is not null and p_due_at < now() then raise exception 'Due date must be in the future'; end if;
  insert into public.learning_circle_assignments(circle_id, creator_user_id, title, instructions, topic, subject, quiz_route, due_at)
  values (p_circle_id, auth.uid(), trim(p_title), nullif(trim(coalesce(p_instructions,'')), ''), nullif(trim(coalesce(p_topic,'')), ''), nullif(trim(coalesce(p_subject,'')), ''), nullif(trim(coalesce(p_quiz_route,'')), ''), p_due_at)
  returning * into v_assignment;

  insert into public.learning_circle_assignment_progress(assignment_id, learner_user_id)
  select v_assignment.id, m.user_id from public.learning_circle_members m
  where m.circle_id = p_circle_id and m.role = 'student';
  insert into public.learning_circle_notifications(user_id, circle_id, kind, title, body, payload)
  select m.user_id, p_circle_id, 'assignment_published', 'New class assignment', v_assignment.title,
    jsonb_build_object('assignment_id', v_assignment.id)
  from public.learning_circle_members m where m.circle_id = p_circle_id and m.role = 'student';
  return v_assignment;
end $$;

create or replace function public.get_learning_circle_assignments(p_circle_id uuid)
returns table(
  id uuid, title text, instructions text, topic text, subject text, quiz_route text,
  due_at timestamptz, created_at timestamptz, my_status text, my_score numeric,
  completed_count bigint, assigned_count bigint
) language sql stable security definer set search_path = public as $$
  select a.id, a.title, a.instructions, a.topic, a.subject, a.quiz_route, a.due_at, a.created_at,
    coalesce(p.status, 'assigned'), p.score,
    (select count(*) from public.learning_circle_assignment_progress x where x.assignment_id = a.id and x.status = 'completed'),
    (select count(*) from public.learning_circle_assignment_progress x where x.assignment_id = a.id)
  from public.learning_circle_assignments a
  left join public.learning_circle_assignment_progress p on p.assignment_id = a.id and p.learner_user_id = auth.uid()
  where a.circle_id = p_circle_id and a.archived_at is null and public.is_learning_circle_member(p_circle_id)
  order by a.due_at nulls last, a.created_at desc;
$$;

create or replace function public.update_learning_circle_assignment_progress(p_assignment_id uuid, p_status text, p_score numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_assignment public.learning_circle_assignments; v_new_status text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_assignment from public.learning_circle_assignments where id = p_assignment_id and archived_at is null;
  if v_assignment.id is null then raise exception 'Assignment not found'; end if;
  if not exists (select 1 from public.learning_circle_members where circle_id = v_assignment.circle_id and user_id = auth.uid() and role = 'student') then raise exception 'Only a student in this class can update this assignment'; end if;
  if p_status not in ('started', 'completed') then raise exception 'Invalid assignment status'; end if;
  v_new_status := p_status;
  insert into public.learning_circle_assignment_progress(assignment_id, learner_user_id, status, score, started_at, completed_at)
  values (p_assignment_id, auth.uid(), v_new_status, p_score, case when v_new_status = 'started' then now() else null end, case when v_new_status = 'completed' then now() else null end)
  on conflict (assignment_id, learner_user_id) do update set
    status = case when public.learning_circle_assignment_progress.status = 'completed' then 'completed' else excluded.status end,
    score = coalesce(excluded.score, public.learning_circle_assignment_progress.score),
    started_at = coalesce(public.learning_circle_assignment_progress.started_at, excluded.started_at),
    completed_at = coalesce(public.learning_circle_assignment_progress.completed_at, excluded.completed_at),
    updated_at = now();
  if v_new_status = 'completed' then
    insert into public.learning_circle_notifications(user_id, circle_id, kind, title, body, payload)
    select v_assignment.creator_user_id, v_assignment.circle_id, 'assignment_completed', 'Assignment completed',
      coalesce((select full_name from public.user_profiles where id = auth.uid()), 'A learner') || ' completed ' || v_assignment.title,
      jsonb_build_object('assignment_id', v_assignment.id, 'learner_user_id', auth.uid())
    where v_assignment.creator_user_id <> auth.uid();
  end if;
end $$;

create or replace function public.request_learning_circle_progress_link(p_circle_id uuid, p_learner_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_role text; v_link_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select role into v_role from public.learning_circle_members where circle_id = p_circle_id and user_id = auth.uid();
  if v_role not in ('parent', 'mentor') then raise exception 'Only a parent or mentor can request a progress link'; end if;
  if not exists (select 1 from public.learning_circle_members where circle_id = p_circle_id and user_id = p_learner_user_id and role = 'student') then raise exception 'Learner is not in this Circle'; end if;
  insert into public.learning_circle_progress_links(circle_id, viewer_user_id, learner_user_id, viewer_role, status, requested_at, decided_at)
  values (p_circle_id, auth.uid(), p_learner_user_id, v_role, 'pending', now(), null)
  on conflict (circle_id, viewer_user_id, learner_user_id) do update set status = 'pending', requested_at = now(), decided_at = null
  returning id into v_link_id;
  insert into public.learning_circle_notifications(user_id, circle_id, kind, title, body, payload)
  values (p_learner_user_id, p_circle_id, 'progress_link_requested', 'Progress sharing request',
    coalesce((select full_name from public.user_profiles where id = auth.uid()), 'A trusted person') || ' wants to see your learning summary. You decide.',
    jsonb_build_object('link_id', v_link_id, 'viewer_user_id', auth.uid(), 'viewer_role', v_role));
end $$;

create or replace function public.respond_learning_circle_progress_link(p_link_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_link public.learning_circle_progress_links;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_link from public.learning_circle_progress_links where id = p_link_id and learner_user_id = auth.uid() and status = 'pending';
  if v_link.id is null then raise exception 'Request not found'; end if;
  update public.learning_circle_progress_links set status = case when p_approve then 'approved' else 'revoked' end, decided_at = now() where id = p_link_id;
  if p_approve then
    insert into public.learning_circle_notifications(user_id, circle_id, kind, title, body, payload)
    values (v_link.viewer_user_id, v_link.circle_id, 'progress_link_approved', 'Progress sharing approved', 'You can now see the learner’s high-level study signals.', jsonb_build_object('learner_user_id', auth.uid()));
  end if;
end $$;

create or replace function public.get_learning_circle_dashboard(p_circle_id uuid)
returns table(
  learner_user_id uuid, full_name text, role text, primary_exam text, class_level integer,
  total_xp integer, due_revision_count bigint, active_weak_topic_count bigint,
  assignment_completed_count bigint, assignment_total_count bigint, last_learning_at timestamptz
) language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(up.full_name, 'MindGains learner'), m.role, usc.primary_exam, usc.class_level,
    coalesce(up.total_xp, 0),
    (select count(*) from public.weak_topics wt where wt.user_id = m.user_id and wt.status = 'active' and wt.next_due_at <= now()),
    (select count(*) from public.weak_topics wt where wt.user_id = m.user_id and wt.status = 'active'),
    (select count(*) from public.learning_circle_assignment_progress ap join public.learning_circle_assignments a on a.id = ap.assignment_id where a.circle_id = p_circle_id and ap.learner_user_id = m.user_id and ap.status = 'completed'),
    (select count(*) from public.learning_circle_assignment_progress ap join public.learning_circle_assignments a on a.id = ap.assignment_id where a.circle_id = p_circle_id and ap.learner_user_id = m.user_id),
    (select greatest(coalesce(max(wt.updated_at), '-infinity'::timestamptz), coalesce(max(s.updated_at), '-infinity'::timestamptz)) from public.weak_topics wt full join public.study_lab_sessions s on s.user_id = wt.user_id where coalesce(wt.user_id, s.user_id) = m.user_id)
  from public.learning_circle_members m
  left join public.user_profiles up on up.id = m.user_id
  left join public.user_study_context usc on usc.user_id = m.user_id
  where m.circle_id = p_circle_id
    and (
      public.is_learning_circle_teacher(p_circle_id)
      or m.user_id = auth.uid()
      or public.can_view_circle_learner(p_circle_id, m.user_id)
    )
  order by case when m.role = 'student' then 0 else 1 end, up.full_name nulls last;
$$;

create or replace function public.get_my_learning_circle_notifications(p_limit integer default 30)
returns table(id uuid, circle_id uuid, kind text, title text, body text, payload jsonb, read_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.circle_id, n.kind, n.title, n.body, n.payload, n.read_at, n.created_at
  from public.learning_circle_notifications n where n.user_id = auth.uid()
  order by n.created_at desc limit greatest(1, least(coalesce(p_limit, 30), 100));
$$;

create or replace function public.mark_learning_circle_notification_read(p_notification_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin update public.learning_circle_notifications set read_at = coalesce(read_at, now()) where id = p_notification_id and user_id = auth.uid(); end $$;

-- Internal tables are only written/read through narrowly scoped RPCs.
create policy "circle assignments visible to circle members" on public.learning_circle_assignments for select to authenticated using (public.is_learning_circle_member(circle_id));
create policy "circle assignment progress owner only" on public.learning_circle_assignment_progress for select to authenticated using (learner_user_id = auth.uid());
create policy "circle progress links participant only" on public.learning_circle_progress_links for select to authenticated using (viewer_user_id = auth.uid() or learner_user_id = auth.uid());
create policy "circle notifications owner only" on public.learning_circle_notifications for select to authenticated using (user_id = auth.uid());

revoke all on function public.is_learning_circle_teacher(uuid), public.can_view_circle_learner(uuid, uuid) from public;
revoke all on function public.create_learning_circle_assignment(uuid, text, text, text, text, text, timestamptz), public.get_learning_circle_assignments(uuid), public.update_learning_circle_assignment_progress(uuid, text, numeric), public.request_learning_circle_progress_link(uuid, uuid), public.respond_learning_circle_progress_link(uuid, boolean), public.get_learning_circle_dashboard(uuid), public.get_my_learning_circle_notifications(integer), public.mark_learning_circle_notification_read(uuid) from public;
grant execute on function public.is_learning_circle_teacher(uuid), public.can_view_circle_learner(uuid, uuid), public.create_learning_circle_assignment(uuid, text, text, text, text, text, timestamptz), public.get_learning_circle_assignments(uuid), public.update_learning_circle_assignment_progress(uuid, text, numeric), public.request_learning_circle_progress_link(uuid, uuid), public.respond_learning_circle_progress_link(uuid, boolean), public.get_learning_circle_dashboard(uuid), public.get_my_learning_circle_notifications(integer), public.mark_learning_circle_notification_read(uuid) to authenticated;
