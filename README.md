# CampusPulse

A single-college attendance portal for one institution's students, teachers and administration. It is not a multi-college SaaS product.

## Included
- Next.js 15 + TypeScript responsive portal and Supabase email/password authentication.
- Student and teacher/admin portal views.
- PostgreSQL schema for college, profiles, classes, enrollments, sessions, attendance and audit events.
- Database-authoritative 10-second deadline, one-time bcrypt-hashed session code, duplicate/expired/non-enrolled check-in rejection.
- Row-level security for college membership and scoped reads.

## Local setup
1. Use Node.js 20.9 or newer and create a Supabase project.
2. Run supabase/migrations/0001_campuspulse.sql in the Supabase SQL editor.
3. Insert the single college row: INSERT INTO public.college_settings (college_name,academic_year) VALUES ('Your College Name','2026-2027');
4. Create the first Auth user. Promote it with UPDATE public.profiles SET role='admin' WHERE id='AUTH_USER_UUID';
5. Create teacher/student accounts in the app. New accounts default to student. Promote teachers with UPDATE public.profiles SET role='teacher' WHERE id='TEACHER_AUTH_USER_UUID';
6. Sign in as the administrator. Create classes, assign teachers, and enroll existing student accounts from the Admin Dashboard.
7. Copy .env.example to .env.local and fill in Supabase URL and anon/publishable key. Never use the service-role key in browser code.
8. Run npm install, npm run dev, and open http://localhost:3000.

## Attendance flow
Teacher/admin starts a session for an assigned class. The database creates a 10-second deadline and pre-creates each enrolled student's record as absent. Teacher shares the session ID and one-time code. A signed-in enrolled student checks in; PostgreSQL verifies identity, enrollment, code and server time. Students who miss the deadline remain absent.

## Not yet implemented
Password reset, teacher invitations, Excel/PDF exports (CSV export is available for a loaded register), notification integration, audited correction UI, scheduled session closure display, and full automated integration tests. The class ID must currently be provisioned in the database. This foundation is not production-certified and must be tested with dummy accounts before live student records are used.

Do not commit student data, credentials, Supabase service-role keys or database passwords.
