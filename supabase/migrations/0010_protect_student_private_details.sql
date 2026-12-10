-- Keep sensitive family/contact data outside the teacher-visible profiles table.
create table if not exists public.student_private_details (
  student_id uuid primary key references public.profiles(id) on delete cascade,
  photo_path text,
  date_of_birth date,
  father_name text,
  mother_name text,
  parents_mobile text,
  address text,
  admission_date date,
  updated_at timestamptz not null default now()
);
insert into public.student_private_details(student_id,photo_path,date_of_birth,father_name,mother_name,parents_mobile,address,admission_date)
select id,photo_path,date_of_birth,father_name,mother_name,parents_mobile,address,admission_date
from public.profiles
where photo_path is not null or date_of_birth is not null or father_name is not null or mother_name is not null
   or parents_mobile is not null or address is not null or admission_date is not null
on conflict(student_id) do update set
 photo_path=excluded.photo_path,date_of_birth=excluded.date_of_birth,
 father_name=excluded.father_name,mother_name=excluded.mother_name,
 parents_mobile=excluded.parents_mobile,address=excluded.address,admission_date=excluded.admission_date;
alter table public.student_private_details enable row level security;
create policy "student and admin read private details" on public.student_private_details
for select to authenticated using (
 student_id=auth.uid() or exists(
  select 1 from public.profiles me join public.profiles target on target.id=student_private_details.student_id
  where me.id=auth.uid() and me.role='admin' and me.college_id=target.college_id
 )
);
drop policy if exists "members view authorized student photos" on storage.objects;
create policy "student and admin view student photos" on storage.objects
for select to authenticated using (
 bucket_id='student-photos' and exists(
   select 1 from public.student_private_details d
   join public.profiles target on target.id=d.student_id
   where d.photo_path=name and (
     target.id=auth.uid() or exists(
       select 1 from public.profiles me where me.id=auth.uid()
         and me.role='admin' and me.college_id=target.college_id
     )
   )
 )
);
create or replace function public.admin_update_student_details(
 p_student_id uuid,p_full_name text,p_roll_number text,p_date_of_birth date,
 p_father_name text,p_mother_name text,p_parents_mobile text,p_address text,
 p_admission_date date,p_photo_path text
) returns void language plpgsql security definer set search_path=public as $$
declare v_me public.profiles%rowtype;
begin
 select * into v_me from public.profiles where id=auth.uid();
 if v_me.id is null or v_me.role<>'admin' then raise exception 'Administrator access required'; end if;
 update public.profiles set full_name=trim(p_full_name),roll_number=nullif(trim(coalesce(p_roll_number,'')),'')
 where id=p_student_id and college_id=v_me.college_id and role='student';
 if not found then raise exception 'Student not found'; end if;
 insert into public.student_private_details(student_id,date_of_birth,father_name,mother_name,parents_mobile,address,admission_date,photo_path)
 values(p_student_id,p_date_of_birth,nullif(trim(coalesce(p_father_name,'')),''),nullif(trim(coalesce(p_mother_name,'')),''),
 nullif(trim(coalesce(p_parents_mobile,'')),''),nullif(trim(coalesce(p_address,'')),''),p_admission_date,nullif(trim(coalesce(p_photo_path,'')),''))
 on conflict(student_id) do update set
 date_of_birth=excluded.date_of_birth,father_name=excluded.father_name,mother_name=excluded.mother_name,
 parents_mobile=excluded.parents_mobile,address=excluded.address,admission_date=excluded.admission_date,
 photo_path=coalesce(excluded.photo_path,student_private_details.photo_path),updated_at=now();
 insert into public.audit_log(actor_id,action,entity_id,details)
 values(v_me.id,'student_details_updated',p_student_id,jsonb_build_object('roll_number',p_roll_number));
end; $$;
alter table public.profiles drop column if exists photo_path;
alter table public.profiles drop column if exists date_of_birth;
alter table public.profiles drop column if exists father_name;
alter table public.profiles drop column if exists mother_name;
alter table public.profiles drop column if exists parents_mobile;
alter table public.profiles drop column if exists address;
alter table public.profiles drop column if exists admission_date;
