-- Outbox for the read-only R-Alpha Education attendance reporting mirror.
-- CampusPulse remains the sole source of truth for attendance sessions and corrections.
create table if not exists public.r_alpha_attendance_outbox (
  id bigint generated always as identity primary key,
  event_id uuid not null default gen_random_uuid() unique,
  attendance_record_id uuid not null,
  payload jsonb not null,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index if not exists r_alpha_attendance_outbox_pending_idx
  on public.r_alpha_attendance_outbox(created_at)
  where delivered_at is null;
alter table public.r_alpha_attendance_outbox enable row level security;
revoke all on public.r_alpha_attendance_outbox from public, anon, authenticated;

create or replace function public.enqueue_r_alpha_attendance_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_session public.attendance_sessions%rowtype;
  v_class public.classes%rowtype;
  v_student public.profiles%rowtype;
  v_teacher public.profiles%rowtype;
begin
  select * into v_session from public.attendance_sessions where id = new.session_id;
  if not found then return new; end if;
  select * into v_class from public.classes where id = v_session.class_id;
  if not found then return new; end if;
  select * into v_student from public.profiles where id = new.student_id;
  select * into v_teacher from public.profiles where id = v_session.teacher_id;

  insert into public.r_alpha_attendance_outbox(attendance_record_id,payload)
  values (
    new.id,
    jsonb_build_object(
      'record_id', new.id,
      'college_id', v_class.college_id,
      'student_id', new.student_id,
      'student_name', v_student.full_name,
      'student_roll_number', v_student.roll_number,
      'teacher_id', v_session.teacher_id,
      'teacher_name', v_teacher.full_name,
      'class_name', v_class.name,
      'section', v_class.section,
      'subject', v_class.subject,
      'status', new.status,
      'session_started_at', v_session.started_at,
      'checked_in_at', new.checked_in_at,
      'source_updated_at', clock_timestamp()
    )
  );
  return new;
end;
$function$;
revoke all on function public.enqueue_r_alpha_attendance_sync() from public, anon, authenticated;

drop trigger if exists attendance_records_enqueue_r_alpha_sync on public.attendance_records;
create trigger attendance_records_enqueue_r_alpha_sync
after insert or update of status, checked_in_at on public.attendance_records
for each row execute function public.enqueue_r_alpha_attendance_sync();

comment on table public.r_alpha_attendance_outbox is
'Private delivery queue for R-Alpha Education attendance analytics. Never expose this table to client roles.';
