-- ============================================================================
-- Migration 14: Complete Examination & Result Management System
-- - Configurable BTEB & Institutional Grading Regulations + Grade Bands
--   (Default template starts UNVERIFIED; publishing results is hard-blocked
--    until both grading regulation and curriculum blueprints are verified)
-- - Exam Sessions (institutional vs official_bteb origin distinction)
-- - Exam Routines with date/time, room & invigilator conflict validation
-- - Exam Eligibility evaluation (enrollment, attendance policy, fees, overrides)
--   and Admit Card issuance
-- - Semester Result Batches, Student Semester Results, Student Subject Results
--   computed from live assessment_marks + blueprint components (no duplication)
-- - HOD verification -> correction requests -> Admin approval -> Lock -> Publish
-- - Immutable Result Correction & Audit Trail + Assessment Marks Lock Guard
-- ============================================================================

-- 1. Extend notify_diet_realtime() preserving all existing domain mappings
CREATE OR REPLACE FUNCTION public.notify_diet_realtime()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_topic text;
  v_id text;
  v_row jsonb;
BEGIN
  v_topic := CASE TG_TABLE_NAME
    WHEN 'profiles' THEN 'users'
    WHEN 'user_roles' THEN 'roles'
    WHEN 'teachers' THEN 'teachers'
    WHEN 'department_hod_history' THEN 'teachers'
    WHEN 'students' THEN 'students'
    WHEN 'subjects' THEN 'subjects'
    WHEN 'teacher_subject_assignments' THEN 'assignments'
    WHEN 'routines' THEN 'routines'
    WHEN 'academic_working_days' THEN 'routines'
    WHEN 'class_periods' THEN 'routines'
    WHEN 'academic_holidays' THEN 'routines'
    WHEN 'classrooms' THEN 'routines'
    WHEN 'teacher_availability' THEN 'routines'
    WHEN 'routine_generation_runs' THEN 'routines'
    WHEN 'teacher_attendance' THEN 'routines'
    WHEN 'attendance' THEN 'attendance'
    WHEN 'attendance_audit_logs' THEN 'attendance'
    WHEN 'attendance_policies' THEN 'attendance'
    WHEN 'academic_assignments' THEN 'coursework'
    WHEN 'assignment_submissions' THEN 'coursework'
    WHEN 'assignment_submission_events' THEN 'coursework'
    WHEN 'course_materials' THEN 'materials'
    WHEN 'assessment_blueprints' THEN 'marks'
    WHEN 'assessment_blueprint_components' THEN 'marks'
    WHEN 'assessment_sheets' THEN 'marks'
    WHEN 'assessment_marks' THEN 'marks'
    WHEN 'assessment_mark_audit_logs' THEN 'marks'
    WHEN 'grading_regulations' THEN 'exams'
    WHEN 'grading_regulation_bands' THEN 'exams'
    WHEN 'exam_sessions' THEN 'exams'
    WHEN 'exam_routines' THEN 'exams'
    WHEN 'exam_eligibility' THEN 'exams'
    WHEN 'semester_result_batches' THEN 'exams'
    WHEN 'student_semester_results' THEN 'exams'
    WHEN 'student_subject_results' THEN 'exams'
    WHEN 'result_correction_logs' THEN 'exams'
    WHEN 'notifications' THEN 'notifications'
    WHEN 'activity_logs' THEN 'activity-logs'
    ELSE 'all'
  END;

  v_row := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_id := COALESCE(v_row->>'id', NULL);

  PERFORM pg_notify(
    'diet_realtime',
    json_build_object(
      'topic', v_topic,
      'table', TG_TABLE_NAME,
      'op', TG_OP,
      'id', v_id,
      'ts', extract(epoch from now())::bigint
    )::text
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

-- 2. Grading Regulations & Grade Bands (Configurable, Unverified Until Verified)
CREATE TABLE IF NOT EXISTS public.grading_regulations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  name text NOT NULL,
  description text NULL,
  gpa_scale numeric(4,2) NOT NULL DEFAULT 4.00 CHECK (gpa_scale > 0 AND gpa_scale <= 10.00),
  pass_percentage numeric(5,2) NOT NULL DEFAULT 40.00 CHECK (pass_percentage >= 0 AND pass_percentage <= 100),
  separate_theory_practical_pass boolean NOT NULL DEFAULT true,
  theory_pass_percentage numeric(5,2) NOT NULL DEFAULT 40.00 CHECK (theory_pass_percentage >= 0 AND theory_pass_percentage <= 100),
  practical_pass_percentage numeric(5,2) NOT NULL DEFAULT 40.00 CHECK (practical_pass_percentage >= 0 AND practical_pass_percentage <= 100),
  max_referred_subjects integer NOT NULL DEFAULT 3 CHECK (max_referred_subjects >= 0 AND max_referred_subjects <= 12),
  exclude_failed_from_cgpa boolean NOT NULL DEFAULT false,
  is_regulation_verified boolean NOT NULL DEFAULT false,
  verified_by uuid NULL,
  verified_at timestamptz NULL,
  verification_notes text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.grading_regulation_bands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  regulation_id uuid NOT NULL REFERENCES public.grading_regulations(id) ON DELETE CASCADE,
  grade_letter text NOT NULL,
  grade_point numeric(4,2) NOT NULL CHECK (grade_point >= 0 AND grade_point <= 10.00),
  min_percentage numeric(5,2) NOT NULL CHECK (min_percentage >= 0 AND min_percentage <= 100),
  max_percentage numeric(5,2) NOT NULL CHECK (max_percentage >= min_percentage AND max_percentage <= 100),
  is_passing boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (regulation_id, grade_letter)
);

CREATE INDEX IF NOT EXISTS idx_grading_bands_reg_sort
  ON public.grading_regulation_bands (regulation_id, sort_order ASC);

-- Seed one UNVERIFIED editable starter template ONLY if grading_regulations is empty.
-- Publishing results is blocked until an Admin or HOD explicitly verifies a regulation.
DO $$
DECLARE
  v_reg_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.grading_regulations) THEN
    INSERT INTO public.grading_regulations (
      code, name, description, gpa_scale, pass_percentage,
      separate_theory_practical_pass, theory_pass_percentage, practical_pass_percentage,
      max_referred_subjects, exclude_failed_from_cgpa, is_regulation_verified, is_active
    ) VALUES (
      'BTEB-CUSTOM-TEMPLATE',
      'Editable Grading Template (Review & Verify Before Publication)',
      'Unverified starter template. Review grade bands, pass percentages, and referred-subject rules against the applicable official BTEB regulation and verify before publishing results.',
      4.00, 40.00, true, 40.00, 40.00, 3, false, false, true
    )
    RETURNING id INTO v_reg_id;

    INSERT INTO public.grading_regulation_bands (
      regulation_id, grade_letter, grade_point, min_percentage, max_percentage, is_passing, sort_order
    ) VALUES
      (v_reg_id, 'A+', 4.00, 80.00, 100.00, true, 1),
      (v_reg_id, 'A',  3.75, 75.00, 79.99,  true, 2),
      (v_reg_id, 'A-', 3.50, 70.00, 74.99,  true, 3),
      (v_reg_id, 'B+', 3.25, 65.00, 69.99,  true, 4),
      (v_reg_id, 'B',  3.00, 60.00, 64.99,  true, 5),
      (v_reg_id, 'B-', 2.75, 55.00, 59.99,  true, 6),
      (v_reg_id, 'C+', 2.50, 50.00, 54.99,  true, 7),
      (v_reg_id, 'C',  2.25, 45.00, 49.99,  true, 8),
      (v_reg_id, 'D',  2.00, 40.00, 44.99,  true, 9),
      (v_reg_id, 'F',  0.00, 0.00,  39.99,  false, 10);
  END IF;
END $$;

-- 3. Exam Sessions
CREATE TABLE IF NOT EXISTS public.exam_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  regulation_id uuid NOT NULL REFERENCES public.grading_regulations(id) ON DELETE RESTRICT,
  name text NOT NULL,
  exam_type text NOT NULL DEFAULT 'semester_final'
    CHECK (exam_type IN ('semester_final', 'midterm', 'supplementary', 'board_final_record')),
  result_origin text NOT NULL DEFAULT 'institutional'
    CHECK (result_origin IN ('institutional', 'official_bteb')),
  technology_code text NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE SET NULL,
  semester integer NULL CHECK (semester IS NULL OR (semester BETWEEN 1 AND 8)),
  start_date date NOT NULL,
  end_date date NOT NULL CHECK (end_date >= start_date),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'ongoing', 'completed', 'published')),
  require_attendance_clearance boolean NOT NULL DEFAULT true,
  min_attendance_override numeric(5,2) NULL CHECK (min_attendance_override IS NULL OR (min_attendance_override >= 0 AND min_attendance_override <= 100)),
  require_fee_clearance boolean NOT NULL DEFAULT true,
  board_reference text NULL,
  board_published_date date NULL,
  notes text NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_scope
  ON public.exam_sessions (status, start_date DESC, technology_code, semester);

