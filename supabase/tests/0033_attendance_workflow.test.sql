begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

insert into public.college_settings(id,college_name,academic_year)
values ('11111111-1111-4111-8111-111111111111','CampusPulse Test College','2026-2027');

insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
values (
  '11111111-1111-4111-8111-111111111112',
  'authenticated','authenticated','cp-admin-test@example.invalid',now(),
  '{"full_name":"CampusPulse Test Admin"}'::jsonb,now(),now()
);

update public.profiles set role='admin'
where id='11111111-1111-4111-8111-111111111112';

insert into public.registration_invites(college_id,role,code_hash,created_by)
values
  ('11111111-1111-4111-8111-111111111111','teacher',crypt('CP-TEACHER-TEST',gen_salt('bf')),'11111111-1111-4111-8111-111111111112'),
  ('11111111-1111-4111-8111-111111111111','student',crypt('CP-STUDENT-TEST',gen_salt('bf')),'11111111-1111-4111-8111-111111111112');

insert into auth.users(id,aud,role,email,email_confirmed_at,raw_user_meta_data,created_at,updated_at)
values
  ('11111111-1111-4111-8111-111111111113','authenticated','authenticated','cp-teacher-test@example.invalid',now(),
   '{"full_name":"CampusPulse Test Teacher","invite_code":"CP-TEACHER-TEST"}'::jsonb,now(),now()),
  ('11111111-1111-4111-8111-111111111114','authenticated','authenticated','cp-student-test@example.invalid',now(),
   '{"full_name":"CampusPulse Test Student","invite_code":"CP-STUDENT-TEST"}'::jsonb,now(),now());

insert into public.classes(id,college_id,name,section,subject,teacher_id)
values ('11111111-1111-4111-8111-111111111115','11111111-1111-4111-8111-111111111111',
        'Test Class','A','Test Subject','11111111-1111-4111-8111-111111111113');

insert into public.enrollments(class_id,student_id)
values ('11111111-1111-4111-8111-111111111115','11111111-1111-4111-8111-111111111114');

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111113',true);
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111113","role":"authenticated"}',true);

create temporary table cp_test_attendance_session as
select public.start_attendance_session('11111111-1111-4111-8111-111111111115') as payload;

select ok(
  (select payload ? 'session_id'
      and payload ? 'access_code'
      and (payload->>'deadline_at')::timestamptz > clock_timestamp()
      and (payload->>'deadline_at')::timestamptz <= clock_timestamp()+interval '10 seconds'
   from cp_test_attendance_session),
  'teacher session opens with a server-enforced ten-second deadline'
);

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111114',true);
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111114","role":"authenticated"}',true);

select lives_ok(
  format('select public.check_in_to_session(%L::uuid,%L)',
    (select payload->>'session_id' from cp_test_attendance_session),
    (select payload->>'access_code' from cp_test_attendance_session)),
  'enrolled student can check in while the ten-second window is open'
);

select ok(
  exists(
    select 1 from public.attendance_records
    where session_id=(select (payload->>'session_id')::uuid from cp_test_attendance_session)
      and student_id='11111111-1111-4111-8111-111111111114'
      and status='present'
      and checked_in_at is not null
  ),
  'successful check-in records present status and timestamp'
);

select throws_ok(
  format('select public.check_in_to_session(%L::uuid,%L)',
    (select payload->>'session_id' from cp_test_attendance_session),
    (select payload->>'access_code' from cp_test_attendance_session)),
  'P0001','Check-in already recorded or unavailable',
  'duplicate check-in is rejected'
);

update public.attendance_sessions
set deadline_at=clock_timestamp()-interval '1 second'
where id=(select (payload->>'session_id')::uuid from cp_test_attendance_session);

select throws_ok(
  format('select public.check_in_to_session(%L::uuid,%L)',
    (select payload->>'session_id' from cp_test_attendance_session),
    (select payload->>'access_code' from cp_test_attendance_session)),
  'P0001','Attendance window has closed',
  'check-in is rejected after the deadline'
);

select throws_ok(
  'select public.start_attendance_session(''11111111-1111-4111-8111-111111111115''::uuid)',
  'P0001','You are not authorized for this class',
  'student cannot start an attendance session'
);

select * from finish();

rollback;
