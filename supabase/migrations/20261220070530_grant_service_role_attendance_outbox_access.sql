-- The Edge Function uses the service-role client, which bypasses RLS but still needs table privileges.
grant select, update on public.r_alpha_attendance_outbox to service_role;

drop policy if exists "service role processes R-Alpha attendance outbox" on public.r_alpha_attendance_outbox;
create policy "service role processes R-Alpha attendance outbox"
on public.r_alpha_attendance_outbox
for all
to service_role
using (true)
with check (true);
