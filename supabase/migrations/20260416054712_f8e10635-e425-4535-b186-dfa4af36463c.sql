
-- Rename student_id to student_id_diploma
ALTER TABLE public.students RENAME COLUMN student_id TO student_id_diploma;

-- Add student_contract column
ALTER TABLE public.students ADD COLUMN student_contract text;

-- Add diploma_registration column
ALTER TABLE public.students ADD COLUMN diploma_registration text;
