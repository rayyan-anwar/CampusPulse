create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.can_read_class(target_class uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.classes c
    join public.profiles me
      on me.id = (select auth.uid())
     and me.college_id = c.college_id
    where c.id = target_class
      and (
        me.role = 'admin'::public.app_role
        or c.teacher_id = me.id
        or exists (
          select 1 from public.enrollments e
          where e.class_id = c.id
            and e.student_id = me.id
        )
      )
  );
$$;

create or replace function private.can_read_enrollment(target_class uuid, target_student uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select
    target_student = (select auth.uid())
    or exists (
      select 1
      from public.classes c
      join public.profiles me
        on me.id = (select auth.uid())
       and me.college_id = c.college_id
      where c.id = target_class
        and (
          me.role = 'admin'::public.app_role
          or c.teacher_id = me.id
        )
    );
$$;

revoke all on function private.can_read_class(uuid) from public, anon;
revoke all on function private.can_read_enrollment(uuid, uuid) from public, anon;
grant execute on function private.can_read_class(uuid) to authenticated;
grant execute on function private.can_read_enrollment(uuid, uuid) to authenticated;

drop policy if exists "members read classes" on public.classes;
create policy "members read classes"
on public.classes
for select
to authenticated
using (private.can_read_class(id));

drop policy if exists "class members read enrollments" on public.enrollments;
create policy "class members read enrollments"
on public.enrollments
for select
to authenticated
using (private.can_read_enrollment(class_id, student_id));
