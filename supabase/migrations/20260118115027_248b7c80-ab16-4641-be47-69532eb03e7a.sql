-- Fix 1: Make avatars bucket private and require authentication
UPDATE storage.buckets 
SET public = false 
WHERE id = 'avatars';

-- Drop the public policy and create authenticated-only policy
DROP POLICY IF EXISTS "Anyone can view avatars" ON storage.objects;

CREATE POLICY "Authenticated users can view avatars" 
ON storage.objects FOR SELECT 
USING (bucket_id = 'avatars' AND auth.uid() IS NOT NULL);

-- Fix 2: Require authentication for teachers table
DROP POLICY IF EXISTS "Anyone can view teachers" ON public.teachers;

CREATE POLICY "Authenticated users can view teachers"
ON public.teachers FOR SELECT
USING (auth.uid() IS NOT NULL);