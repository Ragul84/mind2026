-- MindGains Circle: management actions that were missing entirely — rename,
-- rotate a leaked join code, remove a member, and let a requester (parent/
-- mentor) see the status of their own progress-link requests instead of
-- firing them blind. Leaving/deleting a circle already existed
-- (leave_learning_circle deletes the whole circle when the owner leaves);
-- this file only adds what genuinely didn't exist yet.

-- The client had no way to tell "am I the owner" apart from "what's my
-- member role" (a family/mentor circle's owner can hold role 'student',
-- 'parent' or 'mentor' — only class circles' owners are always 'teacher').
-- Management UI (rename/rotate code/remove member) needs this to decide
-- whether to show those controls at all.
drop function if exists public.get_my_learning_circles();
create or replace function public.get_my_learning_circles()
returns table(id uuid, name text, circle_type text, join_code text, my_role text, member_count bigint, is_owner boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.circle_type, c.join_code, m.role,
    (select count(*) from public.learning_circle_members cm where cm.circle_id = c.id),
    (c.owner_user_id = auth.uid())
  from public.learning_circle_members m
  join public.learning_circles c on c.id = m.circle_id
  where m.user_id = auth.uid()
  order by c.updated_at desc;
$$;
revoke all on function public.get_my_learning_circles() from public;
grant execute on function public.get_my_learning_circles() to authenticated;

create or replace function public.rename_learning_circle(p_circle_id uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Circle name must be at least 2 characters'; end if;
  if not exists (
    select 1 from public.learning_circles c
    where c.id = p_circle_id
      and (c.owner_user_id = auth.uid() or public.is_learning_circle_teacher(p_circle_id))
  ) then
    raise exception 'Only the circle owner or teacher can rename this Circle';
  end if;
  update public.learning_circles set name = trim(p_name), updated_at = now() where id = p_circle_id;
end $$;

create or replace function public.rotate_learning_circle_code(p_circle_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.learning_circles c
    where c.id = p_circle_id
      and (c.owner_user_id = auth.uid() or public.is_learning_circle_teacher(p_circle_id))
  ) then
    raise exception 'Only the circle owner or teacher can reset the Circle code';
  end if;
  loop
    v_code := 'MG' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    begin
      update public.learning_circles set join_code = v_code, updated_at = now() where id = p_circle_id;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return v_code;
end $$;

create or replace function public.remove_learning_circle_member(p_circle_id uuid, p_member_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_member_user_id = auth.uid() then raise exception 'Use Leave Circle to remove yourself'; end if;
  if exists (select 1 from public.learning_circles where id = p_circle_id and owner_user_id = p_member_user_id) then
    raise exception 'The circle owner cannot be removed';
  end if;
  if not exists (
    select 1 from public.learning_circles c
    where c.id = p_circle_id
      and (c.owner_user_id = auth.uid() or public.is_learning_circle_teacher(p_circle_id))
  ) then
    raise exception 'Only the circle owner or teacher can remove a member';
  end if;
  delete from public.learning_circle_members where circle_id = p_circle_id and user_id = p_member_user_id;
  delete from public.learning_circle_progress_links where circle_id = p_circle_id
    and (viewer_user_id = p_member_user_id or learner_user_id = p_member_user_id);
end $$;

-- Lets a parent/mentor see whether their own progress-link requests are
-- pending/approved/revoked per learner, instead of the UI always showing
-- a bare "Request" button with no memory of what was already asked.
create or replace function public.get_my_circle_progress_links(p_circle_id uuid)
returns table(learner_user_id uuid, status text, requested_at timestamptz, decided_at timestamptz)
language sql stable security definer set search_path = public as $$
  select l.learner_user_id, l.status, l.requested_at, l.decided_at
  from public.learning_circle_progress_links l
  where l.circle_id = p_circle_id and l.viewer_user_id = auth.uid();
$$;

revoke all on function public.rename_learning_circle(uuid, text) from public;
revoke all on function public.rotate_learning_circle_code(uuid) from public;
revoke all on function public.remove_learning_circle_member(uuid, uuid) from public;
revoke all on function public.get_my_circle_progress_links(uuid) from public;
grant execute on function public.rename_learning_circle(uuid, text), public.rotate_learning_circle_code(uuid), public.remove_learning_circle_member(uuid, uuid), public.get_my_circle_progress_links(uuid) to authenticated;
