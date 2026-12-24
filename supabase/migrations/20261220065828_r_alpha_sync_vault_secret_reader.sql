-- Expose the CampusPulse-to-R-Alpha shared credential only to the service role through a private Vault-backed RPC.
create or replace function public.get_r_alpha_attendance_sync_secret()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select decrypted_secret
  from vault.decrypted_secrets
  where name = 'campuspulse_r_alpha_sync_secret'
  order by created_at desc
  limit 1;
$function$;
revoke all on function public.get_r_alpha_attendance_sync_secret() from public, anon, authenticated;
grant execute on function public.get_r_alpha_attendance_sync_secret() to service_role;
