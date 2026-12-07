-- ============================================================================
-- Migration 11: Complete Marks & Academic Assessment Management System
-- Curriculum-configurable blueprints/components/weightings, cohort-scoped
-- assessment sheets, assignment sync without unintended overwrites,
-- draft/submitted/reviewed/locked workflow, student release gating,
-- immutable audit history, HOD/Admin review & Neon RLS
-- ============================================================================

-- 1. Curriculum Assessment Blueprints (Admin / HOD configurable, no hardcoded unverified rules)
CREATE TABLE IF NOT EXISTS public.assessment_blueprints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  technology_code text NULL REFERENCES public.technologies(code) ON UPDATE CASCADE,
  semester integer NULL CHECK (semester IS NULL OR (semester >= 1 AND semester <= 8)),
  regulation_name text NOT NULL DEFAULT 'Editable Assessment Template (Configure per BTEB Curriculum)',
  is_curriculum_verified boolean NOT NULL DEFAULT false,
  notes text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL,
  updated_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_assessment_blueprints_scope_unique
  ON public.assessment_blueprints (
    COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(technology_code, ''),
    COALESCE(semester, 0)
  )
  WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.assessment_blueprint_components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blueprint_id uuid NOT NULL REFERENCES public.assessment_blueprints(id) ON DELETE CASCADE,
  component_key text NOT NULL CHECK (component_key ~ '^[a-z][a-z0-9_]{1,48}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) >= 2),
  category text NOT NULL CHECK (category IN ('theory_continuous', 'practical_continuous', 'theory_exam', 'practical_exam')),
  max_marks numeric(6,2) NOT NULL DEFAULT 0 CHECK (max_marks >= 0 AND max_marks <= 1000),
  weight_percentage numeric(5,2) NOT NULL DEFAULT 100.00 CHECK (weight_percentage >= 0 AND weight_percentage <= 100),
  source_type text NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual', 'assignment_sync', 'attendance_sync')),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assessment_blueprint_components_unique_key UNIQUE (blueprint_id, component_key)
);

CREATE INDEX IF NOT EXISTS idx_blueprint_components_bp ON public.assessment_blueprint_components (blueprint_id, sort_order);

-- Seed 1 explicitly unverified default template matching existing DB columns so legacy sheets resolve cleanly
INSERT INTO public.assessment_blueprints (
  subject_id, technology_code, semester, regulation_name, is_curriculum_verified, notes
)
SELECT
  NULL, NULL, NULL,
  'Default Editable Template (Verify against applicable BTEB curriculum)',
  false,
  'Initial unverified defaults derived from existing database columns. Configure exact BTEB curriculum caps and weights per subject.'
WHERE NOT EXISTS (
  SELECT 1 FROM public.assessment_blueprints
  WHERE subject_id IS NULL AND technology_code IS NULL AND semester IS NULL AND is_active = true
);

DO $$
DECLARE
  v_bp_id uuid;
BEGIN
  SELECT id INTO v_bp_id
  FROM public.assessment_blueprints
  WHERE subject_id IS NULL AND technology_code IS NULL AND semester IS NULL AND is_active = true
  LIMIT 1;

  IF v_bp_id IS NOT NULL THEN
    INSERT INTO public.assessment_blueprint_components (
      blueprint_id, component_key, label, category, max_marks, weight_percentage, source_type, sort_order, is_active
    ) VALUES
      (v_bp_id, 'tc_attendance', 'Theory Attendance', 'theory_continuous', 10, 100, 'attendance_sync', 10, true),
      (v_bp_id, 'tc_class_test', 'Class Test', 'theory_continuous', 20, 100, 'manual', 20, true),
      (v_bp_id, 'tc_quiz', 'Quiz', 'theory_continuous', 10, 100, 'manual', 30, true),
      (v_bp_id, 'tc_midterm', 'Midterm', 'theory_continuous', 30, 100, 'manual', 40, true),
      (v_bp_id, 'tc_assignment', 'Assignment (Theory)', 'theory_continuous', 10, 100, 'assignment_sync', 50, true),
      (v_bp_id, 'pc_attendance', 'Practical Attendance', 'practical_continuous', 10, 100, 'attendance_sync', 60, true),
      (v_bp_id, 'pc_oral', 'Viva / Oral', 'practical_continuous', 15, 100, 'manual', 70, true),
      (v_bp_id, 'pc_homework', 'Homework / Assignment (Practical)', 'practical_continuous', 10, 100, 'assignment_sync', 80, true),
      (v_bp_id, 'pc_behavior', 'Conduct / Behavior', 'practical_continuous', 10, 100, 'manual', 90, true),
      (v_bp_id, 'pc_job', 'Lab Job Practice', 'practical_continuous', 40, 100, 'manual', 100, true),
      (v_bp_id, 'pc_report', 'Lab Report', 'practical_continuous', 15, 100, 'manual', 110, true),
      (v_bp_id, 'theory_exam_marks', 'Theory Exam / Internal Assessment', 'theory_exam', 100, 100, 'manual', 120, false),
      (v_bp_id, 'practical_exam_marks', 'Practical Exam / Lab Test', 'practical_exam', 100, 100, 'manual', 130, false)
    ON CONFLICT (blueprint_id, component_key) DO NOTHING;
  END IF;
END $$;

