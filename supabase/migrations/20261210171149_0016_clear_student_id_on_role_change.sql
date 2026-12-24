-- Do not leave the bootstrap administrator (or a promoted teacher) with a student login ID.
create or replace function public.assign_student_id()
returns trigger
language plpgsql
set search_path=public
as $function$
begin
  if new.role='student' and coalesce(new.student_id,'')='' then
    new.student_id := 'CP' || to_char(current_date,'YYYY') || lpad(nextval('public.student_id_seq')::text,6,'0');
  elsif new.role<>'student' then
    new.student_id := null;
  end if;
  return new;
end;
$function$;
revoke all on function public.assign_student_id() from public, anon, authenticated;

create or replace function public.sync_student_auth_lookup()
returns trigger
language plpgsql
security definer
set search_path=public
as $function$
declare v_email text;
begin
  if new.role='student' and new.student_id is not null then
    select email into v_email from auth.users where id=new.id;
    if v_email is not null then
      insert into public.student_auth_lookup(student_id,user_id,login_email)
      values(new.student_id,new.id,v_email)
      on conflict(user_id) do update
        set student_id=excluded.student_id,login_email=excluded.login_email;
    end if;
  else
    delete from public.student_auth_lookup where user_id=new.id;
  end if;
  return new;
end;
$function$;
revoke all on function public.sync_student_auth_lookup() from public, anon, authenticated;

-- Clean up any non-student lookup rows already present.
delete from public.student_auth_lookup l
using public.profiles p
where p.id=l.user_id and p.role<>'student';
