-- CampusPulse: permanent college identity, logo storage, holidays and printable monthly register.
create table public.college_holidays (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.college_settings(id) on delete cascade,
  holiday_date date not null,
  class_id uuid references public.classes(id) on delete cascade,
  reason text not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create unique index college_holidays_global_date_uidx
  on public.college_holidays(college_id, holiday_date) where class_id is null;
create unique index college_holidays_class_date_uidx
  on public.college_holidays(college_id, class_id, holiday_date) where class_id is not null;
create index college_holidays_date_idx on public.college_holidays(college_id, holiday_date);
alter table public.college_holidays enable row level security;
create policy "college members read holidays" on public.college_holidays
  for select using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.college_id=college_holidays.college_id));

create or replace function public.admin_update_college_settings(
  p_college_name text, p_academic_year text, p_logo_url text
) returns void language plpgsql security definer set search_path=public as $function$
declare v_me public.profiles%rowtype;
begin
  select * into v_me from public.profiles where id=auth.uid();
  if v_me.id is null or v_me.role <> 'admin' then raise exception 'Administrator access required'; end if;
  if length(trim(coalesce(p_college_name,''))) < 2 then raise exception 'Enter a valid college name'; end if;
  if length(trim(coalesce(p_academic_year,''))) < 4 then raise exception 'Enter a valid academic year'; end if;
  update public.college_settings
    set college_name=trim(p_college_name),
        academic_year=trim(p_academic_year),
        logo_url=nullif(trim(coalesce(p_logo_url,'')),'')
    where id=v_me.college_id;
  insert into public.audit_log(actor_id,action,entity_id,details)
    values(v_me.id,'college_identity_updated',v_me.college_id,
      jsonb_build_object('college_name',trim(p_college_name),'academic_year',trim(p_academic_year)));
end;
$function$;
revoke all on function public.admin_update_college_settings(text,text,text) from public;
grant execute on function public.admin_update_college_settings(text,text,text) to authenticated;

create or replace function public.create_college_holiday(
  p_holiday_date date, p_class_id uuid, p_reason text
) returns uuid language plpgsql security definer set search_path=public as $function$
declare v_me public.profiles%rowtype; v_holiday uuid;
begin
  select * into v_me from public.profiles where id=auth.uid();
  if v_me.id is null or v_me.role not in ('admin','teacher') then raise exception 'Teacher or administrator access required'; end if;
  if length(trim(coalesce(p_reason,''))) < 2 then raise exception 'Enter a holiday reason'; end if;
  if v_me.role='teacher' and p_class_id is null then raise exception 'Teachers can assign holidays only to their assigned classes'; end if;
  if p_class_id is not null and not exists(
    select 1 from public.classes c where c.id=p_class_id and c.college_id=v_me.college_id
      and (v_me.role='admin' or c.teacher_id=v_me.id)
  ) then raise exception 'You can only assign holidays to an authorized class'; end if;
  insert into public.college_holidays(college_id,holiday_date,class_id,reason,created_by)
    values(v_me.college_id,p_holiday_date,p_class_id,trim(p_reason),v_me.id)
    returning id into v_holiday;
  insert into public.audit_log(actor_id,action,entity_id,details)
    values(v_me.id,'holiday_assigned',v_holiday,
      jsonb_build_object('date',p_holiday_date,'class_id',p_class_id,'reason',trim(p_reason)));
  return v_holiday;
exception when unique_violation then
  raise exception 'A holiday is already assigned for this date and scope';
end;
$function$;
revoke all on function public.create_college_holiday(date,uuid,text) from public;
grant execute on function public.create_college_holiday(date,uuid,text) to authenticated;

create or replace function public.monthly_attendance_register(p_month date, p_class_id uuid default null)
returns table(
  attendance_date date, class_id uuid, class_name text, section text,
  student_id uuid, student_name text, roll_number text, status text, holiday_reason text
) language plpgsql stable security definer set search_path=public as $function$
declare v_me public.profiles%rowtype; v_start date; v_end date;
begin
  select * into v_me from public.profiles where id=auth.uid();
  if v_me.id is null or v_me.role not in ('admin','teacher') then raise exception 'Teacher or administrator access required'; end if;
  v_start:=date_trunc('month',p_month)::date;
  v_end:=least((date_trunc('month',p_month)+interval '1 month - 1 day')::date,(now() at time zone 'Asia/Kolkata')::date);
  return query
  select d.day::date,c.id,c.name,c.section,p.id,p.full_name,p.roll_number,
    case
      when h.id is not null then 'holiday'
      when coalesce(a.session_count,0)=0 then 'no-class'
      when coalesce(a.has_present,false) and coalesce(a.has_absent,false) then 'partial'
      when coalesce(a.has_late,false) then 'late'
      when coalesce(a.has_present,false) then 'present'
      when coalesce(a.has_excused,false) then 'excused'
      else 'absent'
    end,
    h.reason
  from public.classes c
  join public.enrollments e on e.class_id=c.id
  join public.profiles p on p.id=e.student_id
  cross join generate_series(v_start::timestamp,v_end::timestamp,interval '1 day') as d(day)
  left join lateral (
    select count(distinct s.id)::integer as session_count,
      bool_or(ar.status='present') as has_present,
      bool_or(ar.status='absent') as has_absent,
      bool_or(ar.status='late') as has_late,
      bool_or(ar.status='excused') as has_excused
    from public.attendance_sessions s
    join public.attendance_records ar on ar.session_id=s.id and ar.student_id=p.id
    where s.class_id=c.id
      and s.started_at >= (d.day::date::timestamp at time zone 'Asia/Kolkata')
      and s.started_at < ((d.day::date + 1)::timestamp at time zone 'Asia/Kolkata')
  ) a on true
  left join lateral (
    select ch.id,ch.reason from public.college_holidays ch
    where ch.college_id=c.college_id and ch.holiday_date=d.day::date
      and (ch.class_id is null or ch.class_id=c.id)
    order by (ch.class_id is not null) desc limit 1
  ) h on true
  where c.college_id=v_me.college_id
    and (v_me.role='admin' or c.teacher_id=v_me.id)
    and (p_class_id is null or c.id=p_class_id)
  order by c.name,p.full_name,d.day;
end;
$function$;
revoke all on function public.monthly_attendance_register(date,uuid) from public;
grant execute on function public.monthly_attendance_register(date,uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('college-assets','college-assets',true,2097152,array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict(id) do update set public=true,file_size_limit=2097152,allowed_mime_types=excluded.allowed_mime_types;
create policy "college logo public read" on storage.objects
  for select using (bucket_id='college-assets');
create policy "admins upload college logo" on storage.objects
  for insert to authenticated with check (
    bucket_id='college-assets' and exists(
      select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'
        and (storage.foldername(name))[1]=p.college_id::text
    )
  );
create policy "admins update college logo" on storage.objects
  for update to authenticated using (
    bucket_id='college-assets' and exists(
      select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'
        and (storage.foldername(name))[1]=p.college_id::text
    )
  ) with check (
    bucket_id='college-assets' and exists(
      select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'
        and (storage.foldername(name))[1]=p.college_id::text
    )
  );

-- The single-college name and logo are public portal branding, not private member data.
create policy "public read college identity" on public.college_settings
  for select to anon, authenticated using (true);