-- 4. Exam Routines (Schedules) with Conflict Guard
CREATE TABLE IF NOT EXISTS public.exam_routines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  semester integer NOT NULL CHECK (semester BETWEEN 1 AND 8),
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  exam_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL CHECK (end_time > start_time),
  exam_type text NOT NULL DEFAULT 'theory' CHECK (exam_type IN ('theory', 'practical', 'viva')),
  room_number text NULL,
  invigilator_teacher_id uuid NULL REFERENCES public.teachers(id) ON DELETE SET NULL,
  max_marks numeric(6,2) NOT NULL DEFAULT 60 CHECK (max_marks > 0 AND max_marks <= 500),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'postponed', 'cancelled', 'completed')),
  instructions text NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exam_routines_session_date
  ON public.exam_routines (exam_session_id, exam_date ASC, start_time ASC);
CREATE INDEX IF NOT EXISTS idx_exam_routines_cohort
  ON public.exam_routines (technology_code, semester, exam_date ASC);

CREATE OR REPLACE FUNCTION public.validate_exam_routine_conflicts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_conflict text;
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  -- Check room double-booking on overlapping time window
  IF NULLIF(btrim(NEW.room_number), '') IS NOT NULL THEN
    SELECT format('Room %s already booked (%s)', r.room_number, s.code)
    INTO v_conflict
    FROM public.exam_routines r
    JOIN public.subjects s ON s.id = r.subject_id
    WHERE r.id IS DISTINCT FROM NEW.id
      AND r.exam_session_id = NEW.exam_session_id
      AND r.exam_date = NEW.exam_date
      AND r.status IN ('scheduled', 'postponed')
      AND lower(btrim(COALESCE(r.room_number, ''))) = lower(btrim(NEW.room_number))
      AND (r.start_time, r.end_time) OVERLAPS (NEW.start_time, NEW.end_time)
    LIMIT 1;

    IF v_conflict IS NOT NULL THEN
      RAISE EXCEPTION 'Exam routine room conflict: %', v_conflict;
    END IF;
  END IF;

  -- Check invigilator conflict
  IF NEW.invigilator_teacher_id IS NOT NULL THEN
    SELECT format('Invigilator already assigned to %s at this time', s.code)
    INTO v_conflict
    FROM public.exam_routines r
    JOIN public.subjects s ON s.id = r.subject_id
    WHERE r.id IS DISTINCT FROM NEW.id
      AND r.exam_session_id = NEW.exam_session_id
      AND r.exam_date = NEW.exam_date
      AND r.status IN ('scheduled', 'postponed')
      AND r.invigilator_teacher_id = NEW.invigilator_teacher_id
      AND (r.start_time, r.end_time) OVERLAPS (NEW.start_time, NEW.end_time)
    LIMIT 1;

    IF v_conflict IS NOT NULL THEN
      RAISE EXCEPTION 'Exam routine invigilator conflict: %', v_conflict;
    END IF;
  END IF;

  -- Check cohort exam overlap
  SELECT format('Cohort (%s Sem %s) already has %s scheduled at overlapping time', r.technology_code, r.semester, s.code)
  INTO v_conflict
  FROM public.exam_routines r
  JOIN public.subjects s ON s.id = r.subject_id
  WHERE r.id IS DISTINCT FROM NEW.id
    AND r.exam_session_id = NEW.exam_session_id
    AND r.exam_date = NEW.exam_date
    AND r.status IN ('scheduled', 'postponed')
    AND r.technology_code = NEW.technology_code
    AND r.semester = NEW.semester
    AND (NEW.batch_id IS NULL OR r.batch_id IS NULL OR r.batch_id = NEW.batch_id)
    AND (NEW.section_id IS NULL OR r.section_id IS NULL OR r.section_id = NEW.section_id)
    AND (r.start_time, r.end_time) OVERLAPS (NEW.start_time, NEW.end_time)
  LIMIT 1;

  IF v_conflict IS NOT NULL THEN
    RAISE EXCEPTION 'Exam routine cohort conflict: %', v_conflict;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_exam_routine_conflicts ON public.exam_routines;
CREATE TRIGGER trg_validate_exam_routine_conflicts
  BEFORE INSERT OR UPDATE ON public.exam_routines
  FOR EACH ROW EXECUTE FUNCTION public.validate_exam_routine_conflicts();

-- 5. Exam Eligibility & Admit Cards
CREATE TABLE IF NOT EXISTS public.exam_eligibility (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  technology_code text NOT NULL,
  semester integer NOT NULL CHECK (semester BETWEEN 1 AND 8),
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  attendance_percentage numeric(5,2) NULL,
  min_attendance_required numeric(5,2) NOT NULL DEFAULT 80.00,
  fee_cleared boolean NOT NULL DEFAULT false,
  total_due numeric(10,2) NOT NULL DEFAULT 0,
  is_eligible boolean NOT NULL DEFAULT false,
  eligibility_status text NOT NULL DEFAULT 'ineligible'
    CHECK (eligibility_status IN ('eligible', 'ineligible', 'provisional')),
  ineligibility_reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
  admit_card_number text NULL UNIQUE,
  admit_card_issued_at timestamptz NULL,
  override_by uuid NULL,
  override_reason text NULL,
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_exam_eligibility_session_tech
  ON public.exam_eligibility (exam_session_id, technology_code, semester, eligibility_status);
CREATE INDEX IF NOT EXISTS idx_exam_eligibility_student
  ON public.exam_eligibility (student_id, exam_session_id);

-- 6. Semester Result Batches, Student Semester Results & Subject Results
CREATE TABLE IF NOT EXISTS public.semester_result_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  semester integer NOT NULL CHECK (semester BETWEEN 1 AND 8),
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  regulation_id uuid NOT NULL REFERENCES public.grading_regulations(id) ON DELETE RESTRICT,
  result_origin text NOT NULL DEFAULT 'institutional'
    CHECK (result_origin IN ('institutional', 'official_bteb')),
  workflow_status text NOT NULL DEFAULT 'draft'
    CHECK (workflow_status IN (
      'draft',
      'submitted',
      'hod_verified',
      'correction_requested',
      'admin_approved',
      'locked',
      'published'
    )),
  is_published boolean NOT NULL DEFAULT false,
  submitted_by uuid NULL,
  submitted_at timestamptz NULL,
  hod_verified_by uuid NULL,
  hod_verified_at timestamptz NULL,
  admin_approved_by uuid NULL,
  admin_approved_at timestamptz NULL,
  locked_by uuid NULL,
  locked_at timestamptz NULL,
  published_by uuid NULL,
  published_at timestamptz NULL,
  correction_notes text NULL,
  board_gazette_ref text NULL,
  total_students integer NOT NULL DEFAULT 0,
  passed_students integer NOT NULL DEFAULT 0,
  referred_students integer NOT NULL DEFAULT 0,
  failed_students integer NOT NULL DEFAULT 0,
  created_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_session_id, technology_code, semester)
);

CREATE INDEX IF NOT EXISTS idx_result_batches_tech_sem
  ON public.semester_result_batches (technology_code, semester, workflow_status);

