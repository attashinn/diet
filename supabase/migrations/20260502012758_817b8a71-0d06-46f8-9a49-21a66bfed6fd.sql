-- Tighten assessment_marks INSERT policy: teachers must use their own teacher_id; admins get a separate policy
DROP POLICY IF EXISTS "Teachers can manage marks" ON public.assessment_marks;

CREATE POLICY "Teachers can insert their own marks"
ON public.assessment_marks
FOR INSERT
TO authenticated
WITH CHECK (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = get_my_teacher_id()
);

CREATE POLICY "Admins can insert marks"
ON public.assessment_marks
FOR INSERT
TO authenticated
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));