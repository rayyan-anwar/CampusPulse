-- CampusPulse feature and access-control upgrade.
create table public.registration_invites (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.college_settings(id) on delete cascade,
  role public.app_role not null check (role in ('student','teacher')),
  code_hash text not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.registration_invites enable row level security;
create policy "admins manage registration invites" on public.registration_invites
  for select using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin' and p.college_id=registration_invites.college_id));

create or replace function public.admin_generate_invite(p_role public.app_role)
returns text language plpgsql security definer set search_path=public,extensions as $function$
declare v_admin public.profiles%rowtype; v_code text;
begin
 select * into v_admin from public.profiles where id=auth.uid();
 if v_admin.id is null or v_admin.role<>'admin' then raise exception 'Administrator access required'; end if;
 if p_role not in ('student','teacher') then raise exception 'Only student or teacher invitations can be created'; end if;
 v_code:=upper(substr(encode(gen_random_bytes(8),'hex'),1,12));
 insert into public.registration_invites(college_id,role,code_hash,created_by)
 values(v_admin.college_id,p_role,crypt(v_code,gen_salt('bf')),v_admin.id);
 insert into public.audit_log(actor_id,action,details)
 values(v_admin.id,'registration_invite_created',jsonb_build_object('role',p_role));
 return v_code;
end; $function$;
revoke all on function public.admin_generate_invite(public.app_role) from public;
grant execute on function public.admin_generate_invite(public.app_role) to authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public,extensions as $function$
declare v_college uuid; v_role public.app_role:='student'; v_invite public.registration_invites%rowtype; v_code text;
begin
 select id into v_college from public.college_settings order by created_at limit 1;
 if v_college is null then raise exception 'College is not configured. Ask the administrator to initialize CampusPulse.'; end if;
 if exists(select 1 from public.profiles) then
   v_code:=upper(trim(coalesce(new.raw_user_meta_data->>'invite_code','')));
   if v_code='' then raise exception 'A valid college registration invitation is required'; end if;
   select * into v_invite from public.registration_invites
   where college_id=v_college and code_hash=crypt(v_code,code_hash)
   for update;
   if v_invite.id is null then raise exception 'Invalid or already used registration invitation'; end if;
   v_role:=v_invite.role;
   delete from public.registration_invites where id=v_invite.id;
 end if;
 insert into public.profiles(id,college_id,full_name,role)
 values(new.id,v_college,coalesce(new.raw_user_meta_data->>'full_name',''),v_role);
 return new;
end; $function$;

create or replace function public.admin_update_member(
 p_user_id uuid,p_full_name text,p_roll_number text,p_role public.app_role
) returns void language plpgsql security definer set search_path=public as $function$
declare v_admin public.profiles%rowtype;
begin
 select * into v_admin from public.profiles where id=auth.uid();
 if v_admin.id is null or v_admin.role<>'admin' then raise exception 'Administrator access required'; end if;
 if p_role not in ('student','teacher') then raise exception 'Role must be student or teacher'; end if;
 update public.profiles
 set full_name=trim(p_full_name),roll_number=nullif(trim(p_roll_number),'') ,role=p_role
 where id=p_user_id and college_id=v_admin.college_id and id<>v_admin.id;
 if not found then raise exception 'Member not found or cannot be changed'; end if;
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_admin.id,'member_updated',p_user_id,jsonb_build_object('role',p_role,'roll_number',p_roll_number));
end; $function$;
revoke all on function public.admin_update_member(uuid,text,text,public.app_role) from public;
grant execute on function public.admin_update_member(uuid,text,text,public.app_role) to authenticated;

create or replace function public.monthly_attendance_report(p_month date,p_class_id uuid default null)
returns table(
 class_id uuid,class_name text,section text,student_id uuid,student_name text,roll_number text,
 total_sessions bigint,present_count bigint,attendance_percent numeric
) language plpgsql stable security definer set search_path=public as $function$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role not in ('admin','teacher') then raise exception 'Teacher or administrator access required'; end if;
 return query
 select c.id,c.name,c.section,p.id,p.full_name,p.roll_number,
 count(distinct s.id)::bigint,
 count(distinct s.id) filter(where ar.status='present')::bigint,
 case when count(distinct s.id)=0 then 0::numeric
 else round(100.0*count(distinct s.id) filter(where ar.status='present')/count(distinct s.id),1) end
 from public.classes c
 join public.enrollments e on e.class_id=c.id
 join public.profiles p on p.id=e.student_id
 left join public.attendance_sessions s on s.class_id=c.id
   and s.started_at>=date_trunc('month',p_month::timestamp)
   and s.started_at<date_trunc('month',p_month::timestamp)+interval '1 month'
 left join public.attendance_records ar on ar.session_id=s.id and ar.student_id=p.id
 where c.college_id=v_me.college_id
   and (v_me.role='admin' or c.teacher_id=v_me.id)
   and (p_class_id is null or c.id=p_class_id)
 group by c.id,c.name,c.section,p.id,p.full_name,p.roll_number
 order by c.name,p.full_name;
end; $function$;
revoke all on function public.monthly_attendance_report(date,uuid) from public;
grant execute on function public.monthly_attendance_report(date,uuid) to authenticated;