CREATE TABLE IF NOT EXISTS public.student_semester_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  result_batch_id uuid NOT NULL REFERENCES public.semester_result_batches(id) ON DELETE CASCADE,
  exam_session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  technology_code text NOT NULL,
  semester integer NOT NULL CHECK (semester BETWEEN 1 AND 8),
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  regulation_id uuid NOT NULL REFERENCES public.grading_regulations(id) ON DELETE RESTRICT,
  result_origin text NOT NULL DEFAULT 'institutional'
    CHECK (result_origin IN ('institutional', 'official_bteb')),
  result_status text NOT NULL DEFAULT 'withheld'
    CHECK (result_status IN ('passed', 'referred', 'failed', 'withheld')),
  gpa numeric(4,2) NOT NULL DEFAULT 0.00,
  cumulative_cgpa numeric(4,2) NOT NULL DEFAULT 0.00,
  total_credits numeric(6,2) NOT NULL DEFAULT 0,
  earned_credits numeric(6,2) NOT NULL DEFAULT 0,
  total_obtained_marks numeric(8,2) NOT NULL DEFAULT 0,
  total_max_marks numeric(8,2) NOT NULL DEFAULT 0,
  overall_percentage numeric(5,2) NOT NULL DEFAULT 0,
  referred_subjects jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_published boolean NOT NULL DEFAULT false,
  published_at timestamptz NULL,
  remarks text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (result_batch_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_student_sem_results_student
  ON public.student_semester_results (student_id, semester, is_published, result_origin);

CREATE TABLE IF NOT EXISTS public.student_subject_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_semester_result_id uuid NOT NULL REFERENCES public.student_semester_results(id) ON DELETE CASCADE,
  result_batch_id uuid NOT NULL REFERENCES public.semester_result_batches(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  assessment_mark_id uuid NULL REFERENCES public.assessment_marks(id) ON DELETE SET NULL,
  blueprint_id uuid NULL REFERENCES public.assessment_blueprints(id) ON DELETE SET NULL,
  is_blueprint_verified boolean NOT NULL DEFAULT false,
  credits numeric(5,2) NOT NULL DEFAULT 1,
  tc_obtained numeric(6,2) NOT NULL DEFAULT 0,
  tc_max numeric(6,2) NOT NULL DEFAULT 0,
  pc_obtained numeric(6,2) NOT NULL DEFAULT 0,
  pc_max numeric(6,2) NOT NULL DEFAULT 0,
  theory_exam_obtained numeric(6,2) NOT NULL DEFAULT 0,
  theory_exam_max numeric(6,2) NOT NULL DEFAULT 0,
  practical_exam_obtained numeric(6,2) NOT NULL DEFAULT 0,
  practical_exam_max numeric(6,2) NOT NULL DEFAULT 0,
  total_obtained numeric(7,2) NOT NULL DEFAULT 0,
  total_max numeric(7,2) NOT NULL DEFAULT 0,
  percentage numeric(5,2) NOT NULL DEFAULT 0,
  grade_letter text NOT NULL,
  grade_point numeric(4,2) NOT NULL DEFAULT 0,
  is_passed boolean NOT NULL DEFAULT false,
  is_referred boolean NOT NULL DEFAULT false,
  failure_reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_semester_result_id, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_student_subj_results_sem
  ON public.student_subject_results (student_semester_result_id);
CREATE INDEX IF NOT EXISTS idx_student_subj_results_am
  ON public.student_subject_results (assessment_mark_id);

-- 7. Result Correction & Approval Audit Logs
CREATE TABLE IF NOT EXISTS public.result_correction_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  result_batch_id uuid NOT NULL REFERENCES public.semester_result_batches(id) ON DELETE CASCADE,
  exam_session_id uuid NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  action text NOT NULL,
  previous_status text NULL,
  new_status text NULL,
  notes text NULL,
  actor_user_id uuid NULL,
  actor_name text NULL,
  actor_role text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_result_correction_logs_batch
  ON public.result_correction_logs (result_batch_id, created_at DESC);

-- 8. Protect Locked/Published Result Marks Against Silent Edits in assessment_marks
CREATE OR REPLACE FUNCTION public.guard_assessment_marks_locked_results()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.student_subject_results ssr
    JOIN public.semester_result_batches srb ON srb.id = ssr.result_batch_id
    WHERE ssr.assessment_mark_id = OLD.id
      AND srb.workflow_status IN ('locked', 'published')
  ) THEN
    RAISE EXCEPTION 'Assessment mark record is included in a locked or published semester result batch. Unlock or unpublish the result batch before modifying marks.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_assessment_marks_locked_results ON public.assessment_marks;
CREATE TRIGGER trg_guard_assessment_marks_locked_results
  BEFORE UPDATE OR DELETE ON public.assessment_marks
  FOR EACH ROW EXECUTE FUNCTION public.guard_assessment_marks_locked_results();

-- 9. Grants, Updated-at Triggers, Realtime Triggers & RLS Policies
DO $$
DECLARE
  t text;
  exam_tables text[] := ARRAY[
    'grading_regulations',
    'grading_regulation_bands',
    'exam_sessions',
    'exam_routines',
    'exam_eligibility',
    'semester_result_batches',
    'student_semester_results',
    'student_subject_results',
    'result_correction_logs'
  ];
BEGIN
  FOREACH t IN ARRAY exam_tables
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
    IF t <> 'grading_regulation_bands' AND t <> 'result_correction_logs' THEN
      EXECUTE format('DROP TRIGGER IF EXISTS update_%I_updated_at ON public.%I;', t, t);
      EXECUTE format(
        'CREATE TRIGGER update_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();',
        t, t
      );
    END IF;
  END LOOP;
END $$;

-- RLS: grading_regulations & bands
DROP POLICY IF EXISTS "Authenticated users read grading_regulations" ON public.grading_regulations;
CREATE POLICY "Authenticated users read grading_regulations"
  ON public.grading_regulations FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and HODs manage grading_regulations" ON public.grading_regulations;
CREATE POLICY "Admins and HODs manage grading_regulations"
  ON public.grading_regulations FOR ALL
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'hod'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'hod'::app_role)
  );

DROP POLICY IF EXISTS "Authenticated users read grading_regulation_bands" ON public.grading_regulation_bands;
CREATE POLICY "Authenticated users read grading_regulation_bands"
  ON public.grading_regulation_bands FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and HODs manage grading_regulation_bands" ON public.grading_regulation_bands;
CREATE POLICY "Admins and HODs manage grading_regulation_bands"
  ON public.grading_regulation_bands FOR ALL
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'hod'::app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'hod'::app_role)
  );

-- RLS: exam_sessions
DROP POLICY IF EXISTS "Admins manage exam_sessions" ON public.exam_sessions;
CREATE POLICY "Admins manage exam_sessions"
  ON public.exam_sessions FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs manage department exam_sessions" ON public.exam_sessions;
CREATE POLICY "HODs manage department exam_sessions"
  ON public.exam_sessions FOR ALL
  USING (
    public.has_role(auth.uid(), 'hod'::app_role)
    AND (technology_code IS NULL OR public.is_hod_for_tech(technology_code))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'hod'::app_role)
    AND public.is_hod_for_tech(technology_code)
  );

DROP POLICY IF EXISTS "Teachers read relevant exam_sessions" ON public.exam_sessions;
CREATE POLICY "Teachers read relevant exam_sessions"
  ON public.exam_sessions FOR SELECT
  USING (public.has_role(auth.uid(), 'teacher'::app_role));

DROP POLICY IF EXISTS "Students read published or active exam_sessions" ON public.exam_sessions;
CREATE POLICY "Students read published or active exam_sessions"
  ON public.exam_sessions FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND status <> 'draft'
    AND (
      technology_code IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.student_term_enrollments ste ON ste.student_id = s.id AND ste.status = 'active'
        WHERE s.profile_id = public.get_my_profile_id()
          AND ste.technology_code = public.exam_sessions.technology_code
          AND (public.exam_sessions.semester IS NULL OR ste.semester = public.exam_sessions.semester)
      )
    )
  );

-- RLS: exam_routines
DROP POLICY IF EXISTS "Admins manage exam_routines" ON public.exam_routines;
CREATE POLICY "Admins manage exam_routines"
  ON public.exam_routines FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs manage department exam_routines" ON public.exam_routines;
CREATE POLICY "HODs manage department exam_routines"
  ON public.exam_routines FOR ALL
  USING (public.is_hod_for_tech(technology_code))
  WITH CHECK (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers read relevant exam_routines" ON public.exam_routines;
CREATE POLICY "Teachers read relevant exam_routines"
  ON public.exam_routines FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND (
      invigilator_teacher_id = public.get_my_teacher_id()
      OR EXISTS (
        SELECT 1
        FROM public.teacher_subject_assignments tsa
        WHERE tsa.teacher_id = public.get_my_teacher_id()
          AND tsa.is_active = true
          AND tsa.technology_code = public.exam_routines.technology_code
          AND tsa.semester = public.exam_routines.semester
      )
    )
  );

DROP POLICY IF EXISTS "Students read enrolled exam_routines" ON public.exam_routines;
CREATE POLICY "Students read enrolled exam_routines"
  ON public.exam_routines FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND status <> 'cancelled'
    AND EXISTS (
      SELECT 1
      FROM public.exam_sessions es
      JOIN public.students s ON s.profile_id = public.get_my_profile_id()
      JOIN public.student_term_enrollments ste ON ste.student_id = s.id AND ste.status = 'active'
      WHERE es.id = public.exam_routines.exam_session_id
        AND es.status <> 'draft'
        AND ste.technology_code = public.exam_routines.technology_code
        AND ste.semester = public.exam_routines.semester
    )
  );

-- RLS: exam_eligibility
DROP POLICY IF EXISTS "Admins manage exam_eligibility" ON public.exam_eligibility;
CREATE POLICY "Admins manage exam_eligibility"
  ON public.exam_eligibility FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs manage department exam_eligibility" ON public.exam_eligibility;
CREATE POLICY "HODs manage department exam_eligibility"
  ON public.exam_eligibility FOR ALL
  USING (public.is_hod_for_tech(technology_code))
  WITH CHECK (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers read allocated cohort exam_eligibility" ON public.exam_eligibility;
CREATE POLICY "Teachers read allocated cohort exam_eligibility"
  ON public.exam_eligibility FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.teacher_subject_assignments tsa
      WHERE tsa.teacher_id = public.get_my_teacher_id()
        AND tsa.is_active = true
        AND tsa.technology_code = public.exam_eligibility.technology_code
        AND tsa.semester = public.exam_eligibility.semester
    )
  );

DROP POLICY IF EXISTS "Students read own exam_eligibility" ON public.exam_eligibility;
CREATE POLICY "Students read own exam_eligibility"
  ON public.exam_eligibility FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = public.exam_eligibility.student_id
        AND s.profile_id = public.get_my_profile_id()
    )
  );

-- RLS: semester_result_batches
DROP POLICY IF EXISTS "Admins manage semester_result_batches" ON public.semester_result_batches;
CREATE POLICY "Admins manage semester_result_batches"
  ON public.semester_result_batches FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs read and review department semester_result_batches" ON public.semester_result_batches;
CREATE POLICY "HODs read and review department semester_result_batches"
  ON public.semester_result_batches FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers read allocated semester_result_batches" ON public.semester_result_batches;
CREATE POLICY "Teachers read allocated semester_result_batches"
  ON public.semester_result_batches FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.teacher_subject_assignments tsa
      WHERE tsa.teacher_id = public.get_my_teacher_id()
        AND tsa.is_active = true
        AND tsa.technology_code = public.semester_result_batches.technology_code
        AND tsa.semester = public.semester_result_batches.semester
    )
  );

-- RLS: student_semester_results
DROP POLICY IF EXISTS "Admins manage student_semester_results" ON public.student_semester_results;
CREATE POLICY "Admins manage student_semester_results"
  ON public.student_semester_results FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs read department student_semester_results" ON public.student_semester_results;
CREATE POLICY "HODs read department student_semester_results"
  ON public.student_semester_results FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers read allocated student_semester_results" ON public.student_semester_results;
