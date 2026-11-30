
-- =============================================
-- FIX 1: profiles - Restrict teacher access to only assigned students' profiles
-- =============================================

-- Drop the overly broad teacher SELECT policy
DROP POLICY IF EXISTS "Teachers can view all profiles" ON public.profiles;

-- Teachers can only view profiles of students they are assigned to teach
CREATE POLICY "Teachers can view assigned student profiles"
ON public.profiles
FOR SELECT
USING (
  -- Teachers can view their own profile
  auth.uid() = user_id
  OR
  -- Teachers can view profiles of students in classes they teach
  (
    has_role(auth.uid(), 'teacher'::app_role)
    AND id IN (
      SELECT s.profile_id FROM students s
      WHERE s.id IN (
        SELECT am.student_id FROM assessment_marks am
        WHERE am.teacher_id IN (
          SELECT t.id FROM teachers t
          WHERE t.profile_id IN (
            SELECT p.id FROM profiles p WHERE p.user_id = auth.uid()
          )
        )
      )
      OR s.id IN (
        SELECT att.student_id FROM attendance att
        WHERE att.recorded_by IN (
          SELECT t.id FROM teachers t
          WHERE t.profile_id IN (
            SELECT p2.id FROM profiles p2 WHERE p2.user_id = auth.uid()
          )
        )
      )
      OR s.technology IN (
        SELECT tsa.technology_code FROM teacher_subject_assignments tsa
        WHERE tsa.is_active = true
        AND tsa.teacher_id IN (
          SELECT t.id FROM teachers t
          WHERE t.profile_id IN (
            SELECT p3.id FROM profiles p3 WHERE p3.user_id = auth.uid()
          )
        )
        AND s.semester = tsa.semester
      )
    )
  )
);

-- =============================================
-- FIX 2: students - Replace teacher ALL with scoped SELECT only
-- =============================================

-- Drop overly broad teacher ALL and SELECT policies
DROP POLICY IF EXISTS "Teachers can manage students" ON public.students;
DROP POLICY IF EXISTS "Teachers can view all students" ON public.students;

-- Teachers can only VIEW students in their assigned technology/semester
CREATE POLICY "Teachers can view assigned students"
ON public.students
FOR SELECT
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND EXISTS (
    SELECT 1 FROM teacher_subject_assignments tsa
    JOIN teachers t ON t.id = tsa.teacher_id
    WHERE t.profile_id IN (
      SELECT p.id FROM profiles p WHERE p.user_id = auth.uid()
    )
    AND tsa.is_active = true
    AND tsa.technology_code = students.technology
    AND tsa.semester = students.semester
  )
);

-- Teachers can INSERT students (needed for student registration by teachers)
CREATE POLICY "Teachers can insert students"
ON public.students
FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'teacher'::app_role)
);

-- Teachers can UPDATE students they are assigned to
CREATE POLICY "Teachers can update assigned students"
ON public.students
FOR UPDATE
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND EXISTS (
    SELECT 1 FROM teacher_subject_assignments tsa
    JOIN teachers t ON t.id = tsa.teacher_id
    WHERE t.profile_id IN (
      SELECT p.id FROM profiles p WHERE p.user_id = auth.uid()
    )
    AND tsa.is_active = true
    AND tsa.technology_code = students.technology
    AND tsa.semester = students.semester
  )
);

-- =============================================
-- FIX 3: student_fees - Remove teacher access
-- =============================================

-- Drop the existing SELECT policy that may allow teacher access
DROP POLICY IF EXISTS "Students view own fees, admin and accountant view all" ON public.student_fees;

-- Recreate with NO teacher access
CREATE POLICY "Students view own fees, admin and accountant view all"
ON public.student_fees
FOR SELECT
USING (
  auth.uid() IS NOT NULL
  AND (
    EXISTS (
      SELECT 1
      FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = student_fees.student_id
      AND p.user_id = auth.uid()
    )
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'accountant'::app_role)
  )
);
