-- Fix: Remove permissive INSERT policy that allows any user to create notifications for anyone
-- This was a security vulnerability allowing spam and social engineering attacks

-- Drop the vulnerable policy
DROP POLICY IF EXISTS "System can create notifications" ON public.notifications;

-- Create a secure policy that only allows admins to create notifications
CREATE POLICY "Admins can create notifications"
ON public.notifications FOR INSERT
TO authenticated
WITH CHECK (has_role(auth.uid(), 'admin'));