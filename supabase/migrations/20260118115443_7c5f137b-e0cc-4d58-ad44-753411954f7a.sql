-- Fix 1: Block anonymous access to profiles (require authentication)
DROP POLICY IF EXISTS "Anyone can view profiles" ON public.profiles;

-- Fix 2: Restrict subjects management to admins only (teachers can only view)
DROP POLICY IF EXISTS "Teachers can manage subjects" ON public.subjects;

CREATE POLICY "Admins can manage subjects"
ON public.subjects FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Fix 3: Restrict technologies management to admins only
DROP POLICY IF EXISTS "Teachers can manage technologies" ON public.technologies;

CREATE POLICY "Admins can manage technologies"
ON public.technologies FOR ALL
USING (has_role(auth.uid(), 'admin'));

-- Fix 4: Restrict fees INSERT/UPDATE to admins and accountants only
DROP POLICY IF EXISTS "Teachers and admins can insert fees" ON public.fees;
DROP POLICY IF EXISTS "Teachers and admins can update fees" ON public.fees;

CREATE POLICY "Admins and accountants can insert fees"
ON public.fees FOR INSERT
WITH CHECK (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'accountant'));

CREATE POLICY "Admins and accountants can update fees"
ON public.fees FOR UPDATE
USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'accountant'));

CREATE POLICY "Admins can delete fees"
ON public.fees FOR DELETE
USING (has_role(auth.uid(), 'admin'));

-- Fix 5: Restrict teacher_subject_assignments management to admins only
DROP POLICY IF EXISTS "Teachers can manage assignments" ON public.teacher_subject_assignments;

CREATE POLICY "Admins can manage teacher assignments"
ON public.teacher_subject_assignments FOR ALL
USING (has_role(auth.uid(), 'admin'));