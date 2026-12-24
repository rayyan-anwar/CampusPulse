-- Admin-provisioned accounts are assigned to the administrator's college using trusted app metadata.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public,extensions as $function$
declare
  v_college uuid;
  v_role public.app_role := 'student';
  v_invite public.registration_invites%rowtype;
  v_code text;
  v_managed_college text;
  v_managed_role text;
begin
  v_managed_college := new.raw_app_meta_data->>'campuspulse_college_id';
  v_managed_role := new.raw_app_meta_data->>'campuspulse_role';

  if v_managed_college is not null or v_managed_role is not null then
    if v_managed_college is null or coalesce(v_managed_role,'') not in ('student','teacher') then
      raise exception 'Invalid administrator-provisioned account metadata';
    end if;
    select id into v_college from public.college_settings where id = v_managed_college::uuid;
    if v_college is null then raise exception 'College not found'; end if;
    v_role := v_managed_role::public.app_role;
  else
    select id into v_college from public.college_settings order by created_at limit 1;
    if v_college is null then raise exception 'College is not configured. Ask the administrator to initialize CampusPulse.'; end if;
    if exists(select 1 from public.profiles) then
      v_code := upper(trim(coalesce(new.raw_user_meta_data->>'invite_code','')));
      if v_code = '' then raise exception 'A valid college registration invitation is required'; end if;
      select * into v_invite from public.registration_invites
      where college_id = v_college and code_hash = crypt(v_code,code_hash) for update;
      if v_invite.id is null then raise exception 'Invalid or already used registration invitation'; end if;
      v_role := v_invite.role;
      delete from public.registration_invites where id = v_invite.id;
    end if;
  end if;

  insert into public.profiles(id,college_id,full_name,role)
  values(new.id,v_college,coalesce(new.raw_user_meta_data->>'full_name',''),v_role);
  return new;
end; $function$;