CREATE POLICY "Teachers read allocated student_semester_results"
  ON public.student_semester_results FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.teacher_subject_assignments tsa
      WHERE tsa.teacher_id = public.get_my_teacher_id()
        AND tsa.is_active = true
        AND tsa.technology_code = public.student_semester_results.technology_code
        AND tsa.semester = public.student_semester_results.semester
    )
  );

DROP POLICY IF EXISTS "Students read own published student_semester_results" ON public.student_semester_results;
CREATE POLICY "Students read own published student_semester_results"
  ON public.student_semester_results FOR SELECT
  USING (
    is_published = true
    AND EXISTS (
      SELECT 1
      FROM public.students s
      WHERE s.id = public.student_semester_results.student_id
        AND s.profile_id = public.get_my_profile_id()
    )
  );

-- RLS: student_subject_results
DROP POLICY IF EXISTS "Admins manage student_subject_results" ON public.student_subject_results;
CREATE POLICY "Admins manage student_subject_results"
  ON public.student_subject_results FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs read department student_subject_results" ON public.student_subject_results;
CREATE POLICY "HODs read department student_subject_results"
  ON public.student_subject_results FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.student_semester_results ssr
      WHERE ssr.id = public.student_subject_results.student_semester_result_id
        AND public.is_hod_for_tech(ssr.technology_code)
    )
  );

DROP POLICY IF EXISTS "Teachers read allocated subject results" ON public.student_subject_results;
CREATE POLICY "Teachers read allocated subject results"
  ON public.student_subject_results FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.student_semester_results ssr
      JOIN public.teacher_subject_assignments tsa
        ON tsa.teacher_id = public.get_my_teacher_id()
       AND tsa.is_active = true
       AND tsa.technology_code = ssr.technology_code
       AND tsa.semester = ssr.semester
      WHERE ssr.id = public.student_subject_results.student_semester_result_id
    )
  );

DROP POLICY IF EXISTS "Students read own published student_subject_results" ON public.student_subject_results;
CREATE POLICY "Students read own published student_subject_results"
  ON public.student_subject_results FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.student_semester_results ssr
      JOIN public.students s ON s.id = ssr.student_id
      WHERE ssr.id = public.student_subject_results.student_semester_result_id
        AND ssr.is_published = true
        AND s.profile_id = public.get_my_profile_id()
    )
  );

-- RLS: result_correction_logs
DROP POLICY IF EXISTS "Admins manage result_correction_logs" ON public.result_correction_logs;
CREATE POLICY "Admins manage result_correction_logs"
  ON public.result_correction_logs FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs read department result_correction_logs" ON public.result_correction_logs;
CREATE POLICY "HODs read department result_correction_logs"
  ON public.result_correction_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.semester_result_batches srb
      WHERE srb.id = public.result_correction_logs.result_batch_id
        AND public.is_hod_for_tech(srb.technology_code)
    )
  );

DROP POLICY IF EXISTS "Teachers read allocated result_correction_logs" ON public.result_correction_logs;
CREATE POLICY "Teachers read allocated result_correction_logs"
  ON public.result_correction_logs FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.semester_result_batches srb
      JOIN public.teacher_subject_assignments tsa
        ON tsa.teacher_id = public.get_my_teacher_id()
       AND tsa.is_active = true
       AND tsa.technology_code = srb.technology_code
       AND tsa.semester = srb.semester
      WHERE srb.id = public.result_correction_logs.result_batch_id
    )
  );

-- 10. Verify Grading Regulation RPC (Admin / HOD)
CREATE OR REPLACE FUNCTION public.verify_grading_regulation(
  _regulation_id uuid,
  _verified boolean,
  _notes text DEFAULT NULL
)
RETURNS public.grading_regulations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_reg public.grading_regulations;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin'::app_role) AND NOT public.has_role(auth.uid(), 'hod'::app_role) THEN
    RAISE EXCEPTION 'Only Admin or HOD can verify grading regulations';
  END IF;

  IF _verified AND NOT EXISTS (
    SELECT 1 FROM public.grading_regulation_bands WHERE regulation_id = _regulation_id
  ) THEN
    RAISE EXCEPTION 'Cannot verify a grading regulation with zero grade bands';
  END IF;

  UPDATE public.grading_regulations
  SET
    is_regulation_verified = _verified,
    verified_by = CASE WHEN _verified THEN auth.uid() ELSE NULL END,
    verified_at = CASE WHEN _verified THEN now() ELSE NULL END,
    verification_notes = NULLIF(btrim(_notes), ''),
    updated_at = now()
  WHERE id = _regulation_id
  RETURNING * INTO v_reg;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Grading regulation % not found', _regulation_id;
  END IF;

  PERFORM public.log_activity(
    'grading_regulation_verification',
    'grading_regulation',
    _regulation_id::text,
    jsonb_build_object('verified', _verified, 'notes', _notes)
  );

  RETURN v_reg;
END;
$$;

-- 11. Evaluate Exam Eligibility & Issue Admit Cards RPC
CREATE OR REPLACE FUNCTION public.evaluate_exam_session_eligibility(
  _exam_session_id uuid,
  _technology_code text DEFAULT NULL,
  _semester integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_session public.exam_sessions;
  v_is_admin boolean;
  v_is_hod boolean;
  v_target_tech text;
  v_target_sem integer;
  v_stu record;
  v_policy record;
  v_min_att numeric(5,2);
  v_present numeric;
  v_eff_total numeric;
  v_att_pct numeric(5,2);
  v_total_due numeric(10,2);
  v_has_restricted boolean;
  v_reasons text[];
  v_existing public.exam_eligibility;
  v_eligible boolean;
  v_status text;
  v_admit text;
  v_issued_at timestamptz;
  v_evaluated integer := 0;
  v_cnt_eligible integer := 0;
  v_cnt_provisional integer := 0;
  v_cnt_ineligible integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_session FROM public.exam_sessions WHERE id = _exam_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exam session % not found', _exam_session_id;
  END IF;

  v_target_tech := COALESCE(NULLIF(btrim(_technology_code), ''), v_session.technology_code);
  v_target_sem := COALESCE(_semester, v_session.semester);

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.has_role(auth.uid(), 'hod'::app_role);

  IF NOT v_is_admin THEN
    IF NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or HOD can evaluate exam eligibility';
    END IF;
    IF v_target_tech IS NULL THEN
      v_target_tech := public.get_my_hod_technology_code();
    END IF;
    IF NOT public.is_hod_for_tech(v_target_tech) THEN
      RAISE EXCEPTION 'HOD is restricted to evaluating eligibility within their own department';
    END IF;
  END IF;

  FOR v_stu IN
    SELECT
      st.id AS student_id,
      st.roll_number,
      ste.technology_code,
      ste.semester,
      ste.batch_id,
      ste.section_id
    FROM public.students st
    JOIN public.student_term_enrollments ste ON ste.student_id = st.id
    WHERE COALESCE(st.is_deleted, false) = false
      AND ste.status = 'active'
      AND (v_session.session_id IS NULL OR ste.session_id = v_session.session_id)
      AND (v_target_tech IS NULL OR ste.technology_code = v_target_tech)
      AND (v_target_sem IS NULL OR ste.semester = v_target_sem)
  LOOP
    -- Resolve attendance policy (exact tech+sem > tech > global)
    SELECT * INTO v_policy
    FROM public.attendance_policies ap
    WHERE ap.is_active = true
      AND (ap.technology_code IS NULL OR ap.technology_code = v_stu.technology_code)
      AND (ap.semester IS NULL OR ap.semester = v_stu.semester)
    ORDER BY
      (ap.technology_code IS NOT NULL) DESC,
      (ap.semester IS NOT NULL) DESC,
      ap.created_at DESC
    LIMIT 1;

    v_min_att := COALESCE(v_session.min_attendance_override, v_policy.min_attendance_percentage, 80.00);

    SELECT
      COALESCE(SUM(
        CASE
          WHEN a.status = 'present' THEN 1.0
          WHEN a.status = 'late' AND COALESCE(v_policy.count_late_as_present, true) THEN COALESCE(v_policy.late_weight, 1.0)
          WHEN a.status IN ('excused', 'leave') AND COALESCE(v_policy.count_excused_as_present, false) THEN 1.0
          ELSE 0.0
        END
      ), 0),
      COALESCE(COUNT(*) FILTER (
        WHERE NOT (
          COALESCE(v_policy.exclude_excused_from_total, true)
          AND NOT COALESCE(v_policy.count_excused_as_present, false)
          AND a.status IN ('excused', 'leave')
        )
      ), 0)
    INTO v_present, v_eff_total
    FROM public.attendance a
    WHERE a.student_id = v_stu.student_id
      AND (a.semester IS NULL OR a.semester = v_stu.semester);

    IF v_eff_total > 0 THEN
      v_att_pct := ROUND((v_present / v_eff_total) * 100, 1);
    ELSE
      v_att_pct := NULL;
    END IF;

    SELECT
      COALESCE(SUM(GREATEST(0, sf.amount_due + COALESCE(sf.late_fine_amount, 0) - sf.amount_paid)), 0),
      BOOL_OR(COALESCE(sf.is_restricted, false) AND sf.status <> 'paid')
    INTO v_total_due, v_has_restricted
    FROM public.student_fees sf
    WHERE sf.student_id = v_stu.student_id
      AND sf.status <> 'paid';

    v_reasons := ARRAY[]::text[];
    IF v_session.require_attendance_clearance AND v_att_pct IS NOT NULL AND v_att_pct < v_min_att THEN
      v_reasons := array_append(
        v_reasons,
        format('Attendance %s%% is below required %s%%', v_att_pct, v_min_att)
      );
    END IF;

    IF v_session.require_fee_clearance AND (COALESCE(v_has_restricted, false) OR COALESCE(v_total_due, 0) > 0) THEN
      v_reasons := array_append(
        v_reasons,
        CASE
          WHEN COALESCE(v_total_due, 0) > 0 THEN format('Outstanding dues of BDT %s pending', ROUND(v_total_due, 0))
          ELSE 'Fee restriction flag active'
        END
      );
    END IF;

    SELECT * INTO v_existing
    FROM public.exam_eligibility ee
    WHERE ee.exam_session_id = _exam_session_id
      AND ee.student_id = v_stu.student_id;

    IF FOUND AND v_existing.override_by IS NOT NULL THEN
      v_eligible := v_existing.is_eligible;
      v_status := v_existing.eligibility_status;
      IF v_existing.override_reason IS NOT NULL THEN
        v_reasons := array_append(v_reasons, format('Manual override: %s', v_existing.override_reason));
      END IF;
    ELSE
      v_eligible := (array_length(v_reasons, 1) IS NULL);
      v_status := CASE WHEN v_eligible THEN 'eligible' ELSE 'ineligible' END;
    END IF;

    IF v_eligible THEN
      v_admit := COALESCE(
        v_existing.admit_card_number,
        format(
          'ADM-%s-S%s-%s-%s',
          upper(v_stu.technology_code),
          v_stu.semester,
          to_char(v_session.start_date, 'YYYY'),
          upper(COALESCE(NULLIF(regexp_replace(v_stu.roll_number, '[^A-Za-z0-9]', '', 'g'), ''), substring(v_stu.student_id::text, 1, 6)))
        ) || '-' || upper(substring(_exam_session_id::text, 1, 4))
      );
      v_issued_at := COALESCE(v_existing.admit_card_issued_at, now());
    ELSE
      v_admit := NULL;
      v_issued_at := NULL;
    END IF;

    INSERT INTO public.exam_eligibility (
      exam_session_id, student_id, technology_code, semester, batch_id, section_id,
      attendance_percentage, min_attendance_required, fee_cleared, total_due,
      is_eligible, eligibility_status, ineligibility_reasons,
      admit_card_number, admit_card_issued_at, evaluated_at
    ) VALUES (
      _exam_session_id, v_stu.student_id, v_stu.technology_code, v_stu.semester, v_stu.batch_id, v_stu.section_id,
      v_att_pct, v_min_att, (NOT COALESCE(v_has_restricted, false) AND COALESCE(v_total_due, 0) = 0), COALESCE(v_total_due, 0),
      v_eligible, v_status, v_reasons,
      v_admit, v_issued_at, now()
    )
    ON CONFLICT (exam_session_id, student_id) DO UPDATE
    SET
      technology_code = EXCLUDED.technology_code,
      semester = EXCLUDED.semester,
      batch_id = EXCLUDED.batch_id,
      section_id = EXCLUDED.section_id,
      attendance_percentage = EXCLUDED.attendance_percentage,
      min_attendance_required = EXCLUDED.min_attendance_required,
      fee_cleared = EXCLUDED.fee_cleared,
      total_due = EXCLUDED.total_due,
      is_eligible = EXCLUDED.is_eligible,
      eligibility_status = EXCLUDED.eligibility_status,
      ineligibility_reasons = EXCLUDED.ineligibility_reasons,
      admit_card_number = EXCLUDED.admit_card_number,
      admit_card_issued_at = EXCLUDED.admit_card_issued_at,
      evaluated_at = now(),
      updated_at = now();

    v_evaluated := v_evaluated + 1;
    IF v_status = 'eligible' THEN
      v_cnt_eligible := v_cnt_eligible + 1;
    ELSIF v_status = 'provisional' THEN
      v_cnt_provisional := v_cnt_provisional + 1;
    ELSE
      v_cnt_ineligible := v_cnt_ineligible + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'evaluated', v_evaluated,
    'eligible', v_cnt_eligible,
    'provisional', v_cnt_provisional,
    'ineligible', v_cnt_ineligible
  );
