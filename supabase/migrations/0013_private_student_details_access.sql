-- Family details are private to the student and college administrators only.
drop policy if exists "student and admin read private details" on public.student_private_details;
create policy "student and admin read private details" on public.student_private_details
for select to authenticated using (
 student_id=auth.uid() or exists(
  select 1 from public.profiles me join public.profiles target on target.id=student_private_details.student_id
  where me.id=auth.uid() and me.role='admin' and me.college_id=target.college_id
 )
);
