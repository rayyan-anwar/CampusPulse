create or replace function public.admin_correct_attendance(p_record_id uuid,p_status public.attendance_status)
returns void language plpgsql security definer set search_path=public as $function$
declare v_me public.profiles%rowtype; v_old public.attendance_status; v_session uuid; v_class uuid;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role not in ('admin','teacher') then raise exception 'Teacher or administrator access required'; end if;
 select ar.status,ar.session_id,s.class_id into v_old,v_session,v_class
 from public.attendance_records ar
 join public.attendance_sessions s on s.id=ar.session_id
 join public.classes c on c.id=s.class_id
 where ar.id=p_record_id and c.college_id=v_me.college_id
   and (v_me.role='admin' or c.teacher_id=v_me.id)
 for update of ar;
 if not found then raise exception 'Attendance record not found or not assigned to you'; end if;
 update public.attendance_records
 set status=p_status,
     checked_in_at=case when p_status='present' then coalesce(checked_in_at,clock_timestamp()) else null end
 where id=p_record_id;
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_me.id,'attendance_corrected',v_session,jsonb_build_object('record_id',p_record_id,'class_id',v_class,'old_status',v_old,'new_status',p_status));
end; $function$;
revoke all on function public.admin_correct_attendance(uuid,public.attendance_status) from public;
grant execute on function public.admin_correct_attendance(uuid,public.attendance_status) to authenticated;

create or replace function public.close_expired_sessions()
returns integer language plpgsql security definer set search_path=public as $function$
declare v_count integer;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 update public.attendance_sessions set closed_at=deadline_at
 where closed_at is null and deadline_at<=clock_timestamp();
 get diagnostics v_count=row_count;
 return v_count;
end; $function$;
revoke all on function public.close_expired_sessions() from public;
grant execute on function public.close_expired_sessions() to authenticated;
