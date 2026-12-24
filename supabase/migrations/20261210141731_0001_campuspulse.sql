create extension if not exists pgcrypto;
create type public.app_role as enum ('admin','teacher','student');
create type public.attendance_status as enum ('present','absent','late','excused');
create table public.college_settings(id uuid primary key default gen_random_uuid(),college_name text not null,academic_year text not null default '2026-2027',logo_url text,theme jsonb not null default '{"primary":"#315fe8"}'::jsonb,created_at timestamptz not null default now());
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,college_id uuid not null references public.college_settings(id),full_name text not null default '',role public.app_role not null default 'student',roll_number text,created_at timestamptz not null default now());
create table public.classes(id uuid primary key default gen_random_uuid(),college_id uuid not null references public.college_settings(id),name text not null,section text,subject text not null,teacher_id uuid not null references public.profiles(id),created_at timestamptz not null default now());
create table public.enrollments(class_id uuid not null references public.classes(id) on delete cascade,student_id uuid not null references public.profiles(id) on delete cascade,primary key(class_id,student_id));
create table public.attendance_sessions(id uuid primary key default gen_random_uuid(),class_id uuid not null references public.classes(id) on delete cascade,teacher_id uuid not null references public.profiles(id),code_hash text not null,started_at timestamptz not null default now(),deadline_at timestamptz not null,closed_at timestamptz);
create table public.attendance_records(id uuid primary key default gen_random_uuid(),session_id uuid not null references public.attendance_sessions(id) on delete cascade,student_id uuid not null references public.profiles(id),status public.attendance_status not null default 'absent',checked_in_at timestamptz,unique(session_id,student_id));
create table public.audit_log(id bigint generated always as identity primary key,actor_id uuid references public.profiles(id),action text not null,entity_id uuid,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
create index attendance_sessions_class_started_idx on public.attendance_sessions(class_id,started_at desc);
create index attendance_records_student_idx on public.attendance_records(student_id);
create index classes_teacher_idx on public.classes(teacher_id);
create or replace function public.can_read_profile(target_user uuid)
returns boolean language sql stable security definer set search_path=public as $function$
 select exists(
   select 1 from public.profiles me
   where me.id=auth.uid() and (
     me.id=target_user or me.role='admin' or exists(
       select 1 from public.classes c
       join public.enrollments e on e.class_id=c.id
       where c.teacher_id=me.id and e.student_id=target_user
     )
   )
 );
$function$;
revoke all on function public.can_read_profile(uuid) from public;
grant execute on function public.can_read_profile(uuid) to authenticated;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare v_college uuid;
begin
 select id into v_college from public.college_settings order by created_at limit 1;
 if v_college is null then raise exception 'College is not configured. Ask the administrator to initialize CampusPulse.'; end if;
 insert into public.profiles(id,college_id,full_name,role) values(new.id,v_college,coalesce(new.raw_user_meta_data->>'full_name',''),'student');
 return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
create or replace function public.start_attendance_session(p_class_id uuid) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare v_user uuid:=auth.uid(); v_code text; v_session uuid; v_deadline timestamptz;
begin
 if v_user is null then raise exception 'Sign in required'; end if;
 if not exists(select 1 from public.classes c join public.profiles p on p.id=v_user where c.id=p_class_id and c.college_id=p.college_id and (c.teacher_id=v_user or p.role='admin') and p.role in('teacher','admin')) then raise exception 'You are not authorized for this class'; end if;
 v_code:=upper(substr(encode(gen_random_bytes(5),'hex'),1,8)); v_deadline:=clock_timestamp()+interval '10 seconds';
 insert into public.attendance_sessions(class_id,teacher_id,code_hash,deadline_at) values(p_class_id,v_user,crypt(v_code,gen_salt('bf')),v_deadline) returning id into v_session;
 insert into public.attendance_records(session_id,student_id,status) select v_session,e.student_id,'absent' from public.enrollments e where e.class_id=p_class_id;
 insert into public.audit_log(actor_id,action,entity_id) values(v_user,'attendance_session_started',v_session);
 return jsonb_build_object('session_id',v_session,'access_code',v_code,'deadline_at',v_deadline);
end; $$;
create or replace function public.check_in_to_session(p_session_id uuid,p_access_code text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare v_user uuid:=auth.uid(); v_session public.attendance_sessions%rowtype;
begin
 if v_user is null then raise exception 'Sign in required'; end if;
 select * into v_session from public.attendance_sessions where id=p_session_id for update;
 if not found then raise exception 'Session not found'; end if;
 if clock_timestamp()>v_session.deadline_at or v_session.closed_at is not null then raise exception 'Attendance window has closed'; end if;
 if crypt(upper(trim(p_access_code)),v_session.code_hash)<>v_session.code_hash then raise exception 'Invalid access code'; end if;
 if not exists(select 1 from public.enrollments e where e.class_id=v_session.class_id and e.student_id=v_user) then raise exception 'You are not enrolled in this class'; end if;
 update public.attendance_records set status='present',checked_in_at=clock_timestamp() where session_id=p_session_id and student_id=v_user and status='absent';
 if not found then raise exception 'Check-in already recorded or unavailable'; end if;
 insert into public.audit_log(actor_id,action,entity_id) values(v_user,'student_checked_in',p_session_id);
end; $$;
create or replace function public.close_expired_sessions() returns integer language plpgsql security definer set search_path=public as $$
declare v_count integer;
begin update public.attendance_sessions set closed_at=deadline_at where closed_at is null and deadline_at<=clock_timestamp(); get diagnostics v_count=row_count; return v_count; end; $$;
alter table public.college_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records enable row level security;
alter table public.audit_log enable row level security;
create policy "college members read settings" on public.college_settings for select using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.college_id=college_settings.id));
create policy "authorized members read profiles" on public.profiles for select using(public.can_read_profile(id));
create policy "members read classes" on public.classes for select using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.college_id=classes.college_id) and (teacher_id=auth.uid() or exists(select 1 from public.enrollments e where e.class_id=classes.id and e.student_id=auth.uid()) or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')));
create policy "class members read enrollments" on public.enrollments for select using(student_id=auth.uid() or exists(select 1 from public.classes c where c.id=enrollments.class_id and c.teacher_id=auth.uid()) or exists(select 1 from public.profiles p join public.classes c on c.college_id=p.college_id where p.id=auth.uid() and p.role='admin' and c.id=enrollments.class_id));
create policy "members read sessions" on public.attendance_sessions for select using(teacher_id=auth.uid() or exists(select 1 from public.enrollments e where e.class_id=attendance_sessions.class_id and e.student_id=auth.uid()) or exists(select 1 from public.profiles p join public.classes c on c.college_id=p.college_id where p.id=auth.uid() and p.role='admin' and c.id=attendance_sessions.class_id));
create policy "students teachers admins read records" on public.attendance_records for select using(student_id=auth.uid() or exists(select 1 from public.attendance_sessions s join public.classes c on c.id=s.class_id where s.id=attendance_records.session_id and (c.teacher_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin' and p.college_id=c.college_id))));
create policy "admins read audit log" on public.audit_log for select using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
revoke all on function public.start_attendance_session(uuid) from public;
revoke all on function public.check_in_to_session(uuid,text) from public;
grant execute on function public.start_attendance_session(uuid) to authenticated;
grant execute on function public.check_in_to_session(uuid,text) to authenticated;
-- Bootstrap: insert one college_settings row, create the first Auth user, then promote its profile to admin using SQL editor.

-- Admin-only class and enrolment management.
create or replace function public.admin_create_class(p_name text,p_section text,p_subject text,p_teacher_id uuid)
returns uuid language plpgsql security definer set search_path=public as $function$
declare v_admin public.profiles%rowtype; v_class uuid;
begin
 select * into v_admin from public.profiles where id=auth.uid();
 if v_admin.id is null or v_admin.role<>'admin' then raise exception 'Administrator access required'; end if;
 if not exists(select 1 from public.profiles t where t.id=p_teacher_id and t.college_id=v_admin.college_id and t.role in ('teacher','admin')) then raise exception 'Select a teacher account from this college'; end if;
 insert into public.classes(college_id,name,section,subject,teacher_id) values(v_admin.college_id,trim(p_name),nullif(trim(p_section),''),trim(p_subject),p_teacher_id) returning id into v_class;
 insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'class_created',v_class,jsonb_build_object('name',p_name,'subject',p_subject));
 return v_class;
end; $function$;
create or replace function public.admin_enroll_student(p_class_id uuid,p_student_id uuid)
returns void language plpgsql security definer set search_path=public as $function$
declare v_admin public.profiles%rowtype;
begin
 select * into v_admin from public.profiles where id=auth.uid();
 if v_admin.id is null or v_admin.role<>'admin' then raise exception 'Administrator access required'; end if;
 if not exists(select 1 from public.classes c where c.id=p_class_id and c.college_id=v_admin.college_id) then raise exception 'Class not found in this college'; end if;
 if not exists(select 1 from public.profiles s where s.id=p_student_id and s.college_id=v_admin.college_id and s.role='student') then raise exception 'Student account not found in this college'; end if;
 insert into public.enrollments(class_id,student_id) values(p_class_id,p_student_id) on conflict do nothing;
 insert into public.audit_log(actor_id,action,entity_id,details) values(auth.uid(),'student_enrolled',p_class_id,jsonb_build_object('student_id',p_student_id));
end; $function$;
revoke all on function public.admin_create_class(text,text,text,uuid) from public;
revoke all on function public.admin_enroll_student(uuid,uuid) from public;
grant execute on function public.admin_create_class(text,text,text,uuid) to authenticated;
grant execute on function public.admin_enroll_student(uuid,uuid) to authenticated;
