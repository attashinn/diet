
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
