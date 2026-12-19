-- Teachers verify the student identity only; they must not read private family values.
drop policy if exists "student and admin read profile change requests" on public.student_profile_update_requests;
drop policy if exists "student and authorized reviewers read profile change requests" on public.student_profile_update_requests;
create policy "student and admin read profile change requests" on public.student_profile_update_requests
for select to authenticated using (
 student_id=auth.uid() or exists(
  select 1 from public.profiles me join public.profiles target on target.id=student_profile_update_requests.student_id
  where me.id=auth.uid() and me.role='admin' and me.college_id=target.college_id
 )
);
create or replace function public.teacher_pending_profile_changes()
returns table(request_id uuid,student_name text,student_roll_number text,requested_fields text[],submitted_at timestamptz)
language plpgsql stable security definer set search_path=public as $$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'teacher' then raise exception 'Teacher access required'; end if;
 return query
 select r.id,p.full_name,p.roll_number,array(select jsonb_object_keys(r.requested_changes)),r.created_at
 from public.student_profile_update_requests r join public.profiles p on p.id=r.student_id
 where r.status='pending_teacher' and exists(
  select 1 from public.enrollments e join public.classes c on c.id=e.class_id
  where e.student_id=r.student_id and c.teacher_id=v_me.id
 )
 order by r.created_at;
end; $$;
revoke all on function public.teacher_pending_profile_changes() from public;
grant execute on function public.teacher_pending_profile_changes() to authenticated;
