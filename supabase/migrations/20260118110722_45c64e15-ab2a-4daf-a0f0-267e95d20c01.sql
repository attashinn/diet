-- Fix handle_new_user function to prevent role escalation
-- Always set role to 'student' on signup, admins must promote users later
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name, role)
  VALUES (
    NEW.id, 
    NEW.email, 
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'নতুন ব্যবহারকারী'),
    'student'  -- Always force student role for all signups
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- Create a secure function for admins to promote user roles
CREATE OR REPLACE FUNCTION public.promote_user_role(
  target_user_id UUID,
  new_role TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Only admins can promote users (check user_roles table)
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can change user roles';
  END IF;
  
  -- Validate new role
  IF new_role NOT IN ('student', 'teacher', 'accountant') THEN
    RAISE EXCEPTION 'Invalid role: %', new_role;
  END IF;
  
  -- Update profile role
  UPDATE public.profiles 
  SET role = new_role, updated_at = NOW()
  WHERE user_id = target_user_id;
  
  RETURN FOUND;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.promote_user_role(UUID, TEXT) TO authenticated;