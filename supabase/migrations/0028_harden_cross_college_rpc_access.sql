-- Enforce same-college access in profile and teacher review RPCs.
create or replace function public.can_read_profile(target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select exists (
    select 1
    from public.profiles me
    join public.profiles target on target.id = target_user
    where me.id = auth.uid()
      and (
        me.id = target_user
        or (
          me.role = 'admin'
          and me.college_id = target.college_id
        )
        or (
          me.role = 'teacher'
          and me.college_id = target.college_id
          and exists (
            select 1
            from public.classes c
            join public.enrollments e on e.class_id = c.id
            where c.teacher_id = me.id
              and e.student_id = target.id
              and c.college_id = me.college_id
          )
        )
      )
  );
$function$;

create or replace function public.check_in_to_session(p_session_id uuid, p_access_code text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_session public.attendance_sessions%rowtype;
begin
  if v_user is null then
    raise exception 'Sign in required';
  end if;

  select * into v_profile
  from public.profiles
  where id = v_user;

  if v_profile.id is null or v_profile.role <> 'student' then
    raise exception 'Student access required';
  end if;

  select * into v_session
  from public.attendance_sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  if not exists (
    select 1
    from public.classes c
    where c.id = v_session.class_id
      and c.college_id = v_profile.college_id
  ) then
    raise exception 'Session does not belong to your college';
  end if;

  if clock_timestamp() > v_session.deadline_at or v_session.closed_at is not null then
    raise exception 'Attendance window has closed';
  end if;

  if crypt(upper(trim(p_access_code)), v_session.code_hash) <> v_session.code_hash then
    raise exception 'Invalid access code';
  end if;

  if not exists (
    select 1
    from public.enrollments e
    where e.class_id = v_session.class_id
      and e.student_id = v_user
  ) then
    raise exception 'You are not enrolled in this class';
  end if;

  update public.attendance_records
  set status = 'present', checked_in_at = clock_timestamp()
  where session_id = p_session_id
    and student_id = v_user
    and status = 'absent';

  if not found then
    raise exception 'Check-in already recorded or unavailable';
  end if;

  insert into public.audit_log(actor_id, action, entity_id)
  values(v_user, 'student_checked_in', p_session_id);
end;
$function$;

create or replace function public.teacher_profile_change_queue()
returns table(
  request_id uuid,
  student_name text,
  requested_fields text[],
  request_status text,
  submitted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_me public.profiles%rowtype;
begin
  select * into v_me
  from public.profiles
  where id = auth.uid();

  if v_me.id is null or v_me.role <> 'teacher' then
    raise exception 'Teacher access required';
  end if;

  return query
  select
    r.id,
    p.full_name,
    array(select jsonb_object_keys(r.requested_changes)),
    r.status,
    r.created_at
  from public.student_profile_update_requests r
  join public.profiles p on p.id = r.student_id
  where r.status = 'pending_teacher'
    and p.college_id = v_me.college_id
    and exists (
      select 1
      from public.enrollments e
      join public.classes c on c.id = e.class_id
      where e.student_id = r.student_id
        and c.teacher_id = v_me.id
        and c.college_id = v_me.college_id
    )
  order by r.created_at;
end;
$function$;

create or replace function public.teacher_review_student_update(
  p_request_id uuid,
  p_decision text,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_me public.profiles%rowtype;
  v_req public.student_profile_update_requests%rowtype;
begin
  select * into v_me
  from public.profiles
  where id = auth.uid();

  if v_me.id is null or v_me.role <> 'teacher' then
    raise exception 'Teacher access required';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision';
  end if;

  select * into v_req
  from public.student_profile_update_requests
  where id = p_request_id
  for update;

  if v_req.id is null or v_req.status <> 'pending_teacher' then
    raise exception 'Request is not awaiting teacher review';
  end if;

  if not exists (
    select 1
    from public.profiles p
    join public.enrollments e on e.student_id = p.id
    join public.classes c on c.id = e.class_id
    where p.id = v_req.student_id
      and p.college_id = v_me.college_id
      and c.college_id = v_me.college_id
      and c.teacher_id = v_me.id
  ) then
    raise exception 'You are not assigned to this student';
  end if;

  update public.student_profile_update_requests
  set
    teacher_reviewer_id = v_me.id,
    teacher_decision = p_decision,
    teacher_note = nullif(trim(coalesce(p_note, '')), ''),
    teacher_reviewed_at = now(),
    status = case when p_decision = 'approved' then 'pending_admin' else 'rejected' end,
    updated_at = now()
  where id = p_request_id;

  insert into public.audit_log(actor_id, action, entity_id, details)
  values(v_me.id, 'teacher_reviewed_profile_change', p_request_id, jsonb_build_object('decision', p_decision));
end;
$function$;
