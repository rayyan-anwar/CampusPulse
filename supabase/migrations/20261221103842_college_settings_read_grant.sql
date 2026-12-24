-- Allow the college identity header to read the configured college name/logo.
-- Writes remain restricted to the admin_update_college_settings RPC.
grant select on table public.college_settings to anon, authenticated;

-- Remove unrelated table privileges from client-facing roles.
revoke insert, update, delete, truncate, references, trigger
  on table public.college_settings from anon, authenticated;
