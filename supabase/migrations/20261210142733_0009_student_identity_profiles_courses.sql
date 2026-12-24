-- CampusPulse student identity, profile details and course catalogue.
create sequence if not exists public.student_id_seq;

alter table public.profiles
  add column if not exists student_id text,
  add column if not exists photo_path text,
  add column if not exists date_of_birth date,
  add column if not exists father_name text,
  add column if not exists mother_name text,
  add column if not exists parents_mobile text,
  add column if not exists address text,
  add column if not exists admission_date date;

create or replace function public.assign_student_id()
returns trigger language plpgsql set search_path=public as $$
begin
  if new.role='student' and coalesce(new.student_id,'')='' then
    new.student_id := 'CP' || to_char(current_date,'YYYY') || lpad(nextval('public.student_id_seq')::text,6,'0');
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_assign_student_id on public.profiles;
create trigger profiles_assign_student_id before insert or update of role on public.profiles
for each row execute function public.assign_student_id();

update public.profiles
set student_id='CP' || to_char(created_at at time zone 'Asia/Kolkata','YYYY') || lpad(nextval('public.student_id_seq')::text,6,'0')
where role='student' and student_id is null;
create unique index if not exists profiles_student_id_uidx on public.profiles(student_id) where student_id is not null;

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.college_settings(id) on delete cascade,
  course_code text not null,
  course_name text not null,
  description text,
  duration_years integer not null default 3 check(duration_years between 1 and 10),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(college_id,course_code),
  unique(college_id,course_name)
);
alter table public.classes add column if not exists course_id uuid references public.courses(id) on delete set null;
alter table public.courses enable row level security;
create policy "college members read courses" on public.courses
for select using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.college_id=courses.college_id));

create or replace function public.admin_create_course(p_course_code text,p_course_name text,p_description text,p_duration_years integer)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype; v_id uuid;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 if length(trim(coalesce(p_course_code,'')))<2 or length(trim(coalesce(p_course_name,'')))<2 then raise exception 'Enter a valid course code and name'; end if;
 insert into public.courses(college_id,course_code,course_name,description,duration_years)
 values(v_me.college_id,upper(trim(p_course_code)),trim(p_course_name),nullif(trim(coalesce(p_description,'')),''),p_duration_years)
 returning id into v_id;
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_me.id,'course_created',v_id,jsonb_build_object('course_code',p_course_code,'course_name',p_course_name));
 return v_id;
exception when unique_violation then raise exception 'Course code or name already exists';
end; $$;

create or replace function public.admin_update_course(p_course_id uuid,p_course_code text,p_course_name text,p_description text,p_duration_years integer,p_is_active boolean)
returns void language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 update public.courses set course_code=upper(trim(p_course_code)),course_name=trim(p_course_name),
 description=nullif(trim(coalesce(p_description,'')),''),duration_years=p_duration_years,is_active=p_is_active
 where id=p_course_id and college_id=v_me.college_id;
 if not found then raise exception 'Course not found'; end if;
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_me.id,'course_updated',p_course_id,jsonb_build_object('course_code',p_course_code,'course_name',p_course_name,'is_active',p_is_active));
exception when unique_violation then raise exception 'Course code or name already exists';
end; $$;

