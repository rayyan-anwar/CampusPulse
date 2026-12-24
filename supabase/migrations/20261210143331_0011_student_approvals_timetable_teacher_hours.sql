-- Applied production migration 0011: self-service profile approvals, timetable and teacher hours.
create table if not exists public.student_auth_lookup(student_id text primary key,user_id uuid not null unique references auth.users(id) on delete cascade,login_email text not null unique);
alter table public.student_auth_lookup enable row level security;
create or replace function public.sync_student_auth_lookup() returns trigger language plpgsql security definer set search_path=public as $$
declare v_email text;
begin
 select email into v_email from auth.users where id=new.id;
 if new.role='student' and new.student_id is not null and v_email is not null then
  insert into public.student_auth_lookup(student_id,user_id,login_email) values(new.student_id,new.id,v_email)
  on conflict(user_id) do update set student_id=excluded.student_id,login_email=excluded.login_email;
 end if;
 return new;
end; $$;
drop trigger if exists profiles_sync_student_login on public.profiles;
create trigger profiles_sync_student_login after insert or update of student_id,role on public.profiles for each row execute function public.sync_student_auth_lookup();
revoke all on function public.sync_student_auth_lookup() from public,anon,authenticated;
create or replace function public.admin_next_student_id() returns text language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 return 'CP'||to_char(current_date,'YYYY')||lpad(nextval('public.student_id_seq')::text,6,'0');
end; $$;
revoke all on function public.admin_next_student_id() from public;
grant execute on function public.admin_next_student_id() to authenticated;

