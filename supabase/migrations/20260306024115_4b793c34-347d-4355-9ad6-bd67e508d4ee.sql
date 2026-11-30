
-- Add system_role column to teachers table
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS system_role text DEFAULT NULL;

-- Add comment for clarity
COMMENT ON COLUMN public.teachers.system_role IS 'System role: অধ্যক্ষ, উপাধ্যক্ষ, বিভাগীয় প্রধান, কোর্স টিচার, or NULL for no responsibility';
