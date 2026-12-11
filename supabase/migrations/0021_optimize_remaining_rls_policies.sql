alter policy "students teachers admins read records" on public.attendance_records
using (
  student_id = (select auth.uid())
  or exists (
    select 1
    from public.attendance_sessions s
    join public.classes c on c.id = s.class_id
    where s.id = attendance_records.session_id
      and (
        c.teacher_id = (select auth.uid())
        or exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid())
            and p.role = 'admin'
            and p.college_id = c.college_id
        )
      )
  )
);

alter policy "members read sessions" on public.attendance_sessions
using (
  teacher_id = (select auth.uid())
  or exists (
    select 1 from public.enrollments e
    where e.class_id = attendance_sessions.class_id
      and e.student_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.profiles p
    join public.classes c on c.college_id = p.college_id
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and c.id = attendance_sessions.class_id
  )
);

alter policy "admins read audit log" on public.audit_log
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  )
);

alter policy "members read classes" on public.classes
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.college_id = classes.college_id
  )
  and (
    teacher_id = (select auth.uid())
    or exists (
      select 1 from public.enrollments e
      where e.class_id = classes.id
        and e.student_id = (select auth.uid())
    )
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'admin'
    )
  )
);

alter policy "college members read holidays" on public.college_holidays
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.college_id = college_holidays.college_id
  )
);

alter policy "college members read courses" on public.courses
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.college_id = courses.college_id
  )
);

alter policy "class members read enrollments" on public.enrollments
using (
  student_id = (select auth.uid())
  or exists (
    select 1 from public.classes c
    where c.id = enrollments.class_id
      and c.teacher_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.profiles p
    join public.classes c on c.college_id = p.college_id
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and c.id = enrollments.class_id
  )
);

alter policy "admins manage registration invites" on public.registration_invites
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.college_id = registration_invites.college_id
  )
);

drop policy "college members read settings" on public.college_settings;
