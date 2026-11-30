-- Fix Error 1: Remove teacher access from payments - only admin/accountant/student (own)
DROP POLICY IF EXISTS "Users can view own payments or staff can view all" ON public.payments;

CREATE POLICY "Students view own payments, admin and accountant view all"
ON public.payments FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    -- Student can view their own payments
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = payments.student_id AND p.user_id = auth.uid()
    )
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix Error 2: Remove teacher access from student_fees - only admin/accountant/student (own)
DROP POLICY IF EXISTS "Users can view own fees or staff can view all" ON public.student_fees;

CREATE POLICY "Students view own fees, admin and accountant view all"
ON public.student_fees FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    -- Student can view their own fees
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = student_fees.student_id AND p.user_id = auth.uid()
    )
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix: Remove teacher INSERT/UPDATE from student_fees - only admin/accountant
DROP POLICY IF EXISTS "Staff can insert student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Staff can update student fees" ON public.student_fees;

CREATE POLICY "Admin and accountant can insert student fees"
ON public.student_fees FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

CREATE POLICY "Admin and accountant can update student fees"
ON public.student_fees FOR UPDATE
USING (
  has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

-- Fix: Remove teacher INSERT from payments - only admin/accountant
DROP POLICY IF EXISTS "Staff can insert payments" ON public.payments;

CREATE POLICY "Admin and accountant can insert payments"
ON public.payments FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);