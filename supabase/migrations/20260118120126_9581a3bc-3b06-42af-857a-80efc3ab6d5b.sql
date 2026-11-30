-- Fix 1: Drop existing and recreate admin access to profiles table
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles"
ON public.profiles FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Fix 2: Add admin access to students table  
DROP POLICY IF EXISTS "Admins can view all students" ON public.students;
CREATE POLICY "Admins can view all students"
ON public.students FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Fix 3: Add admin and accountant access to payments
DROP POLICY IF EXISTS "Users can view their own payments or teachers can view all" ON public.payments;
DROP POLICY IF EXISTS "Users can view own payments or staff can view all" ON public.payments;

CREATE POLICY "Users can view own payments or staff can view all"
ON public.payments FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = payments.student_id AND p.user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix 4: Add admin and accountant access to student_fees
DROP POLICY IF EXISTS "Users can view their own fees or teachers can view all" ON public.student_fees;
DROP POLICY IF EXISTS "Users can view own fees or staff can view all" ON public.student_fees;

CREATE POLICY "Users can view own fees or staff can view all"
ON public.student_fees FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = student_fees.student_id AND p.user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix 5: Add accountant INSERT/UPDATE permissions for student_fees
DROP POLICY IF EXISTS "Teachers can insert student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Teachers can update student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Staff can insert student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Staff can update student fees" ON public.student_fees;

CREATE POLICY "Staff can insert student fees"
ON public.student_fees FOR INSERT
WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

CREATE POLICY "Staff can update student fees"
ON public.student_fees FOR UPDATE
USING (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

-- Fix 6: Add accountant permissions for payments
DROP POLICY IF EXISTS "Teachers can insert payments" ON public.payments;
DROP POLICY IF EXISTS "Staff can insert payments" ON public.payments;

CREATE POLICY "Staff can insert payments"
ON public.payments FOR INSERT
WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);