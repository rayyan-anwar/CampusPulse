-- WebAuthn passkeys. Credential material is private to service-role Edge Functions.
create table if not exists public.passkey_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  user_id uuid references auth.users(id) on delete cascade,
  login_identifier text,
  purpose text not null check (purpose in ('registration','authentication')),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  created_at timestamptz not null default now()
);
create index if not exists passkey_challenges_expiry_idx on public.passkey_challenges(expires_at);
create index if not exists passkey_challenges_auth_limit_idx on public.passkey_challenges(login_identifier,expires_at) where purpose='authentication';
create index if not exists passkey_challenges_registration_limit_idx on public.passkey_challenges(user_id,expires_at) where purpose='registration';
create table if not exists public.passkey_credentials (
  credential_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  login_identifiers text[] not null default '{}',
  device_type text,
  backed_up boolean not null default false,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists passkey_credentials_user_idx on public.passkey_credentials(user_id);
create index if not exists passkey_credentials_identifiers_idx on public.passkey_credentials using gin(login_identifiers);
alter table public.passkey_challenges enable row level security;
alter table public.passkey_credentials enable row level security;
revoke all on public.passkey_challenges from anon, authenticated;
revoke all on public.passkey_credentials from anon, authenticated;
grant all on public.passkey_challenges to service_role;
grant all on public.passkey_credentials to service_role;
