-- 1. Allow accountants to delete fees
DROP POLICY IF EXISTS "Admins can delete fees" ON public.fees;
DROP POLICY IF EXISTS "Admins and accountants can delete fees" ON public.fees;
CREATE POLICY "Admins and accountants can delete fees"
ON public.fees FOR DELETE
USING (
  has_role(auth.uid(), 'admin'::app_role)
  OR has_role(auth.uid(), 'accountant'::app_role)
);

-- 2. Admin SELECT on assessment_marks
DROP POLICY IF EXISTS "Admins can view all marks" ON public.assessment_marks;
CREATE POLICY "Admins can view all marks"
ON public.assessment_marks FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role));

-- 3. Make avatars bucket private
UPDATE storage.buckets SET public = false WHERE id = 'avatars';

-- 4. Path-based ownership on avatar uploads
DROP POLICY IF EXISTS "Authenticated users can upload avatars" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own avatar" ON storage.objects;
CREATE POLICY "Users can upload own avatar"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- 5. Restrict avatar viewing to authenticated users
DROP POLICY IF EXISTS "Anyone can view avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can view avatars" ON storage.objects;
CREATE POLICY "Authenticated users can view avatars"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'avatars'
  AND auth.uid() IS NOT NULL
);