-- 2. Assessment Sheets (Cohort / Allocation Register & Workflow State)
CREATE TABLE IF NOT EXISTS public.assessment_sheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_assignment_id uuid NOT NULL UNIQUE REFERENCES public.teacher_subject_assignments(id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  subject_offering_id uuid NULL REFERENCES public.subject_offerings(id) ON DELETE SET NULL,
  session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE,
  semester integer NOT NULL CHECK (semester >= 1 AND semester <= 8),
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  batch_code text NULL,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  blueprint_id uuid NULL REFERENCES public.assessment_blueprints(id) ON DELETE SET NULL,
  workflow_status text NOT NULL DEFAULT 'draft' CHECK (workflow_status IN ('draft', 'submitted', 'reviewed', 'locked')),
  is_released boolean NOT NULL DEFAULT false,
  submitted_by uuid NULL,
  submitted_at timestamptz NULL,
  reviewed_by uuid NULL,
  reviewed_at timestamptz NULL,
  review_notes text NULL,
  locked_by uuid NULL,
  locked_at timestamptz NULL,
  released_by uuid NULL,
  released_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assessment_sheets_tech_sem ON public.assessment_sheets (technology_code, semester, workflow_status);
CREATE INDEX IF NOT EXISTS idx_assessment_sheets_teacher ON public.assessment_sheets (teacher_id, workflow_status);

-- 3. Extend assessment_marks (preserving existing generated tc_total, pc_total, grand_total & unique key)
ALTER TABLE public.assessment_marks
  ADD COLUMN IF NOT EXISTS sheet_id uuid NULL REFERENCES public.assessment_sheets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS teacher_assignment_id uuid NULL REFERENCES public.teacher_subject_assignments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS theory_exam_marks numeric(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS practical_exam_marks numeric(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS extra_component_marks jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS assignment_synced_score numeric(6,2) NULL,
  ADD COLUMN IF NOT EXISTS assignment_synced_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS assignment_manual_override boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS workflow_status text NULL,
  ADD COLUMN IF NOT EXISTS is_released boolean NULL,
  ADD COLUMN IF NOT EXISTS remarks text NULL,
  ADD COLUMN IF NOT EXISTS correction_reason text NULL,
  ADD COLUMN IF NOT EXISTS updated_by uuid NULL;

-- Backfill pre-existing assessment_marks safely as reviewed & released
UPDATE public.assessment_marks
SET
  workflow_status = COALESCE(workflow_status, 'reviewed'),
  is_released = COALESCE(is_released, true)
WHERE workflow_status IS NULL OR is_released IS NULL;

ALTER TABLE public.assessment_marks DROP CONSTRAINT IF EXISTS assessment_marks_workflow_status_check;
ALTER TABLE public.assessment_marks
  ADD CONSTRAINT assessment_marks_workflow_status_check
  CHECK (workflow_status IS NOT NULL AND workflow_status IN ('draft', 'submitted', 'reviewed', 'locked'));

ALTER TABLE public.assessment_marks DROP CONSTRAINT IF EXISTS assessment_marks_non_negative_exams;
ALTER TABLE public.assessment_marks
  ADD CONSTRAINT assessment_marks_non_negative_exams
  CHECK (theory_exam_marks >= 0 AND practical_exam_marks >= 0);

CREATE INDEX IF NOT EXISTS idx_assessment_marks_sheet ON public.assessment_marks (sheet_id) WHERE sheet_id IS NOT NULL;

-- 4. Immutable Audit Log Table for Assessment Marks & Sheet Transitions
CREATE TABLE IF NOT EXISTS public.assessment_mark_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_mark_id uuid NULL REFERENCES public.assessment_marks(id) ON DELETE SET NULL,
  sheet_id uuid NULL REFERENCES public.assessment_sheets(id) ON DELETE SET NULL,
  student_id uuid NULL REFERENCES public.students(id) ON DELETE SET NULL,
  subject_id uuid NULL REFERENCES public.subjects(id) ON DELETE SET NULL,
  technology_code text NULL,
  semester integer NULL,
  action text NOT NULL CHECK (action IN ('created', 'updated', 'corrected', 'status_changed', 'released', 'unreleased', 'assignment_synced')),
  previous_status text NULL,
  new_status text NULL,
  previous_values jsonb NULL,
  new_values jsonb NULL,
  reason text NULL,
  actor_user_id uuid NULL,
  actor_name text NULL,
  actor_role text NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assessment_audit_sheet ON public.assessment_mark_audit_logs (sheet_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_assessment_audit_tech_sem ON public.assessment_mark_audit_logs (technology_code, semester, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_assessment_audit_student ON public.assessment_mark_audit_logs (student_id, subject_id, changed_at DESC);

-- 5. Resolve Applicable Curriculum Blueprint Helper
CREATE OR REPLACE FUNCTION public.resolve_assessment_blueprint_id(
  _subject_id uuid,
  _technology_code text DEFAULT NULL,
  _semester integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT b.id
  FROM public.assessment_blueprints b
  WHERE b.is_active = true
    AND (b.subject_id IS NULL OR b.subject_id = _subject_id)
    AND (b.technology_code IS NULL OR b.technology_code = _technology_code)
    AND (b.semester IS NULL OR b.semester = _semester)
  ORDER BY
    (b.subject_id IS NOT NULL) DESC,
    (b.technology_code IS NOT NULL) DESC,
    (b.semester IS NOT NULL) DESC,
    b.is_curriculum_verified DESC,
    b.created_at ASC
  LIMIT 1
$$;

-- 6. Validation & Workflow Sync Trigger on assessment_marks
CREATE OR REPLACE FUNCTION public.validate_and_sync_assessment_mark()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_stu record;
  v_sheet public.assessment_sheets;
  v_is_admin boolean := auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod boolean := false;
  v_enrolled boolean := true;
  v_bp_id uuid;
  v_comp record;
  v_val numeric;
BEGIN
  SELECT s.id, s.technology, s.semester, s.session_id, s.batch, s.batch_id, s.section_id, COALESCE(s.is_deleted, false) AS is_deleted
  INTO v_stu
  FROM public.students s
  WHERE s.id = NEW.student_id;

  IF NOT FOUND OR v_stu.is_deleted THEN
    RAISE EXCEPTION 'Student % does not exist or has been removed', NEW.student_id;
  END IF;

  NEW.session_id := COALESCE(NEW.session_id, v_stu.session_id);
  NEW.batch_id := COALESCE(NEW.batch_id, v_stu.batch_id);
  NEW.section_id := COALESCE(NEW.section_id, v_stu.section_id);
  v_is_hod := public.is_hod_for_tech(v_stu.technology);

  -- Enforce sheet lock & enrollment when linked to an assessment_sheet
  IF NEW.sheet_id IS NOT NULL THEN
    SELECT * INTO v_sheet FROM public.assessment_sheets WHERE id = NEW.sheet_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Assessment sheet % not found', NEW.sheet_id;
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.workflow_status = 'locked' AND NEW.workflow_status = 'locked'
       AND NOT (OLD.is_released IS DISTINCT FROM v_sheet.is_released AND NEW.is_released = v_sheet.is_released) THEN
      RAISE EXCEPTION 'Assessment marks are locked. An Admin or HOD must unlock the sheet before corrections can be saved.';
    END IF;

    -- Verify active enrollment in cohort and not dropped from subject
    SELECT EXISTS (
      SELECT 1
      FROM public.student_term_enrollments ste
      WHERE ste.student_id = NEW.student_id
        AND ste.status = 'active'
        AND ste.technology_code = v_sheet.technology_code
        AND ste.semester = v_sheet.semester
        AND (v_sheet.session_id IS NULL OR ste.session_id = v_sheet.session_id)
        AND (v_sheet.batch_id IS NULL OR ste.batch_id = v_sheet.batch_id)
        AND (v_sheet.section_id IS NULL OR ste.section_id = v_sheet.section_id)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.student_subject_enrollments sse
      WHERE sse.student_id = NEW.student_id
        AND sse.subject_id = v_sheet.subject_id
        AND sse.semester = v_sheet.semester
        AND sse.status IN ('dropped', 'withdrawn')
    ) INTO v_enrolled;

    IF NOT v_enrolled THEN
      RAISE EXCEPTION 'Student % is not actively enrolled in this subject cohort', NEW.student_id;
    END IF;

    NEW.teacher_assignment_id := COALESCE(NEW.teacher_assignment_id, v_sheet.teacher_assignment_id);
    NEW.teacher_id := COALESCE(NEW.teacher_id, v_sheet.teacher_id);
    NEW.subject_id := v_sheet.subject_id;
    NEW.semester := v_sheet.semester;
    NEW.session_id := COALESCE(v_sheet.session_id, NEW.session_id);
    NEW.subject_offering_id := COALESCE(v_sheet.subject_offering_id, NEW.subject_offering_id);
    NEW.workflow_status := COALESCE(NEW.workflow_status, v_sheet.workflow_status);
    NEW.is_released := COALESCE(NEW.is_released, v_sheet.is_released);
    v_bp_id := COALESCE(v_sheet.blueprint_id, public.resolve_assessment_blueprint_id(v_sheet.subject_id, v_sheet.technology_code, v_sheet.semester));
  ELSE
    -- Legacy / un-sheeted path preserves backward compatibility for existing verification scripts & direct inserts
    IF TG_OP = 'UPDATE' AND OLD.workflow_status = 'locked' AND NEW.workflow_status = 'locked'
       AND OLD.is_released IS NOT DISTINCT FROM NEW.is_released THEN
      RAISE EXCEPTION 'Assessment record is locked';
    END IF;

    IF TG_OP = 'INSERT' THEN
      IF NEW.workflow_status IS NULL THEN
        NEW.workflow_status := 'reviewed';
        NEW.is_released := COALESCE(NEW.is_released, true);
      ELSE
        NEW.is_released := COALESCE(NEW.is_released, NEW.workflow_status IN ('reviewed', 'locked'));
      END IF;
    ELSE
      NEW.workflow_status := COALESCE(NEW.workflow_status, OLD.workflow_status, 'reviewed');
      NEW.is_released := COALESCE(NEW.is_released, OLD.is_released, true);
    END IF;
  END IF;

  -- Non-negative check across fixed mark columns
  IF COALESCE(NEW.tc_attendance, 0) < 0 OR COALESCE(NEW.tc_class_test, 0) < 0 OR COALESCE(NEW.tc_quiz, 0) < 0
     OR COALESCE(NEW.tc_midterm, 0) < 0 OR COALESCE(NEW.tc_assignment, 0) < 0
     OR COALESCE(NEW.pc_attendance, 0) < 0 OR COALESCE(NEW.pc_oral, 0) < 0 OR COALESCE(NEW.pc_homework, 0) < 0
     OR COALESCE(NEW.pc_behavior, 0) < 0 OR COALESCE(NEW.pc_job, 0) < 0 OR COALESCE(NEW.pc_report, 0) < 0
     OR COALESCE(NEW.theory_exam_marks, 0) < 0 OR COALESCE(NEW.practical_exam_marks, 0) < 0 THEN
    RAISE EXCEPTION 'Assessment marks cannot be negative';
  END IF;

  -- Validate against active blueprint component maximums when linked to a sheet
  IF v_bp_id IS NOT NULL THEN
    FOR v_comp IN
      SELECT component_key, label, max_marks
      FROM public.assessment_blueprint_components
      WHERE blueprint_id = v_bp_id AND is_active = true
    LOOP
      v_val := CASE v_comp.component_key
        WHEN 'tc_attendance' THEN COALESCE(NEW.tc_attendance, 0)
        WHEN 'tc_class_test' THEN COALESCE(NEW.tc_class_test, 0)
        WHEN 'tc_quiz' THEN COALESCE(NEW.tc_quiz, 0)
        WHEN 'tc_midterm' THEN COALESCE(NEW.tc_midterm, 0)
        WHEN 'tc_assignment' THEN COALESCE(NEW.tc_assignment, 0)
        WHEN 'pc_attendance' THEN COALESCE(NEW.pc_attendance, 0)
        WHEN 'pc_oral' THEN COALESCE(NEW.pc_oral, 0)
        WHEN 'pc_homework' THEN COALESCE(NEW.pc_homework, 0)
        WHEN 'pc_behavior' THEN COALESCE(NEW.pc_behavior, 0)
        WHEN 'pc_job' THEN COALESCE(NEW.pc_job, 0)
        WHEN 'pc_report' THEN COALESCE(NEW.pc_report, 0)
        WHEN 'theory_exam_marks' THEN COALESCE(NEW.theory_exam_marks, 0)
        WHEN 'practical_exam_marks' THEN COALESCE(NEW.practical_exam_marks, 0)
        ELSE COALESCE((NEW.extra_component_marks->>v_comp.component_key)::numeric, 0)
      END;

      IF v_val < 0 OR v_val > v_comp.max_marks THEN
        RAISE EXCEPTION 'Component "%" mark (%) must be between 0 and %', v_comp.label, v_val, v_comp.max_marks;
      END IF;
    END LOOP;
  END IF;

  NEW.remarks := NULLIF(btrim(NEW.remarks), '');
  NEW.correction_reason := NULLIF(btrim(NEW.correction_reason), '');
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_and_sync_assessment_mark ON public.assessment_marks;
CREATE TRIGGER trg_validate_and_sync_assessment_mark
  BEFORE INSERT OR UPDATE ON public.assessment_marks
  FOR EACH ROW EXECUTE FUNCTION public.validate_and_sync_assessment_mark();

-- 7. Audit History Trigger on assessment_marks
CREATE OR REPLACE FUNCTION public.log_assessment_mark_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor record;
  v_tech text;
  v_action text;
  v_prev jsonb;
  v_next jsonb;
BEGIN
  SELECT p.full_name, COALESCE(ur.role::text, p.role) AS role_name
  INTO v_actor
  FROM public.profiles p
  LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
  WHERE p.user_id = auth.uid()
  LIMIT 1;

  SELECT s.technology INTO v_tech FROM public.students s WHERE s.id = NEW.student_id;

  v_next := jsonb_build_object(
    'tc_attendance', NEW.tc_attendance,
    'tc_class_test', NEW.tc_class_test,
    'tc_quiz', NEW.tc_quiz,
    'tc_midterm', NEW.tc_midterm,
    'tc_assignment', NEW.tc_assignment,
    'pc_attendance', NEW.pc_attendance,
    'pc_oral', NEW.pc_oral,
    'pc_homework', NEW.pc_homework,
    'pc_behavior', NEW.pc_behavior,
    'pc_job', NEW.pc_job,
    'pc_report', NEW.pc_report,
    'theory_exam_marks', NEW.theory_exam_marks,
    'practical_exam_marks', NEW.practical_exam_marks,
    'extra_component_marks', NEW.extra_component_marks,
    'workflow_status', NEW.workflow_status,
    'is_released', NEW.is_released
  );

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.assessment_mark_audit_logs (
      assessment_mark_id, sheet_id, student_id, subject_id, technology_code, semester,
      action, previous_status, new_status, previous_values, new_values, reason,
      actor_user_id, actor_name, actor_role
    ) VALUES (
      NEW.id, NEW.sheet_id, NEW.student_id, NEW.subject_id, v_tech, NEW.semester,
      'created', NULL, NEW.workflow_status, NULL, v_next, COALESCE(NEW.correction_reason, 'Initial assessment entry'),
      auth.uid(), COALESCE(v_actor.full_name, 'System'), COALESCE(v_actor.role_name, 'system')
    );
    RETURN NEW;
  END IF;

  v_prev := jsonb_build_object(
    'tc_attendance', OLD.tc_attendance,
    'tc_class_test', OLD.tc_class_test,
    'tc_quiz', OLD.tc_quiz,
    'tc_midterm', OLD.tc_midterm,
    'tc_assignment', OLD.tc_assignment,
    'pc_attendance', OLD.pc_attendance,
    'pc_oral', OLD.pc_oral,
    'pc_homework', OLD.pc_homework,
    'pc_behavior', OLD.pc_behavior,
    'pc_job', OLD.pc_job,
    'pc_report', OLD.pc_report,
    'theory_exam_marks', OLD.theory_exam_marks,
    'practical_exam_marks', OLD.practical_exam_marks,
    'extra_component_marks', OLD.extra_component_marks,
    'workflow_status', OLD.workflow_status,
    'is_released', OLD.is_released
  );

  IF v_prev IS NOT DISTINCT FROM v_next THEN
    RETURN NEW;
  END IF;

  IF OLD.is_released IS DISTINCT FROM NEW.is_released THEN
    v_action := CASE WHEN NEW.is_released THEN 'released' ELSE 'unreleased' END;
  ELSIF OLD.workflow_status IS DISTINCT FROM NEW.workflow_status THEN
    v_action := 'status_changed';
  ELSIF OLD.assignment_synced_at IS DISTINCT FROM NEW.assignment_synced_at THEN
    v_action := 'assignment_synced';
  ELSIF OLD.workflow_status IN ('submitted', 'reviewed', 'locked') OR NEW.correction_reason IS NOT NULL THEN
    v_action := 'corrected';
  ELSE
    v_action := 'updated';
  END IF;

  INSERT INTO public.assessment_mark_audit_logs (
    assessment_mark_id, sheet_id, student_id, subject_id, technology_code, semester,
    action, previous_status, new_status, previous_values, new_values, reason,
    actor_user_id, actor_name, actor_role
  ) VALUES (
    NEW.id, NEW.sheet_id, NEW.student_id, NEW.subject_id, v_tech, NEW.semester,
    v_action, OLD.workflow_status, NEW.workflow_status, v_prev, v_next,
    COALESCE(NEW.correction_reason, CASE WHEN v_action = 'status_changed' THEN format('Status: %s -> %s', OLD.workflow_status, NEW.workflow_status) ELSE 'Marks updated' END),
    auth.uid(), COALESCE(v_actor.full_name, 'System'), COALESCE(v_actor.role_name, 'system')
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_assessment_mark_audit ON public.assessment_marks;
CREATE TRIGGER trg_log_assessment_mark_audit
  AFTER INSERT OR UPDATE ON public.assessment_marks
  FOR EACH ROW EXECUTE FUNCTION public.log_assessment_mark_audit();

-- 8. Upgrade Assignment Sync so Manual Overrides & Locked Marks are Never Overwritten
CREATE OR REPLACE FUNCTION public.sync_student_assignment_assessment_marks(
  _student_id uuid,
  _subject_id uuid,
  _semester integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_avg_ratio numeric;
  v_assign_cap numeric(6,2) := 5.00;
  v_scaled_score numeric(6,2);
  v_subject_type text;
  v_teacher_id uuid;
  v_session_id uuid;
  v_offering_id uuid;
  v_stu_tech text;
  v_existing record;
  v_bp_id uuid;
  v_comp_cap numeric(6,2);
  v_tc_assign numeric(6,2);
  v_pc_hw numeric(6,2);
  v_sheet_id uuid;
BEGIN
  SELECT
    AVG(s.marks_obtained / NULLIF(a.max_marks, 0)),
    (ARRAY_AGG(a.teacher_id ORDER BY s.graded_at DESC NULLS LAST))[1],
    (ARRAY_AGG(a.session_id ORDER BY s.graded_at DESC NULLS LAST))[1],
    (ARRAY_AGG(a.subject_offering_id ORDER BY s.graded_at DESC NULLS LAST))[1],
    (ARRAY_AGG(a.technology_code ORDER BY s.graded_at DESC NULLS LAST))[1]
  INTO v_avg_ratio, v_teacher_id, v_session_id, v_offering_id, v_stu_tech
  FROM public.assignment_submissions s
  JOIN public.academic_assignments a ON a.id = s.assignment_id
  WHERE s.student_id = _student_id
    AND a.subject_id = _subject_id
    AND a.semester = _semester
    AND a.sync_to_assessment = true
    AND a.status IN ('published', 'closed')
    AND s.status = 'graded'
    AND s.marks_obtained IS NOT NULL;

  IF v_avg_ratio IS NULL THEN
    RETURN;
  END IF;

  SELECT subject_type INTO v_subject_type FROM public.subjects WHERE id = _subject_id;
  SELECT * INTO v_existing
  FROM public.assessment_marks am
  WHERE am.student_id = _student_id
    AND am.subject_id = _subject_id
    AND am.semester = _semester;

  -- Never overwrite locked records or explicit manual overrides automatically
  IF FOUND AND (v_existing.workflow_status = 'locked' OR COALESCE(v_existing.assignment_manual_override, false)) THEN
    RETURN;
  END IF;

  IF v_session_id IS NULL THEN
    SELECT st.session_id INTO v_session_id FROM public.students st WHERE st.id = _student_id;
  END IF;

  v_bp_id := public.resolve_assessment_blueprint_id(_subject_id, v_stu_tech, _semester);
  IF v_bp_id IS NOT NULL THEN
    SELECT max_marks INTO v_comp_cap
    FROM public.assessment_blueprint_components
    WHERE blueprint_id = v_bp_id
      AND is_active = true
      AND component_key = CASE WHEN v_subject_type = 'practical' THEN 'pc_homework' ELSE 'tc_assignment' END
    LIMIT 1;
    IF v_comp_cap IS NOT NULL AND v_comp_cap > 0 THEN
      v_assign_cap := LEAST(v_comp_cap, 100.00);
    END IF;
  END IF;

  -- Keep legacy 0..5 compatibility if no custom verified subject blueprint overrides cap
  IF NOT EXISTS (SELECT 1 FROM public.assessment_blueprints WHERE id = v_bp_id AND subject_id = _subject_id AND is_curriculum_verified = true) THEN
    v_assign_cap := LEAST(v_assign_cap, 5.00);
  END IF;

  v_scaled_score := ROUND(LEAST(v_assign_cap, GREATEST(0.0, v_avg_ratio * v_assign_cap)), 2);

  IF v_subject_type = 'practical' THEN
    v_tc_assign := COALESCE(v_existing.tc_assignment, 0);
    v_pc_hw := v_scaled_score;
  ELSE
    v_tc_assign := v_scaled_score;
    v_pc_hw := COALESCE(v_existing.pc_homework, 0);
  END IF;

  SELECT sh.id INTO v_sheet_id
  FROM public.assessment_sheets sh
  JOIN public.teacher_subject_assignments tsa ON tsa.id = sh.teacher_assignment_id
  WHERE sh.subject_id = _subject_id
    AND sh.semester = _semester
    AND sh.teacher_id = COALESCE(v_teacher_id, sh.teacher_id)
  ORDER BY sh.updated_at DESC
  LIMIT 1;

  INSERT INTO public.assessment_marks (
    student_id, subject_id, semester, teacher_id, session_id, subject_offering_id, sheet_id,
    tc_assignment, pc_homework, assignment_synced_score, assignment_synced_at, assignment_manual_override
  ) VALUES (
    _student_id, _subject_id, _semester, v_teacher_id, v_session_id, v_offering_id, v_sheet_id,
    v_tc_assign, v_pc_hw, v_scaled_score, now(), false
  )
  ON CONFLICT (student_id, subject_id, semester) DO UPDATE
  SET
    teacher_id = COALESCE(EXCLUDED.teacher_id, public.assessment_marks.teacher_id),
    sheet_id = COALESCE(public.assessment_marks.sheet_id, EXCLUDED.sheet_id),
    tc_assignment = EXCLUDED.tc_assignment,
    pc_homework = EXCLUDED.pc_homework,
    assignment_synced_score = EXCLUDED.assignment_synced_score,
    assignment_synced_at = EXCLUDED.assignment_synced_at,
    assignment_manual_override = false,
    updated_at = now();
END;
$$;

-- 9. Cohort Assessment RPCs (SECURITY DEFINER, strict auth.uid() & ownership/RBAC checks)
CREATE OR REPLACE FUNCTION public.get_or_create_assessment_sheet(_teacher_assignment_id uuid)
RETURNS public.assessment_sheets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tsa public.teacher_subject_assignments;
  v_sheet public.assessment_sheets;
  v_batch_code text;
  v_bp_id uuid;
  v_is_admin boolean;
  v_is_hod boolean;
  v_teacher_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_tsa FROM public.teacher_subject_assignments WHERE id = _teacher_assignment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher allocation % not found', _teacher_assignment_id;
  END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.is_hod_for_tech(v_tsa.technology_code);
  v_teacher_id := public.get_my_teacher_id();

  IF NOT v_is_admin AND NOT v_is_hod AND NOT (public.has_role(auth.uid(), 'teacher'::app_role) AND v_teacher_id = v_tsa.teacher_id) THEN
    RAISE EXCEPTION 'Unauthorized: you cannot access the assessment sheet for this allocation';
  END IF;

  SELECT * INTO v_sheet FROM public.assessment_sheets WHERE teacher_assignment_id = _teacher_assignment_id;
  IF FOUND THEN
    RETURN v_sheet;
  END IF;

  IF NOT COALESCE(v_tsa.is_active, false) THEN
    RAISE EXCEPTION 'Cannot initialize assessment sheet for an inactive allocation';
  END IF;

  IF v_tsa.batch_id IS NOT NULL THEN
    SELECT batch_code INTO v_batch_code FROM public.academic_batches WHERE id = v_tsa.batch_id LIMIT 1;
  END IF;
  v_bp_id := public.resolve_assessment_blueprint_id(v_tsa.subject_id, v_tsa.technology_code, v_tsa.semester);

  INSERT INTO public.assessment_sheets (
    teacher_assignment_id, teacher_id, subject_id, subject_offering_id, session_id,
    technology_code, semester, batch_id, batch_code, section_id, blueprint_id,
    workflow_status, is_released
  ) VALUES (
    v_tsa.id, v_tsa.teacher_id, v_tsa.subject_id, v_tsa.subject_offering_id, v_tsa.session_id,
    v_tsa.technology_code, v_tsa.semester, v_tsa.batch_id, COALESCE(v_batch_code, v_tsa.batch), v_tsa.section_id, v_bp_id,
    'draft', false
  )
  RETURNING * INTO v_sheet;

  RETURN v_sheet;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_assessment_sheet_roster(_sheet_id uuid)
RETURNS TABLE (
  student_id uuid,
  roll_number text,
  registration_number text,
  student_name text,
  batch_code text,
  section_id uuid,
  mark_id uuid,
  tc_attendance numeric,
  tc_class_test numeric,
  tc_quiz numeric,
  tc_midterm numeric,
  tc_assignment numeric,
  tc_total numeric,
  pc_attendance numeric,
  pc_oral numeric,
  pc_homework numeric,
  pc_behavior numeric,
  pc_job numeric,
  pc_report numeric,
  pc_total numeric,
  theory_exam_marks numeric,
  practical_exam_marks numeric,
  extra_component_marks jsonb,
  grand_total numeric,
  assignment_avg_scaled numeric,
  assignment_synced_score numeric,
  assignment_manual_override boolean,
  attendance_classes_held integer,
  attendance_present integer,
  attendance_percentage numeric,
  workflow_status text,
  is_released boolean,
  remarks text,
  correction_reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
#variable_conflict use_column
DECLARE
  v_sheet public.assessment_sheets;
  v_subject_type text;
  v_bp_id uuid;
  v_assign_cap numeric := 5.0;
  v_allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_sheet FROM public.assessment_sheets WHERE id = _sheet_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_allowed := public.has_role(auth.uid(), 'admin'::app_role)
    OR public.is_hod_for_tech(v_sheet.technology_code)
    OR (public.has_role(auth.uid(), 'teacher'::app_role) AND public.get_my_teacher_id() = v_sheet.teacher_id);

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Unauthorized: you cannot access this assessment roster';
  END IF;

  SELECT subject_type INTO v_subject_type FROM public.subjects WHERE id = v_sheet.subject_id;
  v_bp_id := COALESCE(v_sheet.blueprint_id, public.resolve_assessment_blueprint_id(v_sheet.subject_id, v_sheet.technology_code, v_sheet.semester));
  IF v_bp_id IS NOT NULL THEN
    SELECT COALESCE(max_marks, 5.0) INTO v_assign_cap
    FROM public.assessment_blueprint_components
    WHERE blueprint_id = v_bp_id
      AND component_key = CASE WHEN v_subject_type = 'practical' THEN 'pc_homework' ELSE 'tc_assignment' END
      AND is_active = true
    LIMIT 1;
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (st.roll_number, st.id)
    st.id AS student_id,
    st.roll_number,
    st.registration_number,
    COALESCE(p.full_name, 'Student') AS student_name,
    COALESCE(ab.batch_code, st.batch) AS batch_code,
    ste.section_id,
    am.id AS mark_id,
    COALESCE(am.tc_attendance, 0) AS tc_attendance,
    COALESCE(am.tc_class_test, 0) AS tc_class_test,
    COALESCE(am.tc_quiz, 0) AS tc_quiz,
    COALESCE(am.tc_midterm, 0) AS tc_midterm,
    COALESCE(am.tc_assignment, 0) AS tc_assignment,
    COALESCE(am.tc_total, 0) AS tc_total,
    COALESCE(am.pc_attendance, 0) AS pc_attendance,
    COALESCE(am.pc_oral, 0) AS pc_oral,
    COALESCE(am.pc_homework, 0) AS pc_homework,
    COALESCE(am.pc_behavior, 0) AS pc_behavior,
    COALESCE(am.pc_job, 0) AS pc_job,
    COALESCE(am.pc_report, 0) AS pc_report,
    COALESCE(am.pc_total, 0) AS pc_total,
    COALESCE(am.theory_exam_marks, 0) AS theory_exam_marks,
    COALESCE(am.practical_exam_marks, 0) AS practical_exam_marks,
    COALESCE(am.extra_component_marks, '{}'::jsonb) AS extra_component_marks,
    COALESCE(am.grand_total, 0) AS grand_total,
    asg.avg_scaled AS assignment_avg_scaled,
    am.assignment_synced_score,
    COALESCE(am.assignment_manual_override, false) AS assignment_manual_override,
    COALESCE(att.classes_held, 0)::integer AS attendance_classes_held,
    COALESCE(att.present_cnt, 0)::integer AS attendance_present,
    COALESCE(att.pct, 0)::numeric AS attendance_percentage,
    COALESCE(am.workflow_status, v_sheet.workflow_status) AS workflow_status,
    COALESCE(am.is_released, v_sheet.is_released) AS is_released,
    am.remarks,
    am.correction_reason
  FROM public.students st
  JOIN public.profiles p ON p.id = st.profile_id
  JOIN public.student_term_enrollments ste ON ste.student_id = st.id
  LEFT JOIN public.academic_batches ab ON ab.id = ste.batch_id
  LEFT JOIN public.assessment_marks am
    ON am.student_id = st.id AND am.subject_id = v_sheet.subject_id AND am.semester = v_sheet.semester
  LEFT JOIN LATERAL (
    SELECT ROUND(LEAST(v_assign_cap, GREATEST(0.0, AVG(sub.marks_obtained / NULLIF(aa.max_marks, 0)) * v_assign_cap)), 2) AS avg_scaled
    FROM public.assignment_submissions sub
    JOIN public.academic_assignments aa ON aa.id = sub.assignment_id
    WHERE sub.student_id = st.id
      AND aa.subject_id = v_sheet.subject_id
      AND aa.semester = v_sheet.semester
      AND aa.sync_to_assessment = true
      AND aa.status IN ('published', 'closed')
      AND sub.status = 'graded'
      AND sub.marks_obtained IS NOT NULL
  ) asg ON true
  LEFT JOIN LATERAL (
    SELECT
      count(*) AS classes_held,
      count(*) FILTER (WHERE a.status IN ('present', 'late')) AS present_cnt,
      CASE WHEN count(*) > 0 THEN ROUND((count(*) FILTER (WHERE a.status IN ('present', 'late'))::numeric / count(*)::numeric) * 100, 1) ELSE 0 END AS pct
    FROM public.attendance a
    WHERE a.student_id = st.id AND a.subject_id = v_sheet.subject_id
  ) att ON true
  WHERE COALESCE(st.is_deleted, false) = false
    AND ste.status = 'active'
    AND ste.technology_code = v_sheet.technology_code
    AND ste.semester = v_sheet.semester
    AND (v_sheet.session_id IS NULL OR ste.session_id = v_sheet.session_id)
    AND (
      v_sheet.batch_id IS NULL
      OR ste.batch_id = v_sheet.batch_id
      OR (v_sheet.batch_code IS NOT NULL AND st.batch = v_sheet.batch_code)
    )
    AND (v_sheet.section_id IS NULL OR ste.section_id = v_sheet.section_id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.student_subject_enrollments sse
      WHERE sse.student_id = st.id
        AND sse.subject_id = v_sheet.subject_id
        AND sse.semester = v_sheet.semester
        AND sse.status IN ('dropped', 'withdrawn')
    )
  ORDER BY st.roll_number ASC, st.id ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_assessment_sheet_marks(
  _sheet_id uuid,
  _entries jsonb,
  _correction_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sheet public.assessment_sheets;
  v_is_admin boolean;
  v_is_hod boolean;
  v_teacher_id uuid;
  v_entry jsonb;
  v_stu_id uuid;
  v_existing public.assessment_marks;
  v_saved integer := 0;
  v_manual_override boolean;
  v_tc_assign numeric;
  v_pc_hw numeric;
  v_subject_type text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_sheet FROM public.assessment_sheets WHERE id = _sheet_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment sheet % not found', _sheet_id;
  END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.is_hod_for_tech(v_sheet.technology_code);
  v_teacher_id := public.get_my_teacher_id();

  IF NOT v_is_admin AND NOT v_is_hod AND NOT (public.has_role(auth.uid(), 'teacher'::app_role) AND v_teacher_id = v_sheet.teacher_id) THEN
    RAISE EXCEPTION 'Unauthorized: you do not have permission to edit this assessment sheet';
  END IF;

  IF v_sheet.workflow_status = 'locked' THEN
    RAISE EXCEPTION 'Assessment sheet is locked. Unlock the sheet before saving corrections.';
  END IF;

  IF v_sheet.workflow_status IN ('submitted', 'reviewed') AND NULLIF(btrim(_correction_reason), '') IS NULL THEN
    RAISE EXCEPTION 'A correction reason is required when modifying submitted or reviewed marks';
  END IF;

  IF _entries IS NULL OR jsonb_typeof(_entries) <> 'array' OR jsonb_array_length(_entries) = 0 THEN
    RAISE EXCEPTION 'At least one student marks row is required';
  END IF;

  SELECT subject_type INTO v_subject_type FROM public.subjects WHERE id = v_sheet.subject_id;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(_entries)
  LOOP
    v_stu_id := (v_entry->>'student_id')::uuid;
    SELECT * INTO v_existing
    FROM public.assessment_marks am
    WHERE am.student_id = v_stu_id
      AND am.subject_id = v_sheet.subject_id
      AND am.semester = v_sheet.semester
    FOR UPDATE;

    v_tc_assign := COALESCE((v_entry->>'tc_assignment')::numeric, COALESCE(v_existing.tc_assignment, 0));
    v_pc_hw := COALESCE((v_entry->>'pc_homework')::numeric, COALESCE(v_existing.pc_homework, 0));

    -- Detect manual override vs preserved assignment sync
    IF FOUND AND v_existing.assignment_synced_score IS NOT NULL THEN
      IF v_subject_type = 'practical' THEN
        v_manual_override := (v_pc_hw IS DISTINCT FROM v_existing.assignment_synced_score);
      ELSE
        v_manual_override := (v_tc_assign IS DISTINCT FROM v_existing.assignment_synced_score);
      END IF;
    ELSE
      v_manual_override := COALESCE(v_existing.assignment_manual_override, false);
    END IF;

    INSERT INTO public.assessment_marks (
      student_id, subject_id, semester, teacher_id, teacher_assignment_id,
      session_id, subject_offering_id, sheet_id, batch_id, section_id,
      tc_attendance, tc_class_test, tc_quiz, tc_midterm, tc_assignment,
      pc_attendance, pc_oral, pc_homework, pc_behavior, pc_job, pc_report,
      theory_exam_marks, practical_exam_marks, extra_component_marks,
      workflow_status, is_released, remarks, correction_reason, assignment_manual_override
    ) VALUES (
      v_stu_id, v_sheet.subject_id, v_sheet.semester, v_sheet.teacher_id, v_sheet.teacher_assignment_id,
      v_sheet.session_id, v_sheet.subject_offering_id, v_sheet.id, v_sheet.batch_id, v_sheet.section_id,
      COALESCE((v_entry->>'tc_attendance')::numeric, 0),
      COALESCE((v_entry->>'tc_class_test')::numeric, 0),
      COALESCE((v_entry->>'tc_quiz')::numeric, 0),
      COALESCE((v_entry->>'tc_midterm')::numeric, 0),
      v_tc_assign,
      COALESCE((v_entry->>'pc_attendance')::numeric, 0),
      COALESCE((v_entry->>'pc_oral')::numeric, 0),
      v_pc_hw,
      COALESCE((v_entry->>'pc_behavior')::numeric, 0),
      COALESCE((v_entry->>'pc_job')::numeric, 0),
      COALESCE((v_entry->>'pc_report')::numeric, 0),
      COALESCE((v_entry->>'theory_exam_marks')::numeric, 0),
      COALESCE((v_entry->>'practical_exam_marks')::numeric, 0),
      COALESCE(v_entry->'extra_component_marks', '{}'::jsonb),
      v_sheet.workflow_status,
      v_sheet.is_released,
      NULLIF(btrim(v_entry->>'remarks'), ''),
      NULLIF(btrim(_correction_reason), ''),
      v_manual_override
    )
    ON CONFLICT (student_id, subject_id, semester) DO UPDATE
    SET
      sheet_id = EXCLUDED.sheet_id,
      teacher_assignment_id = EXCLUDED.teacher_assignment_id,
      teacher_id = COALESCE(EXCLUDED.teacher_id, public.assessment_marks.teacher_id),
      tc_attendance = EXCLUDED.tc_attendance,
      tc_class_test = EXCLUDED.tc_class_test,
      tc_quiz = EXCLUDED.tc_quiz,
      tc_midterm = EXCLUDED.tc_midterm,
      tc_assignment = EXCLUDED.tc_assignment,
      pc_attendance = EXCLUDED.pc_attendance,
      pc_oral = EXCLUDED.pc_oral,
      pc_homework = EXCLUDED.pc_homework,
      pc_behavior = EXCLUDED.pc_behavior,
      pc_job = EXCLUDED.pc_job,
      pc_report = EXCLUDED.pc_report,
      theory_exam_marks = EXCLUDED.theory_exam_marks,
      practical_exam_marks = EXCLUDED.practical_exam_marks,
      extra_component_marks = EXCLUDED.extra_component_marks,
      workflow_status = v_sheet.workflow_status,
      is_released = v_sheet.is_released,
      remarks = EXCLUDED.remarks,
      correction_reason = EXCLUDED.correction_reason,
      assignment_manual_override = EXCLUDED.assignment_manual_override;

    v_saved := v_saved + 1;
  END LOOP;

  UPDATE public.assessment_sheets SET updated_at = now() WHERE id = _sheet_id;
  RETURN jsonb_build_object('sheet_id', _sheet_id, 'saved_count', v_saved);
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_assessment_sheet_status(
  _sheet_id uuid,
  _action text,
  _notes text DEFAULT NULL
)
RETURNS public.assessment_sheets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sheet public.assessment_sheets;
  v_is_admin boolean;
  v_is_hod boolean;
  v_teacher_id uuid;
  v_next_status text;
  v_next_released boolean;
  v_subj record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_sheet FROM public.assessment_sheets WHERE id = _sheet_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment sheet % not found', _sheet_id;
  END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.is_hod_for_tech(v_sheet.technology_code);
  v_teacher_id := public.get_my_teacher_id();

  v_next_status := v_sheet.workflow_status;
  v_next_released := v_sheet.is_released;

  IF _action = 'submit' THEN
    IF NOT v_is_admin AND NOT (public.has_role(auth.uid(), 'teacher'::app_role) AND v_teacher_id = v_sheet.teacher_id) THEN
      RAISE EXCEPTION 'Unauthorized: only the assigned instructor or administrator can submit marks';
    END IF;
    IF v_sheet.workflow_status NOT IN ('draft', 'submitted') THEN
      RAISE EXCEPTION 'Only draft marks can be submitted (current state: %)', v_sheet.workflow_status;
    END IF;
    v_next_status := 'submitted';
  ELSIF _action = 'return_to_draft' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or Department HOD can return marks to draft';
    END IF;
    IF v_sheet.workflow_status = 'locked' AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Locked sheets must be unlocked before returning to draft';
    END IF;
    v_next_status := 'draft';
    v_next_released := false;
  ELSIF _action = 'review' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or Department HOD can mark assessment sheets as reviewed';
    END IF;
    IF v_sheet.workflow_status NOT IN ('submitted', 'reviewed') THEN
      RAISE EXCEPTION 'Marks must be submitted before review';
    END IF;
    v_next_status := 'reviewed';
  ELSIF _action = 'lock' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or Department HOD can lock assessment marks';
    END IF;
    v_next_status := 'locked';
  ELSIF _action = 'unlock' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or Department HOD can unlock assessment marks';
    END IF;
    v_next_status := 'reviewed';
  ELSIF _action = 'release' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or Department HOD can release internal assessment marks to students';
    END IF;
    IF v_sheet.workflow_status NOT IN ('reviewed', 'locked') THEN
      RAISE EXCEPTION 'Assessment sheet must be reviewed or locked before releasing marks to students';
    END IF;
    v_next_released := true;
  ELSIF _action = 'unrelease' THEN
    IF NOT v_is_admin AND NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or Department HOD can hide released marks';
    END IF;
    v_next_released := false;
  ELSE
    RAISE EXCEPTION 'Unsupported action: %', _action;
  END IF;

  UPDATE public.assessment_sheets
  SET
    workflow_status = v_next_status,
    is_released = v_next_released,
    submitted_by = CASE WHEN _action = 'submit' THEN auth.uid() ELSE submitted_by END,
    submitted_at = CASE WHEN _action = 'submit' THEN now() ELSE submitted_at END,
    reviewed_by = CASE WHEN _action = 'review' THEN auth.uid() ELSE reviewed_by END,
    reviewed_at = CASE WHEN _action = 'review' THEN now() ELSE reviewed_at END,
    review_notes = COALESCE(NULLIF(btrim(_notes), ''), review_notes),
    locked_by = CASE WHEN _action = 'lock' THEN auth.uid() ELSE locked_by END,
    locked_at = CASE WHEN _action = 'lock' THEN now() ELSE locked_at END,
    released_by = CASE WHEN _action = 'release' THEN auth.uid() ELSE released_by END,
    released_at = CASE WHEN _action = 'release' THEN now() ELSE released_at END,
    updated_at = now()
  WHERE id = _sheet_id
  RETURNING * INTO v_sheet;

  UPDATE public.assessment_marks
  SET
    workflow_status = v_next_status,
    is_released = v_next_released,
    correction_reason = COALESCE(NULLIF(btrim(_notes), ''), format('Sheet action: %s', _action))
  WHERE sheet_id = _sheet_id;

  -- Notify enrolled students when internal/subject assessment marks are released
  IF _action = 'release' AND v_next_released THEN
    SELECT code, name INTO v_subj FROM public.subjects WHERE id = v_sheet.subject_id LIMIT 1;
    INSERT INTO public.notifications (user_id, title, message, type, reference_id, reference_type)
    SELECT DISTINCT
      p.user_id,
      format('Assessment Marks Released: %s', COALESCE(v_subj.name, 'Subject')),
      format(
        'Continuous & internal assessment marks for %s (%s • Sem %s) are now available.',
        COALESCE(v_subj.name, 'Subject'),
        COALESCE(v_subj.code, ''),
        v_sheet.semester
      ),
      'general',
      v_sheet.id,
      'assessment_sheet'
    FROM public.students st
    JOIN public.profiles p ON p.id = st.profile_id
    JOIN public.student_term_enrollments ste ON ste.student_id = st.id
    WHERE p.user_id IS NOT NULL
      AND COALESCE(st.is_deleted, false) = false
      AND ste.status = 'active'
      AND ste.technology_code = v_sheet.technology_code
      AND ste.semester = v_sheet.semester
      AND (v_sheet.session_id IS NULL OR ste.session_id = v_sheet.session_id)
      AND (v_sheet.batch_id IS NULL OR ste.batch_id = v_sheet.batch_id)
      AND (v_sheet.section_id IS NULL OR ste.section_id = v_sheet.section_id);
  END IF;

  RETURN v_sheet;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_sheet_assignment_marks(
  _sheet_id uuid,
  _overwrite_manual boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sheet public.assessment_sheets;
  v_is_admin boolean;
  v_is_hod boolean;
  v_teacher_id uuid;
  v_row record;
  v_synced integer := 0;
  v_skipped_override integer := 0;
  v_subject_type text;
  v_bp_id uuid;
  v_assign_cap numeric(6,2) := 5.00;
  v_comp_cap numeric(6,2);
  v_scaled numeric(6,2);
  v_existing public.assessment_marks;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_sheet FROM public.assessment_sheets WHERE id = _sheet_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assessment sheet % not found', _sheet_id;
  END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.is_hod_for_tech(v_sheet.technology_code);
  v_teacher_id := public.get_my_teacher_id();

  IF NOT v_is_admin AND NOT v_is_hod AND NOT (public.has_role(auth.uid(), 'teacher'::app_role) AND v_teacher_id = v_sheet.teacher_id) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_sheet.workflow_status = 'locked' THEN
    RAISE EXCEPTION 'Assessment sheet is locked; unlock before syncing assignment marks';
  END IF;

  SELECT subject_type INTO v_subject_type FROM public.subjects WHERE id = v_sheet.subject_id;
  v_bp_id := COALESCE(v_sheet.blueprint_id, public.resolve_assessment_blueprint_id(v_sheet.subject_id, v_sheet.technology_code, v_sheet.semester));

  IF v_bp_id IS NOT NULL THEN
    SELECT max_marks INTO v_comp_cap
    FROM public.assessment_blueprint_components
    WHERE blueprint_id = v_bp_id
      AND is_active = true
      AND component_key = CASE WHEN v_subject_type = 'practical' THEN 'pc_homework' ELSE 'tc_assignment' END
    LIMIT 1;
    IF v_comp_cap IS NOT NULL AND v_comp_cap > 0 THEN
      v_assign_cap := v_comp_cap;
    END IF;
  END IF;

  FOR v_row IN
    SELECT
      sub.student_id,
      AVG(sub.marks_obtained / NULLIF(aa.max_marks, 0)) AS avg_ratio
    FROM public.assignment_submissions sub
    JOIN public.academic_assignments aa ON aa.id = sub.assignment_id
    WHERE aa.subject_id = v_sheet.subject_id
      AND aa.semester = v_sheet.semester
      AND aa.sync_to_assessment = true
      AND aa.status IN ('published', 'closed')
      AND sub.status = 'graded'
      AND sub.marks_obtained IS NOT NULL
    GROUP BY sub.student_id
  LOOP
    v_scaled := ROUND(LEAST(v_assign_cap, GREATEST(0.0, v_row.avg_ratio * v_assign_cap)), 2);

    SELECT * INTO v_existing
    FROM public.assessment_marks am
    WHERE am.student_id = v_row.student_id
      AND am.subject_id = v_sheet.subject_id
      AND am.semester = v_sheet.semester
    FOR UPDATE;

    IF FOUND AND COALESCE(v_existing.assignment_manual_override, false) AND NOT _overwrite_manual THEN
      v_skipped_override := v_skipped_override + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.assessment_marks (
      student_id, subject_id, semester, teacher_id, teacher_assignment_id,
      session_id, subject_offering_id, sheet_id, batch_id, section_id,
      tc_assignment, pc_homework, assignment_synced_score, assignment_synced_at, assignment_manual_override,
      workflow_status, is_released, correction_reason
    ) VALUES (
      v_row.student_id, v_sheet.subject_id, v_sheet.semester, v_sheet.teacher_id, v_sheet.teacher_assignment_id,
      v_sheet.session_id, v_sheet.subject_offering_id, v_sheet.id, v_sheet.batch_id, v_sheet.section_id,
      CASE WHEN v_subject_type = 'practical' THEN 0 ELSE v_scaled END,
      CASE WHEN v_subject_type = 'practical' THEN v_scaled ELSE 0 END,
      v_scaled, now(), false, v_sheet.workflow_status, v_sheet.is_released, 'Synced graded assignment marks'
    )
    ON CONFLICT (student_id, subject_id, semester) DO UPDATE
    SET
      sheet_id = EXCLUDED.sheet_id,
      teacher_assignment_id = EXCLUDED.teacher_assignment_id,
      tc_assignment = CASE WHEN v_subject_type = 'practical' THEN public.assessment_marks.tc_assignment ELSE v_scaled END,
      pc_homework = CASE WHEN v_subject_type = 'practical' THEN v_scaled ELSE public.assessment_marks.pc_homework END,
      assignment_synced_score = v_scaled,
      assignment_synced_at = now(),
      assignment_manual_override = false,
      correction_reason = 'Synced graded assignment marks';

    v_synced := v_synced + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'sheet_id', _sheet_id,
    'synced_count', v_synced,
    'skipped_manual_overrides', v_skipped_override
  );
END;
$$;

-- 10. Neon RLS Policies
ALTER TABLE public.assessment_blueprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_blueprint_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_mark_audit_logs ENABLE ROW LEVEL SECURITY;

-- Blueprints RLS
DROP POLICY IF EXISTS "Authenticated users view assessment blueprints" ON public.assessment_blueprints;
CREATE POLICY "Authenticated users view assessment blueprints"
  ON public.assessment_blueprints FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins manage all assessment blueprints" ON public.assessment_blueprints;
CREATE POLICY "Admins manage all assessment blueprints"
  ON public.assessment_blueprints FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs manage department assessment blueprints" ON public.assessment_blueprints;
CREATE POLICY "HODs manage department assessment blueprints"
  ON public.assessment_blueprints FOR ALL
  USING (public.is_hod_for_tech(technology_code))
  WITH CHECK (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Authenticated users view blueprint components" ON public.assessment_blueprint_components;
CREATE POLICY "Authenticated users view blueprint components"
  ON public.assessment_blueprint_components FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins manage all blueprint components" ON public.assessment_blueprint_components;
CREATE POLICY "Admins manage all blueprint components"
  ON public.assessment_blueprint_components FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs manage department blueprint components" ON public.assessment_blueprint_components;
CREATE POLICY "HODs manage department blueprint components"
  ON public.assessment_blueprint_components FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.assessment_blueprints b
      WHERE b.id = blueprint_id AND public.is_hod_for_tech(b.technology_code)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assessment_blueprints b
      WHERE b.id = blueprint_id AND public.is_hod_for_tech(b.technology_code)
    )
  );

-- Assessment Sheets RLS
DROP POLICY IF EXISTS "Admins manage all assessment sheets" ON public.assessment_sheets;
CREATE POLICY "Admins manage all assessment sheets"
  ON public.assessment_sheets FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs view and review department assessment sheets" ON public.assessment_sheets;
CREATE POLICY "HODs view and review department assessment sheets"
  ON public.assessment_sheets FOR ALL
  USING (public.is_hod_for_tech(technology_code))
  WITH CHECK (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers manage own assessment sheets" ON public.assessment_sheets;
CREATE POLICY "Teachers manage own assessment sheets"
  ON public.assessment_sheets FOR ALL
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = public.get_my_teacher_id()
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = public.get_my_teacher_id()
  );

DROP POLICY IF EXISTS "Students view released cohort assessment sheets" ON public.assessment_sheets;
CREATE POLICY "Students view released cohort assessment sheets"
  ON public.assessment_sheets FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND is_released = true
    AND EXISTS (
      SELECT 1
      FROM public.student_term_enrollments ste
      WHERE ste.student_id = public.get_my_student_id()
        AND ste.status = 'active'
        AND ste.technology_code = public.assessment_sheets.technology_code
        AND ste.semester = public.assessment_sheets.semester
    )
  );

-- Update Student & HOD RLS on assessment_marks
DROP POLICY IF EXISTS "Students can view their own marks" ON public.assessment_marks;
CREATE POLICY "Students can view their own marks"
  ON public.assessment_marks FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND student_id = public.get_my_student_id()
    AND COALESCE(is_released, false) = true
  );

DROP POLICY IF EXISTS "HODs view department assessment marks" ON public.assessment_marks;
CREATE POLICY "HODs view department assessment marks"
  ON public.assessment_marks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.students st
      WHERE st.id = public.assessment_marks.student_id AND public.is_hod_for_tech(st.technology)
    )
  );

DROP POLICY IF EXISTS "HODs update department assessment marks" ON public.assessment_marks;
CREATE POLICY "HODs update department assessment marks"
  ON public.assessment_marks FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.students st
      WHERE st.id = public.assessment_marks.student_id AND public.is_hod_for_tech(st.technology)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.students st
      WHERE st.id = public.assessment_marks.student_id AND public.is_hod_for_tech(st.technology)
    )
  );

-- Audit Logs RLS (read-only)
DROP POLICY IF EXISTS "Admins view all assessment mark audit logs" ON public.assessment_mark_audit_logs;
CREATE POLICY "Admins view all assessment mark audit logs"
  ON public.assessment_mark_audit_logs FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs view department assessment mark audit logs" ON public.assessment_mark_audit_logs;
CREATE POLICY "HODs view department assessment mark audit logs"
  ON public.assessment_mark_audit_logs FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers view own assessment mark audit logs" ON public.assessment_mark_audit_logs;
CREATE POLICY "Teachers view own assessment mark audit logs"
  ON public.assessment_mark_audit_logs FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND (
      EXISTS (
        SELECT 1 FROM public.assessment_sheets sh
        WHERE sh.id = public.assessment_mark_audit_logs.sheet_id AND sh.teacher_id = public.get_my_teacher_id()
      )
      OR EXISTS (
        SELECT 1 FROM public.assessment_marks am
        WHERE am.id = public.assessment_mark_audit_logs.assessment_mark_id AND am.teacher_id = public.get_my_teacher_id()
      )
    )
  );

-- 11. Extend Realtime NOTIFY Bridge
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
    WHEN 'attendance' THEN 'attendance'
    WHEN 'attendance_audit_logs' THEN 'attendance'
    WHEN 'attendance_policies' THEN 'attendance'
    WHEN 'academic_assignments' THEN 'coursework'
    WHEN 'assignment_submissions' THEN 'coursework'
    WHEN 'assignment_submission_events' THEN 'coursework'
    WHEN 'course_materials' THEN 'materials'
    WHEN 'assessment_marks' THEN 'marks'
    WHEN 'assessment_sheets' THEN 'marks'
    WHEN 'assessment_blueprints' THEN 'marks'
    WHEN 'assessment_blueprint_components' THEN 'marks'
    WHEN 'assessment_mark_audit_logs' THEN 'marks'
    WHEN 'notifications' THEN 'notifications'
    WHEN 'activity_logs' THEN 'activity-logs'
    WHEN 'realtime_anomaly_rules' THEN 'realtime-audit'
    WHEN 'realtime_subscription_audit' THEN 'realtime-audit'
    ELSE 'all'
  END;

  v_row := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  v_id := COALESCE(v_row->>'id', v_row->>'day_of_week', '');

  PERFORM pg_notify(
    'diet_realtime',
    json_build_object(
      'topic', v_topic,
      'table', TG_TABLE_NAME,
      'op', TG_OP,
      'id', v_id,
      'ts', extract(epoch from now()) * 1000
    )::text
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'assessment_blueprints',
    'assessment_blueprint_components',
    'assessment_sheets',
    'assessment_mark_audit_logs'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;

-- 12. Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.assessment_blueprints,
  public.assessment_blueprint_components,
  public.assessment_sheets
TO authenticated;

GRANT SELECT ON public.assessment_mark_audit_logs TO authenticated;

REVOKE ALL ON FUNCTION public.get_or_create_assessment_sheet(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_assessment_sheet(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_assessment_sheet_roster(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_assessment_sheet_roster(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.save_assessment_sheet_marks(uuid, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_assessment_sheet_marks(uuid, jsonb, text) TO authenticated;

REVOKE ALL ON FUNCTION public.transition_assessment_sheet_status(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transition_assessment_sheet_status(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.sync_sheet_assignment_marks(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_sheet_assignment_marks(uuid, boolean) TO authenticated;

GRANT EXECUTE ON FUNCTION public.resolve_assessment_blueprint_id(uuid, text, integer) TO authenticated;
