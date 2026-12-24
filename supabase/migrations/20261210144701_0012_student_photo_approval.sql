-- Add student profile photo upload and approval support.
create policy "students upload their own profile photo" on storage.objects
for insert to authenticated with check (bucket_id='student-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "students update their own profile photo" on storage.objects
for update to authenticated using (bucket_id='student-photos' and (storage.foldername(name))[1]=auth.uid()::text)
with check (bucket_id='student-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create or replace function public.submit_student_profile_update(p_changes jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype; v_id uuid; v_fields jsonb;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'student' then raise exception 'Student access required'; end if;
 if jsonb_typeof(p_changes)<>'object' or p_changes='{}'::jsonb then raise exception 'Enter at least one profile change'; end if;
 if exists(select 1 from jsonb_object_keys(p_changes) as x(k) where k not in ('date_of_birth','father_name','mother_name','parents_mobile','address','photo_path')) then raise exception 'Students can request changes only to their own profile and family contact details'; end if;
 if p_changes ? 'photo_path' and split_part(p_changes->>'photo_path','/',1)<>v_me.id::text then raise exception 'Profile photo must be uploaded to your own private folder'; end if;
 select jsonb_agg(k) into v_fields from jsonb_object_keys(p_changes) as x(k);
 insert into public.student_profile_update_requests(student_id,requested_changes) values(v_me.id,p_changes) returning id into v_id;
 insert into public.audit_log(actor_id,action,entity_id,details) values(v_me.id,'student_profile_change_submitted',v_id,jsonb_build_object('fields',v_fields));
 return v_id;
exception when unique_violation then raise exception 'You already have a profile update waiting for approval';
end; $$;
create or replace function public.admin_review_student_update(p_request_id uuid,p_decision text,p_note text default '')
returns void language plpgsql security definer set search_path=public as $$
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
  insert into public.student_private_details(student_id,date_of_birth,father_name,mother_name,parents_mobile,address,photo_path)
  values(v_req.student_id,nullif(v->>'date_of_birth','')::date,nullif(v->>'father_name',''),nullif(v->>'mother_name',''),nullif(v->>'parents_mobile',''),nullif(v->>'address',''),nullif(v->>'photo_path',''))
  on conflict(student_id) do update set
   date_of_birth=case when v?'date_of_birth' then nullif(v->>'date_of_birth','')::date else student_private_details.date_of_birth end,
   father_name=case when v?'father_name' then nullif(v->>'father_name','') else student_private_details.father_name end,
   mother_name=case when v?'mother_name' then nullif(v->>'mother_name','') else student_private_details.mother_name end,
   parents_mobile=case when v?'parents_mobile' then nullif(v->>'parents_mobile','') else student_private_details.parents_mobile end,
   address=case when v?'address' then nullif(v->>'address','') else student_private_details.address end,
   photo_path=case when v?'photo_path' then nullif(v->>'photo_path','') else student_private_details.photo_path end,updated_at=now();
 end if;
 update public.student_profile_update_requests set admin_reviewer_id=v_me.id,admin_decision=p_decision,admin_note=nullif(trim(coalesce(p_note,'')),''),admin_reviewed_at=now(),status=p_decision,updated_at=now() where id=p_request_id;
 insert into public.audit_log(actor_id,action,entity_id,details) values(v_me.id,'admin_reviewed_profile_change',p_request_id,jsonb_build_object('decision',p_decision,'student_id',v_req.student_id));
end; $$;
revoke all on function public.submit_student_profile_update(jsonb) from public;
revoke all on function public.admin_review_student_update(uuid,text,text) from public;
grant execute on function public.submit_student_profile_update(jsonb) to authenticated;
grant execute on function public.admin_review_student_update(uuid,text,text) to authenticated;
