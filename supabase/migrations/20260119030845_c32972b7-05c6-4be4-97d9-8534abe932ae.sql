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
  user_id UUID NOT NULL, -- References auth.users(id) indirectly via profiles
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