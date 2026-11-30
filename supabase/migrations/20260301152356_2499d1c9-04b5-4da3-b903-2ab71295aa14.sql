
-- 1. Create a security definer helper to verify student ownership (prevents complex inline joins)
CREATE OR REPLACE FUNCTION public.is_student_owner(_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE s.id = _student_id
      AND p.user_id = auth.uid()
  )
$$;

-- 2. FIX: students table - Remove overly permissive teacher INSERT policy (only admins should add students)
DROP POLICY IF EXISTS "Teachers can insert students" ON public.students;

-- 3. FIX: student_fees - Replace inline join with security definer function for robust student check
DROP POLICY IF EXISTS "Students view own fees, admin and accountant view all" ON public.student_fees;
CREATE POLICY "Students view own fees, admin and accountant view all"
ON public.student_fees
FOR SELECT
USING (
  auth.uid() IS NOT NULL
  AND (
    public.is_student_owner(student_id)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'accountant'::app_role)
  )
);

-- 4. FIX: payments - Replace inline join with security definer function for robust student check
DROP POLICY IF EXISTS "Students view own payments, admin and accountant view all" ON public.payments;
CREATE POLICY "Students view own payments, admin and accountant view all"
ON public.payments
FOR SELECT
USING (
  auth.uid() IS NOT NULL
  AND (
    public.is_student_owner(student_id)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'accountant'::app_role)
  )
);

-- 5. FIX: profiles - Add accountant SELECT policy (needed for fee management, scoped to students only)
DROP POLICY IF EXISTS "Accountants can view student profiles" ON public.profiles;
CREATE POLICY "Accountants can view student profiles"
ON public.profiles
FOR SELECT
USING (
  has_role(auth.uid(), 'accountant'::app_role)
  AND role = 'student'
);
