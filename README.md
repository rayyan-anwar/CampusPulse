# CampusPulse

A single-college student attendance system for the college's own students and staff. This repository is intentionally scoped to one institution; it is not a multi-college SaaS product.

## Product scope

- One college profile: name, logo, academic year and configurable appearance.
- College administrator and teacher accounts.
- Separate teacher and student portals with role-based access.
- Teacher-managed classes, subjects, student roster and enrolments.
- A teacher starts an attendance session and receives a session-specific student access code/password.
- Students sign in and submit attendance within a configurable 10-second window.
- The server/database is authoritative for the deadline. Client timers are display-only.
- Students who do not check in before the deadline remain absent.
- Duplicate, expired and unauthorized check-ins are rejected.
- Attendance register, audit trail and college-branded CSV/Excel/PDF exports.
- Optional WhatsApp notifications through an approved WhatsApp Business integration. Ordinary WhatsApp group automation is not assumed.

## Recommended architecture

- Next.js + TypeScript application.
- Supabase Auth for accounts and PostgreSQL for attendance data.
- Row-level security and server-side authorization.
- Vercel deployment, with secrets stored as environment variables.
- GitHub as the source repository.

## Important attendance rules

1. Only an authorized teacher can start a session for an assigned class.
2. The session deadline is created by the server/database, not by the student's browser.
3. A check-in is accepted only if the authenticated student is enrolled in the class, the session is active, the session code is valid, and the server time is before the deadline.
4. At expiry, unsubmitted enrolled students remain absent.
5. Teachers can correct records only through an audited correction flow.

## Current repository status

This initial commit records the agreed single-college scope and implementation rules. It is a specification, not a claim that the complete application, WhatsApp integration, exports or deployment are already implemented.

## Setup status

Application source, database migrations, environment configuration, automated tests and deployment workflow still need to be added and verified before this can be used for real attendance.

Never commit Supabase service-role keys, database passwords, student personal data or other secrets to GitHub.
