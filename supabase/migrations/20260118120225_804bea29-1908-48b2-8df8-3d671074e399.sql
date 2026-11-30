-- Block anonymous access to profiles - ensure all policies require authentication
-- The existing policies already require auth.uid(), but let's make sure there's no public access

-- Also make subjects and technologies require authentication (optional but recommended)
DROP POLICY IF EXISTS "Anyone can view subjects" ON public.subjects;
CREATE POLICY "Authenticated users can view subjects"
ON public.subjects FOR SELECT
USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Anyone can view technologies" ON public.technologies;
CREATE POLICY "Authenticated users can view technologies"
ON public.technologies FOR SELECT
USING (auth.uid() IS NOT NULL);