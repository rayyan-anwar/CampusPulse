-- This maintenance RPC is not called by the client. Keep it service-role only.
revoke execute on function public.close_expired_sessions() from public, anon, authenticated;
grant execute on function public.close_expired_sessions() to service_role;
