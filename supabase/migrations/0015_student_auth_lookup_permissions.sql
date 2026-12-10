-- Private mapping used only by the Student ID login Edge Function.
-- Students authenticate with their generated ID; the mapping to Supabase Auth email
-- must never be readable through the public PostgREST API.
create table if not exists public.student_auth_lookup (
  student_id text primary key,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  login_email text not null unique
);
alter table public.student_auth_lookup enable row level security;
revoke all on table public.student_auth_lookup from public, anon, authenticated;
grant select, insert, update, delete on table public.student_auth_lookup to service_role;

create or replace function public.sync_student_auth_lookup()
returns trigger
language plpgsql
security definer
set search_path=public
as $function$
declare v_email text;
begin
  select email into v_email from auth.users where id=new.id;
  if new.role='student' and new.student_id is not null and v_email is not null then
    insert into public.student_auth_lookup(student_id,user_id,login_email)
    values(new.student_id,new.id,v_email)
    on conflict(user_id) do update
      set student_id=excluded.student_id,login_email=excluded.login_email;
  end if;
  return new;
end;
$function$;
revoke all on function public.sync_student_auth_lookup() from public, anon, authenticated;

drop trigger if exists profiles_sync_student_login on public.profiles;
create trigger profiles_sync_student_login
after insert or update of student_id, role on public.profiles
for each row execute function public.sync_student_auth_lookup();

-- Backfill existing student mappings if the migration is run after accounts exist.
insert into public.student_auth_lookup(student_id,user_id,login_email)
select p.student_id,p.id,u.email
from public.profiles p join auth.users u on u.id=p.id
where p.role='student' and p.student_id is not null and u.email is not null
on conflict(user_id) do update
set student_id=excluded.student_id,login_email=excluded.login_email;
