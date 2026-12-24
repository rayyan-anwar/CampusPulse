-- Keep passkey deletion atomic so concurrent requests cannot remove the final recovery credential.
create or replace function public.delete_passkey_credential(
  p_user_id uuid,
  p_credential_id text
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_count integer;
begin
  perform 1
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Passkey account not found';
  end if;

  select count(*) into v_count
  from public.passkey_credentials
  where user_id = p_user_id;

  if v_count <= 1 then
    raise exception 'Cannot remove the last passkey';
  end if;

  delete from public.passkey_credentials
  where user_id = p_user_id
    and credential_id = p_credential_id;

  if not found then
    raise exception 'Passkey not found';
  end if;
end;
$function$;

revoke all on function public.delete_passkey_credential(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_passkey_credential(uuid, text) to service_role;

-- Do not allow the member editor to demote or rewrite another administrator.
create or replace function public.admin_update_member(
  p_user_id uuid,
  p_full_name text,
  p_roll_number text,
  p_role public.app_role
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_admin public.profiles%rowtype;
begin
  select * into v_admin
  from public.profiles
  where id = auth.uid();

  if v_admin.id is null or v_admin.role <> 'admin' then
    raise exception 'Administrator access required';
  end if;

  if p_role not in ('student', 'teacher') then
    raise exception 'Role must be student or teacher';
  end if;

  update public.profiles
  set full_name = trim(p_full_name),
      roll_number = nullif(trim(p_roll_number), ''),
      role = p_role
  where id = p_user_id
    and college_id = v_admin.college_id
    and role in ('student', 'teacher')
    and id <> v_admin.id;

  if not found then
    raise exception 'Member not found or cannot be changed';
  end if;

  insert into public.audit_log(actor_id, action, entity_id, details)
  values (
    v_admin.id,
    'member_updated',
    p_user_id,
    jsonb_build_object('role', p_role, 'roll_number', p_roll_number)
  );
end;
$function$;

-- The application closes the window at the deadline; the database must use the same boundary.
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

  select * into v_profile from public.profiles where id = v_user;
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
    select 1 from public.classes c
    where c.id = v_session.class_id
      and c.college_id = v_profile.college_id
  ) then
    raise exception 'Session does not belong to your college';
  end if;

  if clock_timestamp() >= v_session.deadline_at or v_session.closed_at is not null then
    raise exception 'Attendance window has closed';
  end if;

  if crypt(upper(trim(p_access_code)), v_session.code_hash) <> v_session.code_hash then
    raise exception 'Invalid access code';
  end if;

  if not exists (
    select 1 from public.enrollments e
    where e.class_id = v_session.class_id and e.student_id = v_user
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
