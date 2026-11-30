
-- 20260117034301_62495482-1275-4bda-87d1-7c0f7b8b70f3.sql
-- Create profiles table for both teachers and students
CREATE TABLE public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID ,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL CHECK (role IN ('teacher', 'student')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id),
  UNIQUE(email)
);

-- Create teachers table with additional teacher-specific info
CREATE TABLE public.teachers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_id TEXT UNIQUE,
  department TEXT DEFAULT 'অটোমোবাইল টেকনোলজি',
  designation TEXT DEFAULT 'শিক্ষক',
  joining_date DATE,
  subjects TEXT[],
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create students table with student-specific info
CREATE TABLE public.students (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  roll_number TEXT NOT NULL,
  registration_number TEXT UNIQUE,
  semester INTEGER DEFAULT 1,
  technology TEXT DEFAULT 'অটোমোবাইল',
  batch TEXT,
  guardian_name TEXT,
  guardian_phone TEXT,
  address TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;

-- RLS Policies for profiles
CREATE POLICY "Users can view their own profile" 
ON public.profiles 
FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can update their own profile" 
ON public.profiles 
FOR UPDATE 
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own profile" 
ON public.profiles 
FOR INSERT 
WITH CHECK (auth.uid() = user_id);

-- Teachers can view all profiles (for student management)
CREATE POLICY "Teachers can view all profiles" 
ON public.profiles 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p 
    WHERE p.user_id = auth.uid() AND p.role = 'teacher'
  )
);

-- RLS Policies for teachers table
CREATE POLICY "Anyone can view teachers" 
ON public.teachers 
FOR SELECT 
USING (true);

CREATE POLICY "Teachers can update their own record" 
ON public.teachers 
FOR UPDATE 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p 
    WHERE p.id = profile_id AND p.user_id = auth.uid()
  )
);

-- RLS Policies for students table
CREATE POLICY "Students can view their own record" 
ON public.students 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p 
    WHERE p.id = profile_id AND p.user_id = auth.uid()
  )
);

CREATE POLICY "Teachers can view all students" 
ON public.students 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p 
    WHERE p.user_id = auth.uid() AND p.role = 'teacher'
  )
);

CREATE POLICY "Teachers can manage students" 
ON public.students 
FOR ALL 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p 
    WHERE p.user_id = auth.uid() AND p.role = 'teacher'
  )
);

-- Create storage bucket for avatars
INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', true);

-- Storage policies for avatars
CREATE POLICY "Anyone can view avatars" 
ON storage.objects 
FOR SELECT 
USING (bucket_id = 'avatars');

CREATE POLICY "Authenticated users can upload avatars" 
ON storage.objects 
FOR INSERT 
WITH CHECK (bucket_id = 'avatars' AND auth.role() = 'authenticated');

CREATE POLICY "Users can update their own avatar" 
ON storage.objects 
FOR UPDATE 
USING (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can delete their own avatar" 
ON storage.objects 
FOR DELETE 
USING (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Triggers for automatic timestamp updates
CREATE TRIGGER update_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_teachers_updated_at
BEFORE UPDATE ON public.teachers
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_students_updated_at
BEFORE UPDATE ON public.students
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Function to create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name, role)
  VALUES (
    NEW.id, 
    NEW.email, 
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'নতুন ব্যবহারকারী'),
    COALESCE(NEW.raw_user_meta_data->>'role', 'student')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Trigger to auto-create profile on signup
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_user();

-- 20260117034819_199a1492-1440-4873-bb97-608492cc0fb9.sql
-- Create subjects table with semester information
CREATE TABLE public.subjects (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_bn TEXT,
  semester INTEGER NOT NULL CHECK (semester >= 1 AND semester <= 8),
  credit_theory INTEGER DEFAULT 0,
  credit_practical INTEGER DEFAULT 0,
  credit_total INTEGER GENERATED ALWAYS AS (credit_theory + credit_practical) STORED,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('theory', 'practical', 'both')),
  technology TEXT DEFAULT 'অটোমোবাইল',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;

-- Everyone can view subjects
CREATE POLICY "Anyone can view subjects" 
ON public.subjects 
FOR SELECT 
USING (true);

-- Only teachers can manage subjects
CREATE POLICY "Teachers can manage subjects" 
ON public.subjects 
FOR ALL 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p 
    WHERE p.user_id = auth.uid() AND p.role = 'teacher'
  )
);

-- Trigger for updated_at
CREATE TRIGGER update_subjects_updated_at
BEFORE UPDATE ON public.subjects
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Insert initial subjects for Semester 1 (Automobile Technology)
INSERT INTO public.subjects (code, name, name_bn, semester, credit_theory, credit_practical, subject_type) VALUES
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 1, 0, 3, 'practical'),
('25711', 'Bangla-1', 'বাংলা-১', 1, 2, 0, 'theory'),
('25712', 'English-1', 'ইংরেজি-১', 1, 2, 0, 'theory'),
('25911', 'Mathematics-1', 'গণিত-১', 1, 3, 0, 'theory'),
('25912', 'Physics-1', 'পদার্থবিজ্ঞান-১', 1, 2, 1, 'both'),
('26211', 'Automobile Fundamentals', 'অটোমোবাইল ফান্ডামেন্টালস', 1, 2, 3, 'both'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 1, 2, 3, 'both');

-- Sample subjects for Semester 2
INSERT INTO public.subjects (code, name, name_bn, semester, credit_theory, credit_practical, subject_type) VALUES
('25713', 'English-2', 'ইংরেজি-২', 2, 2, 0, 'theory'),
('25913', 'Mathematics-2', 'গণিত-২', 2, 3, 0, 'theory'),
('25914', 'Chemistry', 'রসায়ন', 2, 2, 1, 'both'),
('26212', 'Automobile Workshop Practice', 'অটোমোবাইল ওয়ার্কশপ প্র্যাকটিস', 2, 0, 6, 'practical'),
('26213', 'IC Engine-1', 'আই সি ইঞ্জিন-১', 2, 3, 3, 'both'),
('66611', 'Computer Application', 'কম্পিউটার অ্যাপ্লিকেশন', 2, 0, 3, 'practical');

-- 20260118031052_0159a079-6b41-4532-a788-72a13080a6a8.sql
-- Create technologies table for managing departments
CREATE TABLE public.technologies (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  category TEXT DEFAULT 'general',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.technologies ENABLE ROW LEVEL SECURITY;

-- Anyone can view technologies
CREATE POLICY "Anyone can view technologies" 
ON public.technologies 
FOR SELECT 
USING (true);

-- Teachers can manage technologies
CREATE POLICY "Teachers can manage technologies" 
ON public.technologies 
FOR ALL 
USING (EXISTS ( SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role = 'teacher'));

-- Insert all 8 technologies
INSERT INTO public.technologies (code, name, name_bn, category) VALUES
('85', 'Computer Science and Technology', 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি', 'computer_allied'),
('62', 'Automobile Technology', 'অটোমোবাইল টেকনোলজি', 'mechanical_allied'),
('64', 'Civil Technology', 'সিভিল টেকনোলজি', 'civil_allied'),
('67', 'Electrical Technology', 'ইলেকট্রিক্যাল টেকনোলজি', 'electrical_allied'),
('70', 'Mechanical Technology', 'মেকানিক্যাল টেকনোলজি', 'mechanical_allied'),
('11', 'Yarn Manufacturing', 'ইয়ার্ন ম্যানুফ্যাকচারিং (টেক্সটাইল)', 'textile'),
('12', 'Fabric Manufacturing', 'ফ্যাব্রিক ম্যানুফ্যাকচারিং (টেক্সটাইল)', 'textile'),
('13', 'Wet Processing', 'ওয়েট প্রসেসিং (টেক্সটাইল)', 'textile');

-- Create teacher_subject_assignments table to assign teachers to subjects
CREATE TABLE public.teacher_subject_assignments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE CASCADE NOT NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE NOT NULL,
  technology_code TEXT NOT NULL,
  semester INTEGER NOT NULL,
  batch TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(teacher_id, subject_id, technology_code, semester, batch)
);

-- Enable RLS
ALTER TABLE public.teacher_subject_assignments ENABLE ROW LEVEL SECURITY;

-- Teachers can view their assignments
CREATE POLICY "Teachers can view all assignments" 
ON public.teacher_subject_assignments 
FOR SELECT 
USING (EXISTS ( SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role = 'teacher'));

-- Teachers can manage assignments
CREATE POLICY "Teachers can manage assignments" 
ON public.teacher_subject_assignments 
FOR ALL 
USING (EXISTS ( SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role = 'teacher'));

-- Create assessment_marks table for student marks
CREATE TABLE public.assessment_marks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE NOT NULL,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  semester INTEGER NOT NULL,
  
  -- Theory Continuous (TC) marks
  tc_midterm DECIMAL(5,2) DEFAULT 0,
  tc_class_test DECIMAL(5,2) DEFAULT 0,
  tc_quiz DECIMAL(5,2) DEFAULT 0,
  tc_assignment DECIMAL(5,2) DEFAULT 0,
  tc_attendance DECIMAL(5,2) DEFAULT 0,
  tc_total DECIMAL(5,2) GENERATED ALWAYS AS (tc_midterm + tc_class_test + tc_quiz + tc_assignment + tc_attendance) STORED,
  
  -- Practical Continuous (PC) marks
  pc_job DECIMAL(5,2) DEFAULT 0,
  pc_report DECIMAL(5,2) DEFAULT 0,
  pc_oral DECIMAL(5,2) DEFAULT 0,
  pc_homework DECIMAL(5,2) DEFAULT 0,
  pc_attendance DECIMAL(5,2) DEFAULT 0,
  pc_behavior DECIMAL(5,2) DEFAULT 0,
  pc_total DECIMAL(5,2) GENERATED ALWAYS AS (pc_job + pc_report + pc_oral + pc_homework + pc_attendance + pc_behavior) STORED,
  
  -- Grand total
  grand_total DECIMAL(5,2) GENERATED ALWAYS AS (tc_midterm + tc_class_test + tc_quiz + tc_assignment + tc_attendance + pc_job + pc_report + pc_oral + pc_homework + pc_attendance + pc_behavior) STORED,
  
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(student_id, subject_id, semester)
);

-- Enable RLS
ALTER TABLE public.assessment_marks ENABLE ROW LEVEL SECURITY;

-- Students can view their own marks
CREATE POLICY "Students can view their own marks" 
ON public.assessment_marks 
FOR SELECT 
USING (EXISTS ( 
  SELECT 1 FROM students s 
  JOIN profiles p ON p.id = s.profile_id 
  WHERE s.id = assessment_marks.student_id AND p.user_id = auth.uid()
));

-- Teachers can view all marks
CREATE POLICY "Teachers can view all marks" 
ON public.assessment_marks 
FOR SELECT 
USING (EXISTS ( SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role = 'teacher'));

-- Teachers can manage marks
CREATE POLICY "Teachers can manage marks" 
ON public.assessment_marks 
FOR ALL 
USING (EXISTS ( SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role = 'teacher'));

-- Create attendance table for detailed attendance tracking
CREATE TABLE public.attendance (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE NOT NULL,
  date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  recorded_by UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(student_id, subject_id, date)
);

-- Enable RLS
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

-- Students can view their own attendance
CREATE POLICY "Students can view their own attendance" 
ON public.attendance 
FOR SELECT 
USING (EXISTS ( 
  SELECT 1 FROM students s 
  JOIN profiles p ON p.id = s.profile_id 
  WHERE s.id = attendance.student_id AND p.user_id = auth.uid()
));

-- Teachers can view all attendance
CREATE POLICY "Teachers can view all attendance" 
ON public.attendance 
FOR SELECT 
USING (EXISTS ( SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role = 'teacher'));

-- Teachers can manage attendance
CREATE POLICY "Teachers can manage attendance" 
ON public.attendance 
FOR ALL 
USING (EXISTS ( SELECT 1 FROM profiles p WHERE p.user_id = auth.uid() AND p.role = 'teacher'));

-- Add trigger for updated_at
CREATE TRIGGER update_technologies_updated_at BEFORE UPDATE ON public.technologies FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_teacher_subject_assignments_updated_at BEFORE UPDATE ON public.teacher_subject_assignments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_assessment_marks_updated_at BEFORE UPDATE ON public.assessment_marks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Clear existing subjects and add all subjects from all technologies
DELETE FROM public.subjects;

