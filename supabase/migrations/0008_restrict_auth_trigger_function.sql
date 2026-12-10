-- Prevent direct RPC invocation of the Auth trigger function.
-- The trigger continues to run on auth.users inserts.
revoke execute on function public.handle_new_user() from public;
revoke execute on function public.handle_new_user() from anon;
revoke execute on function public.handle_new_user() from authenticated;
