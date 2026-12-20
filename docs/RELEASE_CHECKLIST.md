# CampusPulse release and verification status

Last checked: 20 December 2026 (IST)

## Code and CI

Current implementation branch: `design/campuspulse-editorial-system`

Latest application commit: `8d281f6c5bd9ed5fd362609aad6f4c0ebe22597c`

- [x] Core CI passed: [run 50592061625](https://github.com/rayyan-anwar/CampusPulse/actions/runs/50592061625)
- [x] Local Supabase migration reset and database security tests passed: [run 50592061644](https://github.com/rayyan-anwar/CampusPulse/actions/runs/50592061644)
- [x] Native validation builds passed for Android, iOS Simulator, Windows, macOS and Linux: [run 50592061575](https://github.com/rayyan-anwar/CampusPulse/actions/runs/50592061575)
- [x] Titanium Glassmorphism / metallic UI changes committed in `src/app/globals.css`.
- [x] Vercel preview build completed successfully for the application commit below.
- [ ] Visual review of the preview. Preview deployments have Vercel SSO protection enabled; automated public-page access was not possible. A signed-in visual/browser check is still required.
- [ ] Pull request #2 reviewed and merged. It remains open and unmerged: https://github.com/rayyan-anwar/CampusPulse/pull/2

## Current Vercel preview

- Deployment: https://campuspulse-3kg6krckz-rayyan-c818.vercel.app
- Deployment ID: `dpl_2T9mLTKCh3TcsYUCscJgJBEzt4Rx`
- Source commit: `8d281f6c5bd9ed5fd362609aad6f4c0ebe22597c`
- State: `READY`.
- Build log confirms dependency install, 0 npm vulnerabilities, Next.js production compilation, TypeScript, static generation of 19 pages and output deployment completed.
- Vercel's preview SSO protection prevents anonymous automated visual verification. Do not describe the UI as visually inspected.

## Supabase production state

Project: `oovnbdkkrvwwmviklkxe` (status last checked: `ACTIVE_HEALTHY`).

The live migration history includes the CampusPulse migrations through the passkey hardening migration, followed by three additional migrations named:
- `r_alpha_attendance_outbox`
- `r_alpha_sync_vault_secret_reader`
- `grant_service_role_attendance_outbox_access`

These additional entries are not present in the CampusPulse branch migration sequence. Treat this as migration-history/schema drift that must be reconciled before applying further numbered migrations. Do not blindly apply branch migrations to production.

Live advisor findings at last check:
- Leaked-password protection is disabled.
- 17 foreign-key columns are reported as unindexed. The additive fix and pgTAP coverage exist on the branch in `0031_index_foreign_key_columns.sql` and `0031_foreign_key_indexes.test.sql`; the indexes were not present in the last direct read-only index check.
- 24 authenticated-callable SECURITY DEFINER functions are flagged by the advisor. They are application RPCs; do not blanket-revoke them. The branch has invariant tests for fixed search_path, caller identity derivation and anonymous access, but these do not replace function-by-function adversarial tests.
- Three service-only tables have RLS enabled and no policies: `admin_bootstrap_tokens`, `passkey_challenges`, and `passkey_credentials`. Their table grants were previously audited as service-role-only; retain that intentional model.
- `pg_net` is installed in the public schema; assess extension relocation separately before changing it.

The last database content audit found 2 profiles (1 admin, 1 teacher), and no classes, enrollments, attendance sessions, attendance records or student-private-detail rows. Do not add synthetic test data to production.

## Remaining release gates

- [ ] Enable Supabase Auth leaked-password protection in Dashboard → Authentication → Password Security. This is an Auth dashboard setting, not a SQL migration: https://supabase.com/dashboard/project/oovnbdkkrvwwmviklkxe/auth/users
- [ ] Reconcile the three additional live migration-history entries with the CampusPulse migration files before any further production DDL.
- [ ] Review and apply the 17 FK indexes through a reviewed, migration-history-consistent production migration.
- [ ] Review migration `0033_revoke_public_function_execute.sql` against the live schema and all functions, including the additional outbox functions, before production use.
- [ ] Run two-college adversarial authorization and attendance end-to-end tests in a dedicated non-production database. Production has no suitable class/enrollment/session fixtures. Do not create fake production records.
- [ ] Physically test passkey registration, sign-in, fallback and last-passkey deletion on Android, Windows Hello and Apple devices.
- [ ] Configure Android release keystore and Apple signing/provisioning credentials securely for distribution. CI artifacts are unsigned validation builds; the iOS build is a Simulator build.
- [ ] Decide whether offline-first native operation is required; current Tauri shells load the hosted web application and are not offline-first.
- [ ] Complete commercial onboarding, licensing/billing and support operations before selling to institutions.
- [ ] Review/merge PR #2 deliberately, then approve a separate production deployment.

## Test environment and cost constraint

A dedicated Supabase development branch was previously quoted at US$0.01344/hour. It has not been created. Do not create paid infrastructure or recurring-cost resources without explicit cost approval. Once a non-production environment exists, use synthetic College A and College B accounts to test class assignment, enrollment, the 10-second attendance deadline, late/duplicate/wrong-code/non-enrolled/cross-college rejection, exports and profile approval.

## Production safety

- No production deployment has been performed by this workflow.
- No synthetic attendance or student records were inserted.
- Never commit signing keys, service-role secrets or other credentials to the repository.
- CI and a READY preview build do not prove physical device behavior, production authorization, or visual rendering on the live preview.
