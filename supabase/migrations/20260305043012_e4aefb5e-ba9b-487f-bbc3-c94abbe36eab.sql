
-- Create a security definer function to get current user's profile id
CREATE OR REPLACE FUNCTION public.get_my_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.profiles WHERE user_id = auth.uid() LIMIT 1
$$;

-- Create a security definer function to get current user's teacher id
CREATE OR REPLACE FUNCTION public.get_my_teacher_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id FROM public.teachers t
  JOIN public.profiles p ON p.id = t.profile_id
  WHERE p.user_id = auth.uid()
  LIMIT 1
$$;

-- Drop the problematic policy
DROP POLICY IF EXISTS "Teachers can view assigned student profiles" ON public.profiles;

-- Recreate without recursion
CREATE POLICY "Teachers can view assigned student profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
  OR (
    has_role(auth.uid(), 'teacher'::app_role)
    AND id IN (
      SELECT s.profile_id
      FROM students s
      WHERE s.id IN (
        SELECT am.student_id FROM assessment_marks am
        WHERE am.teacher_id = public.get_my_teacher_id()
      )
      OR s.id IN (
        SELECT att.student_id FROM attendance att
        WHERE att.recorded_by = public.get_my_teacher_id()
      )
      OR EXISTS (
        SELECT 1 FROM teacher_subject_assignments tsa
        WHERE tsa.is_active = true
          AND tsa.teacher_id = public.get_my_teacher_id()
          AND tsa.technology_code = s.technology
          AND tsa.semester = s.semester
      )
    )
  )
);
