-- Add indexes for foreign-key columns used in joins, cascades and authorization checks.
-- These indexes do not change row-level access rules or application data.

create index if not exists attendance_sessions_teacher_id_idx
  on public.attendance_sessions (teacher_id);

create index if not exists audit_log_actor_id_idx
  on public.audit_log (actor_id);

create index if not exists classes_college_id_idx
  on public.classes (college_id);
create index if not exists classes_course_id_idx
  on public.classes (course_id);

create index if not exists college_holidays_class_id_idx
  on public.college_holidays (class_id);
create index if not exists college_holidays_created_by_idx
  on public.college_holidays (created_by);

create index if not exists enrollments_student_id_idx
  on public.enrollments (student_id);

create index if not exists profiles_college_id_idx
  on public.profiles (college_id);

create index if not exists registration_invites_college_id_idx
  on public.registration_invites (college_id);
create index if not exists registration_invites_created_by_idx
  on public.registration_invites (created_by);

create index if not exists student_profile_update_requests_admin_reviewer_id_idx
  on public.student_profile_update_requests (admin_reviewer_id);
create index if not exists student_profile_update_requests_teacher_reviewer_id_idx
  on public.student_profile_update_requests (teacher_reviewer_id);

create index if not exists teacher_working_hours_college_id_idx
  on public.teacher_working_hours (college_id);
create index if not exists teacher_working_hours_created_by_idx
  on public.teacher_working_hours (created_by);

create index if not exists timetable_entries_college_id_idx
  on public.timetable_entries (college_id);
create index if not exists timetable_entries_created_by_idx
  on public.timetable_entries (created_by);
create index if not exists timetable_entries_teacher_id_idx
  on public.timetable_entries (teacher_id);
