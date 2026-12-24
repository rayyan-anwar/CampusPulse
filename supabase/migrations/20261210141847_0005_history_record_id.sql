drop function public.attendance_history(date,date);
create function public.attendance_history(p_from date default null,p_to date default null)
returns table(
 record_id uuid,session_id uuid,session_date timestamptz,class_id uuid,class_name text,section text,
 student_id uuid,student_name text,roll_number text,status public.attendance_status,checked_in_at timestamptz
) language plpgsql stable security definer set search_path=public as $function$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null then raise exception 'Sign in required'; end if;
 return query
 select ar.id,s.id,s.started_at,c.id,c.name,c.section,p.id,p.full_name,p.roll_number,
        ar.status,ar.checked_in_at
 from public.attendance_records ar
 join public.attendance_sessions s on s.id=ar.session_id
 join public.classes c on c.id=s.class_id
 join public.profiles p on p.id=ar.student_id
 where c.college_id=v_me.college_id
   and (p_from is null or s.started_at>=p_from::timestamptz)
   and (p_to is null or s.started_at<(p_to+1)::timestamptz)
   and (
     (v_me.role='student' and ar.student_id=v_me.id)
     or (v_me.role='teacher' and c.teacher_id=v_me.id)
     or v_me.role='admin'
   )
 order by s.started_at desc,p.full_name;
end; $function$;
revoke all on function public.attendance_history(date,date) from public;
grant execute on function public.attendance_history(date,date) to authenticated;
