# CampusPulse security and release test matrix

This matrix is intended for a dedicated non-production Supabase project with synthetic users in at least two colleges. Never run fixture creation against the live college database.

## Database/RPC authorization cases

| RPC / surface | Allowed case | Must be rejected |
|---|---|---|
| admin_create_class / course / enroll / update | Admin acting inside own college | Teacher, student, anonymous, and admin from another college |
| admin_update_member | Admin edits teacher/student in own college | Admin edits another admin; cross-college target; teacher/student caller |
| admin_update_student_details | Admin edits own-college student | Non-admin and cross-college student |
| admin_save_timetable / teacher_hours | Admin assigns own-college teacher/class | Foreign class, foreign teacher, invalid weekday/time |
| admin_correct_attendance | Admin in same college; teacher for assigned class | Student, foreign college, teacher not assigned to class |
| attendance_history / monthly reports | Student sees own rows; teacher assigned class; admin own college | Student sees peers; teacher sees unassigned class; any role sees another college |
| check_in_to_session | Enrolled student before deadline with correct code | Anonymous, teacher, non-enrolled student, foreign college, wrong code, expired session, duplicate check-in |
| can_read_profile | Self; same-college admin; assigned teacher for enrolled student | Unrelated teacher and cross-college profile |
| teacher_profile_change_queue / teacher_review_student_update | Assigned teacher reviews their student's pending request | Unassigned teacher, student, cross-college request, replayed decision |
| admin_review_student_update | Same-college admin after teacher approval | Teacher, cross-college student, pending-teacher or already-reviewed request |
| submit_student_profile_update | Student requests allowed fields for self | Non-student, unknown keys, another student's photo path |
| delete_passkey_credential | Service-role edge function deletes one of multiple own passkeys | anon/authenticated direct RPC; unknown user/credential; deleting the last passkey |

## Attendance end-to-end sequence

1. Create synthetic College A and College B with independent admins.
2. In College A, create a teacher, student, class and enrollment.
3. Start a session as the assigned teacher. Capture the session ID, one-time code and deadline.
4. Check in as the enrolled student before the deadline; verify exactly one present record.
5. Repeat the check-in; expect rejection and no second record.
6. Check in after the deadline; expect server-side rejection even if the browser timer is manipulated.
7. Try College B's student and a College A non-enrolled student; both must be rejected.
8. Verify monthly register, PDF/print and CSV export against known fixture attendance.
9. Submit a student profile change; test assigned teacher approval followed by same-college admin review.

## Passkey and account provisioning tests

- Register two passkeys for one test user, then issue two concurrent deletion requests. Exactly one deletion may succeed if only two existed; the remaining passkey must stay registered.
- Attempt to delete the final passkey; expect HTTP 409 and retain password fallback.
- Verify unauthenticated registration/list/delete are rejected.
- Verify challenge replay and expired challenge are rejected.
- Provision a test student/teacher; verify trusted college and role metadata; force an injected audit insert failure in a disposable test project and verify no orphan Auth user is left.
- Test Android biometric/screen-lock, Windows Hello, macOS/iOS platform authenticator and password fallback on physical devices.

## Latest static production checks (14 December 2026)

- Supabase security scan reports 0 critical findings.
- Inspected 31 public SECURITY DEFINER functions: none is executable by `anon`; 24 are executable by `authenticated` because they are used by signed-in workflows; all 31 have a fixed `search_path`.
- RLS is enabled on all 18 inspected public tables.
- These are static ACL/configuration checks, not adversarial proof of the function bodies. Run the matrix above with separate identities in two colleges before release. Do not blanket-revoke authenticated execution from the 24 app-facing RPCs.
- Passkey deletion RPC is executable by service_role and not by anon or authenticated.
- The admin member update predicate excludes administrator target accounts.
- The database check-in deadline uses clock_timestamp() >= deadline_at, matching the client-side close boundary.
- The live production dataset has 2 profiles (1 admin and 1 teacher) and no classes, enrollments, sessions or attendance records. No synthetic data was inserted.
- Latest CI on commit `5752711e4e4d9a3db54b5afa8e8bf07352ef094a`: TypeScript, lint, production build and all five native validation targets passed.
- Latest npm audit artifact reports 0 vulnerabilities.
- Supabase Auth leaked-password protection remains disabled and must be enabled in the Dashboard.

## Release sign-off

Record the environment, commit SHA, test account roles/college IDs (not passwords), test timestamp, pass/fail, and evidence for each case. Do not sign off a case based only on a successful build.
