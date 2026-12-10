-- Keep monthly attendance summaries aligned to the college's India local calendar.
create or replace function public.monthly_attendance_report(p_month date,p_class_id uuid default null)
returns table(
 class_id uuid,class_name text,section text,student_id uuid,student_name text,roll_number text,
 total_sessions bigint,present_count bigint,attendance_percent numeric
) language plpgsql stable security definer set search_path=public as $function$
declare
 v_me public.profiles%rowtype;
 v_start timestamptz;
 v_end timestamptz;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role not in ('admin','teacher') then
   raise exception 'Teacher or administrator access required';
 end if;
 v_start:=date_trunc('month',p_month::timestamp)::timestamp at time zone 'Asia/Kolkata';
 v_end:=(date_trunc('month',p_month::timestamp)+interval '1 month')::timestamp at time zone 'Asia/Kolkata';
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
   and s.started_at>=v_start and s.started_at<v_end
 left join public.attendance_records ar on ar.session_id=s.id and ar.student_id=p.id
 where c.college_id=v_me.college_id
   and (v_me.role='admin' or c.teacher_id=v_me.id)
   and (p_class_id is null or c.id=p_class_id)
 group by c.id,c.name,c.section,p.id,p.full_name,p.roll_number
 order by c.name,p.full_name;
end;
$function$;
revoke all on function public.monthly_attendance_report(date,uuid) from public;
grant execute on function public.monthly_attendance_report(date,uuid) to authenticated;
