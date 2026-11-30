
-- Fix infinite recursion: replace all policies that cross-reference profiles with SECURITY DEFINER functions

-- 1. Drop all problematic policies on profiles
DROP POLICY IF EXISTS "Teachers can view assigned student profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Accountants can view student profiles" ON public.profiles;

-- 2. Recreate profiles policies WITHOUT cross-table references
CREATE POLICY "Users can view their own profile" ON public.profiles
FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all profiles" ON public.profiles
FOR SELECT USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Accountants can view student profiles" ON public.profiles
FOR SELECT USING (has_role(auth.uid(), 'accountant'::app_role) AND role = 'student');

-- Teachers can view their own profile + profiles of students in their assignments
CREATE POLICY "Teachers can view relevant profiles" ON public.profiles
FOR SELECT USING (
  has_role(auth.uid(), 'teacher'::app_role) AND (
    auth.uid() = user_id
    OR id IN (
      SELECT s.profile_id FROM public.students s
      WHERE EXISTS (
        SELECT 1 FROM public.teacher_subject_assignments tsa
        WHERE tsa.is_active = true
          AND tsa.teacher_id = get_my_teacher_id()
          AND tsa.technology_code = s.technology
          AND tsa.semester = s.semester
      )
    )
  )
);

-- 3. Fix students policies that reference profiles
DROP POLICY IF EXISTS "Students can view their own record" ON public.students;
DROP POLICY IF EXISTS "Teachers can view assigned students" ON public.students;
DROP POLICY IF EXISTS "Teachers can update assigned students" ON public.students;

CREATE POLICY "Students can view their own record" ON public.students
FOR SELECT USING (profile_id = get_my_profile_id());

CREATE POLICY "Teachers can view assigned students" ON public.students
FOR SELECT USING (
  has_role(auth.uid(), 'teacher'::app_role) AND EXISTS (
    SELECT 1 FROM public.teacher_subject_assignments tsa
    WHERE tsa.is_active = true
      AND tsa.teacher_id = get_my_teacher_id()
      AND tsa.technology_code = students.technology
      AND tsa.semester = students.semester
  )
);

CREATE POLICY "Teachers can update assigned students" ON public.students
FOR UPDATE USING (
  has_role(auth.uid(), 'teacher'::app_role) AND EXISTS (
    SELECT 1 FROM public.teacher_subject_assignments tsa
    WHERE tsa.is_active = true
      AND tsa.teacher_id = get_my_teacher_id()
      AND tsa.technology_code = students.technology
      AND tsa.semester = students.semester
  )
);

-- 4. Fix attendance policies that reference profiles
DROP POLICY IF EXISTS "Teachers can view all attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can manage attendance" ON public.attendance;
DROP POLICY IF EXISTS "Students can view their own attendance" ON public.attendance;

CREATE POLICY "Teachers can view all attendance" ON public.attendance
FOR SELECT USING (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Teachers can manage attendance" ON public.attendance
FOR INSERT WITH CHECK (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Students can view their own attendance" ON public.attendance
FOR SELECT USING (is_student_owner(student_id));

-- 5. Fix assessment_marks policies that reference profiles
DROP POLICY IF EXISTS "Teachers can view all marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Teachers can manage marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Students can view their own marks" ON public.assessment_marks;

CREATE POLICY "Teachers can view all marks" ON public.assessment_marks
FOR SELECT USING (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Teachers can manage marks" ON public.assessment_marks
FOR INSERT WITH CHECK (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Students can view their own marks" ON public.assessment_marks
FOR SELECT USING (is_student_owner(student_id));

-- 6. Fix teachers policy that references profiles
DROP POLICY IF EXISTS "Teachers can update their own record" ON public.teachers;

CREATE POLICY "Teachers can update their own record" ON public.teachers
FOR UPDATE USING (profile_id = get_my_profile_id());