END;
$$;

-- 12. Override Exam Eligibility RPC
CREATE OR REPLACE FUNCTION public.override_exam_eligibility(
  _eligibility_id uuid,
  _is_eligible boolean,
  _reason text
)
RETURNS public.exam_eligibility
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_row public.exam_eligibility;
  v_stu public.students;
  v_session public.exam_sessions;
  v_admit text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NULLIF(btrim(_reason), '') IS NULL THEN
    RAISE EXCEPTION 'An explicit reason is required to override exam eligibility';
  END IF;

  SELECT * INTO v_row FROM public.exam_eligibility WHERE id = _eligibility_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Eligibility record % not found', _eligibility_id;
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin'::app_role) AND NOT public.is_hod_for_tech(v_row.technology_code) THEN
    RAISE EXCEPTION 'Unauthorized: only Admin or department HOD can override exam eligibility';
  END IF;

  SELECT * INTO v_stu FROM public.students WHERE id = v_row.student_id;
  SELECT * INTO v_session FROM public.exam_sessions WHERE id = v_row.exam_session_id;

  IF _is_eligible THEN
    v_admit := COALESCE(
      v_row.admit_card_number,
      format(
        'ADM-%s-S%s-%s-%s-%s',
        upper(v_row.technology_code),
        v_row.semester,
        to_char(v_session.start_date, 'YYYY'),
        upper(COALESCE(NULLIF(regexp_replace(v_stu.roll_number, '[^A-Za-z0-9]', '', 'g'), ''), substring(v_stu.id::text, 1, 6))),
        upper(substring(v_row.exam_session_id::text, 1, 4))
      )
    );
  ELSE
    v_admit := NULL;
  END IF;

  UPDATE public.exam_eligibility
  SET
    is_eligible = _is_eligible,
    eligibility_status = CASE WHEN _is_eligible THEN 'provisional' ELSE 'ineligible' END,
    admit_card_number = v_admit,
    admit_card_issued_at = CASE WHEN _is_eligible THEN COALESCE(v_row.admit_card_issued_at, now()) ELSE NULL END,
    override_by = auth.uid(),
    override_reason = btrim(_reason),
    ineligibility_reasons = array_append(
      COALESCE(v_row.ineligibility_reasons, ARRAY[]::text[]),
      format('Manual override (%s): %s', CASE WHEN _is_eligible THEN 'Approved' ELSE 'Withheld' END, btrim(_reason))
    ),
    updated_at = now()
  WHERE id = _eligibility_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- 13. Generate Semester Result Batch From Live Assessment Marks + Blueprints
