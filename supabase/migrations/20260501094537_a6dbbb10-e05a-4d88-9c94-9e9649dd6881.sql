-- 1) Tighten activity_logs INSERT policy to prevent forged audit entries
DROP POLICY IF EXISTS "System can insert activity logs" ON public.activity_logs;

CREATE POLICY "Users can only log own actions"
ON public.activity_logs
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

-- 2) Add UPDATE/DELETE policies for assessment_marks so teachers can correct their own entries
CREATE POLICY "Teachers can update their marks"
ON public.assessment_marks
FOR UPDATE
TO authenticated
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = public.get_my_teacher_id()
)
WITH CHECK (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = public.get_my_teacher_id()
);

CREATE POLICY "Teachers can delete their marks"
ON public.assessment_marks
FOR DELETE
TO authenticated
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = public.get_my_teacher_id()
);

CREATE POLICY "Admins can update marks"
ON public.assessment_marks
FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete marks"
ON public.assessment_marks
FOR DELETE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- 3) Restrict SECURITY DEFINER helper function execution to authenticated users only
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_profile_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_teacher_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_student_owner(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.promote_user_role(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_profile_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_teacher_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_user_role(uuid, text) TO authenticated;