create table if not exists public.student_profile_update_requests(
 id uuid primary key default gen_random_uuid(),student_id uuid not null references public.profiles(id) on delete cascade,
 requested_changes jsonb not null,status text not null default 'pending_teacher' check(status in ('pending_teacher','pending_admin','approved','rejected')),
 teacher_reviewer_id uuid references public.profiles(id),teacher_decision text check(teacher_decision in ('approved','rejected')),teacher_note text,teacher_reviewed_at timestamptz,
 admin_reviewer_id uuid references public.profiles(id),admin_decision text check(admin_decision in ('approved','rejected')),admin_note text,admin_reviewed_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index if not exists one_open_profile_change_per_student on public.student_profile_update_requests(student_id) where status in ('pending_teacher','pending_admin');
alter table public.student_profile_update_requests enable row level security;
create policy "student and authorized reviewers read profile change requests" on public.student_profile_update_requests for select to authenticated using (
 student_id=auth.uid()
 or exists(select 1 from public.profiles me where me.id=auth.uid() and me.role='admin' and me.college_id=(select p.college_id from public.profiles p where p.id=student_profile_update_requests.student_id))
 or exists(select 1 from public.profiles me join public.enrollments e on e.student_id=student_profile_update_requests.student_id join public.classes c on c.id=e.class_id where me.id=auth.uid() and me.role='teacher' and c.teacher_id=me.id)
);
create or replace function public.submit_student_profile_update(p_changes jsonb) returns uuid language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype; v_id uuid; v_fields jsonb;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'student' then raise exception 'Student access required'; end if;
 if jsonb_typeof(p_changes)<>'object' or p_changes='{}'::jsonb then raise exception 'Enter at least one profile change'; end if;
 if exists(select 1 from jsonb_object_keys(p_changes) as x(k) where k not in ('date_of_birth','father_name','mother_name','parents_mobile','address')) then raise exception 'Only date of birth, parents names, parents mobile and address can be changed by students'; end if;
 select jsonb_agg(k) into v_fields from jsonb_object_keys(p_changes) as x(k);
 insert into public.student_profile_update_requests(student_id,requested_changes) values(v_me.id,p_changes) returning id into v_id;
 insert into public.audit_log(actor_id,action,entity_id,details) values(v_me.id,'student_profile_change_submitted',v_id,jsonb_build_object('fields',v_fields));
 return v_id;
exception when unique_violation then raise exception 'You already have a profile update waiting for approval';
end; $$;
create or replace function public.teacher_review_student_update(p_request_id uuid,p_decision text,p_note text default '') returns void language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype; v_req public.student_profile_update_requests%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'teacher' then raise exception 'Teacher access required'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
 select * into v_req from public.student_profile_update_requests where id=p_request_id for update;
 if v_req.id is null or v_req.status<>'pending_teacher' then raise exception 'Request is not awaiting teacher review'; end if;
 if not exists(select 1 from public.enrollments e join public.classes c on c.id=e.class_id where e.student_id=v_req.student_id and c.teacher_id=v_me.id) then raise exception 'You are not assigned to this student'; end if;
 update public.student_profile_update_requests set teacher_reviewer_id=v_me.id,teacher_decision=p_decision,teacher_note=nullif(trim(coalesce(p_note,'')),''),teacher_reviewed_at=now(),status=case when p_decision='approved' then 'pending_admin' else 'rejected' end,updated_at=now() where id=p_request_id;
 insert into public.audit_log(actor_id,action,entity_id,details) values(v_me.id,'teacher_reviewed_profile_change',p_request_id,jsonb_build_object('decision',p_decision));
end; $$;
create or replace function public.admin_review_student_update(p_request_id uuid,p_decision text,p_note text default '') returns void language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype; v_req public.student_profile_update_requests%rowtype; v jsonb;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Invalid decision'; end if;
 select * into v_req from public.student_profile_update_requests where id=p_request_id for update;
 if v_req.id is null or v_req.status<>'pending_admin' or v_req.teacher_decision<>'approved' then raise exception 'Teacher approval is required before administrator review'; end if;
 if not exists(select 1 from public.profiles s where s.id=v_req.student_id and s.college_id=v_me.college_id) then raise exception 'Student is outside your college'; end if;
 if p_decision='approved' then
  v:=v_req.requested_changes;
  insert into public.student_private_details(student_id,date_of_birth,father_name,mother_name,parents_mobile,address)
  values(v_req.student_id,nullif(v->>'date_of_birth','')::date,nullif(v->>'father_name',''),nullif(v->>'mother_name',''),nullif(v->>'parents_mobile',''),nullif(v->>'address',''))
  on conflict(student_id) do update set
   date_of_birth=case when v?'date_of_birth' then nullif(v->>'date_of_birth','')::date else student_private_details.date_of_birth end,
   father_name=case when v?'father_name' then nullif(v->>'father_name','') else student_private_details.father_name end,
   mother_name=case when v?'mother_name' then nullif(v->>'mother_name','') else student_private_details.mother_name end,
   parents_mobile=case when v?'parents_mobile' then nullif(v->>'parents_mobile','') else student_private_details.parents_mobile end,
   address=case when v?'address' then nullif(v->>'address','') else student_private_details.address end,updated_at=now();
 end if;
 update public.student_profile_update_requests set admin_reviewer_id=v_me.id,admin_decision=p_decision,admin_note=nullif(trim(coalesce(p_note,'')),''),admin_reviewed_at=now(),status=p_decision,updated_at=now() where id=p_request_id;
 insert into public.audit_log(actor_id,action,entity_id,details) values(v_me.id,'admin_reviewed_profile_change',p_request_id,jsonb_build_object('decision',p_decision,'student_id',v_req.student_id));
end; $$;
revoke all on function public.submit_student_profile_update(jsonb) from public;
revoke all on function public.teacher_review_student_update(uuid,text,text) from public;
revoke all on function public.admin_review_student_update(uuid,text,text) from public;
grant execute on function public.submit_student_profile_update(jsonb) to authenticated;
grant execute on function public.teacher_review_student_update(uuid,text,text) to authenticated;
grant execute on function public.admin_review_student_update(uuid,text,text) to authenticated;

create table if not exists public.timetable_entries(
 id uuid primary key default gen_random_uuid(),college_id uuid not null references public.college_settings(id) on delete cascade,
 class_id uuid not null references public.classes(id) on delete cascade,teacher_id uuid not null references public.profiles(id),
 weekday smallint not null check(weekday between 0 and 6),start_time time not null,end_time time not null,subject text not null,room text,academic_year text not null,
 created_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),check(end_time>start_time)
);
create index if not exists timetable_class_day_idx on public.timetable_entries(class_id,weekday,start_time);
alter table public.timetable_entries enable row level security;
create policy "members read relevant timetable" on public.timetable_entries for select to authenticated using (
 exists(select 1 from public.profiles me where me.id=auth.uid() and me.college_id=timetable_entries.college_id and (me.role='admin' or teacher_id=me.id or exists(select 1 from public.enrollments e where e.class_id=timetable_entries.class_id and e.student_id=me.id)))
);
create table if not exists public.teacher_working_hours(
 id uuid primary key default gen_random_uuid(),college_id uuid not null references public.college_settings(id) on delete cascade,teacher_id uuid not null references public.profiles(id) on delete cascade,
 weekday smallint not null check(weekday between 0 and 6),start_time time not null,end_time time not null,is_available boolean not null default true,note text,
 created_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),check(end_time>start_time),unique(teacher_id,weekday,start_time,end_time)
);
alter table public.teacher_working_hours enable row level security;
create policy "teachers and admins read work hours" on public.teacher_working_hours for select to authenticated using (
 exists(select 1 from public.profiles me where me.id=auth.uid() and me.college_id=teacher_working_hours.college_id and (me.role='admin' or me.id=teacher_id))
);
create or replace function public.admin_save_timetable(p_entry_id uuid,p_class_id uuid,p_teacher_id uuid,p_weekday smallint,p_start time,p_end time,p_subject text,p_room text,p_academic_year text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype; v_id uuid; v_college uuid;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 if p_end<=p_start or p_weekday not between 0 and 6 then raise exception 'Invalid timetable time'; end if;
 select college_id into v_college from public.classes where id=p_class_id;
 if v_college is distinct from v_me.college_id then raise exception 'Class not found'; end if;
 if not exists(select 1 from public.profiles where id=p_teacher_id and college_id=v_me.college_id and role in ('teacher','admin')) then raise exception 'Teacher not found'; end if;
 if p_entry_id is null then
  insert into public.timetable_entries(college_id,class_id,teacher_id,weekday,start_time,end_time,subject,room,academic_year,created_by)
  values(v_me.college_id,p_class_id,p_teacher_id,p_weekday,p_start,p_end,trim(p_subject),nullif(trim(coalesce(p_room,'')),''),p_academic_year,v_me.id) returning id into v_id;
 else
  update public.timetable_entries set class_id=p_class_id,teacher_id=p_teacher_id,weekday=p_weekday,start_time=p_start,end_time=p_end,subject=trim(p_subject),room=nullif(trim(coalesce(p_room,'')),''),academic_year=p_academic_year where id=p_entry_id and college_id=v_me.college_id returning id into v_id;
  if v_id is null then raise exception 'Timetable entry not found'; end if;
 end if;
 insert into public.audit_log(actor_id,action,entity_id,details) values(v_me.id,'timetable_saved',v_id,jsonb_build_object('class_id',p_class_id,'weekday',p_weekday,'start',p_start,'end',p_end));
 return v_id;
end; $$;
create or replace function public.admin_save_teacher_hours(p_slot_id uuid,p_teacher_id uuid,p_weekday smallint,p_start time,p_end time,p_is_available boolean,p_note text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype; v_id uuid;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 if p_end<=p_start or p_weekday not between 0 and 6 then raise exception 'Invalid working hours'; end if;
 if not exists(select 1 from public.profiles where id=p_teacher_id and college_id=v_me.college_id and role in ('teacher','admin')) then raise exception 'Teacher not found'; end if;
 if p_slot_id is null then
  insert into public.teacher_working_hours(college_id,teacher_id,weekday,start_time,end_time,is_available,note,created_by)
  values(v_me.college_id,p_teacher_id,p_weekday,p_start,p_end,p_is_available,nullif(trim(coalesce(p_note,'')),''),v_me.id) returning id into v_id;
 else
  update public.teacher_working_hours set teacher_id=p_teacher_id,weekday=p_weekday,start_time=p_start,end_time=p_end,is_available=p_is_available,note=nullif(trim(coalesce(p_note,'')),'') where id=p_slot_id and college_id=v_me.college_id returning id into v_id;
  if v_id is null then raise exception 'Teacher time slot not found'; end if;
 end if;
 insert into public.audit_log(actor_id,action,entity_id,details) values(v_me.id,'teacher_working_hours_saved',v_id,jsonb_build_object('teacher_id',p_teacher_id,'weekday',p_weekday));
 return v_id;
end; $$;
revoke all on function public.admin_save_timetable(uuid,uuid,uuid,smallint,time,time,text,text,text) from public;
revoke all on function public.admin_save_teacher_hours(uuid,uuid,smallint,time,time,boolean,text) from public;
grant execute on function public.admin_save_timetable(uuid,uuid,uuid,smallint,time,time,text,text,text) to authenticated;
grant execute on function public.admin_save_teacher_hours(uuid,uuid,smallint,time,time,boolean,text) to authenticated;