CREATE OR REPLACE FUNCTION public.generate_semester_result_batch(
  _exam_session_id uuid,
  _technology_code text,
  _semester integer
)
RETURNS public.semester_result_batches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_session public.exam_sessions;
  v_reg public.grading_regulations;
  v_batch public.semester_result_batches;
  v_is_admin boolean;
  v_is_hod boolean;
  v_teacher_id uuid;
  v_stu record;
  v_subj record;
  v_mark record;
  v_bp record;
  v_comp record;
  v_val numeric;
  v_weighted numeric;
  v_tc_obt numeric;
  v_tc_max numeric;
  v_pc_obt numeric;
  v_pc_max numeric;
  v_te_obt numeric;
  v_te_max numeric;
  v_pe_obt numeric;
  v_pe_max numeric;
  v_tot_obt numeric;
  v_tot_max numeric;
  v_pct numeric;
  v_theory_pct numeric;
  v_prac_pct numeric;
  v_band record;
  v_fail_band record;
  v_fail_reasons text[];
  v_is_passed boolean;
  v_grade_letter text;
  v_grade_point numeric(4,2);
  v_credits numeric(5,2);
  v_sem_res_id uuid;
  v_sem_total_credits numeric;
  v_sem_earned_credits numeric;
  v_sem_gp_sum numeric;
  v_sem_passed_gp_sum numeric;
  v_sem_passed_credits numeric;
  v_sem_obt numeric;
  v_sem_max numeric;
  v_sem_gpa numeric(4,2);
  v_sem_cgpa numeric(4,2);
  v_sem_status text;
  v_referred jsonb;
  v_ref_cnt integer;
  v_tot_students integer := 0;
  v_pass_cnt integer := 0;
  v_ref_students integer := 0;
  v_fail_cnt integer := 0;
  v_actor record;
  v_prev_status text := NULL;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_session FROM public.exam_sessions WHERE id = _exam_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exam session % not found', _exam_session_id;
  END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.is_hod_for_tech(_technology_code);
  v_teacher_id := public.get_my_teacher_id();

  IF NOT v_is_admin AND NOT v_is_hod THEN
    IF NOT (
      public.has_role(auth.uid(), 'teacher'::app_role)
      AND EXISTS (
        SELECT 1 FROM public.teacher_subject_assignments tsa
        WHERE tsa.teacher_id = v_teacher_id
          AND tsa.is_active = true
          AND tsa.technology_code = _technology_code
          AND tsa.semester = _semester
      )
    ) THEN
      RAISE EXCEPTION 'Unauthorized to generate results for % semester %', _technology_code, _semester;
    END IF;
  END IF;

  SELECT * INTO v_reg FROM public.grading_regulations WHERE id = v_session.regulation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Grading regulation % not found', v_session.regulation_id;
  END IF;

  SELECT * INTO v_fail_band
  FROM public.grading_regulation_bands b
  WHERE b.regulation_id = v_reg.id AND b.is_passing = false
  ORDER BY b.min_percentage DESC
  LIMIT 1;

  SELECT * INTO v_batch
  FROM public.semester_result_batches
  WHERE exam_session_id = _exam_session_id
    AND technology_code = _technology_code
    AND semester = _semester
  FOR UPDATE;

  IF FOUND THEN
    v_prev_status := v_batch.workflow_status;
    IF v_batch.workflow_status IN ('locked', 'published') THEN
      RAISE EXCEPTION 'Result batch is locked or published. Unlock/unpublish before recalculating results.';
    END IF;

    UPDATE public.semester_result_batches
    SET
      regulation_id = v_session.regulation_id,
      result_origin = v_session.result_origin,
      board_gazette_ref = COALESCE(board_gazette_ref, v_session.board_reference),
      workflow_status = CASE
        WHEN workflow_status = 'correction_requested' THEN 'draft'
        ELSE workflow_status
      END,
      updated_at = now()
    WHERE id = v_batch.id
    RETURNING * INTO v_batch;

    DELETE FROM public.student_semester_results WHERE result_batch_id = v_batch.id;
  ELSE
    INSERT INTO public.semester_result_batches (
      exam_session_id, technology_code, semester, regulation_id,
      result_origin, workflow_status, is_published, board_gazette_ref, created_by
    ) VALUES (
      _exam_session_id, _technology_code, _semester, v_session.regulation_id,
      v_session.result_origin, 'draft', false, v_session.board_reference, auth.uid()
    )
    RETURNING * INTO v_batch;
  END IF;

  -- Process all actively enrolled students in cohort
  FOR v_stu IN
    SELECT
      st.id AS student_id,
      ste.session_id,
      ste.batch_id
    FROM public.students st
    JOIN public.student_term_enrollments ste ON ste.student_id = st.id
    WHERE COALESCE(st.is_deleted, false) = false
      AND ste.status = 'active'
      AND ste.technology_code = _technology_code
      AND ste.semester = _semester
      AND (v_session.session_id IS NULL OR ste.session_id = v_session.session_id)
    ORDER BY st.roll_number ASC, st.id ASC
  LOOP
    INSERT INTO public.student_semester_results (
      result_batch_id, exam_session_id, student_id, session_id,
      technology_code, semester, batch_id, regulation_id, result_origin, result_status
    ) VALUES (
      v_batch.id, _exam_session_id, v_stu.student_id, v_stu.session_id,
      _technology_code, _semester, v_stu.batch_id, v_reg.id, v_session.result_origin, 'withheld'
    )
    RETURNING id INTO v_sem_res_id;

    v_sem_total_credits := 0;
    v_sem_earned_credits := 0;
    v_sem_gp_sum := 0;
    v_sem_passed_gp_sum := 0;
    v_sem_passed_credits := 0;
    v_sem_obt := 0;
    v_sem_max := 0;
    v_referred := '[]'::jsonb;
    v_ref_cnt := 0;

    FOR v_subj IN
      SELECT DISTINCT ON (s.id)
        s.id,
        s.code,
        s.name,
        s.subject_type,
        COALESCE(NULLIF(s.credit_total, 0), 1)::numeric(5,2) AS credits
      FROM public.subjects s
      LEFT JOIN public.student_subject_enrollments sse
        ON sse.student_id = v_stu.student_id AND sse.subject_id = s.id AND sse.semester = _semester
      WHERE COALESCE(s.is_active, true) = true
        AND s.semester = _semester
        AND (
          s.technology IS NULL
          OR btrim(s.technology) = ''
          OR upper(s.technology) = 'ALL'
          OR EXISTS (
            SELECT 1 FROM public.technologies t
            WHERE t.code = _technology_code
              AND (
                upper(btrim(s.technology)) = upper(t.code)
                OR lower(btrim(s.technology)) = lower(t.name)
                OR lower(btrim(s.technology)) LIKE '%' || lower(t.name) || '%'
              )
          )
        )
        AND COALESCE(sse.status, 'enrolled') NOT IN ('dropped', 'withdrawn')
      ORDER BY s.id, s.code ASC
    LOOP
      SELECT am.* INTO v_mark
      FROM public.assessment_marks am
      WHERE am.student_id = v_stu.student_id
        AND am.subject_id = v_subj.id
        AND am.semester = _semester
      LIMIT 1;

      SELECT ab.* INTO v_bp
      FROM public.assessment_blueprints ab
      WHERE ab.id = public.resolve_assessment_blueprint_id(v_subj.id, _technology_code, _semester);

      v_tc_obt := 0; v_tc_max := 0;
      v_pc_obt := 0; v_pc_max := 0;
      v_te_obt := 0; v_te_max := 0;
      v_pe_obt := 0; v_pe_max := 0;

      IF v_bp.id IS NOT NULL THEN
        FOR v_comp IN
          SELECT * FROM public.assessment_blueprint_components
          WHERE blueprint_id = v_bp.id AND is_active = true
        LOOP
          v_val := 0;
          IF v_mark.id IS NOT NULL THEN
            v_val := CASE v_comp.component_key
              WHEN 'tc_attendance' THEN COALESCE(v_mark.tc_attendance, 0)
              WHEN 'tc_class_test' THEN COALESCE(v_mark.tc_class_test, 0)
              WHEN 'tc_quiz' THEN COALESCE(v_mark.tc_quiz, 0)
              WHEN 'tc_midterm' THEN COALESCE(v_mark.tc_midterm, 0)
              WHEN 'tc_assignment' THEN COALESCE(v_mark.tc_assignment, 0)
              WHEN 'pc_attendance' THEN COALESCE(v_mark.pc_attendance, 0)
              WHEN 'pc_oral' THEN COALESCE(v_mark.pc_oral, 0)
              WHEN 'pc_homework' THEN COALESCE(v_mark.pc_homework, 0)
              WHEN 'pc_behavior' THEN COALESCE(v_mark.pc_behavior, 0)
              WHEN 'pc_job' THEN COALESCE(v_mark.pc_job, 0)
              WHEN 'pc_report' THEN COALESCE(v_mark.pc_report, 0)
              WHEN 'theory_exam_marks' THEN COALESCE(v_mark.theory_exam_marks, 0)
              WHEN 'practical_exam_marks' THEN COALESCE(v_mark.practical_exam_marks, 0)
              ELSE COALESCE((v_mark.extra_component_marks ->> v_comp.component_key)::numeric, 0)
            END;
          END IF;

          v_weighted := v_val * (COALESCE(v_comp.weight_percentage, 100) / 100.0);
          IF v_comp.category = 'theory_continuous' THEN
            v_tc_obt := v_tc_obt + v_weighted;
            v_tc_max := v_tc_max + (v_comp.max_marks * (COALESCE(v_comp.weight_percentage, 100) / 100.0));
          ELSIF v_comp.category = 'practical_continuous' THEN
            v_pc_obt := v_pc_obt + v_weighted;
            v_pc_max := v_pc_max + (v_comp.max_marks * (COALESCE(v_comp.weight_percentage, 100) / 100.0));
          ELSIF v_comp.category = 'theory_exam' THEN
            v_te_obt := v_te_obt + v_weighted;
            v_te_max := v_te_max + (v_comp.max_marks * (COALESCE(v_comp.weight_percentage, 100) / 100.0));
          ELSE
            v_pe_obt := v_pe_obt + v_weighted;
            v_pe_max := v_pe_max + (v_comp.max_marks * (COALESCE(v_comp.weight_percentage, 100) / 100.0));
          END IF;
        END LOOP;
      END IF;

      v_tot_obt := ROUND(v_tc_obt + v_pc_obt + v_te_obt + v_pe_obt, 2);
      v_tot_max := ROUND(v_tc_max + v_pc_max + v_te_max + v_pe_max, 2);
      v_pct := CASE WHEN v_tot_max > 0 THEN ROUND((v_tot_obt / v_tot_max) * 100, 2) ELSE 0 END;

      v_theory_pct := CASE WHEN (v_tc_max + v_te_max) > 0 THEN ROUND(((v_tc_obt + v_te_obt) / (v_tc_max + v_te_max)) * 100, 2) ELSE NULL END;
      v_prac_pct := CASE WHEN (v_pc_max + v_pe_max) > 0 THEN ROUND(((v_pc_obt + v_pe_obt) / (v_pc_max + v_pe_max)) * 100, 2) ELSE NULL END;

      v_fail_reasons := ARRAY[]::text[];
      IF v_tot_max <= 0 THEN
        v_fail_reasons := array_append(v_fail_reasons, 'No active grading components configured for subject');
      ELSE
        IF v_pct < v_reg.pass_percentage THEN
          v_fail_reasons := array_append(v_fail_reasons, format('Overall %s%% below pass mark %s%%', v_pct, v_reg.pass_percentage));
        END IF;
        IF v_reg.separate_theory_practical_pass THEN
          IF v_theory_pct IS NOT NULL AND v_theory_pct < v_reg.theory_pass_percentage THEN
            v_fail_reasons := array_append(v_fail_reasons, format('Theory %s%% below theory pass mark %s%%', v_theory_pct, v_reg.theory_pass_percentage));
          END IF;
          IF v_prac_pct IS NOT NULL AND v_prac_pct < v_reg.practical_pass_percentage THEN
            v_fail_reasons := array_append(v_fail_reasons, format('Practical %s%% below practical pass mark %s%%', v_prac_pct, v_reg.practical_pass_percentage));
          END IF;
        END IF;
      END IF;

      SELECT * INTO v_band
      FROM public.grading_regulation_bands b
      WHERE b.regulation_id = v_reg.id
        AND v_pct >= b.min_percentage
        AND v_pct <= b.max_percentage
      ORDER BY b.min_percentage DESC
      LIMIT 1;

      IF NOT FOUND THEN
        SELECT * INTO v_band
        FROM public.grading_regulation_bands b
        WHERE b.regulation_id = v_reg.id AND v_pct >= b.min_percentage
        ORDER BY b.min_percentage DESC
        LIMIT 1;
      END IF;

      IF v_band.id IS NOT NULL AND NOT v_band.is_passing AND array_length(v_fail_reasons, 1) IS NULL THEN
        v_fail_reasons := array_append(v_fail_reasons, format('Grade %s is non-passing under regulation', v_band.grade_letter));
      END IF;

      v_is_passed := (array_length(v_fail_reasons, 1) IS NULL);
      v_grade_letter := CASE
        WHEN v_is_passed THEN COALESCE(v_band.grade_letter, 'D')
        ELSE COALESCE(v_fail_band.grade_letter, 'F')
      END;
      v_grade_point := CASE
        WHEN v_is_passed THEN LEAST(v_reg.gpa_scale, COALESCE(v_band.grade_point, 2.00))
        ELSE COALESCE(v_fail_band.grade_point, 0.00)
      END;

      v_credits := v_subj.credits;
      v_sem_total_credits := v_sem_total_credits + v_credits;
      v_sem_obt := v_sem_obt + v_tot_obt;
      v_sem_max := v_sem_max + v_tot_max;
      v_sem_gp_sum := v_sem_gp_sum + (v_credits * v_grade_point);

      IF v_is_passed THEN
        v_sem_earned_credits := v_sem_earned_credits + v_credits;
        v_sem_passed_credits := v_sem_passed_credits + v_credits;
        v_sem_passed_gp_sum := v_sem_passed_gp_sum + (v_credits * v_grade_point);
      ELSE
        v_ref_cnt := v_ref_cnt + 1;
        v_referred := v_referred || jsonb_build_array(
          jsonb_build_object(
            'subject_id', v_subj.id,
            'subject_code', v_subj.code,
            'subject_name', v_subj.name,
            'credits', v_credits,
            'percentage', v_pct,
            'reasons', v_fail_reasons
          )
        );
      END IF;

      INSERT INTO public.student_subject_results (
        student_semester_result_id, result_batch_id, student_id, subject_id,
        assessment_mark_id, blueprint_id, is_blueprint_verified,
        credits, tc_obtained, tc_max, pc_obtained, pc_max,
        theory_exam_obtained, theory_exam_max, practical_exam_obtained, practical_exam_max,
        total_obtained, total_max, percentage, grade_letter, grade_point,
        is_passed, is_referred, failure_reasons
      ) VALUES (
        v_sem_res_id, v_batch.id, v_stu.student_id, v_subj.id,
        v_mark.id, v_bp.id, COALESCE(v_bp.is_curriculum_verified, false),
        v_credits, ROUND(v_tc_obt, 2), ROUND(v_tc_max, 2), ROUND(v_pc_obt, 2), ROUND(v_pc_max, 2),
        ROUND(v_te_obt, 2), ROUND(v_te_max, 2), ROUND(v_pe_obt, 2), ROUND(v_pe_max, 2),
        v_tot_obt, v_tot_max, v_pct, v_grade_letter, v_grade_point,
        v_is_passed, NOT v_is_passed, v_fail_reasons
      );
    END LOOP;

    IF v_sem_total_credits > 0 THEN
      IF v_reg.exclude_failed_from_cgpa THEN
        v_sem_gpa := CASE WHEN v_sem_passed_credits > 0 THEN ROUND(v_sem_passed_gp_sum / v_sem_passed_credits, 2) ELSE 0.00 END;
      ELSE
        v_sem_gpa := ROUND(v_sem_gp_sum / v_sem_total_credits, 2);
      END IF;
      v_sem_gpa := LEAST(v_reg.gpa_scale, v_sem_gpa);
    ELSE
      v_sem_gpa := 0.00;
    END IF;

    v_sem_status := CASE
      WHEN v_sem_total_credits = 0 THEN 'withheld'
      WHEN v_ref_cnt = 0 THEN 'passed'
      WHEN v_ref_cnt <= v_reg.max_referred_subjects THEN 'referred'
      ELSE 'failed'
    END;

    -- Cumulative CGPA across published or current batches of same origin
    SELECT
      CASE WHEN SUM(total_credits) > 0 THEN ROUND(SUM(gpa * total_credits) / SUM(total_credits), 2) ELSE v_sem_gpa END
    INTO v_sem_cgpa
    FROM (
      SELECT ssr.semester, ssr.gpa, ssr.total_credits
      FROM public.student_semester_results ssr
      WHERE ssr.student_id = v_stu.student_id
        AND ssr.result_origin = v_session.result_origin
        AND ssr.semester <> _semester
        AND ssr.is_published = true
        AND ssr.total_credits > 0
      UNION ALL
      SELECT _semester, v_sem_gpa, v_sem_total_credits
      WHERE v_sem_total_credits > 0
    ) cgpa_rows;

    UPDATE public.student_semester_results
    SET
      result_status = v_sem_status,
      gpa = v_sem_gpa,
      cumulative_cgpa = COALESCE(v_sem_cgpa, v_sem_gpa),
      total_credits = v_sem_total_credits,
      earned_credits = v_sem_earned_credits,
      total_obtained_marks = ROUND(v_sem_obt, 2),
      total_max_marks = ROUND(v_sem_max, 2),
      overall_percentage = CASE WHEN v_sem_max > 0 THEN ROUND((v_sem_obt / v_sem_max) * 100, 2) ELSE 0 END,
      referred_subjects = v_referred,
      updated_at = now()
    WHERE id = v_sem_res_id;

    v_tot_students := v_tot_students + 1;
    IF v_sem_status = 'passed' THEN
      v_pass_cnt := v_pass_cnt + 1;
    ELSIF v_sem_status = 'referred' THEN
      v_ref_students := v_ref_students + 1;
    ELSIF v_sem_status = 'failed' THEN
      v_fail_cnt := v_fail_cnt + 1;
    END IF;
  END LOOP;

  UPDATE public.semester_result_batches
  SET
    total_students = v_tot_students,
    passed_students = v_pass_cnt,
    referred_students = v_ref_students,
    failed_students = v_fail_cnt,
    updated_at = now()
  WHERE id = v_batch.id
  RETURNING * INTO v_batch;

  SELECT COALESCE(p.full_name, 'System') AS full_name, COALESCE(ur.role::text, 'staff') AS role
  INTO v_actor
  FROM public.profiles p
  LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
  WHERE p.user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.result_correction_logs (
    result_batch_id, exam_session_id, action, previous_status, new_status, notes,
    actor_user_id, actor_name, actor_role
  ) VALUES (
    v_batch.id, _exam_session_id,
    CASE WHEN v_prev_status IS NULL THEN 'generated' ELSE 'recalculated' END,
    v_prev_status, v_batch.workflow_status,
    format('Aggregated %s student result(s) (%s passed, %s referred, %s failed)', v_tot_students, v_pass_cnt, v_ref_students, v_fail_cnt),
    auth.uid(), COALESCE(v_actor.full_name, 'System'), COALESCE(v_actor.role, 'staff')
  );

  RETURN v_batch;
