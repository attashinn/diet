
-- Fix remaining policies that reference profiles directly (causing potential recursion)

-- 1. Fix teacher_subject_assignments
DROP POLICY IF EXISTS "Teachers can view all assignments" ON public.teacher_subject_assignments;
CREATE POLICY "Teachers can view all assignments" ON public.teacher_subject_assignments
FOR SELECT USING (has_role(auth.uid(), 'teacher'::app_role));

-- 2. Fix teacher_attendance policies
DROP POLICY IF EXISTS "Teachers can manage own attendance" ON public.teacher_attendance;
DROP POLICY IF EXISTS "Teachers can view own attendance" ON public.teacher_attendance;

CREATE POLICY "Teachers can manage own attendance" ON public.teacher_attendance
FOR ALL USING (teacher_id = get_my_teacher_id())
WITH CHECK (teacher_id = get_my_teacher_id());

CREATE POLICY "Teachers can view own attendance" ON public.teacher_attendance
FOR SELECT USING (teacher_id = get_my_teacher_id() OR has_role(auth.uid(), 'admin'::app_role));

-- 3. Fix teacher_performance
DROP POLICY IF EXISTS "Teachers can view own performance" ON public.teacher_performance;
CREATE POLICY "Teachers can view own performance" ON public.teacher_performance
FOR SELECT USING (teacher_id = get_my_teacher_id() OR has_role(auth.uid(), 'admin'::app_role));

-- 4. Fix student_scholarships
DROP POLICY IF EXISTS "Students can view own scholarships" ON public.student_scholarships;
CREATE POLICY "Students can view own scholarships" ON public.student_scholarships
FOR SELECT USING (
  is_student_owner(student_id)
  OR has_role(auth.uid(), 'admin'::app_role)
  OR has_role(auth.uid(), 'accountant'::app_role)
  OR has_role(auth.uid(), 'teacher'::app_role)
);
