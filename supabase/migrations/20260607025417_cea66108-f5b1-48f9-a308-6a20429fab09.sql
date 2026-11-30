
-- 1) Restrict sensitive teacher columns from authenticated reads (column-level GRANT).
--    Sensitive data is still accessible to admins via the public.get_teacher_sensitive_info() SECURITY DEFINER function.
REVOKE SELECT ON public.teachers FROM authenticated;
GRANT SELECT (
  id, profile_id, employee_id, department, designation, joining_date,
  subjects, created_at, updated_at, system_role, linkedin_id, google_sites,
  is_deleted, deleted_at
) ON public.teachers TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.teachers TO authenticated;
GRANT ALL ON public.teachers TO service_role;

-- 2) Allow authenticated users to insert their own activity log rows so audit logging from the client
--    is not silently blocked by RLS. Edge functions using service_role are unaffected.
CREATE POLICY "Users can insert their own activity logs"
ON public.activity_logs
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

-- 3) Revoke EXECUTE from anon on SECURITY DEFINER functions that should require authentication.
REVOKE EXECUTE ON FUNCTION public.generate_admission_fees(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.generate_semester_fees(uuid, integer) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_teacher_sensitive_info(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.recompute_student_late_fines(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.resolve_student_tech_code(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.student_due_summary(uuid) FROM anon, PUBLIC;

GRANT EXECUTE ON FUNCTION public.generate_admission_fees(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_semester_fees(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_teacher_sensitive_info(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recompute_student_late_fines(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_student_tech_code(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.student_due_summary(uuid) TO authenticated, service_role;