END;
$$;

-- 14. Transition Semester Result Batch Workflow RPC (Submit -> HOD Verify / Correction -> Admin Approve -> Lock -> Publish)
CREATE OR REPLACE FUNCTION public.transition_semester_result_batch(
  _batch_id uuid,
  _action text,
  _notes text DEFAULT NULL,
  _board_gazette_ref text DEFAULT NULL
)
RETURNS public.semester_result_batches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_batch public.semester_result_batches;
  v_session public.exam_sessions;
  v_reg public.grading_regulations;
  v_is_admin boolean;
  v_is_hod boolean;
  v_teacher_id uuid;
  v_prev_status text;
  v_new_status text;
  v_new_published boolean;
  v_unverified_subjects text;
  v_effective_gazette text;
  v_actor record;
  v_stu_rec record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_batch FROM public.semester_result_batches WHERE id = _batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Result batch % not found', _batch_id;
  END IF;

  SELECT * INTO v_session FROM public.exam_sessions WHERE id = v_batch.exam_session_id;
  SELECT * INTO v_reg FROM public.grading_regulations WHERE id = v_batch.regulation_id;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.is_hod_for_tech(v_batch.technology_code);
  v_teacher_id := public.get_my_teacher_id();
  v_prev_status := v_batch.workflow_status;
  v_new_status := v_batch.workflow_status;
  v_new_published := v_batch.is_published;

  IF _action = 'submit' THEN
    IF NOT v_is_admin AND NOT v_is_hod AND NOT (
      public.has_role(auth.uid(), 'teacher'::app_role)
      AND EXISTS (
        SELECT 1 FROM public.teacher_subject_assignments tsa
        WHERE tsa.teacher_id = v_teacher_id
          AND tsa.is_active = true
          AND tsa.technology_code = v_batch.technology_code
          AND tsa.semester = v_batch.semester
      )
    ) THEN
      RAISE EXCEPTION 'Unauthorized to submit this result batch';
    END IF;
    IF v_batch.workflow_status NOT IN ('draft', 'correction_requested') THEN
      RAISE EXCEPTION 'Only draft or correction_requested batches can be submitted';
    END IF;
    IF v_batch.total_students = 0 THEN
      RAISE EXCEPTION 'Cannot submit an empty result batch';
    END IF;
    v_new_status := 'submitted';

  ELSIF _action = 'hod_verify' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only department HOD or Admin can verify results';
    END IF;
    IF v_batch.workflow_status NOT IN ('draft', 'submitted', 'correction_requested') THEN
      RAISE EXCEPTION 'Result batch status % cannot be verified by HOD', v_batch.workflow_status;
    END IF;
    v_new_status := 'hod_verified';

  ELSIF _action = 'request_correction' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only department HOD or Admin can request corrections';
    END IF;
    IF NULLIF(btrim(_notes), '') IS NULL THEN
      RAISE EXCEPTION 'Correction request requires explicit notes detailing the issue';
    END IF;
    IF v_batch.workflow_status IN ('locked', 'published') THEN
      RAISE EXCEPTION 'Unlock or unpublish the batch before requesting corrections';
    END IF;
    v_new_status := 'correction_requested';

  ELSIF _action = 'admin_approve' THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Only Admin can grant final approval for semester results';
    END IF;
    IF v_batch.workflow_status NOT IN ('submitted', 'hod_verified') THEN
      RAISE EXCEPTION 'Result batch must be submitted or HOD verified before Admin approval';
    END IF;
    v_new_status := 'admin_approved';

  ELSIF _action = 'lock' THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Only Admin can lock semester result batches';
    END IF;
    IF v_batch.workflow_status NOT IN ('admin_approved', 'published') THEN
      RAISE EXCEPTION 'Admin approval is required before locking a semester result batch';
    END IF;
    v_new_status := 'locked';

  ELSIF _action = 'unlock' THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Only Admin can unlock semester result batches';
    END IF;
    IF v_batch.workflow_status NOT IN ('locked', 'published') THEN
      RAISE EXCEPTION 'Result batch is not locked';
    END IF;
    v_new_status := 'admin_approved';
    v_new_published := false;

  ELSIF _action = 'publish' THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Only Admin can publish examination results';
    END IF;
    IF v_batch.workflow_status NOT IN ('admin_approved', 'locked') THEN
      RAISE EXCEPTION 'Result batch must be Admin Approved or Locked before publication';
    END IF;

    -- HARD VERIFICATION GUARD #1: Grading regulation MUST be verified
    IF NOT COALESCE(v_reg.is_regulation_verified, false) THEN
      RAISE EXCEPTION 'Publication blocked: grading regulation "%" (%) is NOT verified against official BTEB rules. Verify the regulation first.', v_reg.name, v_reg.code;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.grading_regulation_bands WHERE regulation_id = v_reg.id) THEN
      RAISE EXCEPTION 'Publication blocked: grading regulation has no configured grade bands.';
    END IF;

    -- HARD VERIFICATION GUARD #2: Every included curriculum blueprint MUST be verified
    SELECT string_agg(DISTINCT s.code, ', ' ORDER BY s.code)
    INTO v_unverified_subjects
    FROM public.student_subject_results ssr
    JOIN public.subjects s ON s.id = ssr.subject_id
    WHERE ssr.result_batch_id = v_batch.id
      AND COALESCE(ssr.is_blueprint_verified, false) = false;

    IF v_unverified_subjects IS NOT NULL THEN
      RAISE EXCEPTION 'Publication blocked: unverified curriculum blueprint on subject(s): %. Verify subject assessment blueprints in Assessment Marks before publishing.', v_unverified_subjects;
    END IF;

    -- HARD VERIFICATION GUARD #3: Official BTEB results require board reference
    v_effective_gazette := COALESCE(NULLIF(btrim(_board_gazette_ref), ''), v_batch.board_gazette_ref, v_session.board_reference);
    IF v_batch.result_origin = 'official_bteb' AND NULLIF(btrim(v_effective_gazette), '') IS NULL THEN
      RAISE EXCEPTION 'Publication blocked: Official BTEB Result requires a verified BTEB gazette / board publication reference.';
    END IF;

    v_new_status := 'published';
    v_new_published := true;

  ELSIF _action = 'unpublish' THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Only Admin can unpublish results';
    END IF;
    v_new_status := 'locked';
    v_new_published := false;

  ELSE
    RAISE EXCEPTION 'Unknown workflow action: %', _action;
  END IF;

  UPDATE public.semester_result_batches
  SET
    workflow_status = v_new_status,
    is_published = v_new_published,
    submitted_by = CASE WHEN _action = 'submit' THEN auth.uid() ELSE submitted_by END,
    submitted_at = CASE WHEN _action = 'submit' THEN now() ELSE submitted_at END,
    hod_verified_by = CASE WHEN _action = 'hod_verify' THEN auth.uid() ELSE hod_verified_by END,
    hod_verified_at = CASE WHEN _action = 'hod_verify' THEN now() ELSE hod_verified_at END,
    admin_approved_by = CASE WHEN _action = 'admin_approve' THEN auth.uid() ELSE admin_approved_by END,
    admin_approved_at = CASE WHEN _action = 'admin_approve' THEN now() ELSE admin_approved_at END,
    locked_by = CASE WHEN _action = 'lock' THEN auth.uid() WHEN _action = 'unlock' THEN NULL ELSE locked_by END,
    locked_at = CASE WHEN _action = 'lock' THEN now() WHEN _action = 'unlock' THEN NULL ELSE locked_at END,
    published_by = CASE WHEN _action = 'publish' THEN auth.uid() WHEN _action IN ('unpublish', 'unlock') THEN NULL ELSE published_by END,
    published_at = CASE WHEN _action = 'publish' THEN now() WHEN _action IN ('unpublish', 'unlock') THEN NULL ELSE published_at END,
    correction_notes = CASE WHEN _action = 'request_correction' THEN btrim(_notes) ELSE correction_notes END,
    board_gazette_ref = COALESCE(NULLIF(btrim(_board_gazette_ref), ''), board_gazette_ref),
    updated_at = now()
  WHERE id = _batch_id
  RETURNING * INTO v_batch;

  UPDATE public.student_semester_results
  SET
    is_published = v_new_published,
    published_at = CASE WHEN v_new_published THEN COALESCE(published_at, now()) ELSE NULL END,
    updated_at = now()
  WHERE result_batch_id = _batch_id;

  IF _action = 'publish' THEN
    UPDATE public.exam_sessions
    SET status = 'published', updated_at = now()
    WHERE id = v_batch.exam_session_id AND status <> 'published';

    -- Notify enrolled students in cohort
    FOR v_stu_rec IN
      SELECT st.profile_id, p.user_id, ssr.result_status, ssr.gpa
      FROM public.student_semester_results ssr
      JOIN public.students st ON st.id = ssr.student_id
      JOIN public.profiles p ON p.id = st.profile_id
      WHERE ssr.result_batch_id = _batch_id
        AND p.user_id IS NOT NULL
    LOOP
      INSERT INTO public.notifications (
        user_id, title, message, type, reference_id, reference_type, is_read, sent_at
      ) VALUES (
        v_stu_rec.user_id,
        format('%s Results Published (Sem %s)',
          CASE WHEN v_batch.result_origin = 'official_bteb' THEN 'Official BTEB' ELSE 'Institutional' END,
          v_batch.semester
        ),
        format('Semester %s examination results are now published. Your GPA: %s (%s).', v_batch.semester, v_stu_rec.gpa, upper(v_stu_rec.result_status)),
        'general',
        _batch_id,
        'semester_result_batch',
        false,
        now()
      );
    END LOOP;
  END IF;

  SELECT COALESCE(p.full_name, 'System') AS full_name, COALESCE(ur.role::text, 'staff') AS role
  INTO v_actor
  FROM public.profiles p
  LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
  WHERE p.user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.result_correction_logs (
    result_batch_id, exam_session_id, action, previous_status, new_status, notes,
    actor_user_id, actor_name, actor_role
  ) VALUES (
    _batch_id, v_batch.exam_session_id, _action, v_prev_status, v_new_status,
    COALESCE(NULLIF(btrim(_notes), ''), format('Workflow transitioned from %s to %s', v_prev_status, v_new_status)),
    auth.uid(), COALESCE(v_actor.full_name, 'System'), COALESCE(v_actor.role, 'staff')
  );

  PERFORM public.log_activity(
    'semester_result_' || _action,
    'semester_result_batch',
    _batch_id::text,
    jsonb_build_object(
      'technology_code', v_batch.technology_code,
      'semester', v_batch.semester,
      'previous_status', v_prev_status,
      'new_status', v_new_status,
      'result_origin', v_batch.result_origin
    )
  );

  RETURN v_batch;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_grading_regulation(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_exam_session_eligibility(uuid, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.override_exam_eligibility(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_semester_result_batch(uuid, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_semester_result_batch(uuid, text, text, text) TO authenticated;
