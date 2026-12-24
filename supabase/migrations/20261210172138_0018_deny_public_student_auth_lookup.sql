-- Explicitly deny direct API access to the private Student ID → Auth login mapping.
drop policy if exists "deny API access to student auth lookup" on public.student_auth_lookup;
create policy "deny API access to student auth lookup"
on public.student_auth_lookup
for all
to anon, authenticated
using (false)
with check (false);
