-- Allow signed-in users to query profiles; row visibility remains restricted by RLS.
grant select on table public.profiles to authenticated;
