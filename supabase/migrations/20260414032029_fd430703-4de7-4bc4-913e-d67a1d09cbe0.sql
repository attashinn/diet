
-- Add new columns to teachers table
ALTER TABLE public.teachers
ADD COLUMN IF NOT EXISTS linkedin_id text,
ADD COLUMN IF NOT EXISTS google_sites text,
ADD COLUMN IF NOT EXISTS emergency_contact text,
ADD COLUMN IF NOT EXISTS nid_number text,
ADD COLUMN IF NOT EXISTS blood_group text,
ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone;

-- Add new columns to students table  
ALTER TABLE public.students
ADD COLUMN IF NOT EXISTS student_id text,
ADD COLUMN IF NOT EXISTS gender text,
ADD COLUMN IF NOT EXISTS ssc_roll text,
ADD COLUMN IF NOT EXISTS ssc_registration text,
ADD COLUMN IF NOT EXISTS ssc_passing_year text,
ADD COLUMN IF NOT EXISTS ssc_board text,
ADD COLUMN IF NOT EXISTS ssc_group text,
ADD COLUMN IF NOT EXISTS personal_email text,
ADD COLUMN IF NOT EXISTS date_of_birth date,
ADD COLUMN IF NOT EXISTS father_name text,
ADD COLUMN IF NOT EXISTS mother_name text,
ADD COLUMN IF NOT EXISTS permanent_address text,
ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone;

-- Create activity_logs table
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid,
  user_name text,
  user_role text,
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb,
  ip_address text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all activity logs"
ON public.activity_logs
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "System can insert activity logs"
ON public.activity_logs
FOR INSERT
TO authenticated
WITH CHECK (true);
