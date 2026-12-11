alter policy "student and admin read private details" on public.student_private_details
using (
  student_id = (select auth.uid())
  or exists (
    select 1
    from public.profiles me
    join public.profiles target on target.id = student_private_details.student_id
    where me.id = (select auth.uid())
      and me.role = 'admin'
      and me.college_id = target.college_id
  )
);

alter policy "student and admin read profile change requests" on public.student_profile_update_requests
using (
  student_id = (select auth.uid())
  or exists (
    select 1
    from public.profiles me
    join public.profiles target on target.id = student_profile_update_requests.student_id
    where me.id = (select auth.uid())
      and me.role = 'admin'
      and me.college_id = target.college_id
  )
);

alter policy "teachers and admins read work hours" on public.teacher_working_hours
using (
  exists (
    select 1
    from public.profiles me
    where me.id = (select auth.uid())
      and me.college_id = teacher_working_hours.college_id
      and (me.role = 'admin' or me.id = teacher_working_hours.teacher_id)
  )
);

alter policy "members read relevant timetable" on public.timetable_entries
using (
  exists (
    select 1
    from public.profiles me
    where me.id = (select auth.uid())
      and me.college_id = timetable_entries.college_id
      and (
        me.role = 'admin'
        or timetable_entries.teacher_id = me.id
        or exists (
          select 1
          from public.enrollments e
          where e.class_id = timetable_entries.class_id
            and e.student_id = me.id
        )
      )
  )
);
