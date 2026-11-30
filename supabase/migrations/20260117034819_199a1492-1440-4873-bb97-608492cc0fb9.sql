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