-- Computer Science & Technology (85) - All 8 Semesters
INSERT INTO public.subjects (code, name, name_bn, semester, subject_type, credit_theory, credit_practical, technology) VALUES
-- Semester 1
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 1, 'practical', 0, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25711', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25712', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25911', 'Mathematics-I', 'গণিত-১', 1, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25912', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28511', 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন', 1, 'practical', 0, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 1, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
-- Semester 2
('25721', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25722', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25812', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবনদক্ষতা উন্নয়ন', 2, 'practical', 0, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25913', 'Chemistry', 'রসায়ন', 2, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25921', 'Mathematics-II', 'গণিত-২', 2, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28521', 'Python Programming', 'পাইথন প্রোগ্রামিং', 2, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28522', 'Computer Graphics Design-I', 'কম্পিউটার গ্রাফিক্স ডিজাইন-১', 2, 'practical', 0, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
-- Semester 3
('25811', 'Social Science', 'সামাজিক বিজ্ঞান', 3, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25922', 'Physics-II', 'পদার্থবিজ্ঞান-২', 3, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25931', 'Mathematics-III', 'গণিত-৩', 3, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28531', 'Application Development Using Python', 'পাইথন অ্যাপ্লিকেশন ডেভেলপমেন্ট', 3, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28532', 'Computer Graphics Design-II', 'কম্পিউটার গ্রাফিক্স ডিজাইন-২', 3, 'practical', 0, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28533', 'IT Support Services', 'আইটি সাপোর্ট সার্ভিসেস', 3, 'both', 2, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('26831', 'Digital Electronics-I', 'ডিজিটাল ইলেকট্রনিক্স-১', 3, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
-- Semester 4
('25831', 'Business Communication', 'ব্যবসায় যোগাযোগ', 4, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28541', 'Java Programming', 'জাভা প্রোগ্রামিং', 4, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28542', 'Data Structure & Algorithm', 'ডেটা স্ট্রাকচার ও অ্যালগরিদম', 4, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28543', 'Computer Peripherals & Interfacing', 'কম্পিউটার পেরিফেরালস ও ইন্টারফেসিং', 4, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28544', 'Web Design & Development-I', 'ওয়েব ডিজাইন ও ডেভেলপমেন্ট-১', 4, 'both', 1, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('26841', 'Digital Electronics-II', 'ডিজিটাল ইলেকট্রনিক্স-২', 4, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('29041', 'Environmental Studies', 'পরিবেশ বিজ্ঞান', 4, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
-- Semester 5
('25841', 'Accounting', 'হিসাববিজ্ঞান', 5, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28551', 'Application Development Using Java', 'জাভা অ্যাপ্লিকেশন ডেভেলপমেন্ট', 5, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28552', 'Web Design & Development-II', 'ওয়েব ডিজাইন ও ডেভেলপমেন্ট-২', 5, 'both', 1, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28553', 'Computer Architecture & Microprocessor', 'কম্পিউটার আর্কিটেকচার ও মাইক্রোপ্রসেসর', 5, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28554', 'Data Communication', 'ডেটা কমিউনিকেশন', 5, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28555', 'Operating System', 'অপারেটিং সিস্টেম', 5, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28556', 'Project Work-I', 'প্রজেক্ট ওয়ার্ক-১', 5, 'practical', 0, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
-- Semester 6
('25851', 'Principles of Marketing', 'মার্কেটিং নীতিমালা', 6, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('25852', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 6, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28561', 'Database Management System', 'ডেটাবেস ম্যানেজমেন্ট সিস্টেম', 6, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28562', 'Computer Networking', 'কম্পিউটার নেটওয়ার্কিং', 6, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28563', 'Sensor & IoT System', 'সেন্সর ও আইওটি সিস্টেম', 6, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28564', 'Microcontroller Based System Design & Development', 'মাইক্রোকন্ট্রোলার বেজড সিস্টেম ডিজাইন', 6, 'both', 2, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28565', 'Surveillance Security System', 'সার্ভেইল্যান্স সিকিউরিটি সিস্টেম', 6, 'both', 1, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28566', 'Web Development Project', 'ওয়েব ডেভেলপমেন্ট প্রজেক্ট', 6, 'practical', 0, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
-- Semester 7
('25853', 'Innovation & Entrepreneurship', 'উদ্ভাবন ও উদ্যোক্তা', 7, 'theory', 2, 0, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28571', 'Digital Marketing Technique', 'ডিজিটাল মার্কেটিং টেকনিক', 7, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28572', 'Network Administration & Services', 'নেটওয়ার্ক অ্যাডমিনিস্ট্রেশন ও সার্ভিসেস', 7, 'both', 3, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28573', 'Cyber Security & Ethics', 'সাইবার সিকিউরিটি ও এথিক্স', 7, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28574', 'Apps Development Project', 'অ্যাপস ডেভেলপমেন্ট প্রজেক্ট', 7, 'both', 1, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28575', 'Multimedia & Animation', 'মাল্টিমিডিয়া ও অ্যানিমেশন', 7, 'both', 2, 1, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28576', 'Project Work-II', 'প্রজেক্ট ওয়ার্ক-২', 7, 'practical', 0, 2, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
-- Semester 8
('28581', 'Industrial Attachment', 'ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 8, 'practical', 0, 8, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি'),
('28582', 'Project Presentation', 'প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, 'কম্পিউটার সায়েন্স অ্যান্ড টেকনোলজি');

-- Automobile Technology (62) - All 8 Semesters
INSERT INTO public.subjects (code, name, name_bn, semester, subject_type, credit_theory, credit_practical, technology) VALUES
-- Semester 1
('21011-62', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 1, 'practical', 0, 2, 'অটোমোবাইল টেকনোলজি'),
('25711-62', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('25712-62', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('25911-62', 'Mathematics-I', 'গণিত-১', 1, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('25912-62', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('26211', 'Automobile Fundamentals', 'অটোমোবাইল ফান্ডামেন্টালস', 1, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26711-62', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 1, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
-- Semester 2
('25721-62', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('25722-62', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('25812-62', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবনদক্ষতা উন্নয়ন', 2, 'practical', 0, 1, 'অটোমোবাইল টেকনোলজি'),
('25913-62', 'Chemistry', 'রসায়ন', 2, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('25921-62', 'Mathematics-II', 'গণিত-২', 2, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('25922-62', 'Physics-II', 'পদার্থবিজ্ঞান-২', 2, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('26221', 'Automotive Engine System-I', 'অটোমোটিভ ইঞ্জিন সিস্টেম-১', 2, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27011-62', 'Basic Workshop Practice', 'বেসিক ওয়ার্কশপ প্র্যাকটিস', 2, 'practical', 0, 1, 'অটোমোবাইল টেকনোলজি'),
-- Semester 3
('25811-62', 'Social Science', 'সামাজিক বিজ্ঞান', 3, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('25931-62', 'Mathematics-III', 'গণিত-৩', 3, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('26231', 'Automotive Engine System-II', 'অটোমোটিভ ইঞ্জিন সিস্টেম-২', 3, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26811-62', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 3, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27012-62', 'Machine Shop Practice I', 'মেশিন শপ প্র্যাকটিস-১', 3, 'both', 1, 2, 'অটোমোবাইল টেকনোলজি'),
('27031-62', 'Mechanical Engineering Materials', 'মেকানিক্যাল ইঞ্জিনিয়ারিং ম্যাটেরিয়ালস', 3, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('28511-62', 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন', 3, 'practical', 0, 2, 'অটোমোবাইল টেকনোলজি'),
-- Semester 4
('25841-62', 'Accounting', 'হিসাববিজ্ঞান', 4, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('26241', 'Automotive Body Building', 'অটোমোটিভ বডি বিল্ডিং', 4, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27041-62', 'Engineering Mechanics', 'ইঞ্জিনিয়ারিং মেকানিক্স', 4, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27043-62', 'Metallurgy', 'মেটালার্জি', 4, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27131', 'Engineering Thermodynamics', 'ইঞ্জিনিয়ারিং থার্মোডাইনামিক্স', 4, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('27142', 'Fuels & Lubricants', 'জ্বালানি ও লুব্রিক্যান্টস', 4, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('29041-62', 'Environmental Studies', 'পরিবেশ বিজ্ঞান', 4, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
-- Semester 5
('25852-62', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 5, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('26251', 'Automobile Air-Conditioning', 'অটোমোবাইল এয়ার-কন্ডিশনিং', 5, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26252', 'Advance Automotive Mechanisms', 'অ্যাডভান্স অটোমোটিভ মেকানিজমস', 5, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27051-62', 'Fluid Mechanics & Machineries', 'ফ্লুইড মেকানিক্স ও মেশিনারিজ', 5, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('27052-62', 'Mechanical Estimating & Costing', 'মেকানিক্যাল এস্টিমেটিং ও কস্টিং', 5, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27053-62', 'Advanced Welding-I', 'অ্যাডভান্সড ওয়েল্ডিং-১', 5, 'both', 2, 2, 'অটোমোবাইল টেকনোলজি'),
('27055-62', 'Manufacturing Process', 'ম্যানুফ্যাকচারিং প্রসেস', 5, 'both', 3, 0, 'অটোমোবাইল টেকনোলজি'),
-- Semester 6
('25831-62', 'Business Communication', 'ব্যবসায় যোগাযোগ', 6, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('25851-62', 'Principles of Marketing', 'মার্কেটিং নীতিমালা', 6, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('26261', 'Engine Overhauling & Inspection', 'ইঞ্জিন ওভারহলিং ও ইন্সপেকশন', 6, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26262', 'Suspension, Brake, Steering & Transmission System', 'সাসপেনশন, ব্রেক, স্টিয়ারিং ও ট্রান্সমিশন সিস্টেম', 6, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26263', 'Specialized Vehicles, Two & Three Wheelers', 'স্পেশালাইজড ভেহিকলস, টু ও থ্রি হুইলার্স', 6, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27054-62', 'Foundry & Pattern Making', 'ফাউন্ড্রি ও প্যাটার্ন মেকিং', 6, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('27061-62', 'Strength of Materials', 'স্ট্রেংথ অফ ম্যাটেরিয়ালস', 6, 'both', 3, 1, 'অটোমোবাইল টেকনোলজি'),
('27062-62', 'Mechanical Measurement & Metrology', 'মেকানিক্যাল মেজারমেন্ট ও মেট্রোলজি', 6, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
-- Semester 7
('25853-62', 'Innovation & Entrepreneurship', 'উদ্ভাবন ও উদ্যোক্তা', 7, 'theory', 2, 0, 'অটোমোবাইল টেকনোলজি'),
('26271', 'Electrical, Electronic & Vehicle Networking System', 'ইলেকট্রিক্যাল, ইলেকট্রনিক ও ভেহিকল নেটওয়ার্কিং সিস্টেম', 7, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26272', 'Automotive Testing & Emission Control', 'অটোমোটিভ টেস্টিং ও এমিশন কন্ট্রোল', 7, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26273', 'Shop Equipment, Service Station Operation & Workshop Practice', 'শপ ইকুইপমেন্ট, সার্ভিস স্টেশন অপারেশন', 7, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('26274', 'Automobile Engineering Project', 'অটোমোবাইল ইঞ্জিনিয়ারিং প্রজেক্ট', 7, 'practical', 0, 2, 'অটোমোবাইল টেকনোলজি'),
('27071-62', 'Design of Machine Elements', 'ডিজাইন অফ মেশিন এলিমেন্টস', 7, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
('29231-62', 'Mechatronics & PLC', 'মেকাট্রনিক্স ও পিএলসি', 7, 'both', 2, 1, 'অটোমোবাইল টেকনোলজি'),
-- Semester 8
('26281', 'Industrial Attachment', 'ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 8, 'practical', 0, 8, 'অটোমোবাইল টেকনোলজি'),
('26282', 'Project Presentation', 'প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, 'অটোমোবাইল টেকনোলজি');

-- Electrical Technology (67) - All 8 Semesters
INSERT INTO public.subjects (code, name, name_bn, semester, subject_type, credit_theory, credit_practical, technology) VALUES
-- Semester 1
('21011-67', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 1, 'practical', 0, 2, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25711-67', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25712-67', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25812-67', 'Physical Education & Life Skill Development', 'শারীরিক শিক্ষা ও জীবনদক্ষতা উন্নয়ন', 1, 'practical', 0, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25911-67', 'Mathematics-I', 'গণিত-১', 1, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25912-67', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26711-67', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 1, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26712', 'Electrical Engineering Materials', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং ম্যাটেরিয়ালস', 1, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
-- Semester 2
('25721-67', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25722-67', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25921-67', 'Mathematics-II', 'গণিত-২', 2, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25922-67', 'Physics-II', 'পদার্থবিজ্ঞান-২', 2, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26721', 'Electrical Circuits-I', 'ইলেকট্রিক্যাল সার্কিটস-১', 2, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26722', 'Electrical Engineering Drawing', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং ড্রয়িং', 2, 'both', 1, 2, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26811-67', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 2, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
-- Semester 3
('25931-67', 'Mathematics-III', 'গণিত-৩', 3, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25913-67', 'Chemistry', 'রসায়ন', 3, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('28511-67', 'Computer Office Applications', 'কম্পিউটার অফিস অ্যাপ্লিকেশনস', 3, 'practical', 0, 2, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26731', 'Electrical Circuits-II', 'ইলেকট্রিক্যাল সার্কিটস-২', 3, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26732', 'Electrical Appliances', 'ইলেকট্রিক্যাল অ্যাপ্লায়েন্সেস', 3, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26833', 'Industrial Electronics', 'ইন্ডাস্ট্রিয়াল ইলেকট্রনিক্স', 3, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
-- Semester 4
('25811-67', 'Social Science', 'সামাজিক বিজ্ঞান', 4, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25841-67', 'Accounting', 'হিসাববিজ্ঞান', 4, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26741', 'Electrical Installation, Planning and Estimating', 'ইলেকট্রিক্যাল ইন্সটলেশন, প্ল্যানিং ও এস্টিমেটিং', 4, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26742', 'DC Machine', 'ডিসি মেশিন', 4, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26743', 'Electrical Engineering Project-I', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং প্রজেক্ট-১', 4, 'practical', 0, 2, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26845', 'Digital Electronics', 'ডিজিটাল ইলেকট্রনিক্স', 4, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('27044', 'Applied Mechanics', 'অ্যাপ্লাইড মেকানিক্স', 4, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
-- Semester 5
('25851-67', 'Principle of Marketing', 'মার্কেটিং নীতিমালা', 5, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25852-67', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 5, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26751', 'Generation of Electrical Power', 'ইলেকট্রিক্যাল পাওয়ার জেনারেশন', 5, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26752', 'Electrical & Electronic Measurements-I', 'ইলেকট্রিক্যাল ও ইলেকট্রনিক মেজারমেন্টস-১', 5, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26753', 'Testing and Maintenance of Electrical Equipments', 'ইলেকট্রিক্যাল ইকুইপমেন্ট টেস্টিং ও মেইন্টেন্যান্স', 5, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26754', 'Electrical Engineering Project-II', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং প্রজেক্ট-২', 5, 'practical', 0, 2, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26853', 'Microprocessor & Microcontroller', 'মাইক্রোপ্রসেসর ও মাইক্রোকন্ট্রোলার', 5, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
-- Semester 6
('28567', 'Programming in C', 'সি প্রোগ্রামিং', 6, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26761', 'AC Machine-I', 'এসি মেশিন-১', 6, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26762', 'Transmission and Distribution of Electrical Power-I', 'ইলেকট্রিক্যাল পাওয়ার ট্রান্সমিশন ও ডিস্ট্রিবিউশন-১', 6, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26763', 'Electrical & Electronic Measurements-II', 'ইলেকট্রিক্যাল ও ইলেকট্রনিক মেজারমেন্টস-২', 6, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26842', 'Communication Engineering', 'কমিউনিকেশন ইঞ্জিনিয়ারিং', 6, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('29041-67', 'Environmental Studies', 'পরিবেশ বিজ্ঞান', 6, 'both', 2, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
-- Semester 7
('25831-67', 'Business Communication', 'ব্যবসায় যোগাযোগ', 7, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('25853-67', 'Innovation & Entrepreneurship', 'উদ্ভাবন ও উদ্যোক্তা', 7, 'theory', 2, 0, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26771', 'AC Machine-II', 'এসি মেশিন-২', 7, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26772', 'Transmission and Distribution of Electrical Power-II', 'ইলেকট্রিক্যাল পাওয়ার ট্রান্সমিশন ও ডিস্ট্রিবিউশন-২', 7, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26773', 'Switch Gear and Protection', 'সুইচ গিয়ার অ্যান্ড প্রোটেকশন', 7, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26774', 'Electrical Engineering Project-III', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং প্রজেক্ট-৩', 7, 'practical', 0, 2, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26875', 'Automation Engineering & PLC', 'অটোমেশন ইঞ্জিনিয়ারিং ও পিএলসি', 7, 'both', 3, 1, 'ইলেকট্রিক্যাল টেকনোলজি'),
-- Semester 8
('26781', 'Industrial Attachment', 'ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 8, 'practical', 0, 8, 'ইলেকট্রিক্যাল টেকনোলজি'),
('26782', 'Project Presentation', 'প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, 'ইলেকট্রিক্যাল টেকনোলজি');

-- 20260118095408_ab098e76-bda1-42dd-8ebd-a6ba367e6137.sql
-- First, drop the unique constraint on code column as same code can exist for different technologies
ALTER TABLE public.subjects DROP CONSTRAINT IF EXISTS subjects_code_key;

-- Add a composite unique constraint on code + technology instead
ALTER TABLE public.subjects ADD CONSTRAINT subjects_code_technology_key UNIQUE (code, technology);

-- Now insert Civil Technology (64) subjects for all 8 semesters
INSERT INTO public.subjects (code, name, name_bn, semester, subject_type, credit_theory, credit_practical, technology) VALUES
-- Semester 1
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 1, 'practical', 0, 2, '64'),
('25711', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, '64'),
('25712', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, '64'),
('25811', 'Social Science', 'সমাজ বিজ্ঞান', 1, 'theory', 2, 0, '64'),
('25911', 'Mathematics-I', 'গণিত-১', 1, 'both', 2, 2, '64'),
('25913', 'Chemistry', 'রসায়ন', 1, 'both', 2, 2, '64'),
('26411', 'Civil Engineering Materials', 'সিভিল ইঞ্জিনিয়ারিং ম্যাটেরিয়ালস', 1, 'both', 2, 1, '64'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 1, 'both', 2, 2, '64'),
-- Semester 2
('25721', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, '64'),
('25722', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, '64'),
('25812', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবন দক্ষতা উন্নয়ন', 2, 'practical', 0, 1, '64'),
('25912', 'Physics-I', 'পদার্থবিজ্ঞান-১', 2, 'both', 2, 2, '64'),
('25921', 'Mathematics-II', 'গণিত-২', 2, 'both', 2, 2, '64'),
('26421', 'Civil Engineering Drawing', 'সিভিল ইঞ্জিনিয়ারিং ড্রয়িং', 2, 'both', 1, 2, '64'),
('26811', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 2, 'both', 2, 1, '64'),
('27011', 'Basic Workshop Practice', 'বেসিক ওয়ার্কশপ প্র্যাকটিস', 2, 'practical', 0, 1, '64'),
-- Semester 3
('25831', 'Business Communication', 'ব্যবসায় যোগাযোগ', 3, 'theory', 2, 0, '64'),
('25922', 'Physics-II', 'পদার্থবিজ্ঞান-২', 3, 'both', 2, 2, '64'),
('25931', 'Mathematics-III', 'গণিত-৩', 3, 'both', 2, 2, '64'),
('26431', 'Structural Mechanics', 'স্ট্রাকচারাল মেকানিক্স', 3, 'both', 2, 1, '64'),
('26432', 'Surveying-I', 'সার্ভেয়িং-১', 3, 'both', 2, 1, '64'),
('26433', 'Construction Process-I', 'কনস্ট্রাকশন প্রসেস-১', 3, 'both', 2, 1, '64'),
('28511', 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন', 3, 'practical', 0, 2, '64'),
-- Semester 4
('25841', 'Accounting', 'হিসাবরক্ষণ', 4, 'theory', 2, 0, '64'),
('26441', 'Construction Process-II', 'কনস্ট্রাকশন প্রসেস-২', 4, 'both', 2, 1, '64'),
('26442', 'Estimating & Costing-I', 'এস্টিমেটিং অ্যান্ড কস্টিং-১', 4, 'both', 2, 1, '64'),
('26443', 'Civil CAD-I', 'সিভিল ক্যাড-১', 4, 'both', 1, 1, '64'),
('26444', 'Surveying-II', 'সার্ভেয়িং-২', 4, 'both', 2, 1, '64'),
('26445', 'Geotechnical Engineering', 'জিওটেকনিক্যাল ইঞ্জিনিয়ারিং', 4, 'both', 2, 1, '64'),
('26446', 'Hydrology', 'হাইড্রোলজি', 4, 'both', 2, 1, '64'),
('26521', 'Wood Workshop Practice', 'উড ওয়ার্কশপ প্র্যাকটিস', 4, 'both', 1, 1, '64'),
-- Semester 5
('25852', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 5, 'theory', 2, 0, '64'),
('26451', 'Foundation Engineering', 'ফাউন্ডেশন ইঞ্জিনিয়ারিং', 5, 'both', 2, 1, '64'),
('26452', 'Civil CAD-II', 'সিভিল ক্যাড-২', 5, 'both', 1, 2, '64'),
('26453', 'Surveying-III', 'সার্ভেয়িং-৩', 5, 'both', 2, 1, '64'),
('26454', 'Theory of Structure', 'থিওরি অফ স্ট্রাকচার', 5, 'both', 2, 1, '64'),
('26455', 'Water Supply Engineering', 'ওয়াটার সাপ্লাই ইঞ্জিনিয়ারিং', 5, 'both', 2, 1, '64'),
('26456', 'Hydraulics', 'হাইড্রোলিক্স', 5, 'both', 2, 1, '64'),
-- Semester 6
('26461', 'Water Resources Engineering', 'ওয়াটার রিসোর্সেস ইঞ্জিনিয়ারিং', 6, 'both', 2, 1, '64'),
('26462', 'Advance Surveying', 'অ্যাডভান্স সার্ভেয়িং', 6, 'both', 2, 1, '64'),
('26463', 'Transportation Engineering-I', 'ট্রান্সপোর্টেশন ইঞ্জিনিয়ারিং-১', 6, 'both', 2, 1, '64'),
('26464', 'Design of Structure-I', 'ডিজাইন অফ স্ট্রাকচার-১', 6, 'both', 2, 1, '64'),
('28863', 'Steel Structures', 'স্টিল স্ট্রাকচারস', 6, 'both', 2, 1, '64'),
('28861', 'Advanced Construction', 'অ্যাডভান্সড কনস্ট্রাকশন', 6, 'both', 2, 1, '64'),
('29041', 'Environmental Studies', 'পরিবেশ বিদ্যা', 6, 'both', 2, 1, '64'),
-- Semester 7
('25851', 'Principle of Marketing', 'মার্কেটিং-এর নীতিমালা', 7, 'theory', 2, 0, '64'),
('25853', 'Innovation & Entrepreneurship', 'ইনোভেশন ও উদ্যোক্তা উন্নয়ন', 7, 'theory', 2, 0, '64'),
('26471', 'Civil Engineering Project', 'সিভিল ইঞ্জিনিয়ারিং প্রজেক্ট', 7, 'practical', 0, 2, '64'),
('26472', 'Sanitary Engineering', 'স্যানিটারি ইঞ্জিনিয়ারিং', 7, 'both', 2, 1, '64'),
('26473', 'Transportation Engineering-II', 'ট্রান্সপোর্টেশন ইঞ্জিনিয়ারিং-২', 7, 'both', 2, 1, '64'),
('26474', 'Design of Structure-II', 'ডিজাইন অফ স্ট্রাকচার-২', 7, 'both', 2, 1, '64'),
('26475', 'Estimating & Costing-II', 'এস্টিমেটিং অ্যান্ড কস্টিং-২', 7, 'both', 2, 1, '64'),
('28871', 'Construction Management & Documentation', 'কনস্ট্রাকশন ম্যানেজমেন্ট অ্যান্ড ডকুমেন্টেশন', 7, 'both', 2, 1, '64'),
-- Semester 8
('26481', 'Industrial Attachment', 'ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 8, 'practical', 0, 8, '64'),
('26482', 'Project Presentation', 'প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, '64')
ON CONFLICT (code, technology) DO NOTHING;

-- Insert Mechanical Technology (70) subjects
INSERT INTO public.subjects (code, name, name_bn, semester, subject_type, credit_theory, credit_practical, technology) VALUES
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 1, 'practical', 0, 2, '70'),
('25711', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, '70'),
('25712', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, '70'),
('25812', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবন দক্ষতা উন্নয়ন', 1, 'practical', 0, 1, '70'),
('25911', 'Mathematics-I', 'গণিত-১', 1, 'both', 2, 2, '70'),
('25912', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 2, 2, '70'),
('27011', 'Basic Workshop Practice', 'বেসিক ওয়ার্কশপ প্র্যাকটিস', 1, 'practical', 0, 1, '70'),
('27012', 'Machine Shop Practice I', 'মেশিন শপ প্র্যাকটিস-১', 1, 'both', 1, 2, '70'),
('25721', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, '70'),
('25722', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, '70'),
('25913', 'Chemistry', 'রসায়ন', 2, 'both', 2, 2, '70'),
('25921', 'Mathematics-II', 'গণিত-২', 2, 'both', 2, 2, '70'),
('25922', 'Physics-II', 'পদার্থবিজ্ঞান-২', 2, 'both', 2, 2, '70'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 2, 'both', 2, 2, '70'),
('27021', 'Mechanical Engineering Drawing', 'মেকানিক্যাল ইঞ্জিনিয়ারিং ড্রয়িং', 2, 'both', 1, 2, '70'),
('25811', 'Social Science', 'সমাজ বিজ্ঞান', 3, 'theory', 2, 0, '70'),
('25831', 'Business Communication', 'ব্যবসায় যোগাযোগ', 3, 'theory', 2, 0, '70'),
('25931', 'Mathematics-III', 'গণিত-৩', 3, 'both', 2, 2, '70'),
('27031', 'Mechanical Engineering Materials', 'মেকানিক্যাল ইঞ্জিনিয়ারিং ম্যাটেরিয়ালস', 3, 'theory', 2, 0, '70'),
('27032', 'Machine Shop Practice-II', 'মেশিন শপ প্র্যাকটিস-২', 3, 'both', 1, 2, '70'),
('27231', 'RAC Cycles and Components', 'আরএসি সাইকেল অ্যান্ড কম্পোনেন্টস', 3, 'both', 2, 1, '70'),
('28511', 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন', 3, 'practical', 0, 2, '70'),
('25841', 'Accounting', 'হিসাবরক্ষণ', 4, 'theory', 2, 0, '70'),
('26811', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 4, 'both', 2, 1, '70'),
('27041', 'Engineering Mechanics', 'ইঞ্জিনিয়ারিং মেকানিক্স', 4, 'both', 2, 1, '70'),
('27042', 'Machine Shop Practice III', 'মেশিন শপ প্র্যাকটিস-৩', 4, 'both', 1, 2, '70'),
('27043', 'Metallurgy', 'মেটালার্জি', 4, 'both', 2, 1, '70'),
('27131', 'Engineering Thermodynamics', 'ইঞ্জিনিয়ারিং থার্মোডায়নামিক্স', 4, 'both', 2, 2, '70'),
('29041', 'Environmental Studies', 'পরিবেশ বিদ্যা', 4, 'both', 2, 1, '70'),
('25852', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 5, 'theory', 2, 0, '70'),
('27051', 'Fluid Mechanics & Machineries', 'ফ্লুইড মেকানিক্স অ্যান্ড মেশিনারিজ', 5, 'both', 2, 2, '70'),
('27052', 'Mechanical Estimating & Costing', 'মেকানিক্যাল এস্টিমেটিং অ্যান্ড কস্টিং', 5, 'both', 2, 1, '70'),
('27053', 'Advanced Welding-I', 'অ্যাডভান্সড ওয়েল্ডিং-১', 5, 'both', 2, 2, '70'),
('27054', 'Foundry & Pattern Making', 'ফাউন্ড্রি অ্যান্ড প্যাটার্ন মেকিং', 5, 'both', 2, 1, '70'),
('27055', 'Manufacturing Process', 'ম্যানুফ্যাকচারিং প্রসেস', 5, 'theory', 3, 0, '70'),
('28567', 'Programming in C', 'সি প্রোগ্রামিং', 5, 'both', 2, 1, '70'),
('25851', 'Principles of Marketing', 'মার্কেটিং-এর নীতিমালা', 6, 'theory', 2, 0, '70'),
('26211', 'Automobile Fundamentals', 'অটোমোবাইল ফান্ডামেন্টালস', 6, 'both', 2, 1, '70'),
('27061', 'Strength of Materials', 'স্ট্রেংথ অফ ম্যাটেরিয়ালস', 6, 'both', 2, 2, '70'),
('27062', 'Mechanical Measurement & Metrology', 'মেকানিক্যাল মেজারমেন্ট অ্যান্ড মেট্রোলজি', 6, 'both', 2, 1, '70'),
('27063', 'CAD & CAM', 'ক্যাড অ্যান্ড ক্যাম', 6, 'both', 1, 2, '70'),
('27064', 'Advanced Welding-II', 'অ্যাডভান্সড ওয়েল্ডিং-২', 6, 'both', 2, 1, '70'),
('27065', 'Plant Engineering & Maintenance', 'প্ল্যান্ট ইঞ্জিনিয়ারিং অ্যান্ড মেইনটেন্যান্স', 6, 'both', 2, 1, '70'),
('25853', 'Innovation & Entrepreneurship', 'ইনোভেশন ও উদ্যোক্তা উন্নয়ন', 7, 'theory', 2, 0, '70'),
('27071', 'Design of Machine Elements', 'ডিজাইন অফ মেশিন এলিমেন্টস', 7, 'both', 2, 2, '70'),
('27072', 'Tool Design', 'টুল ডিজাইন', 7, 'both', 2, 2, '70'),
('27073', 'Heat Treatment of Metal', 'হিট ট্রিটমেন্ট অফ মেটাল', 7, 'both', 2, 1, '70'),
('27074', 'Mechanical Engineering Project', 'মেকানিক্যাল ইঞ্জিনিয়ারিং প্রজেক্ট', 7, 'practical', 0, 2, '70'),
('27075', 'Production Planning & Control', 'প্রোডাকশন প্ল্যানিং অ্যান্ড কন্ট্রোল', 7, 'theory', 3, 0, '70'),
('29231', 'Mechatronics & PLC', 'মেকাট্রনিক্স অ্যান্ড পিএলসি', 7, 'both', 2, 2, '70'),
('27081', 'Industrial Attachment', 'ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 8, 'practical', 0, 8, '70'),
('27082', 'Project Presentation', 'প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, '70')
ON CONFLICT (code, technology) DO NOTHING;

-- Insert Electrical Technology (67) subjects
INSERT INTO public.subjects (code, name, name_bn, semester, subject_type, credit_theory, credit_practical, technology) VALUES
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 1, 'practical', 0, 2, '67'),
('25711', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, '67'),
('25712', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, '67'),
('25812', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবন দক্ষতা উন্নয়ন', 1, 'practical', 0, 1, '67'),
('25911', 'Mathematics-I', 'গণিত-১', 1, 'both', 2, 2, '67'),
('25912', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 2, 2, '67'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 1, 'both', 2, 2, '67'),
('26712', 'Electrical Engineering Materials', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং ম্যাটেরিয়ালস', 1, 'theory', 2, 0, '67'),
('25721', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, '67'),
('25722', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, '67'),
('25921', 'Mathematics-II', 'গণিত-২', 2, 'both', 2, 2, '67'),
('25922', 'Physics-II', 'পদার্থবিজ্ঞান-২', 2, 'both', 2, 2, '67'),
('26721', 'Electrical Circuits-I', 'ইলেকট্রিক্যাল সার্কিটস-১', 2, 'both', 2, 2, '67'),
('26722', 'Electrical Engineering Drawing', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং ড্রয়িং', 2, 'both', 1, 2, '67'),
('26811', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 2, 'both', 2, 1, '67'),
('25931', 'Mathematics-III', 'গণিত-৩', 3, 'both', 2, 2, '67'),
('25913', 'Chemistry', 'রসায়ন', 3, 'both', 2, 2, '67'),
('28511', 'Computer Office Applications', 'কম্পিউটার অফিস অ্যাপ্লিকেশনস', 3, 'practical', 0, 2, '67'),
('26731', 'Electrical Circuits-II', 'ইলেকট্রিক্যাল সার্কিটস-২', 3, 'both', 2, 2, '67'),
('26732', 'Electrical Appliances', 'ইলেকট্রিক্যাল অ্যাপ্লায়েন্সেস', 3, 'both', 2, 1, '67'),
('26833', 'Industrial Electronics', 'ইন্ডাস্ট্রিয়াল ইলেকট্রনিক্স', 3, 'both', 2, 2, '67'),
('25811', 'Social Science', 'সমাজ বিজ্ঞান', 4, 'theory', 2, 0, '67'),
('25841', 'Accounting', 'হিসাবরক্ষণ', 4, 'theory', 2, 0, '67'),
('26741', 'Electrical Installation, Planning and Estimating', 'ইলেকট্রিক্যাল ইনস্টলেশন, প্ল্যানিং অ্যান্ড এস্টিমেটিং', 4, 'both', 2, 2, '67'),
('26742', 'DC Machine', 'ডিসি মেশিন', 4, 'both', 2, 2, '67'),
('26743', 'Electrical Engineering Project-I', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং প্রজেক্ট-১', 4, 'practical', 0, 2, '67'),
('26845', 'Digital Electronics', 'ডিজিটাল ইলেকট্রনিক্স', 4, 'both', 2, 2, '67'),
('27044', 'Applied Mechanics', 'অ্যাপ্লায়েড মেকানিক্স', 4, 'both', 2, 1, '67'),
('25851', 'Principle of Marketing', 'মার্কেটিং-এর নীতিমালা', 5, 'theory', 2, 0, '67'),
('25852', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 5, 'theory', 2, 0, '67'),
('26751', 'Generation of Electrical Power', 'ইলেকট্রিক্যাল পাওয়ার জেনারেশন', 5, 'both', 2, 2, '67'),
('26752', 'Electrical & Electronic Measurements-I', 'ইলেকট্রিক্যাল অ্যান্ড ইলেকট্রনিক মেজারমেন্টস-১', 5, 'both', 2, 1, '67'),
('26753', 'Testing and Maintenance of Electrical Equipments', 'ইলেকট্রিক্যাল ইকুইপমেন্টস টেস্টিং অ্যান্ড মেইনটেন্যান্স', 5, 'both', 2, 1, '67'),
('26754', 'Electrical Engineering Project-II', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং প্রজেক্ট-২', 5, 'practical', 0, 2, '67'),
('26853', 'Microprocessor & Microcontroller', 'মাইক্রোপ্রসেসর অ্যান্ড মাইক্রোকন্ট্রোলার', 5, 'both', 2, 2, '67'),
('28567', 'Programming in C', 'সি প্রোগ্রামিং', 6, 'both', 2, 1, '67'),
('26761', 'AC Machine-I', 'এসি মেশিন-১', 6, 'both', 2, 2, '67'),
('26762', 'Transmission and Distribution of Electrical Power-I', 'ইলেকট্রিক্যাল পাওয়ার ট্রান্সমিশন অ্যান্ড ডিস্ট্রিবিউশন-১', 6, 'both', 2, 2, '67'),
('26763', 'Electrical & Electronic Measurements-II', 'ইলেকট্রিক্যাল অ্যান্ড ইলেকট্রনিক মেজারমেন্টস-২', 6, 'both', 2, 1, '67'),
('26842', 'Communication Engineering', 'কমিউনিকেশন ইঞ্জিনিয়ারিং', 6, 'both', 2, 2, '67'),
('29041', 'Environmental Studies', 'পরিবেশ বিদ্যা', 6, 'both', 2, 1, '67'),
('25831', 'Business Communication', 'ব্যবসায় যোগাযোগ', 7, 'theory', 2, 0, '67'),
('25853', 'Innovation & Entrepreneurship', 'ইনোভেশন ও উদ্যোক্তা উন্নয়ন', 7, 'theory', 2, 0, '67'),
('26771', 'AC Machine-II', 'এসি মেশিন-২', 7, 'both', 2, 2, '67'),
('26772', 'Transmission and Distribution of Electrical Power-II', 'ইলেকট্রিক্যাল পাওয়ার ট্রান্সমিশন অ্যান্ড ডিস্ট্রিবিউশন-২', 7, 'both', 2, 2, '67'),
('26773', 'Switch Gear and Protection', 'সুইচ গিয়ার অ্যান্ড প্রোটেকশন', 7, 'both', 2, 2, '67'),
('26774', 'Electrical Engineering Project-III', 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং প্রজেক্ট-৩', 7, 'practical', 0, 2, '67'),
('26875', 'Automation Engineering & PLC', 'অটোমেশন ইঞ্জিনিয়ারিং অ্যান্ড পিএলসি', 7, 'both', 2, 2, '67'),
('26781', 'Industrial Attachment', 'ইন্ডাস্ট্রিয়াল এটাচমেন্ট', 8, 'practical', 0, 8, '67'),
('26782', 'Project Presentation', 'প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, '67')
ON CONFLICT (code, technology) DO NOTHING;

-- Insert Yarn Manufacturing (11), Fabric Manufacturing (12), Wet Processing (13) subjects
INSERT INTO public.subjects (code, name, name_bn, semester, subject_type, credit_theory, credit_practical, technology) VALUES
-- Yarn Manufacturing (11) Semester 1-8
('21111', 'General Textile Processing-I', 'জেনারেল টেক্সটাইল প্রসেসিং-১', 1, 'both', 2, 1, '11'),
('25711', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, '11'),
('25712', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, '11'),
('25811', 'Social Science', 'সমাজ বিজ্ঞান', 1, 'theory', 2, 0, '11'),
('25812', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবন দক্ষতা উন্নয়ন', 1, 'practical', 0, 1, '11'),
('25911', 'Mathematics-I', 'গণিত-১', 1, 'both', 2, 2, '11'),
('25912', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 2, 2, '11'),
('25914', 'Chemistry-I', 'রসায়ন-১', 1, 'both', 2, 1, '11'),
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 2, 'practical', 0, 2, '11'),
('21121', 'General Textile Processing-II', 'জেনারেল টেক্সটাইল প্রসেসিং-২', 2, 'both', 2, 1, '11'),
('25721', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, '11'),
('25722', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, '11'),
('25921', 'Mathematics-II', 'গণিত-২', 2, 'both', 2, 2, '11'),
('25922', 'Physics-II', 'পদার্থবিজ্ঞান-২', 2, 'both', 2, 2, '11'),
('25924', 'Chemistry-II', 'রসায়ন-২', 2, 'both', 2, 1, '11'),
('21131', 'Natural Textile Fibre', 'ন্যাচারাল টেক্সটাইল ফাইবার', 3, 'theory', 2, 0, '11'),
('21132', 'Yarn Manufacturing-I', 'ইয়ার্ন ম্যানুফ্যাকচারিং-১', 3, 'both', 2, 2, '11'),
('21231', 'Fabric Manufacturing-I', 'ফেব্রিক ম্যানুফ্যাকচারিং-১', 3, 'both', 2, 2, '11'),
('25831', 'Business Communication', 'ব্যবসায় যোগাযোগ', 3, 'theory', 2, 0, '11'),
('25916', 'Statistics', 'পরিসংখ্যান', 3, 'theory', 2, 0, '11'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 3, 'both', 2, 2, '11'),
('27011', 'Basic Workshop Practice', 'বেসিক ওয়ার্কশপ প্র্যাকটিস', 3, 'practical', 0, 1, '11'),
('28511', 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন', 3, 'practical', 0, 2, '11'),
('21141', 'Man Made Fibre & Filament', 'ম্যান মেইড ফাইবার অ্যান্ড ফিলামেন্ট', 4, 'theory', 2, 0, '11'),
('21142', 'Yarn Manufacturing-II', 'ইয়ার্ন ম্যানুফ্যাকচারিং-২', 4, 'both', 2, 2, '11'),
('21241', 'Fabric Manufacturing-II', 'ফেব্রিক ম্যানুফ্যাকচারিং-২', 4, 'both', 2, 2, '11'),
('21341', 'Wet Processing-I', 'ওয়েট প্রসেসিং-১', 4, 'both', 2, 2, '11'),
('21342', 'Sustainability in Textile Industry', 'টেক্সটাইল ইন্ডাস্ট্রিতে সাসটেইনেবিলিটি', 4, 'theory', 2, 0, '11'),
('21441', 'Apparel Manufacturing-I', 'অ্যাপারেল ম্যানুফ্যাকচারিং-১', 4, 'both', 2, 2, '11'),
('26811', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 4, 'both', 2, 1, '11'),
('21151', 'Textile Testing & Quality Control-I', 'টেক্সটাইল টেস্টিং অ্যান্ড কোয়ালিটি কন্ট্রোল-১', 5, 'both', 2, 2, '11'),
('21251', 'Fabric Structure & Design', 'ফেব্রিক স্ট্রাকচার অ্যান্ড ডিজাইন', 5, 'both', 2, 2, '11'),
('21351', 'Wet Processing-II', 'ওয়েট প্রসেসিং-২', 5, 'both', 2, 2, '11'),
('21451', 'Apparel Manufacturing-II', 'অ্যাপারেল ম্যানুফ্যাকচারিং-২', 5, 'both', 2, 2, '11'),
('21452', 'Compliance in Textile Industry', 'টেক্সটাইল ইন্ডাস্ট্রিতে কমপ্লায়েন্স', 5, 'theory', 2, 0, '11'),
('21861', 'General Maintenance & Utility Service', 'জেনারেল মেইনটেন্যান্স অ্যান্ড ইউটিলিটি সার্ভিস', 5, 'both', 2, 1, '11'),
('21161', 'Textile Testing & Quality Control-II', 'টেক্সটাইল টেস্টিং অ্যান্ড কোয়ালিটি কন্ট্রোল-২', 6, 'both', 2, 2, '11'),
('21162', 'Advanced Yarn Manufacturing-I', 'অ্যাডভান্সড ইয়ার্ন ম্যানুফ্যাকচারিং-১', 6, 'both', 2, 2, '11'),
('21163', 'Spinning Process Control', 'স্পিনিং প্রসেস কন্ট্রোল', 6, 'both', 2, 1, '11'),
('21164', 'Textile Calculation', 'টেক্সটাইল ক্যালকুলেশন', 6, 'both', 3, 0, '11'),
('21165', 'Application of Computer in Yarn Manufacturing', 'ইয়ার্ন ম্যানুফ্যাকচারিং-এ কম্পিউটার অ্যাপ্লিকেশন', 6, 'practical', 0, 2, '11'),
('25851', 'Principle of Marketing', 'মার্কেটিং-এর নীতিমালা', 6, 'theory', 2, 0, '11'),
('29041', 'Environmental Studies', 'পরিবেশ বিদ্যা', 6, 'both', 2, 1, '11'),
('21171', 'Advanced Yarn Manufacturing-II', 'অ্যাডভান্সড ইয়ার্ন ম্যানুফ্যাকচারিং-২', 7, 'both', 2, 2, '11'),
('21172', 'Special Yarn Production', 'স্পেশাল ইয়ার্ন প্রোডাকশন', 7, 'both', 2, 2, '11'),
('21173', 'Production Planning & Control', 'প্রোডাকশন প্ল্যানিং অ্যান্ড কন্ট্রোল', 7, 'theory', 2, 0, '11'),
('21862', 'Yarn Manufacturing Machinery and Maintenance', 'ইয়ার্ন ম্যানুফ্যাকচারিং মেশিনারি অ্যান্ড মেইনটেন্যান্স', 7, 'both', 2, 1, '11'),
('25842', 'Accounting & Cost Management', 'অ্যাকাউন্টিং অ্যান্ড কস্ট ম্যানেজমেন্ট', 7, 'both', 3, 0, '11'),
('25852', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 7, 'theory', 2, 0, '11'),
('25853', 'Innovation & Entrepreneurship', 'ইনোভেশন ও উদ্যোক্তা উন্নয়ন', 7, 'theory', 2, 0, '11'),
('21181', 'Industrial Training', 'ইন্ডাস্ট্রিয়াল ট্রেনিং', 8, 'practical', 0, 8, '11'),
('21182', 'Graduation Project Presentation', 'গ্র্যাজুয়েশন প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, '11'),
-- Fabric Manufacturing (12)
('21111', 'General Textile Processing-I', 'জেনারেল টেক্সটাইল প্রসেসিং-১', 1, 'both', 2, 1, '12'),
('25711', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, '12'),
('25712', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, '12'),
('25811', 'Social Science', 'সমাজ বিজ্ঞান', 1, 'theory', 2, 0, '12'),
('25812', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবন দক্ষতা উন্নয়ন', 1, 'practical', 0, 1, '12'),
('25911', 'Mathematics-I', 'গণিত-১', 1, 'both', 2, 2, '12'),
('25912', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 2, 2, '12'),
('25914', 'Chemistry-I', 'রসায়ন-১', 1, 'both', 2, 1, '12'),
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 2, 'practical', 0, 2, '12'),
('21121', 'General Textile Processing-II', 'জেনারেল টেক্সটাইল প্রসেসিং-২', 2, 'both', 2, 1, '12'),
('25721', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, '12'),
('25722', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, '12'),
('25921', 'Mathematics-II', 'গণিত-২', 2, 'both', 2, 2, '12'),
('25922', 'Physics-II', 'পদার্থবিজ্ঞান-২', 2, 'both', 2, 2, '12'),
('25924', 'Chemistry-II', 'রসায়ন-২', 2, 'both', 2, 1, '12'),
('21131', 'Natural Textile Fibre', 'ন্যাচারাল টেক্সটাইল ফাইবার', 3, 'theory', 2, 0, '12'),
('21132', 'Yarn Manufacturing-I', 'ইয়ার্ন ম্যানুফ্যাকচারিং-১', 3, 'both', 2, 2, '12'),
('21231', 'Fabric Manufacturing-I', 'ফেব্রিক ম্যানুফ্যাকচারিং-১', 3, 'both', 2, 2, '12'),
('25831', 'Business Communication', 'ব্যবসায় যোগাযোগ', 3, 'theory', 2, 0, '12'),
('25916', 'Statistics', 'পরিসংখ্যান', 3, 'theory', 2, 0, '12'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 3, 'both', 2, 2, '12'),
('27011', 'Basic Workshop Practice', 'বেসিক ওয়ার্কশপ প্র্যাকটিস', 3, 'practical', 0, 1, '12'),
('28511', 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন', 3, 'practical', 0, 2, '12'),
('21141', 'Man Made Fibre & Filament', 'ম্যান মেইড ফাইবার অ্যান্ড ফিলামেন্ট', 4, 'theory', 2, 0, '12'),
('21142', 'Yarn Manufacturing-II', 'ইয়ার্ন ম্যানুফ্যাকচারিং-২', 4, 'both', 2, 2, '12'),
('21241', 'Fabric Manufacturing-II', 'ফেব্রিক ম্যানুফ্যাকচারিং-২', 4, 'both', 2, 2, '12'),
('21341', 'Wet Processing-I', 'ওয়েট প্রসেসিং-১', 4, 'both', 2, 2, '12'),
('21342', 'Sustainability in Textile Industry', 'টেক্সটাইল ইন্ডাস্ট্রিতে সাসটেইনেবিলিটি', 4, 'theory', 2, 0, '12'),
('21441', 'Apparel Manufacturing-I', 'অ্যাপারেল ম্যানুফ্যাকচারিং-১', 4, 'both', 2, 2, '12'),
('26811', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 4, 'both', 2, 1, '12'),
('21151', 'Textile Testing & Quality Control-I', 'টেক্সটাইল টেস্টিং অ্যান্ড কোয়ালিটি কন্ট্রোল-১', 5, 'both', 2, 2, '12'),
('21251', 'Fabric Structure & Design', 'ফেব্রিক স্ট্রাকচার অ্যান্ড ডিজাইন', 5, 'both', 2, 2, '12'),
('21351', 'Wet Processing-II', 'ওয়েট প্রসেসিং-২', 5, 'both', 2, 2, '12'),
('21451', 'Apparel Manufacturing-II', 'অ্যাপারেল ম্যানুফ্যাকচারিং-২', 5, 'both', 2, 2, '12'),
('21452', 'Compliance in Textile Industry', 'টেক্সটাইল ইন্ডাস্ট্রিতে কমপ্লায়েন্স', 5, 'theory', 2, 0, '12'),
('21861', 'General Maintenance & Utility Service', 'জেনারেল মেইনটেন্যান্স অ্যান্ড ইউটিলিটি সার্ভিস', 5, 'both', 2, 1, '12'),
('21161', 'Textile Testing & Quality Control-II', 'টেক্সটাইল টেস্টিং অ্যান্ড কোয়ালিটি কন্ট্রোল-২', 6, 'both', 2, 2, '12'),
('21164', 'Textile Calculation', 'টেক্সটাইল ক্যালকুলেশন', 6, 'both', 3, 0, '12'),
('21261', 'Advanced Fabric Manufacturing-I', 'অ্যাডভান্সড ফেব্রিক ম্যানুফ্যাকচারিং-১', 6, 'both', 2, 2, '12'),
('21262', 'Advanced Fabric Structure & Design', 'অ্যাডভান্সড ফেব্রিক স্ট্রাকচার অ্যান্ড ডিজাইন', 6, 'both', 2, 1, '12'),
('21263', 'Application of Computer in Fabric Manufacturing', 'ফেব্রিক ম্যানুফ্যাকচারিং-এ কম্পিউটার অ্যাপ্লিকেশন', 6, 'practical', 0, 2, '12'),
('25851', 'Principle of Marketing', 'মার্কেটিং-এর নীতিমালা', 6, 'theory', 2, 0, '12'),
('29041', 'Environmental Studies', 'পরিবেশ বিদ্যা', 6, 'both', 2, 1, '12'),
('21173', 'Production Planning & Control', 'প্রোডাকশন প্ল্যানিং অ্যান্ড কন্ট্রোল', 7, 'theory', 2, 0, '12'),
('21271', 'Advanced Fabric Manufacturing-II', 'অ্যাডভান্সড ফেব্রিক ম্যানুফ্যাকচারিং-২', 7, 'both', 2, 2, '12'),
('21272', 'Technical Textiles', 'টেকনিক্যাল টেক্সটাইলস', 7, 'both', 2, 2, '12'),
('21863', 'Fabric Manufacturing Machinery and Maintenance', 'ফেব্রিক ম্যানুফ্যাকচারিং মেশিনারি অ্যান্ড মেইনটেন্যান্স', 7, 'both', 2, 1, '12'),
('25842', 'Accounting & Cost Management', 'অ্যাকাউন্টিং অ্যান্ড কস্ট ম্যানেজমেন্ট', 7, 'both', 3, 0, '12'),
('25852', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 7, 'theory', 2, 0, '12'),
('25853', 'Innovation & Entrepreneurship', 'ইনোভেশন ও উদ্যোক্তা উন্নয়ন', 7, 'theory', 2, 0, '12'),
('21281', 'Industrial Training', 'ইন্ডাস্ট্রিয়াল ট্রেনিং', 8, 'practical', 0, 8, '12'),
('21282', 'Graduation Project Presentation', 'গ্র্যাজুয়েশন প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, '12'),
-- Wet Processing (13)
('21111', 'General Textile Processing-I', 'জেনারেল টেক্সটাইল প্রসেসিং-১', 1, 'both', 2, 1, '13'),
('25711', 'Bangla-I', 'বাংলা-১', 1, 'theory', 2, 0, '13'),
('25712', 'English-I', 'ইংরেজি-১', 1, 'theory', 2, 0, '13'),
('25811', 'Social Science', 'সমাজ বিজ্ঞান', 1, 'theory', 2, 0, '13'),
('25812', 'Physical Education & Life Skills Development', 'শারীরিক শিক্ষা ও জীবন দক্ষতা উন্নয়ন', 1, 'practical', 0, 1, '13'),
('25911', 'Mathematics-I', 'গণিত-১', 1, 'both', 2, 2, '13'),
('25912', 'Physics-I', 'পদার্থবিজ্ঞান-১', 1, 'both', 2, 2, '13'),
('25914', 'Chemistry-I', 'রসায়ন-১', 1, 'both', 2, 1, '13'),
('21011', 'Engineering Drawing', 'ইঞ্জিনিয়ারিং ড্রয়িং', 2, 'practical', 0, 2, '13'),
('21121', 'General Textile Processing-II', 'জেনারেল টেক্সটাইল প্রসেসিং-২', 2, 'both', 2, 1, '13'),
('25721', 'Bangla-II', 'বাংলা-২', 2, 'theory', 2, 0, '13'),
('25722', 'English-II', 'ইংরেজি-২', 2, 'theory', 2, 0, '13'),
('25921', 'Mathematics-II', 'গণিত-২', 2, 'both', 2, 2, '13'),
('25922', 'Physics-II', 'পদার্থবিজ্ঞান-২', 2, 'both', 2, 2, '13'),
('25924', 'Chemistry-II', 'রসায়ন-২', 2, 'both', 2, 1, '13'),
('21131', 'Natural Textile Fibre', 'ন্যাচারাল টেক্সটাইল ফাইবার', 3, 'theory', 2, 0, '13'),
('21132', 'Yarn Manufacturing-I', 'ইয়ার্ন ম্যানুফ্যাকচারিং-১', 3, 'both', 2, 2, '13'),
('21231', 'Fabric Manufacturing-I', 'ফেব্রিক ম্যানুফ্যাকচারিং-১', 3, 'both', 2, 2, '13'),
('25831', 'Business Communication', 'ব্যবসায় যোগাযোগ', 3, 'theory', 2, 0, '13'),
('25916', 'Statistics', 'পরিসংখ্যান', 3, 'theory', 2, 0, '13'),
('26711', 'Basic Electricity', 'বেসিক ইলেকট্রিসিটি', 3, 'both', 2, 2, '13'),
('27011', 'Basic Workshop Practice', 'বেসিক ওয়ার্কশপ প্র্যাকটিস', 3, 'practical', 0, 1, '13'),
('28511', 'Computer Office Application', 'কম্পিউটার অফিস অ্যাপ্লিকেশন', 3, 'practical', 0, 2, '13'),
('21141', 'Man Made Fibre & Filament', 'ম্যান মেইড ফাইবার অ্যান্ড ফিলামেন্ট', 4, 'theory', 2, 0, '13'),
('21142', 'Yarn Manufacturing-II', 'ইয়ার্ন ম্যানুফ্যাকচারিং-২', 4, 'both', 2, 2, '13'),
('21241', 'Fabric Manufacturing-II', 'ফেব্রিক ম্যানুফ্যাকচারিং-২', 4, 'both', 2, 2, '13'),
('21341', 'Wet Processing-I', 'ওয়েট প্রসেসিং-১', 4, 'both', 2, 2, '13'),
('21342', 'Sustainability in Textile Industry', 'টেক্সটাইল ইন্ডাস্ট্রিতে সাসটেইনেবিলিটি', 4, 'theory', 2, 0, '13'),
('21441', 'Apparel Manufacturing-I', 'অ্যাপারেল ম্যানুফ্যাকচারিং-১', 4, 'both', 2, 2, '13'),
('26811', 'Basic Electronics', 'বেসিক ইলেকট্রনিক্স', 4, 'both', 2, 1, '13'),
('21151', 'Textile Testing & Quality Control-I', 'টেক্সটাইল টেস্টিং অ্যান্ড কোয়ালিটি কন্ট্রোল-১', 5, 'both', 2, 2, '13'),
('21251', 'Fabric Structure & Design', 'ফেব্রিক স্ট্রাকচার অ্যান্ড ডিজাইন', 5, 'both', 2, 2, '13'),
('21351', 'Wet Processing-II', 'ওয়েট প্রসেসিং-২', 5, 'both', 2, 2, '13'),
('21451', 'Apparel Manufacturing-II', 'অ্যাপারেল ম্যানুফ্যাকচারিং-২', 5, 'both', 2, 2, '13'),
('21452', 'Compliance in Textile Industry', 'টেক্সটাইল ইন্ডাস্ট্রিতে কমপ্লায়েন্স', 5, 'theory', 2, 0, '13'),
('21861', 'General Maintenance & Utility Service', 'জেনারেল মেইনটেন্যান্স অ্যান্ড ইউটিলিটি সার্ভিস', 5, 'both', 2, 1, '13'),
('21161', 'Textile Testing & Quality Control-II', 'টেক্সটাইল টেস্টিং অ্যান্ড কোয়ালিটি কন্ট্রোল-২', 6, 'both', 2, 2, '13'),
('21362', 'Advanced Wet Processing-I', 'অ্যাডভান্সড ওয়েট প্রসেসিং-১', 6, 'both', 2, 1, '13'),
('21363', 'Textiles Printing', 'টেক্সটাইলস প্রিন্টিং', 6, 'both', 2, 1, '13'),
('21364', 'Textile Finishing', 'টেক্সটাইল ফিনিশিং', 6, 'both', 2, 1, '13'),
('21365', 'Application of Computer in Textile Wet Processing', 'টেক্সটাইল ওয়েট প্রসেসিং-এ কম্পিউটার অ্যাপ্লিকেশন', 6, 'practical', 0, 2, '13'),
('25851', 'Principle of Marketing', 'মার্কেটিং-এর নীতিমালা', 6, 'theory', 2, 0, '13'),
('29041', 'Environmental Studies', 'পরিবেশ বিদ্যা', 6, 'both', 2, 1, '13'),
('21173', 'Production Planning & Control', 'প্রোডাকশন প্ল্যানিং অ্যান্ড কন্ট্রোল', 7, 'theory', 2, 0, '13'),
('21371', 'Advanced Wet Processing-II', 'অ্যাডভান্সড ওয়েট প্রসেসিং-২', 7, 'both', 2, 1, '13'),
('21372', 'Textile Design & Color', 'টেক্সটাইল ডিজাইন অ্যান্ড কালার', 7, 'both', 2, 1, '13'),
('21373', 'Advanced Printing & Finishing', 'অ্যাডভান্সড প্রিন্টিং অ্যান্ড ফিনিশিং', 7, 'both', 2, 1, '13'),
('21873', 'Wet Process Machinery and Maintenance', 'ওয়েট প্রসেস মেশিনারি অ্যান্ড মেইনটেন্যান্স', 7, 'both', 2, 1, '13'),
('25842', 'Accounting & Cost Management', 'অ্যাকাউন্টিং অ্যান্ড কস্ট ম্যানেজমেন্ট', 7, 'both', 3, 0, '13'),
('25852', 'Industrial Management', 'শিল্প ব্যবস্থাপনা', 7, 'theory', 2, 0, '13'),
('25853', 'Innovation & Entrepreneurship', 'ইনোভেশন ও উদ্যোক্তা উন্নয়ন', 7, 'theory', 2, 0, '13'),
('21381', 'Industrial Training', 'ইন্ডাস্ট্রিয়াল ট্রেনিং', 8, 'practical', 0, 8, '13'),
('21382', 'Graduation Project Presentation', 'গ্র্যাজুয়েশন প্রজেক্ট প্রেজেন্টেশন', 8, 'practical', 0, 4, '13')
ON CONFLICT (code, technology) DO NOTHING;

-- Insert missing technologies
INSERT INTO public.technologies (code, name, name_bn, category, is_active)
VALUES 
  ('64', 'Civil Technology', 'সিভিল টেকনোলজি', 'Engineering', true),
  ('70', 'Mechanical Technology', 'মেকানিক্যাল টেকনোলজি', 'Engineering', true),
  ('67', 'Electrical Technology', 'ইলেকট্রিক্যাল টেকনোলজি', 'Engineering', true),
  ('11', 'Yarn Manufacturing', 'ইয়ার্ন ম্যানুফ্যাকচারিং', 'Textile', true),
  ('12', 'Fabric Manufacturing', 'ফেব্রিক ম্যানুফ্যাকচারিং', 'Textile', true),
  ('13', 'Wet Processing', 'ওয়েট প্রসেসিং', 'Textile', true)
ON CONFLICT (code) DO NOTHING;

-- 20260118101543_68cca223-15df-4c7c-a343-26f163a6b21d.sql
-- Create fees table for fee management
CREATE TABLE public.fees (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  technology_code TEXT NOT NULL,
  semester INT NOT NULL,
  batch TEXT,
  fee_type TEXT NOT NULL, -- 'tuition', 'semester', 'exam', 'lab', 'admission', 'other'
  amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  description TEXT,
  academic_year TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create student_fees for tracking student fee payments
CREATE TABLE public.student_fees (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  fee_id UUID NOT NULL REFERENCES public.fees(id) ON DELETE CASCADE,
  amount_due DECIMAL(10,2) NOT NULL DEFAULT 0,
  amount_paid DECIMAL(10,2) NOT NULL DEFAULT 0,
  due_date DATE,
  paid_date DATE,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'partial', 'paid', 'overdue'
  payment_method TEXT, -- 'cash', 'bank', 'mobile_banking', 'online'
  transaction_id TEXT,
  notes TEXT,
  recorded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create payments table for payment history
CREATE TABLE public.payments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_fee_id UUID NOT NULL REFERENCES public.student_fees(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  amount DECIMAL(10,2) NOT NULL,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL, -- 'cash', 'bank', 'mobile_banking', 'online'
  transaction_id TEXT,
  receipt_number TEXT,
  notes TEXT,
  recorded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- RLS Policies for fees
CREATE POLICY "Authenticated users can view fees" 
ON public.fees FOR SELECT 
USING (auth.uid() IS NOT NULL);

CREATE POLICY "Teachers and admins can insert fees" 
ON public.fees FOR INSERT 
WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Teachers and admins can update fees" 
ON public.fees FOR UPDATE 
USING (auth.uid() IS NOT NULL);

-- RLS Policies for student_fees
CREATE POLICY "Users can view their own fees or teachers can view all" 
ON public.student_fees FOR SELECT 
USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM students s WHERE s.id = student_id AND s.profile_id = (SELECT id FROM profiles WHERE user_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  )
);

CREATE POLICY "Teachers can insert student fees" 
ON public.student_fees FOR INSERT 
WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
);

CREATE POLICY "Teachers can update student fees" 
ON public.student_fees FOR UPDATE 
USING (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
);

-- RLS Policies for payments
CREATE POLICY "Users can view their own payments or teachers can view all" 
ON public.payments FOR SELECT 
USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM students s WHERE s.id = student_id AND s.profile_id = (SELECT id FROM profiles WHERE user_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  )
);

CREATE POLICY "Teachers can insert payments" 
ON public.payments FOR INSERT 
WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
);

-- Add triggers for updated_at
CREATE TRIGGER update_fees_updated_at
BEFORE UPDATE ON public.fees
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_student_fees_updated_at
BEFORE UPDATE ON public.student_fees
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- 20260118102721_fec27960-e2f7-4694-b3c6-f32d6f92db6f.sql
-- Create an Enum for Roles
CREATE TYPE public.app_role AS ENUM ('admin', 'teacher', 'student', 'accountant');

-- Set Up the user_roles Table
CREATE TABLE public.user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID ,
    role app_role NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    UNIQUE (user_id, role)
);

-- Enable Row-Level Security on user_roles
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Create a Security Definer Function to check roles
CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;

-- Create a function to get user role (for frontend use)
CREATE OR REPLACE FUNCTION public.get_user_role(_user_id UUID)
RETURNS app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.user_roles
  WHERE user_id = _user_id
  LIMIT 1
$$;

-- RLS Policies for user_roles table
-- Only admins can view all roles
CREATE POLICY "Admins can view all user roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR user_id = auth.uid());

-- Only admins can insert new roles
CREATE POLICY "Admins can insert user roles"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Only admins can update roles
CREATE POLICY "Admins can update user roles"
ON public.user_roles
FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- Only admins can delete roles
CREATE POLICY "Admins can delete user roles"
ON public.user_roles
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- 20260118104151_2a405c65-dcc7-4400-8a3c-50649dde4771.sql
-- Allow admins to insert teachers
CREATE POLICY "Admins can insert teachers"
ON public.teachers
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins to delete teachers
CREATE POLICY "Admins can delete teachers"
ON public.teachers
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- Allow admins to manage students (insert)
CREATE POLICY "Admins can insert students"
ON public.students
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins to delete students
CREATE POLICY "Admins can delete students"
ON public.students
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- Allow admins to insert profiles
CREATE POLICY "Admins can insert profiles"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Allow admins to view all profiles
CREATE POLICY "Admins can view all profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- 20260118110722_45c64e15-ab2a-4daf-a0f0-267e95d20c01.sql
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

-- 20260118115027_248b7c80-ab16-4641-be47-69532eb03e7a.sql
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

-- 20260118115443_7c5f137b-e0cc-4d58-ad44-753411954f7a.sql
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

-- 20260118120126_9581a3bc-3b06-42af-857a-80efc3ab6d5b.sql
-- Fix 1: Drop existing and recreate admin access to profiles table
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles"
ON public.profiles FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Fix 2: Add admin access to students table  
DROP POLICY IF EXISTS "Admins can view all students" ON public.students;
CREATE POLICY "Admins can view all students"
ON public.students FOR SELECT
USING (has_role(auth.uid(), 'admin'));

-- Fix 3: Add admin and accountant access to payments
DROP POLICY IF EXISTS "Users can view their own payments or teachers can view all" ON public.payments;
DROP POLICY IF EXISTS "Users can view own payments or staff can view all" ON public.payments;

CREATE POLICY "Users can view own payments or staff can view all"
ON public.payments FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = payments.student_id AND p.user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix 4: Add admin and accountant access to student_fees
DROP POLICY IF EXISTS "Users can view their own fees or teachers can view all" ON public.student_fees;
DROP POLICY IF EXISTS "Users can view own fees or staff can view all" ON public.student_fees;

CREATE POLICY "Users can view own fees or staff can view all"
ON public.student_fees FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = student_fees.student_id AND p.user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix 5: Add accountant INSERT/UPDATE permissions for student_fees
DROP POLICY IF EXISTS "Teachers can insert student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Teachers can update student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Staff can insert student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Staff can update student fees" ON public.student_fees;

CREATE POLICY "Staff can insert student fees"
ON public.student_fees FOR INSERT
WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

CREATE POLICY "Staff can update student fees"
ON public.student_fees FOR UPDATE
USING (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

-- Fix 6: Add accountant permissions for payments
DROP POLICY IF EXISTS "Teachers can insert payments" ON public.payments;
DROP POLICY IF EXISTS "Staff can insert payments" ON public.payments;

CREATE POLICY "Staff can insert payments"
ON public.payments FOR INSERT
WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'teacher')
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

-- 20260118120225_804bea29-1908-48b2-8df8-3d671074e399.sql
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

-- 20260118120326_2d470267-1a14-4e37-b9f4-d3136507d1a4.sql
-- Fix Error 1: Remove teacher access from payments - only admin/accountant/student (own)
DROP POLICY IF EXISTS "Users can view own payments or staff can view all" ON public.payments;

CREATE POLICY "Students view own payments, admin and accountant view all"
ON public.payments FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    -- Student can view their own payments
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = payments.student_id AND p.user_id = auth.uid()
    )
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix Error 2: Remove teacher access from student_fees - only admin/accountant/student (own)
DROP POLICY IF EXISTS "Users can view own fees or staff can view all" ON public.student_fees;

CREATE POLICY "Students view own fees, admin and accountant view all"
ON public.student_fees FOR SELECT
USING (
  auth.uid() IS NOT NULL AND (
    -- Student can view their own fees
    EXISTS (
      SELECT 1 FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = student_fees.student_id AND p.user_id = auth.uid()
    )
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'accountant')
  )
);

-- Fix: Remove teacher INSERT/UPDATE from student_fees - only admin/accountant
DROP POLICY IF EXISTS "Staff can insert student fees" ON public.student_fees;
DROP POLICY IF EXISTS "Staff can update student fees" ON public.student_fees;

CREATE POLICY "Admin and accountant can insert student fees"
ON public.student_fees FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

CREATE POLICY "Admin and accountant can update student fees"
ON public.student_fees FOR UPDATE
USING (
  has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

-- Fix: Remove teacher INSERT from payments - only admin/accountant
DROP POLICY IF EXISTS "Staff can insert payments" ON public.payments;

CREATE POLICY "Admin and accountant can insert payments"
ON public.payments FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'accountant')
);

-- 20260119030845_c32972b7-05c6-4be4-97d9-8534abe932ae.sql
-- =============================================
-- ROUTINE MANAGEMENT SYSTEM
-- =============================================

-- Create routines table for class schedules
CREATE TABLE public.routines (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  batch_id TEXT NOT NULL,
  technology_code TEXT NOT NULL,
  semester INTEGER NOT NULL CHECK (semester >= 1 AND semester <= 8),
  subject_id UUID REFERENCES public.subjects(id) ON DELETE CASCADE,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  day_of_week INTEGER NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6), -- 0=Sunday, 6=Saturday
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room_number TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT valid_time_range CHECK (end_time > start_time)
);

-- Enable RLS
ALTER TABLE public.routines ENABLE ROW LEVEL SECURITY;

-- RLS Policies for routines
CREATE POLICY "Teachers can view routines" ON public.routines
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'teacher') OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Students can view routines" ON public.routines
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'student'));

CREATE POLICY "Teachers and admins can manage routines" ON public.routines
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'teacher') OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'teacher') OR public.has_role(auth.uid(), 'admin'));

-- =============================================
-- TEACHER ATTENDANCE (CHECK-IN/OUT) SYSTEM
-- =============================================

CREATE TABLE public.teacher_attendance (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE CASCADE NOT NULL,
  routine_id UUID REFERENCES public.routines(id) ON DELETE CASCADE NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in_time TIMESTAMP WITH TIME ZONE,
  check_out_time TIMESTAMP WITH TIME ZONE,
  scheduled_start TIME NOT NULL,
  scheduled_end TIME NOT NULL,
  punctuality_score INTEGER DEFAULT 0, -- -ve for late, 0 for on-time, +ve for early (minutes)
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'checked_in', 'checked_out', 'absent')),
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(teacher_id, routine_id, date)
);

-- Enable RLS
ALTER TABLE public.teacher_attendance ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Teachers can view own attendance" ON public.teacher_attendance
  FOR SELECT TO authenticated
  USING (
    teacher_id IN (SELECT id FROM public.teachers WHERE profile_id = (SELECT id FROM public.profiles WHERE user_id = auth.uid()))
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE POLICY "Teachers can manage own attendance" ON public.teacher_attendance
  FOR ALL TO authenticated
  USING (
    teacher_id IN (SELECT id FROM public.teachers WHERE profile_id = (SELECT id FROM public.profiles WHERE user_id = auth.uid()))
  )
  WITH CHECK (
    teacher_id IN (SELECT id FROM public.teachers WHERE profile_id = (SELECT id FROM public.profiles WHERE user_id = auth.uid()))
  );

CREATE POLICY "Admins can manage all attendance" ON public.teacher_attendance
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =============================================
-- NOTIFICATION SYSTEM
-- =============================================

CREATE TABLE public.notifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL, --  indirectly via profiles
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('class_reminder', 'fee_reminder', 'result_published', 'attendance_alert', 'general')),
  reference_id UUID, -- Can reference routine_id, fee_id, etc.
  reference_type TEXT, -- 'routine', 'fee', 'result', etc.
  is_read BOOLEAN DEFAULT false,
  scheduled_for TIMESTAMP WITH TIME ZONE,
  sent_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view own notifications" ON public.notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can update own notifications" ON public.notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "System can create notifications" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- =============================================
-- FEE HEADS TABLE (Detailed fee structure)
-- =============================================

CREATE TABLE public.fee_heads (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  name_bn TEXT NOT NULL,
  description TEXT,
  category TEXT CHECK (category IN ('admission', 'recurring', 'exam', 'miscellaneous')),
  is_active BOOLEAN DEFAULT true,
  display_order INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.fee_heads ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Everyone can view fee heads" ON public.fee_heads
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins and accountants can manage fee heads" ON public.fee_heads
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'accountant'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'accountant'));

-- =============================================
-- TECHNOLOGY FEE STRUCTURE (Group A/B pricing)
-- =============================================

CREATE TABLE public.technology_fee_structure (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  technology_code TEXT NOT NULL,
  fee_group TEXT NOT NULL CHECK (fee_group IN ('A', 'B')), -- Group A or B
  admission_fee NUMERIC NOT NULL DEFAULT 6000,
  lab_dev_fee NUMERIC NOT NULL DEFAULT 6000,
  semester_fee NUMERIC NOT NULL DEFAULT 12700,
  monthly_fee NUMERIC NOT NULL DEFAULT 1800,
  total_package NUMERIC NOT NULL DEFAULT 200000,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(technology_code)
);

-- Enable RLS
ALTER TABLE public.technology_fee_structure ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Everyone can view fee structure" ON public.technology_fee_structure
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins can manage fee structure" ON public.technology_fee_structure
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =============================================
-- SCHOLARSHIP/WAIVER TABLE
-- =============================================

CREATE TABLE public.scholarships (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  min_gpa NUMERIC NOT NULL,
  max_gpa NUMERIC NOT NULL,
  waiver_percentage INTEGER NOT NULL CHECK (waiver_percentage >= 0 AND waiver_percentage <= 100),
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.scholarships ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Everyone can view scholarships" ON public.scholarships
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "Admins can manage scholarships" ON public.scholarships
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =============================================
-- STUDENT SCHOLARSHIPS (Applied waivers)
-- =============================================

CREATE TABLE public.student_scholarships (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
  scholarship_id UUID REFERENCES public.scholarships(id) ON DELETE CASCADE NOT NULL,
  admission_gpa NUMERIC NOT NULL,
  applied_percentage INTEGER NOT NULL,
  approved_by UUID,
  approved_at TIMESTAMP WITH TIME ZONE,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(student_id, scholarship_id)
);

-- Enable RLS
ALTER TABLE public.student_scholarships ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Students can view own scholarships" ON public.student_scholarships
  FOR SELECT TO authenticated
  USING (
    student_id IN (SELECT id FROM public.students WHERE profile_id = (SELECT id FROM public.profiles WHERE user_id = auth.uid()))
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'accountant')
    OR public.has_role(auth.uid(), 'teacher')
  );

CREATE POLICY "Admins can manage scholarships" ON public.student_scholarships
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'accountant'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'accountant'));

-- =============================================
-- TEACHER PERFORMANCE SCORES (Aggregated)
-- =============================================

CREATE TABLE public.teacher_performance (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE CASCADE NOT NULL,
  period_type TEXT NOT NULL CHECK (period_type IN ('daily', 'weekly', 'monthly')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  student_performance_score NUMERIC DEFAULT 0, -- Based on avg marks
  student_attendance_score NUMERIC DEFAULT 0, -- Based on student attendance in their classes
  punctuality_score NUMERIC DEFAULT 0, -- Based on check-in times
  overall_score NUMERIC DEFAULT 0,
  total_classes INTEGER DEFAULT 0,
  classes_taken INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(teacher_id, period_type, period_start)
);

-- Enable RLS
ALTER TABLE public.teacher_performance ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Teachers can view own performance" ON public.teacher_performance
  FOR SELECT TO authenticated
  USING (
    teacher_id IN (SELECT id FROM public.teachers WHERE profile_id = (SELECT id FROM public.profiles WHERE user_id = auth.uid()))
    OR public.has_role(auth.uid(), 'admin')
  );

CREATE POLICY "Admins can manage performance" ON public.teacher_performance
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- =============================================
-- TRIGGERS FOR updated_at
-- =============================================

CREATE TRIGGER update_routines_updated_at
  BEFORE UPDATE ON public.routines
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_teacher_attendance_updated_at
  BEFORE UPDATE ON public.teacher_attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_fee_heads_updated_at
  BEFORE UPDATE ON public.fee_heads
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_technology_fee_structure_updated_at
  BEFORE UPDATE ON public.technology_fee_structure
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_scholarships_updated_at
  BEFORE UPDATE ON public.scholarships
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_student_scholarships_updated_at
  BEFORE UPDATE ON public.student_scholarships
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_teacher_performance_updated_at
  BEFORE UPDATE ON public.teacher_performance
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- =============================================
-- ENABLE REALTIME FOR NOTIFICATIONS
-- =============================================

ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;

-- 20260203085546_0439eca5-4dbd-499c-b5c7-8c00188645e0.sql
-- Allow users to delete their own notifications
CREATE POLICY "Users can delete own notifications" 
ON public.notifications 
FOR DELETE 
USING (user_id = auth.uid());

-- 20260206013234_dc134540-14fb-400b-b84b-425fedeadf82.sql
-- Fix: Remove permissive INSERT policy that allows any user to create notifications for anyone
-- This was a security vulnerability allowing spam and social engineering attacks

-- Drop the vulnerable policy
DROP POLICY IF EXISTS "System can create notifications" ON public.notifications;

-- Create a secure policy that only allows admins to create notifications
CREATE POLICY "Admins can create notifications"
ON public.notifications FOR INSERT
TO authenticated
WITH CHECK (has_role(auth.uid(), 'admin'));

-- 20260301150511_e7097783-5879-4a3f-93e0-88e50adf8412.sql

-- =============================================
-- FIX 1: profiles - Restrict teacher access to only assigned students' profiles
-- =============================================

-- Drop the overly broad teacher SELECT policy
DROP POLICY IF EXISTS "Teachers can view all profiles" ON public.profiles;

-- Teachers can only view profiles of students they are assigned to teach
CREATE POLICY "Teachers can view assigned student profiles"
ON public.profiles
FOR SELECT
USING (
  -- Teachers can view their own profile
  auth.uid() = user_id
  OR
  -- Teachers can view profiles of students in classes they teach
  (
    has_role(auth.uid(), 'teacher'::app_role)
    AND id IN (
      SELECT s.profile_id FROM students s
      WHERE s.id IN (
        SELECT am.student_id FROM assessment_marks am
        WHERE am.teacher_id IN (
          SELECT t.id FROM teachers t
          WHERE t.profile_id IN (
            SELECT p.id FROM profiles p WHERE p.user_id = auth.uid()
          )
        )
      )
      OR s.id IN (
        SELECT att.student_id FROM attendance att
        WHERE att.recorded_by IN (
          SELECT t.id FROM teachers t
          WHERE t.profile_id IN (
            SELECT p2.id FROM profiles p2 WHERE p2.user_id = auth.uid()
          )
        )
      )
      OR s.technology IN (
        SELECT tsa.technology_code FROM teacher_subject_assignments tsa
        WHERE tsa.is_active = true
        AND tsa.teacher_id IN (
          SELECT t.id FROM teachers t
          WHERE t.profile_id IN (
            SELECT p3.id FROM profiles p3 WHERE p3.user_id = auth.uid()
          )
        )
        AND s.semester = tsa.semester
      )
    )
  )
);

-- =============================================
-- FIX 2: students - Replace teacher ALL with scoped SELECT only
-- =============================================

-- Drop overly broad teacher ALL and SELECT policies
DROP POLICY IF EXISTS "Teachers can manage students" ON public.students;
DROP POLICY IF EXISTS "Teachers can view all students" ON public.students;

-- Teachers can only VIEW students in their assigned technology/semester
CREATE POLICY "Teachers can view assigned students"
ON public.students
FOR SELECT
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND EXISTS (
    SELECT 1 FROM teacher_subject_assignments tsa
    JOIN teachers t ON t.id = tsa.teacher_id
    WHERE t.profile_id IN (
      SELECT p.id FROM profiles p WHERE p.user_id = auth.uid()
    )
    AND tsa.is_active = true
    AND tsa.technology_code = students.technology
    AND tsa.semester = students.semester
  )
);

-- Teachers can INSERT students (needed for student registration by teachers)
CREATE POLICY "Teachers can insert students"
ON public.students
FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'teacher'::app_role)
);

-- Teachers can UPDATE students they are assigned to
CREATE POLICY "Teachers can update assigned students"
ON public.students
FOR UPDATE
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND EXISTS (
    SELECT 1 FROM teacher_subject_assignments tsa
    JOIN teachers t ON t.id = tsa.teacher_id
    WHERE t.profile_id IN (
      SELECT p.id FROM profiles p WHERE p.user_id = auth.uid()
    )
    AND tsa.is_active = true
    AND tsa.technology_code = students.technology
    AND tsa.semester = students.semester
  )
);

-- =============================================
-- FIX 3: student_fees - Remove teacher access
-- =============================================

-- Drop the existing SELECT policy that may allow teacher access
DROP POLICY IF EXISTS "Students view own fees, admin and accountant view all" ON public.student_fees;

-- Recreate with NO teacher access
CREATE POLICY "Students view own fees, admin and accountant view all"
ON public.student_fees
FOR SELECT
USING (
  auth.uid() IS NOT NULL
  AND (
    EXISTS (
      SELECT 1
      FROM students s
      JOIN profiles p ON p.id = s.profile_id
      WHERE s.id = student_fees.student_id
      AND p.user_id = auth.uid()
    )
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'accountant'::app_role)
  )
);


-- 20260301152356_2499d1c9-04b5-4da3-b903-2ab71295aa14.sql

-- 1. Create a security definer helper to verify student ownership (prevents complex inline joins)
CREATE OR REPLACE FUNCTION public.is_student_owner(_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE s.id = _student_id
      AND p.user_id = auth.uid()
  )
$$;

-- 2. FIX: students table - Remove overly permissive teacher INSERT policy (only admins should add students)
DROP POLICY IF EXISTS "Teachers can insert students" ON public.students;

-- 3. FIX: student_fees - Replace inline join with security definer function for robust student check
DROP POLICY IF EXISTS "Students view own fees, admin and accountant view all" ON public.student_fees;
CREATE POLICY "Students view own fees, admin and accountant view all"
ON public.student_fees
FOR SELECT
USING (
  auth.uid() IS NOT NULL
  AND (
    public.is_student_owner(student_id)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'accountant'::app_role)
  )
);

-- 4. FIX: payments - Replace inline join with security definer function for robust student check
DROP POLICY IF EXISTS "Students view own payments, admin and accountant view all" ON public.payments;
CREATE POLICY "Students view own payments, admin and accountant view all"
ON public.payments
FOR SELECT
USING (
  auth.uid() IS NOT NULL
  AND (
    public.is_student_owner(student_id)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'accountant'::app_role)
  )
);

-- 5. FIX: profiles - Add accountant SELECT policy (needed for fee management, scoped to students only)
DROP POLICY IF EXISTS "Accountants can view student profiles" ON public.profiles;
CREATE POLICY "Accountants can view student profiles"
ON public.profiles
FOR SELECT
USING (
  has_role(auth.uid(), 'accountant'::app_role)
  AND role = 'student'
);


-- 20260302031324_9d26a7eb-764b-4254-b3fa-5c85e2dd61ee.sql

-- 1. Add deadline to fees table
ALTER TABLE public.fees ADD COLUMN IF NOT EXISTS deadline date;

-- 2. Add waiver & restriction fields to student_fees
ALTER TABLE public.student_fees ADD COLUMN IF NOT EXISTS waiver_percentage numeric DEFAULT 0;
ALTER TABLE public.student_fees ADD COLUMN IF NOT EXISTS original_amount numeric DEFAULT 0;
ALTER TABLE public.student_fees ADD COLUMN IF NOT EXISTS is_restricted boolean DEFAULT false;

-- 3. Create ledger_entries table for revenue/expense tracking
CREATE TABLE public.ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  entry_type text NOT NULL,
  category text NOT NULL,
  description text,
  amount numeric NOT NULL DEFAULT 0,
  reference_id uuid,
  reference_type text,
  recorded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Validation trigger for entry_type
CREATE OR REPLACE FUNCTION public.validate_ledger_entry_type()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.entry_type NOT IN ('revenue', 'expense') THEN
    RAISE EXCEPTION 'entry_type must be revenue or expense';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_ledger_entry_type_trigger
BEFORE INSERT OR UPDATE ON public.ledger_entries
FOR EACH ROW EXECUTE FUNCTION public.validate_ledger_entry_type();

-- Auto-update timestamp
CREATE TRIGGER update_ledger_entries_updated_at
BEFORE UPDATE ON public.ledger_entries
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Enable RLS
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;

-- RLS policies for ledger
CREATE POLICY "Admin and accountant can manage ledger"
ON public.ledger_entries FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'accountant'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'accountant'::app_role));

CREATE POLICY "Admin and accountant can view ledger"
ON public.ledger_entries FOR SELECT
USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'accountant'::app_role));


-- 20260303025210_223f74b8-2fdb-4ccb-9e5d-04b673f72715.sql
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS admission_gpa numeric DEFAULT NULL;

-- 20260305042504_6e831158-5688-41ab-bd5a-e10b83650aa7.sql

-- Allow admins to update teachers
CREATE POLICY "Admins can update teachers"
ON public.teachers
FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Allow admins to update students
CREATE POLICY "Admins can update students"
ON public.students
FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));


-- 20260305043012_e4aefb5e-ba9b-487f-bbc3-c94abbe36eab.sql

-- Create a security definer function to get current user's profile id
CREATE OR REPLACE FUNCTION public.get_my_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.profiles WHERE user_id = auth.uid() LIMIT 1
$$;

-- Create a security definer function to get current user's teacher id
CREATE OR REPLACE FUNCTION public.get_my_teacher_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id FROM public.teachers t
  JOIN public.profiles p ON p.id = t.profile_id
  WHERE p.user_id = auth.uid()
  LIMIT 1
$$;

-- Drop the problematic policy
DROP POLICY IF EXISTS "Teachers can view assigned student profiles" ON public.profiles;

-- Recreate without recursion
CREATE POLICY "Teachers can view assigned student profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
  OR (
    has_role(auth.uid(), 'teacher'::app_role)
    AND id IN (
      SELECT s.profile_id
      FROM students s
      WHERE s.id IN (
        SELECT am.student_id FROM assessment_marks am
        WHERE am.teacher_id = public.get_my_teacher_id()
      )
      OR s.id IN (
        SELECT att.student_id FROM attendance att
        WHERE att.recorded_by = public.get_my_teacher_id()
      )
      OR EXISTS (
        SELECT 1 FROM teacher_subject_assignments tsa
        WHERE tsa.is_active = true
          AND tsa.teacher_id = public.get_my_teacher_id()
          AND tsa.technology_code = s.technology
          AND tsa.semester = s.semester
      )
    )
  )
);


-- 20260305043808_b7e89d5d-9843-40d0-9f08-9bea8ad8b288.sql

-- Fix infinite recursion: replace all policies that cross-reference profiles with SECURITY DEFINER functions

-- 1. Drop all problematic policies on profiles
DROP POLICY IF EXISTS "Teachers can view assigned student profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Accountants can view student profiles" ON public.profiles;

-- 2. Recreate profiles policies WITHOUT cross-table references
CREATE POLICY "Users can view their own profile" ON public.profiles
FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Admins can view all profiles" ON public.profiles
FOR SELECT USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Accountants can view student profiles" ON public.profiles
FOR SELECT USING (has_role(auth.uid(), 'accountant'::app_role) AND role = 'student');

-- Teachers can view their own profile + profiles of students in their assignments
CREATE POLICY "Teachers can view relevant profiles" ON public.profiles
FOR SELECT USING (
  has_role(auth.uid(), 'teacher'::app_role) AND (
    auth.uid() = user_id
    OR id IN (
      SELECT s.profile_id FROM public.students s
      WHERE EXISTS (
        SELECT 1 FROM public.teacher_subject_assignments tsa
        WHERE tsa.is_active = true
          AND tsa.teacher_id = get_my_teacher_id()
          AND tsa.technology_code = s.technology
          AND tsa.semester = s.semester
      )
    )
  )
);

-- 3. Fix students policies that reference profiles
DROP POLICY IF EXISTS "Students can view their own record" ON public.students;
DROP POLICY IF EXISTS "Teachers can view assigned students" ON public.students;
DROP POLICY IF EXISTS "Teachers can update assigned students" ON public.students;

CREATE POLICY "Students can view their own record" ON public.students
FOR SELECT USING (profile_id = get_my_profile_id());

CREATE POLICY "Teachers can view assigned students" ON public.students
FOR SELECT USING (
  has_role(auth.uid(), 'teacher'::app_role) AND EXISTS (
    SELECT 1 FROM public.teacher_subject_assignments tsa
    WHERE tsa.is_active = true
      AND tsa.teacher_id = get_my_teacher_id()
      AND tsa.technology_code = students.technology
      AND tsa.semester = students.semester
  )
);

CREATE POLICY "Teachers can update assigned students" ON public.students
FOR UPDATE USING (
  has_role(auth.uid(), 'teacher'::app_role) AND EXISTS (
    SELECT 1 FROM public.teacher_subject_assignments tsa
    WHERE tsa.is_active = true
      AND tsa.teacher_id = get_my_teacher_id()
      AND tsa.technology_code = students.technology
      AND tsa.semester = students.semester
  )
);

-- 4. Fix attendance policies that reference profiles
DROP POLICY IF EXISTS "Teachers can view all attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can manage attendance" ON public.attendance;
DROP POLICY IF EXISTS "Students can view their own attendance" ON public.attendance;

CREATE POLICY "Teachers can view all attendance" ON public.attendance
FOR SELECT USING (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Teachers can manage attendance" ON public.attendance
FOR INSERT WITH CHECK (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Students can view their own attendance" ON public.attendance
FOR SELECT USING (is_student_owner(student_id));

-- 5. Fix assessment_marks policies that reference profiles
DROP POLICY IF EXISTS "Teachers can view all marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Teachers can manage marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Students can view their own marks" ON public.assessment_marks;

CREATE POLICY "Teachers can view all marks" ON public.assessment_marks
FOR SELECT USING (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Teachers can manage marks" ON public.assessment_marks
FOR INSERT WITH CHECK (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Students can view their own marks" ON public.assessment_marks
FOR SELECT USING (is_student_owner(student_id));

-- 6. Fix teachers policy that references profiles
DROP POLICY IF EXISTS "Teachers can update their own record" ON public.teachers;

CREATE POLICY "Teachers can update their own record" ON public.teachers
FOR UPDATE USING (profile_id = get_my_profile_id());


-- 20260305044241_65a074b5-f577-416e-a6ab-1f931b3adf46.sql

-- Fix remaining policies that reference profiles directly (causing potential recursion)

-- 1. Fix teacher_subject_assignments
DROP POLICY IF EXISTS "Teachers can view all assignments" ON public.teacher_subject_assignments;
CREATE POLICY "Teachers can view all assignments" ON public.teacher_subject_assignments
FOR SELECT USING (has_role(auth.uid(), 'teacher'::app_role));

-- 2. Fix teacher_attendance policies
DROP POLICY IF EXISTS "Teachers can manage own attendance" ON public.teacher_attendance;
DROP POLICY IF EXISTS "Teachers can view own attendance" ON public.teacher_attendance;

CREATE POLICY "Teachers can manage own attendance" ON public.teacher_attendance
FOR ALL USING (teacher_id = get_my_teacher_id())
WITH CHECK (teacher_id = get_my_teacher_id());

CREATE POLICY "Teachers can view own attendance" ON public.teacher_attendance
FOR SELECT USING (teacher_id = get_my_teacher_id() OR has_role(auth.uid(), 'admin'::app_role));

-- 3. Fix teacher_performance
DROP POLICY IF EXISTS "Teachers can view own performance" ON public.teacher_performance;
CREATE POLICY "Teachers can view own performance" ON public.teacher_performance
FOR SELECT USING (teacher_id = get_my_teacher_id() OR has_role(auth.uid(), 'admin'::app_role));

-- 4. Fix student_scholarships
DROP POLICY IF EXISTS "Students can view own scholarships" ON public.student_scholarships;
CREATE POLICY "Students can view own scholarships" ON public.student_scholarships
FOR SELECT USING (
  is_student_owner(student_id)
  OR has_role(auth.uid(), 'admin'::app_role)
  OR has_role(auth.uid(), 'accountant'::app_role)
  OR has_role(auth.uid(), 'teacher'::app_role)
);


-- 20260306024115_4b793c34-347d-4355-9ad6-bd67e508d4ee.sql

-- Add system_role column to teachers table
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS system_role text DEFAULT NULL;

-- Add comment for clarity
COMMENT ON COLUMN public.teachers.system_role IS 'System role: অধ্যক্ষ, উপাধ্যক্ষ, বিভাগীয় প্রধান, কোর্স টিচার, or NULL for no responsibility';


-- 20260414032029_fd430703-4de7-4bc4-913e-d67a1d09cbe0.sql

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


-- 20260416054712_f8e10635-e425-4535-b186-dfa4af36463c.sql

-- Rename student_id to student_id_diploma
ALTER TABLE public.students RENAME COLUMN student_id TO student_id_diploma;

-- Add student_contract column
ALTER TABLE public.students ADD COLUMN student_contract text;

-- Add diploma_registration column
ALTER TABLE public.students ADD COLUMN diploma_registration text;


-- 20260417035125_f30121d4-b970-4cbb-9cfe-df47ec714cda.sql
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

-- 20260501094537_a6dbbb10-e05a-4d88-9c94-9e9649dd6881.sql
-- 1) Tighten activity_logs INSERT policy to prevent forged audit entries
DROP POLICY IF EXISTS "System can insert activity logs" ON public.activity_logs;

CREATE POLICY "Users can only log own actions"
ON public.activity_logs
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

-- 2) Add UPDATE/DELETE policies for assessment_marks so teachers can correct their own entries
CREATE POLICY "Teachers can update their marks"
ON public.assessment_marks
FOR UPDATE
TO authenticated
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = public.get_my_teacher_id()
)
WITH CHECK (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = public.get_my_teacher_id()
);

CREATE POLICY "Teachers can delete their marks"
ON public.assessment_marks
FOR DELETE
TO authenticated
USING (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = public.get_my_teacher_id()
);

CREATE POLICY "Admins can update marks"
ON public.assessment_marks
FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete marks"
ON public.assessment_marks
FOR DELETE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- 3) Restrict SECURITY DEFINER helper function execution to authenticated users only
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_profile_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_teacher_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_student_owner(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.promote_user_role(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_profile_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_teacher_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.promote_user_role(uuid, text) TO authenticated;

-- 20260502012758_817b8a71-0d06-46f8-9a49-21a66bfed6fd.sql
-- Tighten assessment_marks INSERT policy: teachers must use their own teacher_id; admins get a separate policy
DROP POLICY IF EXISTS "Teachers can manage marks" ON public.assessment_marks;

CREATE POLICY "Teachers can insert their own marks"
ON public.assessment_marks
FOR INSERT
TO authenticated
WITH CHECK (
  has_role(auth.uid(), 'teacher'::app_role)
  AND teacher_id = get_my_teacher_id()
);

CREATE POLICY "Admins can insert marks"
ON public.assessment_marks
FOR INSERT
TO authenticated
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- 20260502012914_24daaede-e4b0-46a8-afeb-5a5304b3d9d0.sql
-- handle_new_user is invoked by AFTER INSERT trigger on auth.users; no client should call it
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- promote_user_role is an admin RPC; never callable by anon
REVOKE EXECUTE ON FUNCTION public.promote_user_role(uuid, text) FROM PUBLIC, anon;

-- RLS helpers: must remain executable by authenticated (used in policies); revoke from anon/public
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_role(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_profile_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_teacher_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_student_owner(uuid) FROM PUBLIC, anon;

-- 20260502013403_6c3fbafa-fba3-41c2-8721-7427a32c8d13.sql
-- =====================================================
-- 1. TEACHERS: Restrict sensitive columns to admin + self
-- =====================================================
-- Revoke direct column SELECT on sensitive fields from non-admin authenticated users.
-- Keep table-level SELECT policy permissive on non-sensitive columns.

REVOKE SELECT (nid_number, emergency_contact, blood_group)
  ON public.teachers FROM authenticated, anon, PUBLIC;

-- Re-grant non-sensitive columns to authenticated (everything except the 3 sensitive ones)
GRANT SELECT (
  id, profile_id, employee_id, designation, department, joining_date,
  subjects, system_role, linkedin_id, google_sites,
  is_deleted, deleted_at, created_at, updated_at
) ON public.teachers TO authenticated;

-- Tighten RLS so only admin or the teacher themselves can read full rows (including sensitive columns).
-- We drop the broad "Authenticated users can view teachers" policy and replace with three:
DROP POLICY IF EXISTS "Authenticated users can view teachers" ON public.teachers;

CREATE POLICY "Admins can view all teacher data"
ON public.teachers FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers can view their own full record"
ON public.teachers FOR SELECT TO authenticated
USING (profile_id = get_my_profile_id());

CREATE POLICY "Authenticated users can view non-sensitive teacher data"
ON public.teachers FOR SELECT TO authenticated
USING (auth.uid() IS NOT NULL);
-- Note: column-level GRANTs above prevent non-admin/non-self from selecting nid_number, emergency_contact, blood_group.

-- =====================================================
-- 2. ACTIVITY_LOGS: Server-side enforcement of identity fields
-- =====================================================
-- Create a SECURITY DEFINER RPC that populates user_id, user_role, user_name from auth context.
CREATE OR REPLACE FUNCTION public.log_activity(
  _action text,
  _target_type text DEFAULT NULL,
  _target_id text DEFAULT NULL,
  _details jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_name text;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, full_name INTO v_role, v_name
  FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;

  INSERT INTO public.activity_logs (user_id, user_role, user_name, action, target_type, target_id, details)
  VALUES (auth.uid(), v_role, v_name, _action, _target_type, _target_id, _details)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_activity(text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_activity(text, text, text, jsonb) TO authenticated;

-- Lock down direct INSERTs: drop permissive client-driven policy.
DROP POLICY IF EXISTS "Users can only log own actions" ON public.activity_logs;
-- No INSERT policy = no direct inserts via PostgREST. Inserts must go through log_activity() RPC.

-- =====================================================
-- 3. NOTIFICATIONS: realtime channel authorization
-- =====================================================
-- Enforce RLS on realtime.messages so users can only subscribe to their own scoped topic.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own realtime topic" ON realtime.messages;
CREATE POLICY "Users can read own realtime topic"
ON realtime.messages FOR SELECT TO authenticated
USING (
  realtime.topic() = 'user:' || auth.uid()::text
);

-- 20260502013644_b6af9dd9-9e39-4a09-88a6-99e9d2bd0c8f.sql
-- =====================================================
-- 1. Audit table for realtime subscriptions
-- =====================================================
CREATE TABLE IF NOT EXISTS public.realtime_subscription_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  topic text NOT NULL,
  allowed boolean NOT NULL,
  reason text,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rt_audit_user ON public.realtime_subscription_audit(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rt_audit_unexpected ON public.realtime_subscription_audit(allowed, created_at DESC) WHERE allowed = false;

ALTER TABLE public.realtime_subscription_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view subscription audit"
ON public.realtime_subscription_audit FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- No client INSERT/UPDATE/DELETE policies — all writes go through the SECURITY DEFINER function below.

-- =====================================================
-- 2. Helper: log subscription + alert admins on anomalies
-- =====================================================
CREATE OR REPLACE FUNCTION public.audit_realtime_subscription(_topic text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expected text;
  v_allowed boolean;
  v_reason text;
  v_admin_user uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_expected := 'user:' || v_uid::text;
  v_allowed := (_topic = v_expected);
  v_reason := CASE WHEN v_allowed
    THEN 'matched_own_topic'
    ELSE 'topic_mismatch_expected_' || v_expected
  END;

  INSERT INTO public.realtime_subscription_audit(user_id, topic, allowed, reason)
  VALUES (v_uid, _topic, v_allowed, v_reason);

  -- On anomaly: notify all admins
  IF NOT v_allowed THEN
    FOR v_admin_user IN
      SELECT user_id FROM public.user_roles WHERE role = 'admin'
    LOOP
      INSERT INTO public.notifications(user_id, title, message, type, reference_type, reference_id)
      VALUES (
        v_admin_user,
        'সন্দেহজনক রিয়েলটাইম সাবস্ক্রিপশন',
        'একজন ব্যবহারকারী অপ্রত্যাশিত টপিকে সাবস্ক্রাইব করার চেষ্টা করেছেন: ' || _topic,
        'security_alert',
        'realtime_subscription_audit',
        NULL
      );
    END LOOP;
  END IF;

  RETURN v_allowed;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.audit_realtime_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_realtime_subscription(text) TO authenticated;

-- =====================================================
-- 3. Replace realtime.messages policy to call the auditor
-- =====================================================
DROP POLICY IF EXISTS "Users can read own realtime topic" ON realtime.messages;

CREATE POLICY "Users can read own realtime topic"
ON realtime.messages FOR SELECT TO authenticated
USING (
  public.audit_realtime_subscription(realtime.topic())
);

-- =====================================================
-- 4. Allow admins to also create security_alert notifications via trigger context
-- (already covered: notifications table allows admin INSERT; this function runs as DEFINER)
-- =====================================================

-- 20260503000213_e000e284-2d39-4540-9b32-93f30e8ce01d.sql

-- Anomaly rules table
CREATE TABLE public.realtime_anomaly_rules (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  description text,
  pattern text NOT NULL,
  match_type text NOT NULL DEFAULT 'regex',
  severity text NOT NULL DEFAULT 'medium',
  alert_admins boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.realtime_anomaly_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view anomaly rules"
ON public.realtime_anomaly_rules FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can insert anomaly rules"
ON public.realtime_anomaly_rules FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update anomaly rules"
ON public.realtime_anomaly_rules FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete anomaly rules"
ON public.realtime_anomaly_rules FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_realtime_anomaly_rules_updated_at
BEFORE UPDATE ON public.realtime_anomaly_rules
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_anomaly_rules_active ON public.realtime_anomaly_rules(is_active) WHERE is_active = true;

-- Match helper
CREATE OR REPLACE FUNCTION public.match_anomaly_rule(_topic text, _pattern text, _match_type text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  RETURN CASE _match_type
    WHEN 'exact'  THEN _topic = _pattern
    WHEN 'prefix' THEN _topic LIKE (_pattern || '%')
    WHEN 'like'   THEN _topic LIKE _pattern
    WHEN 'regex'  THEN _topic ~ _pattern
    ELSE false
  END;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.match_anomaly_rule(text, text, text) FROM PUBLIC, anon;

-- Updated audit function: only alert when an active rule matches
CREATE OR REPLACE FUNCTION public.audit_realtime_subscription(_topic text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expected text;
  v_allowed boolean;
  v_reason text;
  v_admin_user uuid;
  v_rule record;
  v_matched_rule record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_expected := 'user:' || v_uid::text;
  v_allowed := (_topic = v_expected);
  v_reason := CASE WHEN v_allowed
    THEN 'matched_own_topic'
    ELSE 'topic_mismatch_expected_' || v_expected
  END;

  INSERT INTO public.realtime_subscription_audit(user_id, topic, allowed, reason)
  VALUES (v_uid, _topic, v_allowed, v_reason);

  IF NOT v_allowed THEN
    -- Find first matching active rule that requests admin alerts
    FOR v_rule IN
      SELECT * FROM public.realtime_anomaly_rules
      WHERE is_active = true AND alert_admins = true
      ORDER BY
        CASE severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
        created_at
    LOOP
      IF public.match_anomaly_rule(_topic, v_rule.pattern, v_rule.match_type) THEN
        v_matched_rule := v_rule;
        EXIT;
      END IF;
    END LOOP;

    IF v_matched_rule.id IS NOT NULL THEN
      FOR v_admin_user IN
        SELECT user_id FROM public.user_roles WHERE role = 'admin'
      LOOP
        INSERT INTO public.notifications(user_id, title, message, type, reference_type, reference_id)
        VALUES (
          v_admin_user,
          'সন্দেহজনক রিয়েলটাইম সাবস্ক্রিপশন (' || v_matched_rule.severity || ')',
          'রুল "' || v_matched_rule.name || '" ম্যাচ করেছে। টপিক: ' || _topic,
          'security_alert',
          'realtime_anomaly_rule',
          v_matched_rule.id
        );
      END LOOP;
    END IF;
  END IF;

  RETURN v_allowed;
END;
$$;

-- Seed default catch-all rule
INSERT INTO public.realtime_anomaly_rules (name, description, pattern, match_type, severity, alert_admins, is_active)
VALUES (
  'নন-ইউজার টপিক',
  'যেকোনো টপিক যা user:<uuid> ফরম্যাটে নয়',
  '^(?!user:).*',
  'regex',
  'medium',
  true,
  true
);


-- 20260503000504_a7c3142e-07d4-4ac0-a609-b3f54a5b0cea.sql

ALTER TABLE public.realtime_anomaly_rules
ADD COLUMN IF NOT EXISTS cooldown_minutes integer NOT NULL DEFAULT 15;

CREATE INDEX IF NOT EXISTS idx_notifications_ref
  ON public.notifications(reference_type, reference_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.audit_realtime_subscription(_topic text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expected text;
  v_allowed boolean;
  v_reason text;
  v_admin_user uuid;
  v_rule record;
  v_matched_rule record;
  v_last_alert timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_expected := 'user:' || v_uid::text;
  v_allowed := (_topic = v_expected);
  v_reason := CASE WHEN v_allowed
    THEN 'matched_own_topic'
    ELSE 'topic_mismatch_expected_' || v_expected
  END;

  INSERT INTO public.realtime_subscription_audit(user_id, topic, allowed, reason)
  VALUES (v_uid, _topic, v_allowed, v_reason);

  IF NOT v_allowed THEN
    FOR v_rule IN
      SELECT * FROM public.realtime_anomaly_rules
      WHERE is_active = true AND alert_admins = true
      ORDER BY
        CASE severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
        created_at
    LOOP
      IF public.match_anomaly_rule(_topic, v_rule.pattern, v_rule.match_type) THEN
        v_matched_rule := v_rule;
        EXIT;
      END IF;
    END LOOP;

    IF v_matched_rule.id IS NOT NULL THEN
      -- Throttle: skip if a notification for this rule was created within cooldown window
      SELECT MAX(created_at) INTO v_last_alert
      FROM public.notifications
      WHERE reference_type = 'realtime_anomaly_rule'
        AND reference_id = v_matched_rule.id;

      IF v_last_alert IS NULL
         OR v_last_alert < (now() - make_interval(mins => v_matched_rule.cooldown_minutes))
      THEN
        FOR v_admin_user IN
          SELECT user_id FROM public.user_roles WHERE role = 'admin'
        LOOP
          INSERT INTO public.notifications(user_id, title, message, type, reference_type, reference_id)
          VALUES (
            v_admin_user,
            'সন্দেহজনক রিয়েলটাইম সাবস্ক্রিপশন (' || v_matched_rule.severity || ')',
            'রুল "' || v_matched_rule.name || '" ম্যাচ করেছে। টপিক: ' || _topic,
            'security_alert',
            'realtime_anomaly_rule',
            v_matched_rule.id
          );
        END LOOP;
      END IF;
    END IF;
  END IF;

  RETURN v_allowed;
END;
$$;


-- 20260604131408_c8e61aa3-0021-46f9-a1ca-a19c5cf2c879.sql

-- 1) Restrict teacher_attendance policies to authenticated role only
DROP POLICY IF EXISTS "Teachers can manage own attendance" ON public.teacher_attendance;
CREATE POLICY "Teachers can manage own attendance"
ON public.teacher_attendance
AS PERMISSIVE
FOR ALL
TO authenticated
USING (teacher_id = get_my_teacher_id())
WITH CHECK (teacher_id = get_my_teacher_id());

DROP POLICY IF EXISTS "Teachers can view own attendance" ON public.teacher_attendance;
CREATE POLICY "Teachers can view own attendance"
ON public.teacher_attendance
AS PERMISSIVE
FOR SELECT
TO authenticated
USING ((teacher_id = get_my_teacher_id()) OR has_role(auth.uid(), 'admin'::app_role));

-- 2) Revoke column-level SELECT on sensitive teacher columns from anon/authenticated.
--    Admins and self will read these via a SECURITY DEFINER function below.
REVOKE SELECT (nid_number, emergency_contact, blood_group) ON public.teachers FROM authenticated;
REVOKE SELECT (nid_number, emergency_contact, blood_group) ON public.teachers FROM anon;

-- 3) Secure accessor for sensitive teacher fields (admins or the teacher themselves)
CREATE OR REPLACE FUNCTION public.get_teacher_sensitive_info(_teacher_id uuid)
RETURNS TABLE (
  nid_number text,
  emergency_contact text,
  blood_group text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.teachers t
      WHERE t.id = _teacher_id
        AND t.profile_id = public.get_my_profile_id()
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT t.nid_number, t.emergency_contact, t.blood_group
  FROM public.teachers t
  WHERE t.id = _teacher_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_teacher_sensitive_info(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_teacher_sensitive_info(uuid) TO authenticated;


-- 20260604132303_eb3f391a-9e53-4b03-bb80-20069e23cc39.sql

-- ============ 1.1 Realign technology_fee_structure ============
ALTER TABLE public.technology_fee_structure
  ADD COLUMN IF NOT EXISTS board_registration_fee numeric NOT NULL DEFAULT 2000,
  ADD COLUMN IF NOT EXISTS midterm_fee numeric NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS special_course_total numeric NOT NULL DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS special_course_installments integer NOT NULL DEFAULT 4;

-- Wipe legacy text codes and reseed with BTEB numeric codes
DELETE FROM public.technology_fee_structure;
INSERT INTO public.technology_fee_structure
  (technology_code, fee_group, admission_fee, lab_dev_fee, board_registration_fee,
   semester_fee, monthly_fee, midterm_fee, special_course_total, special_course_installments,
   total_package)
VALUES
  ('64', 'A', 6000, 6000, 2000, 14000, 2000, 1000, 10000, 4, 14000 + 8*14000 + 48*2000 + 8*1000 + 10000),
  ('67', 'A', 6000, 6000, 2000, 14000, 2000, 1000, 10000, 4, 14000 + 8*14000 + 48*2000 + 8*1000 + 10000),
  ('85', 'A', 6000, 6000, 2000, 14000, 2000, 1000, 10000, 4, 14000 + 8*14000 + 48*2000 + 8*1000 + 10000),
  ('11', 'B', 6000, 6000, 2000, 12700, 1800, 1000, 10000, 4, 14000 + 8*12700 + 48*1800 + 8*1000 + 10000),
  ('12', 'B', 6000, 6000, 2000, 12700, 1800, 1000, 10000, 4, 14000 + 8*12700 + 48*1800 + 8*1000 + 10000),
  ('13', 'B', 6000, 6000, 2000, 12700, 1800, 1000, 10000, 4, 14000 + 8*12700 + 48*1800 + 8*1000 + 10000),
  ('62', 'B', 6000, 6000, 2000, 12700, 1800, 1000, 10000, 4, 14000 + 8*12700 + 48*1800 + 8*1000 + 10000),
  ('70', 'B', 6000, 6000, 2000, 12700, 1800, 1000, 10000, 4, 14000 + 8*12700 + 48*1800 + 8*1000 + 10000);

-- ============ 1.2 Extend students ============
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS admission_date date;
UPDATE public.students SET admission_date = created_at::date WHERE admission_date IS NULL;

-- ============ 1.3 Extend student_fees ============
ALTER TABLE public.student_fees
  ADD COLUMN IF NOT EXISTS fee_category text,
  ADD COLUMN IF NOT EXISTS semester_number integer,
  ADD COLUMN IF NOT EXISTS month_number integer,
  ADD COLUMN IF NOT EXISTS late_fine_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_fine_calculated_at timestamptz;

-- ============ 1.4 Extend payments ============
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS gateway_reference text,
  ADD COLUMN IF NOT EXISTS bank_name text;

-- ============ 1.5 fee_policy_config ============
CREATE TABLE IF NOT EXISTS public.fee_policy_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semester_fee_due_day integer NOT NULL DEFAULT 7,
  monthly_fee_due_day integer NOT NULL DEFAULT 5,
  special_course_semesters integer[] NOT NULL DEFAULT ARRAY[1,2,3,4],
  default_board_final_fee numeric NOT NULL DEFAULT 1500,
  singleton boolean NOT NULL DEFAULT true UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.fee_policy_config TO authenticated;
GRANT ALL ON public.fee_policy_config TO service_role;
ALTER TABLE public.fee_policy_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can view fee policy" ON public.fee_policy_config
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can manage fee policy" ON public.fee_policy_config
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

INSERT INTO public.fee_policy_config (singleton) VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

CREATE TRIGGER update_fee_policy_config_updated_at BEFORE UPDATE ON public.fee_policy_config
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ 1.6 late_fine_rules ============
CREATE TABLE IF NOT EXISTS public.late_fine_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  technology_code text,
  fee_type text NOT NULL CHECK (fee_type IN ('semester','monthly','admission','midterm','board_final','special_course','custom')),
  fine_type text NOT NULL CHECK (fine_type IN ('flat','per_day')),
  amount numeric NOT NULL DEFAULT 0,
  grace_days integer NOT NULL DEFAULT 0,
  max_fine numeric,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS late_fine_rules_uniq
  ON public.late_fine_rules (COALESCE(technology_code,'*'), fee_type);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.late_fine_rules TO authenticated;
GRANT ALL ON public.late_fine_rules TO service_role;
ALTER TABLE public.late_fine_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can view late fine rules" ON public.late_fine_rules
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins/accountants manage late fine rules" ON public.late_fine_rules
  FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role));

CREATE TRIGGER update_late_fine_rules_updated_at BEFORE UPDATE ON public.late_fine_rules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Seed sensible defaults (global, no technology)
INSERT INTO public.late_fine_rules (technology_code, fee_type, fine_type, amount, grace_days, max_fine)
VALUES
  (NULL, 'semester', 'flat', 200, 0, 500),
  (NULL, 'monthly', 'per_day', 20, 0, 300)
ON CONFLICT DO NOTHING;

-- ============ 1.7 board_final_exam_fees ============
CREATE TABLE IF NOT EXISTS public.board_final_exam_fees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  technology_code text NOT NULL,
  semester integer NOT NULL CHECK (semester BETWEEN 1 AND 8),
  academic_year text,
  amount numeric NOT NULL DEFAULT 0,
  due_date date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (technology_code, semester, academic_year)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.board_final_exam_fees TO authenticated;
GRANT ALL ON public.board_final_exam_fees TO service_role;
ALTER TABLE public.board_final_exam_fees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Everyone can view board final fees" ON public.board_final_exam_fees
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins/accountants manage board final fees" ON public.board_final_exam_fees
  FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role));
CREATE TRIGGER update_board_final_exam_fees_updated_at BEFORE UPDATE ON public.board_final_exam_fees
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ 1.8 custom_invoices ============
CREATE TABLE IF NOT EXISTS public.custom_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  category text NOT NULL CHECK (category IN ('picnic','tour','workshop','seminar','other')),
  amount numeric NOT NULL CHECK (amount >= 0),
  due_date date,
  technology_code text,
  semester integer,
  batch text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.custom_invoices TO authenticated;
GRANT ALL ON public.custom_invoices TO service_role;
ALTER TABLE public.custom_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can view custom invoices" ON public.custom_invoices
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins/accountants manage custom invoices" ON public.custom_invoices
  FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role));
CREATE TRIGGER update_custom_invoices_updated_at BEFORE UPDATE ON public.custom_invoices
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.custom_invoice_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.custom_invoices(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  student_fee_id uuid REFERENCES public.student_fees(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (invoice_id, student_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.custom_invoice_assignments TO authenticated;
GRANT ALL ON public.custom_invoice_assignments TO service_role;
ALTER TABLE public.custom_invoice_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View invoice assignments" ON public.custom_invoice_assignments
  FOR SELECT TO authenticated USING (
    has_role(auth.uid(),'admin'::app_role)
    OR has_role(auth.uid(),'accountant'::app_role)
    OR public.is_student_owner(student_id)
  );
CREATE POLICY "Admins/accountants manage invoice assignments" ON public.custom_invoice_assignments
  FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role));

-- ============ 1.9 Helper: resolve student technology code ============
CREATE OR REPLACE FUNCTION public.resolve_student_tech_code(_student_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tech text;
  v_code text;
BEGIN
  SELECT technology INTO v_tech FROM public.students WHERE id = _student_id;
  IF v_tech IS NULL THEN RETURN NULL; END IF;
  -- already a numeric code?
  IF v_tech ~ '^[0-9]+$' THEN RETURN v_tech; END IF;
  -- otherwise match by Bengali name
  SELECT code INTO v_code
  FROM public.technologies
  WHERE name_bn = v_tech OR name_bn LIKE v_tech || '%' OR v_tech LIKE name_bn || '%'
  LIMIT 1;
  RETURN v_code;
END;
$$;

-- ============ 1.10 generate_admission_fees ============
CREATE OR REPLACE FUNCTION public.generate_admission_fees(_student_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_struct record;
  v_admission_date date;
  v_existing int;
  v_inserted int := 0;
  v_fee_id uuid;
BEGIN
  IF NOT (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role)) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  v_code := public.resolve_student_tech_code(_student_id);
  IF v_code IS NULL THEN RAISE EXCEPTION 'Could not resolve technology for student'; END IF;

  SELECT * INTO v_struct FROM public.technology_fee_structure WHERE technology_code = v_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'No fee structure for technology %', v_code; END IF;

  SELECT COALESCE(admission_date, CURRENT_DATE) INTO v_admission_date FROM public.students WHERE id = _student_id;

  SELECT COUNT(*) INTO v_existing FROM public.student_fees
    WHERE student_id = _student_id AND fee_category = 'admission';
  IF v_existing > 0 THEN RETURN 0; END IF;

  -- admission fee
  INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year)
  VALUES (v_code, 0, 'admission', v_struct.admission_fee, 'ভর্তি ফি', to_char(v_admission_date,'YYYY'))
  RETURNING id INTO v_fee_id;
  INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
  VALUES (_student_id, v_fee_id, v_struct.admission_fee, v_struct.admission_fee, v_admission_date + 7, 'pending', 'admission', 0);
  v_inserted := v_inserted + 1;

  -- lab/dev fee
  INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year)
  VALUES (v_code, 0, 'lab_dev', v_struct.lab_dev_fee, 'ল্যাব/লাইব্রেরি/ডেভেলপমেন্ট ফি', to_char(v_admission_date,'YYYY'))
  RETURNING id INTO v_fee_id;
  INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
  VALUES (_student_id, v_fee_id, v_struct.lab_dev_fee, v_struct.lab_dev_fee, v_admission_date + 7, 'pending', 'admission', 0);
  v_inserted := v_inserted + 1;

  -- board registration
  INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year)
  VALUES (v_code, 0, 'board_registration', v_struct.board_registration_fee, 'বোর্ড রেজিস্ট্রেশন ফি', to_char(v_admission_date,'YYYY'))
  RETURNING id INTO v_fee_id;
  INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
  VALUES (_student_id, v_fee_id, v_struct.board_registration_fee, v_struct.board_registration_fee, v_admission_date + 7, 'pending', 'admission', 0);
  v_inserted := v_inserted + 1;

  RETURN v_inserted;
END;
$$;
GRANT EXECUTE ON FUNCTION public.generate_admission_fees(uuid) TO authenticated;

-- ============ 1.11 generate_semester_fees ============
CREATE OR REPLACE FUNCTION public.generate_semester_fees(_student_id uuid, _semester integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_struct record;
  v_cfg record;
  v_admission_date date;
  v_sem_start date;
  v_year text;
  v_inserted int := 0;
  v_fee_id uuid;
  v_existing int;
  v_month int;
  v_due date;
  v_board record;
BEGIN
  IF NOT (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'accountant'::app_role)) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF _semester < 1 OR _semester > 8 THEN RAISE EXCEPTION 'Semester must be 1..8'; END IF;

  v_code := public.resolve_student_tech_code(_student_id);
  IF v_code IS NULL THEN RAISE EXCEPTION 'Could not resolve technology'; END IF;
  SELECT * INTO v_struct FROM public.technology_fee_structure WHERE technology_code = v_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'No fee structure for tech %', v_code; END IF;
  SELECT * INTO v_cfg FROM public.fee_policy_config LIMIT 1;

  SELECT COALESCE(admission_date, CURRENT_DATE) INTO v_admission_date FROM public.students WHERE id = _student_id;
  -- assume 6-month semesters from admission
  v_sem_start := v_admission_date + ((_semester - 1) * 180);
  v_year := to_char(v_sem_start,'YYYY');

  SELECT COUNT(*) INTO v_existing FROM public.student_fees
    WHERE student_id = _student_id AND semester_number = _semester
      AND fee_category IN ('semester','monthly','midterm','board_final','special_course');
  IF v_existing > 0 THEN RETURN 0; END IF;

  -- Semester fee
  v_due := date_trunc('month', v_sem_start)::date + (v_cfg.semester_fee_due_day - 1);
  INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
  VALUES (v_code, _semester, 'semester', v_struct.semester_fee, 'সেমিস্টার ফি '||_semester, v_year, v_due)
  RETURNING id INTO v_fee_id;
  INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
  VALUES (_student_id, v_fee_id, v_struct.semester_fee, v_struct.semester_fee, v_due, 'pending', 'semester', _semester);
  v_inserted := v_inserted + 1;

  -- 6 monthly tuitions
  FOR v_month IN 1..6 LOOP
    v_due := date_trunc('month', v_sem_start + ((v_month-1) * 30))::date + (v_cfg.monthly_fee_due_day - 1);
    INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
    VALUES (v_code, _semester, 'monthly', v_struct.monthly_fee,
            'মাসিক বেতন (সেম '||_semester||' মাস '||v_month||')', v_year, v_due)
    RETURNING id INTO v_fee_id;
    INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number, month_number)
    VALUES (_student_id, v_fee_id, v_struct.monthly_fee, v_struct.monthly_fee, v_due, 'pending', 'monthly', _semester, ((_semester-1)*6)+v_month);
    v_inserted := v_inserted + 1;
  END LOOP;

  -- Midterm
  v_due := v_sem_start + 90;
  INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
  VALUES (v_code, _semester, 'midterm', v_struct.midterm_fee, 'মিড-টার্ম পরীক্ষার ফি (সেম '||_semester||')', v_year, v_due)
  RETURNING id INTO v_fee_id;
  INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
  VALUES (_student_id, v_fee_id, v_struct.midterm_fee, v_struct.midterm_fee, v_due, 'pending', 'midterm', _semester);
  v_inserted := v_inserted + 1;

  -- Special course installment (sem 1..4)
  IF _semester = ANY (v_cfg.special_course_semesters) THEN
    DECLARE v_sc_amt numeric := v_struct.special_course_total / v_struct.special_course_installments;
    BEGIN
      v_due := v_sem_start + 150;
      INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
      VALUES (v_code, _semester, 'special_course', v_sc_amt, 'স্পেশাল কোর্স কিস্তি ('||_semester||'/'||v_struct.special_course_installments||')', v_year, v_due)
      RETURNING id INTO v_fee_id;
      INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
      VALUES (_student_id, v_fee_id, v_sc_amt, v_sc_amt, v_due, 'pending', 'special_course', _semester);
      v_inserted := v_inserted + 1;
    END;
  END IF;

  -- Board final (if admin already configured an amount)
  SELECT * INTO v_board FROM public.board_final_exam_fees
    WHERE technology_code = v_code AND semester = _semester
      AND (academic_year = v_year OR academic_year IS NULL)
      AND is_active = true
    ORDER BY academic_year NULLS LAST LIMIT 1;
  IF FOUND THEN
    v_due := COALESCE(v_board.due_date, v_sem_start + 160);
    INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
    VALUES (v_code, _semester, 'board_final', v_board.amount, 'বোর্ড ফাইনাল পরীক্ষার ফি (সেম '||_semester||')', v_year, v_due)
    RETURNING id INTO v_fee_id;
    INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
    VALUES (_student_id, v_fee_id, v_board.amount, v_board.amount, v_due, 'pending', 'board_final', _semester);
    v_inserted := v_inserted + 1;
  END IF;

  RETURN v_inserted;
END;
$$;
GRANT EXECUTE ON FUNCTION public.generate_semester_fees(uuid, integer) TO authenticated;

-- ============ 1.12 recompute_late_fines ============
CREATE OR REPLACE FUNCTION public.recompute_student_late_fines(_student_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_sf record;
  v_rule record;
  v_days int;
  v_calc numeric;
BEGIN
  v_code := public.resolve_student_tech_code(_student_id);
  FOR v_sf IN
    SELECT sf.*, COALESCE(sf.fee_category, f.fee_type) AS effective_type
    FROM public.student_fees sf
    JOIN public.fees f ON f.id = sf.fee_id
    WHERE sf.student_id = _student_id
      AND sf.status <> 'paid'
      AND sf.due_date IS NOT NULL
      AND sf.due_date < CURRENT_DATE
  LOOP
    SELECT * INTO v_rule FROM public.late_fine_rules
      WHERE is_active = true
        AND fee_type = v_sf.effective_type
        AND (technology_code = v_code OR technology_code IS NULL)
      ORDER BY technology_code NULLS LAST LIMIT 1;
    IF NOT FOUND THEN
      UPDATE public.student_fees SET late_fine_amount = 0, late_fine_calculated_at = now()
        WHERE id = v_sf.id AND late_fine_amount <> 0;
      CONTINUE;
    END IF;
    v_days := GREATEST(0, (CURRENT_DATE - v_sf.due_date)::int - v_rule.grace_days);
    IF v_days <= 0 THEN v_calc := 0;
    ELSIF v_rule.fine_type = 'flat' THEN v_calc := v_rule.amount;
    ELSE v_calc := v_rule.amount * v_days;
    END IF;
    IF v_rule.max_fine IS NOT NULL THEN v_calc := LEAST(v_calc, v_rule.max_fine); END IF;
    UPDATE public.student_fees
      SET late_fine_amount = v_calc, late_fine_calculated_at = now()
      WHERE id = v_sf.id;
  END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION public.recompute_student_late_fines(uuid) TO authenticated;

-- ============ 1.13 student_due_summary ============
CREATE OR REPLACE FUNCTION public.student_due_summary(_student_id uuid)
RETURNS TABLE (
  category text,
  total_due numeric,
  total_paid numeric,
  total_fine numeric,
  outstanding numeric,
  items_count integer
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (
    has_role(auth.uid(),'admin'::app_role)
    OR has_role(auth.uid(),'accountant'::app_role)
    OR public.is_student_owner(_student_id)
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(sf.fee_category, f.fee_type, 'unknown')::text AS category,
    SUM(sf.amount_due)::numeric AS total_due,
    SUM(sf.amount_paid)::numeric AS total_paid,
    SUM(sf.late_fine_amount)::numeric AS total_fine,
    SUM(sf.amount_due + sf.late_fine_amount - sf.amount_paid)::numeric AS outstanding,
    COUNT(*)::int AS items_count
  FROM public.student_fees sf
  JOIN public.fees f ON f.id = sf.fee_id
  WHERE sf.student_id = _student_id
  GROUP BY COALESCE(sf.fee_category, f.fee_type, 'unknown');
END;
$$;
GRANT EXECUTE ON FUNCTION public.student_due_summary(uuid) TO authenticated;


-- 20260607025417_cea66108-f5b1-48f9-a308-6a20429fab09.sql

-- 1) Restrict sensitive teacher columns from authenticated reads (column-level GRANT).
--    Sensitive data is still accessible to admins via the public.get_teacher_sensitive_info() SECURITY DEFINER function.
REVOKE SELECT ON public.teachers FROM authenticated;
GRANT SELECT (
  id, profile_id, employee_id, department, designation, joining_date,
  subjects, created_at, updated_at, system_role, linkedin_id, google_sites,
  is_deleted, deleted_at
) ON public.teachers TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.teachers TO authenticated;
GRANT ALL ON public.teachers TO service_role;

-- 2) Allow authenticated users to insert their own activity log rows so audit logging from the client
--    is not silently blocked by RLS. Edge functions using service_role are unaffected.
CREATE POLICY "Users can insert their own activity logs"
ON public.activity_logs
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

-- 3) Revoke EXECUTE from anon on SECURITY DEFINER functions that should require authentication.
REVOKE EXECUTE ON FUNCTION public.generate_admission_fees(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.generate_semester_fees(uuid, integer) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_teacher_sensitive_info(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.recompute_student_late_fines(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.resolve_student_tech_code(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.student_due_summary(uuid) FROM anon, PUBLIC;

GRANT EXECUTE ON FUNCTION public.generate_admission_fees(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generate_semester_fees(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_teacher_sensitive_info(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.recompute_student_late_fines(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_student_tech_code(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.student_due_summary(uuid) TO authenticated, service_role;


-- 20260609024232_8272d58d-c341-4bfb-823a-cf1bc6f3298a.sql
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
