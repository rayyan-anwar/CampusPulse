-- Remove legacy authenticated RPCs that are not part of the application flow.
-- Student IDs are assigned only by the profiles trigger, never by a callable RPC.
revoke all on function public.admin_next_student_id() from public, anon, authenticated;
-- The newer teacher queue returns only a student's name and changed field names.
-- Keep the legacy RPC definition for rollback but prevent use through PostgREST.
revoke all on function public.teacher_pending_profile_changes() from public, anon, authenticated;
