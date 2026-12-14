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

## Required Auth dashboard setting

In Supabase Dashboard, open **Authentication → Password Security** and enable **Leaked password protection**. This is an Auth configuration setting and is not controlled by a SQL migration. Re-run the Supabase security advisor after enabling it. The remaining 24 SECURITY DEFINER RPC warnings are app-facing operations with in-function user/role/ownership checks. They are not cleared by this note: complete adversarial testing against separate admin, teacher, student and second-college fixtures before production release. Passkey and bootstrap tables intentionally have no user-facing RLS policies because Edge Functions/service role own their access.

## Native build pipeline

The latest native build workflow for commit `3f59415cbf385e1919ceb20d6efc1302657c0697` passed all five jobs: Windows, macOS, Linux, Android APK and iOS Simulator. This is an unsigned build validation; the iOS output is not an App Store-signed IPA.

- [GitHub Actions native build run](https://github.com/rayyan-anwar/CampusPulse/actions/runs/49110379815)
- [Android APK artifact](https://github.com/rayyan-anwar/CampusPulse/actions/runs/49110379815)
- [Windows, macOS, Linux and iOS Simulator artifacts](https://github.com/rayyan-anwar/CampusPulse/actions/runs/49110379815)

Artifacts are retained temporarily (through 27 December 2026 for this run). Download them from the workflow run's **Artifacts** section.

The desktop and mobile shells currently load the hosted CampusPulse web application. They are not offline-first native clients. iOS distribution to physical devices/App Store requires Apple signing certificates and provisioning profiles. Android production distribution requires a release keystore and signing configuration. Do not put signing keys in source control; use GitHub Actions secrets.

## Required end-to-end test data

The production database currently has no classes, enrollments or attendance sessions. Do not create fake records in the live college database just to make tests pass.

Create a separate test college/project or explicitly designated test accounts, then verify:

1. Admin creates a class and assigns a teacher.
2. Admin enrolls a student.
3. Teacher starts an attendance session.
4. Student checks in before the 10-second deadline.
5. Student check-in after expiry is rejected by the server.
6. Duplicate check-in is rejected.
7. Monthly register and CSV/PDF export show the correct college identity.
8. Student profile change request requires authorized review.

## Physical device test matrix

- Android Chrome: create a passkey using device biometrics or screen lock, then sign in with it.
- Windows: create and use a Windows Hello passkey.
- macOS/iOS: create and use a Touch ID / Face ID / device passcode passkey.
- Test password fallback and passkey deletion safeguards.
- Confirm that the app returns to password sign-in when WebAuthn is unsupported.

## Release gates

- [ ] Leaked password protection enabled.
- [ ] Dedicated non-production test data created and E2E suite passed.
- [x] Native GitHub Actions workflow passes for all five targets on commit `3f59415cbf385e1919ceb20d6efc1302657c0697`.
- [ ] Physical Android, Windows and Apple device tests passed.
- [ ] npm audit report reviewed and dependency updates tested.
- [ ] Native signing configured for distribution.
- [ ] PR reviewed and merged deliberately; production deployment approved separately.
