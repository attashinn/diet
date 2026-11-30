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