-- MindGains Circle: opt-in parent, teacher and mentor connections.
-- This deliberately exposes only scoped learning metadata, never chat content.
create table if not exists public.learning_circles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  circle_type text not null check (circle_type in ('class', 'family', 'mentor')),
  join_code text not null unique check (join_code ~ '^MG[A-Z0-9]{8}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.learning_circle_members (
  circle_id uuid not null references public.learning_circles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('teacher', 'student', 'parent', 'mentor')),
  joined_at timestamptz not null default now(),
  primary key (circle_id, user_id)
);

create index if not exists learning_circle_members_user_idx on public.learning_circle_members(user_id);
create index if not exists learning_circles_owner_idx on public.learning_circles(owner_user_id);

alter table public.learning_circles enable row level security;
alter table public.learning_circle_members enable row level security;

create or replace function public.is_learning_circle_member(p_circle_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.learning_circle_members where circle_id = p_circle_id and user_id = auth.uid());
$$;

create or replace function public.create_learning_circle(p_name text, p_circle_type text, p_owner_role text default 'student')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_circle public.learning_circles; v_code text; v_role text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_circle_type not in ('class', 'family', 'mentor') then raise exception 'Invalid Circle type'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Circle name must be at least 2 characters'; end if;
  v_role := case
    when p_circle_type = 'class' then 'teacher'
    when p_owner_role in ('student', 'parent', 'mentor') then p_owner_role
    else 'student'
  end;
  loop
    v_code := 'MG' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    begin
      insert into public.learning_circles(owner_user_id, name, circle_type, join_code)
      values (auth.uid(), trim(p_name), p_circle_type, v_code) returning * into v_circle;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  insert into public.learning_circle_members(circle_id, user_id, role) values (v_circle.id, auth.uid(), v_role);
  return jsonb_build_object('id', v_circle.id, 'name', v_circle.name, 'circle_type', v_circle.circle_type, 'join_code', v_circle.join_code, 'role', v_role);
end $$;

create or replace function public.join_learning_circle(p_join_code text, p_role text default 'student')
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_circle public.learning_circles; v_role text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select * into v_circle from public.learning_circles where join_code = upper(trim(p_join_code));
  if v_circle.id is null then raise exception 'Circle code not found'; end if;
  v_role := case when v_circle.circle_type = 'class' then 'student' when p_role in ('parent','mentor','student') then p_role else 'student' end;
  insert into public.learning_circle_members(circle_id, user_id, role) values (v_circle.id, auth.uid(), v_role)
  on conflict (circle_id, user_id) do nothing;
  return jsonb_build_object('id', v_circle.id, 'name', v_circle.name, 'circle_type', v_circle.circle_type, 'join_code', v_circle.join_code, 'role', v_role);
end $$;

create or replace function public.get_my_learning_circles()
returns table(id uuid, name text, circle_type text, join_code text, my_role text, member_count bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.circle_type, c.join_code, m.role,
    (select count(*) from public.learning_circle_members cm where cm.circle_id = c.id)
  from public.learning_circle_members m
  join public.learning_circles c on c.id = m.circle_id
  where m.user_id = auth.uid()
  order by c.updated_at desc;
$$;

create or replace function public.get_learning_circle_members(p_circle_id uuid)
returns table(user_id uuid, full_name text, avatar_url text, role text, primary_exam text, class_level integer, total_xp integer, due_revision_count bigint)
language sql stable security definer set search_path = public as $$
  select m.user_id, coalesce(p.full_name, 'MindGains learner'), p.avatar_url, m.role,
    sc.primary_exam, sc.class_level, coalesce(p.total_xp, 0),
    (select count(*) from public.weak_topics wt where wt.user_id = m.user_id and wt.status = 'active' and wt.next_due_at <= now())
  from public.learning_circle_members m
  left join public.user_profiles p on p.id = m.user_id
  left join public.user_study_context sc on sc.user_id = m.user_id
  where m.circle_id = p_circle_id and public.is_learning_circle_member(p_circle_id)
  order by m.joined_at asc;
$$;

create or replace function public.leave_learning_circle(p_circle_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if exists(select 1 from public.learning_circles where id = p_circle_id and owner_user_id = auth.uid()) then
    delete from public.learning_circles where id = p_circle_id;
  else
    delete from public.learning_circle_members where circle_id = p_circle_id and user_id = auth.uid();
  end if;
end $$;

create policy "circle members can view their circles" on public.learning_circles for select to authenticated using (public.is_learning_circle_member(id));
create policy "circle members can view membership" on public.learning_circle_members for select to authenticated using (public.is_learning_circle_member(circle_id));

revoke all on function public.is_learning_circle_member(uuid) from public;
revoke all on function public.create_learning_circle(text,text,text) from public;
revoke all on function public.join_learning_circle(text,text) from public;
revoke all on function public.get_my_learning_circles() from public;
revoke all on function public.get_learning_circle_members(uuid) from public;
revoke all on function public.leave_learning_circle(uuid) from public;
grant execute on function public.is_learning_circle_member(uuid), public.create_learning_circle(text,text,text), public.join_learning_circle(text,text), public.get_my_learning_circles(), public.get_learning_circle_members(uuid), public.leave_learning_circle(uuid) to authenticated;
