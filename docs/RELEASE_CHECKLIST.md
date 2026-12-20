# CampusPulse release and device verification

## Supabase production configuration

The production project has migrations 0026, 0027, 0028, 0029 and 0030 applied. The following Edge Functions are deployed:

- `admin-create-members`: JWT verification enabled.
- `passkey`: JWT verification disabled so passwordless sign-in can reach the function. Protected operations validate the bearer session in the handler.
- `bulk-import-students`: JWT verification enabled; creates student accounts with trusted college/role metadata.
- `student-id-login`: JWT verification disabled for the login flow; browser CORS is restricted to the configured app origin.

The passkey function defaults to the current production hostname. If the app is moved to another domain, set these Edge Function secrets before users register new passkeys:

- `PASSKEY_RP_ID`: hostname only, for example `campuspulse.example.com`.
- `PASSKEY_ORIGIN`: full HTTPS origin, for example `https://campuspulse.example.com`.
- `CAMPUSPULSE_APP_ORIGIN`: exact frontend origin for member-management CORS.

Migration 0028 scopes profile visibility and teacher profile-review RPCs to the signed-in user's college, and attendance check-in requires a student profile in the same college as the class. Migration 0029 removes client EXECUTE access to the unused expired-session maintenance RPC. Migration 0030 makes last-passkey deletion atomic under a per-account row lock, restricts that RPC to service_role, prevents the admin member editor from changing other administrator accounts, and aligns the database attendance deadline boundary with the client. The production SQL changes were verified against the existing admin and teacher accounts.

## Latest live security and database audit (20 December 2026)

- Live Supabase checks are now responding. Migration history lists migrations through 0030; Edge Functions `admin-create-members` v3, `passkey` v5, `bulk-import-students` v4 and `student-id-login` v3 are ACTIVE.
- Live database audit: 2 profiles, 0 classes, 0 enrollments, 0 attendance sessions, 0 attendance records and 0 student-private-detail rows. No synthetic records were inserted.
- RLS is enabled on all 18 inspected public tables; none were found without RLS. No public SECURITY DEFINER function is executable by `anon`; 24 are callable by `authenticated` and all inspected functions have fixed `search_path`.
- Current security advisor findings: leaked-password protection disabled; three RLS-enabled service-only tables have no policies (`admin_bootstrap_tokens`, `passkey_challenges`, `passkey_credentials`); 24 authenticated-callable SECURITY DEFINER RPC warnings require function-by-function authorization review, not blanket revocation.
- 31 public SECURITY DEFINER functions inspected: 0 executable by `anon`; 24 executable by `authenticated`; all 31 have a fixed `search_path`.
- The 24 authenticated-callable functions are intentionally used by signed-in app workflows. This static check does not prove every function's authorization logic. The adversarial two-college test matrix remains a release blocker; do not blanket-revoke these functions.
- Row-level security is enabled on all 18 inspected public tables.
- Live production data: 2 profiles (1 admin, 1 teacher), 0 classes, 0 enrollments, 0 attendance sessions, 0 attendance records and 0 student-private-detail rows. No synthetic data was inserted.
- The latest dependency audit artifact for commit `5752711e4e4d9a3db54b5afa8e8bf07352ef094a` reports 0 vulnerabilities (0 critical/high/moderate/low).
- Performance advisor found 17 unindexed foreign-key columns. Migration `0031_index_foreign_key_columns.sql` and pgTAP coverage have been added to the open PR branch; they are not yet applied to production.

## Required Auth dashboard setting

In Supabase Dashboard, open **Authentication → Password Security** and enable **Leaked password protection**. This is an Auth configuration setting and is not controlled by a SQL migration. Re-run the Supabase security advisor after enabling it.

## Native build pipeline

The latest core CI workflow for commit `5752711e4e4d9a3db54b5afa8e8bf07352ef094a` passed dependency install/audit capture, TypeScript, lint and production build:
- [Core CI run](https://github.com/rayyan-anwar/CampusPulse/actions/runs/49279180354)
- [Dependency audit artifact](https://github.com/rayyan-anwar/CampusPulse/actions/runs/49279180354)

The latest native workflow for the same commit passed all five jobs: Windows, macOS, Linux, Android APK and iOS Simulator:
- [Native build run and artifacts](https://github.com/rayyan-anwar/CampusPulse/actions/runs/49279180281)

These are unsigned validation builds; the iOS output is not an App Store-signed IPA. The desktop and mobile shells currently load the hosted web application. They are not offline-first native clients. iOS distribution to physical devices/App Store requires Apple signing certificates and provisioning profiles. Android production distribution requires a release keystore and signing configuration. Do not put signing keys in source control; use GitHub Actions secrets.

## Required end-to-end test data

The production database currently has no classes, enrollments or attendance sessions. Do not create fake records in the live college database just to make tests pass.

A dedicated Supabase development branch was quoted at **US$0.01344/hour**. It has not been created because the user has not explicitly approved this recurring cost. After a test environment is available, create synthetic College A and College B fixtures and verify:

1. Admin creates a class and assigns a teacher.
2. Admin enrolls a student.
3. Teacher starts an attendance session.
4. Student checks in before the 10-second deadline.
5. Student check-in after expiry is rejected by the server.
6. Duplicate check-in is rejected.
7. Wrong code, non-enrolled student and cross-college check-in are rejected.
8. Monthly register and CSV/PDF export show the correct college identity.
9. Student profile change request requires authorized review.
10. Admin, teacher and student role restrictions are enforced across both colleges.

## Physical device test matrix

- Android Chrome: create a passkey using device biometrics or screen lock, then sign in with it.
- Windows: create and use a Windows Hello passkey.
- macOS/iOS: create and use a Touch ID / Face ID / device passcode passkey.
- Test password fallback and passkey deletion safeguards.
- Confirm that the app returns to password sign-in when WebAuthn is unsupported.

## New performance migration (PR branch only)

Migration `0031_index_foreign_key_columns.sql` adds indexes for the 17 foreign-key columns flagged by the live performance advisor. `supabase/tests/0031_foreign_key_indexes.test.sql` checks their presence. The migration must pass CI and be reviewed before production application.

## Release gates

- [ ] Leaked password protection enabled in Supabase Auth.
- [ ] Dedicated non-production test environment created and two-college E2E/security suite passed.
- [x] Core CI (typecheck, lint and production build) passed on commit `5752711e4e4d9a3db54b5afa8e8bf07352ef094a`.
- [x] Native CI passed for Windows, macOS, Linux, Android and iOS Simulator on the same commit.
- [x] npm audit report reviewed: 0 vulnerabilities reported.
- [ ] Physical Android, Windows and Apple device tests passed.
- [ ] Native signing configured for distribution.
- [ ] PR reviewed and merged deliberately; production deployment approved separately.
