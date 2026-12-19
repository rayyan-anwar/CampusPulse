# CampusPulse passkey setup

CampusPulse uses WebAuthn passkeys. The browser/device performs biometric or PIN verification; CampusPulse stores only a public key and signature counter. Fingerprint or face templates are never uploaded.

## Supabase configuration

Apply migrations `0026_admin_managed_member_provisioning.sql` and `0027_web_authn_passkeys.sql` in order. Deploy Edge Function `admin-create-members` with JWT verification enabled. Deploy `passkey` with JWT verification disabled because unauthenticated passkey sign-in must reach the handler; the handler independently verifies the user session for registration, listing and deletion.

The current production hostname is configured as the default in both Edge Functions, so no secrets are required for the default deployment. If the app moves to a custom domain, set these Edge Function secrets before registering new passkeys:

- `PASSKEY_RP_ID=campuspulse-rayyan-c818.vercel.app`
- `PASSKEY_ORIGIN=https://campuspulse-rayyan-c818.vercel.app`
- `CAMPUSPULSE_APP_ORIGIN=https://campuspulse-rayyan-c818.vercel.app` (for `admin-create-members`)

The RP ID must be the hostname only, with no scheme or path. Both Edge Functions restrict browser CORS to the configured application origin. The origin must exactly match the browser origin, including HTTPS. Preview deployment domains require their own matching configuration and should not be treated as production credentials. Preview deployment domains require their own matching configuration and should not be treated as production credentials.

## User setup

1. Sign in once with the existing password.
2. Open **Security & passkeys** in the portal navigation.
3. Select **Enable fingerprint / passkey on this device** and complete the device prompt.
4. On a later sign-in, select the role, enter the college email or Student ID, and use **Sign in with fingerprint / passkey**.

Use password sign-in if a device does not support WebAuthn or the passkey is unavailable. Keep at least one recovery route available.