create or replace function public.admin_delete_course(p_course_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 if exists(select 1 from public.classes where course_id=p_course_id) then
   raise exception 'This course is assigned to classes. Deactivate it instead of deleting.';
 end if;
 delete from public.courses where id=p_course_id and college_id=v_me.college_id;
 if not found then raise exception 'Course not found'; end if;
 insert into public.audit_log(actor_id,action,entity_id) values(v_me.id,'course_deleted',p_course_id);
end; $$;

create or replace function public.admin_assign_class_course(p_class_id uuid,p_course_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 if not exists(select 1 from public.classes where id=p_class_id and college_id=v_me.college_id) then raise exception 'Class not found'; end if;
 if not exists(select 1 from public.courses where id=p_course_id and college_id=v_me.college_id and is_active) then raise exception 'Active course not found'; end if;
 update public.classes set course_id=p_course_id where id=p_class_id;
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_me.id,'class_course_assigned',p_class_id,jsonb_build_object('course_id',p_course_id));
end; $$;

create or replace function public.admin_update_student_details(
 p_student_id uuid,p_full_name text,p_roll_number text,p_date_of_birth date,
 p_father_name text,p_mother_name text,p_parents_mobile text,p_address text,
 p_admission_date date,p_photo_path text
) returns void language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 update public.profiles set full_name=trim(p_full_name),roll_number=nullif(trim(coalesce(p_roll_number,'')),''),
 date_of_birth=p_date_of_birth,father_name=nullif(trim(coalesce(p_father_name,'')),''),
 mother_name=nullif(trim(coalesce(p_mother_name,'')),''),
 parents_mobile=nullif(trim(coalesce(p_parents_mobile,'')),''),
 address=nullif(trim(coalesce(p_address,'')),''),
 admission_date=p_admission_date,
 photo_path=case when p_photo_path is null or p_photo_path='' then photo_path else p_photo_path end
 where id=p_student_id and college_id=v_me.college_id and role='student';
 if not found then raise exception 'Student not found'; end if;
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_me.id,'student_details_updated',p_student_id,jsonb_build_object('roll_number',p_roll_number));
end; $$;

create or replace function public.admin_update_member(
 p_user_id uuid,p_full_name text,p_roll_number text,p_role public.app_role
) returns void language plpgsql security definer set search_path=public as $$
declare v_admin public.profiles%rowtype;
begin
 select * into v_admin from public.profiles where id=auth.uid();
 if v_admin.id is null or v_admin.role<>'admin' then raise exception 'Administrator access required'; end if;
 if p_role not in ('student','teacher') then raise exception 'Role must be student or teacher'; end if;
 update public.profiles set full_name=trim(p_full_name),roll_number=nullif(trim(p_roll_number),''),
 role=p_role where id=p_user_id and college_id=v_admin.college_id and id<>v_admin.id;
 if not found then raise exception 'Member not found or cannot be changed'; end if;
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_admin.id,'member_updated',p_user_id,jsonb_build_object('role',p_role,'roll_number',p_roll_number));
end; $$;

revoke all on function public.assign_student_id() from public,anon,authenticated;
revoke all on function public.admin_create_course(text,text,text,integer) from public;
revoke all on function public.admin_update_course(uuid,text,text,text,integer,boolean) from public;
revoke all on function public.admin_delete_course(uuid) from public;
revoke all on function public.admin_assign_class_course(uuid,uuid) from public;
revoke all on function public.admin_update_student_details(uuid,text,text,date,text,text,text,text,date,text) from public;
grant execute on function public.admin_create_course(text,text,text,integer) to authenticated;
grant execute on function public.admin_update_course(uuid,text,text,text,integer,boolean) to authenticated;
grant execute on function public.admin_delete_course(uuid) to authenticated;
grant execute on function public.admin_assign_class_course(uuid,uuid) to authenticated;
grant execute on function public.admin_update_student_details(uuid,text,text,date,text,text,text,text,date,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('student-photos','student-photos',false,3145728,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=3145728,allowed_mime_types=excluded.allowed_mime_types;

create policy "members view authorized student photos" on storage.objects
for select to authenticated using (
 bucket_id='student-photos' and exists(
   select 1 from public.profiles target
   where target.photo_path=name and public.can_read_profile(target.id)
 )
);
create policy "admins upload student photos" on storage.objects
for insert to authenticated with check (
 bucket_id='student-photos' and exists(
   select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'
     and (storage.foldername(name))[1]=p.college_id::text
 )
);
create policy "admins update student photos" on storage.objects
for update to authenticated using (
 bucket_id='student-photos' and exists(
   select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'
     and (storage.foldername(name))[1]=p.college_id::text
 )
) with check (
 bucket_id='student-photos' and exists(
   select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'
     and (storage.foldername(name))[1]=p.college_id::text
 )
);
