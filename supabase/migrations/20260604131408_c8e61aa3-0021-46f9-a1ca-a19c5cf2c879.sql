
-- 1) Restrict teacher_attendance policies to authenticated role only
DROP POLICY IF EXISTS "Teachers can manage own attendance" ON public.teacher_attendance;
CREATE POLICY "Teachers can manage own attendance"
ON public.teacher_attendance
AS PERMISSIVE
FOR ALL
TO authenticated
USING (teacher_id = get_my_teacher_id())
WITH CHECK (teacher_id = get_my_teacher_id());

DROP POLICY IF EXISTS "Teachers can view own attendance" ON public.teacher_attendance;
CREATE POLICY "Teachers can view own attendance"
ON public.teacher_attendance
AS PERMISSIVE
FOR SELECT
TO authenticated
USING ((teacher_id = get_my_teacher_id()) OR has_role(auth.uid(), 'admin'::app_role));

-- 2) Revoke column-level SELECT on sensitive teacher columns from anon/authenticated.
--    Admins and self will read these via a SECURITY DEFINER function below.
REVOKE SELECT (nid_number, emergency_contact, blood_group) ON public.teachers FROM authenticated;
REVOKE SELECT (nid_number, emergency_contact, blood_group) ON public.teachers FROM anon;

-- 3) Secure accessor for sensitive teacher fields (admins or the teacher themselves)
CREATE OR REPLACE FUNCTION public.get_teacher_sensitive_info(_teacher_id uuid)
RETURNS TABLE (
  nid_number text,
  emergency_contact text,
  blood_group text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.teachers t
      WHERE t.id = _teacher_id
        AND t.profile_id = public.get_my_profile_id()
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT t.nid_number, t.emergency_contact, t.blood_group
  FROM public.teachers t
  WHERE t.id = _teacher_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_teacher_sensitive_info(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_teacher_sensitive_info(uuid) TO authenticated;
