begin;

create extension if not exists pgtap with schema extensions;

select plan(1);

select ok(
  not exists (
    select required.index_name
    from (values
      ('attendance_sessions_teacher_id_idx'),
      ('audit_log_actor_id_idx'),
      ('classes_college_id_idx'),
      ('classes_course_id_idx'),
      ('college_holidays_class_id_idx'),
      ('college_holidays_created_by_idx'),
      ('enrollments_student_id_idx'),
      ('profiles_college_id_idx'),
      ('registration_invites_college_id_idx'),
      ('registration_invites_created_by_idx'),
      ('student_profile_update_requests_admin_reviewer_id_idx'),
      ('student_profile_update_requests_teacher_reviewer_id_idx'),
      ('teacher_working_hours_college_id_idx'),
      ('teacher_working_hours_created_by_idx'),
      ('timetable_entries_college_id_idx'),
      ('timetable_entries_created_by_idx'),
      ('timetable_entries_teacher_id_idx')
    ) as required(index_name)
    left join pg_class indexes on indexes.relname = required.index_name
    left join pg_namespace n on n.oid = indexes.relnamespace and n.nspname = 'public'
    where indexes.oid is null or n.oid is null
  ),
  'all foreign-key performance indexes exist'
);

select * from finish();

rollback;
