-- Allow students to read their own private details and college admins to read
-- private details for students in their own college. Teachers use the
-- sanitized approval queue and do not receive direct access to this table.
drop policy if exists "student and admin read private details" on public.student_private_details;
create policy "student and admin read private details"
on public.student_private_details
for select
to authenticated
using (
  student_id = (select auth.uid())
  or exists (
    select 1
    from public.profiles me
    join public.profiles target
      on target.id = student_private_details.student_id
    where me.id = (select auth.uid())
      and me.role = 'admin'
      and me.college_id = target.college_id
  )
);
