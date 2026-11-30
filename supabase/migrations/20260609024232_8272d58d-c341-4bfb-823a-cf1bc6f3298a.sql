-- Drop the existing self-update policy (no WITH CHECK)
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;

-- Recreate with WITH CHECK to prevent role escalation
CREATE POLICY "Users can update their own profile"
ON public.profiles
FOR UPDATE
TO public
USING (auth.uid() = user_id)
WITH CHECK (
  -- Prevent changing user_id to another account
  user_id = auth.uid()
  AND
  -- Prevent changing role unless the user is an admin
  (
    role = (SELECT role FROM profiles WHERE user_id = auth.uid())
    OR public.has_role(auth.uid(), 'admin'::app_role)
  )
);