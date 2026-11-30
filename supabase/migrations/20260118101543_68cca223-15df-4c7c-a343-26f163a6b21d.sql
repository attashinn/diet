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