-- ============================================================================
-- Migration 9: Assignment & Submission Management System
-- Coursework assignments scoped to active teacher allocations & cohorts,
-- student enrollment checks, deadline/late/resubmission workflows,
-- private attachment keys, grading + assessment marks sync, notifications & RLS
-- ============================================================================

-- 1. Extend notifications_type_check to permit 'assignment_alert'
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'class_reminder',
    'fee_reminder',
    'result_published',
    'attendance_alert',
    'assignment_alert',
    'general',
    'announcement',
    'security_alert'
  ));

-- 2. Coursework Assignments table
CREATE TABLE IF NOT EXISTS public.academic_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_assignment_id uuid NOT NULL REFERENCES public.teacher_subject_assignments(id) ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  subject_offering_id uuid NULL REFERENCES public.subject_offerings(id) ON DELETE SET NULL,
  session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE,
  semester integer NOT NULL CHECK (semester >= 1 AND semester <= 8),
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  batch_code text NULL,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) >= 3),
  instructions text NULL,
  max_marks numeric(6,2) NOT NULL DEFAULT 5.00 CHECK (max_marks > 0 AND max_marks <= 1000),
  due_at timestamptz NOT NULL,
  allow_late_submission boolean NOT NULL DEFAULT true,
  allow_file_submission boolean NOT NULL DEFAULT true,
  allow_text_submission boolean NOT NULL DEFAULT true,
  sync_to_assessment boolean NOT NULL DEFAULT true,
  attachment_key text NULL,
  attachment_name text NULL,
  attachment_mime text NULL,
  attachment_size bigint NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed', 'archived')),
  published_at timestamptz NULL,
  created_by_user_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_assignments_submission_mode_check CHECK (allow_file_submission OR allow_text_submission)
);

CREATE INDEX IF NOT EXISTS idx_academic_assignments_teacher ON public.academic_assignments (teacher_id, status, due_at DESC);
CREATE INDEX IF NOT EXISTS idx_academic_assignments_cohort ON public.academic_assignments (technology_code, semester, status, due_at DESC);
CREATE INDEX IF NOT EXISTS idx_academic_assignments_subject ON public.academic_assignments (subject_id, semester);
CREATE INDEX IF NOT EXISTS idx_academic_assignments_tsa ON public.academic_assignments (teacher_assignment_id);

-- 3. Student Submissions table
CREATE TABLE IF NOT EXISTS public.assignment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.academic_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  submission_text text NULL,
  attachment_key text NULL,
  attachment_name text NULL,
  attachment_mime text NULL,
  attachment_size bigint NULL,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'late', 'resubmission_requested', 'graded')),
  is_late boolean NOT NULL DEFAULT false,
  attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  marks_obtained numeric(6,2) NULL CHECK (marks_obtained IS NULL OR marks_obtained >= 0),
  feedback text NULL,
  resubmission_reason text NULL,
  graded_by_teacher_id uuid NULL REFERENCES public.teachers(id) ON DELETE SET NULL,
  graded_at timestamptz NULL,
  reviewed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignment_submissions_unique_student UNIQUE (assignment_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_assignment_submissions_assignment ON public.assignment_submissions (assignment_id, status);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_student ON public.assignment_submissions (student_id, submitted_at DESC);

-- 4. Submission Lifecycle Event Audit History
CREATE TABLE IF NOT EXISTS public.assignment_submission_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES public.assignment_submissions(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES public.academic_assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('submitted', 'late_submitted', 'resubmitted', 'graded', 'resubmission_requested')),
  attempt_number integer NOT NULL DEFAULT 1,
  marks_obtained numeric(6,2) NULL,
  note text NULL,
  actor_user_id uuid NULL,
  actor_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assignment_submission_events_sub ON public.assignment_submission_events (submission_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assignment_submission_events_assign ON public.assignment_submission_events (assignment_id, created_at DESC);

-- 5. Helper Functions for Enrollment, Ownership & File Authorization
CREATE OR REPLACE FUNCTION public.get_my_student_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT s.id
  FROM public.students s
  JOIN public.profiles p ON p.id = s.profile_id
  WHERE p.user_id = auth.uid()
    AND COALESCE(s.is_deleted, false) = false
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_student_enrolled_for_assignment(_student_id uuid, _assignment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.academic_assignments a
    JOIN public.students s ON s.id = _student_id AND COALESCE(s.is_deleted, false) = false
    JOIN public.student_term_enrollments ste
      ON ste.student_id = s.id
     AND ste.status = 'active'
     AND ste.technology_code = a.technology_code
     AND ste.semester = a.semester
     AND (a.session_id IS NULL OR ste.session_id = a.session_id)
     AND (
       a.batch_id IS NULL
       OR ste.batch_id = a.batch_id
       OR (a.batch_code IS NOT NULL AND s.batch = a.batch_code)
     )
     AND (a.section_id IS NULL OR ste.section_id = a.section_id)
    WHERE a.id = _assignment_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.student_subject_enrollments sse
        WHERE sse.student_id = s.id
          AND sse.subject_id = a.subject_id
          AND sse.semester = a.semester
          AND sse.status IN ('dropped', 'withdrawn')
      )
  )
$$;

CREATE OR REPLACE FUNCTION public.can_student_view_assignment(_assignment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.academic_assignments a
    WHERE a.id = _assignment_id
      AND a.status IN ('published', 'closed')
      AND public.get_my_student_id() IS NOT NULL
      AND public.is_student_enrolled_for_assignment(public.get_my_student_id(), a.id)
  )
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_assignment(_assignment_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.academic_assignments a
    WHERE a.id = _assignment_id
      AND public.get_my_teacher_id() IS NOT NULL
      AND a.teacher_id = public.get_my_teacher_id()
  )
$$;

-- 6. Validation & Scope Synchronization Trigger for Assignments
CREATE OR REPLACE FUNCTION public.validate_and_sync_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tsa record;
  v_batch_code text;
  v_actor_teacher_id uuid;
  v_is_admin boolean;
BEGIN
  SELECT * INTO v_tsa
  FROM public.teacher_subject_assignments tsa
  WHERE tsa.id = NEW.teacher_assignment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected teacher allocation % does not exist', NEW.teacher_assignment_id;
  END IF;

  IF COALESCE(v_tsa.is_active, false) = false AND (TG_OP = 'INSERT' OR NEW.status NOT IN ('closed', 'archived')) THEN
    RAISE EXCEPTION 'Cannot create or publish an assignment against an inactive teacher allocation';
  END IF;

  v_is_admin := auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin'::app_role);
  v_actor_teacher_id := public.get_my_teacher_id();

  IF auth.uid() IS NOT NULL AND NOT v_is_admin THEN
    IF v_actor_teacher_id IS NULL OR v_actor_teacher_id <> v_tsa.teacher_id THEN
      RAISE EXCEPTION 'Unauthorized: you can only manage assignments for your own allocated subjects and student groups';
    END IF;
  END IF;

  -- Lock canonical teacher/subject/cohort metadata from active allocation
  NEW.teacher_id := v_tsa.teacher_id;
  NEW.subject_id := v_tsa.subject_id;
  NEW.subject_offering_id := COALESCE(NEW.subject_offering_id, v_tsa.subject_offering_id);
  NEW.session_id := COALESCE(NEW.session_id, v_tsa.session_id);
  NEW.technology_code := v_tsa.technology_code;
  NEW.semester := v_tsa.semester;

  IF NOT COALESCE(v_tsa.scope_all_batches, false) AND v_tsa.batch_id IS NOT NULL THEN
    NEW.batch_id := v_tsa.batch_id;
  END IF;

  IF NOT COALESCE(v_tsa.scope_all_sections, true) AND v_tsa.section_id IS NOT NULL THEN
    NEW.section_id := v_tsa.section_id;
  END IF;

  IF NEW.batch_id IS NOT NULL THEN
    SELECT batch_code INTO v_batch_code FROM public.academic_batches WHERE id = NEW.batch_id LIMIT 1;
    NEW.batch_code := COALESCE(v_batch_code, v_tsa.batch);
  ELSE
    NEW.batch_code := NULLIF(btrim(COALESCE(NEW.batch_code, v_tsa.batch)), '');
  END IF;

  IF NOT (COALESCE(NEW.allow_file_submission, false) OR COALESCE(NEW.allow_text_submission, false)) THEN
    RAISE EXCEPTION 'At least one submission method (file upload or written answer) must be enabled';
  END IF;

  NEW.title := btrim(NEW.title);
  NEW.instructions := NULLIF(btrim(NEW.instructions), '');
  NEW.attachment_key := NULLIF(btrim(NEW.attachment_key), '');
  NEW.attachment_name := NULLIF(btrim(NEW.attachment_name), '');
  NEW.attachment_mime := NULLIF(btrim(NEW.attachment_mime), '');

  IF TG_OP = 'INSERT' THEN
    NEW.created_by_user_id := COALESCE(NEW.created_by_user_id, auth.uid());
    IF NEW.status = 'published' AND NEW.published_at IS NULL THEN
      NEW.published_at := now();
    END IF;
  ELSE
    IF NEW.status = 'published' AND (OLD.status IS DISTINCT FROM 'published' OR NEW.published_at IS NULL) THEN
      NEW.published_at := COALESCE(OLD.published_at, now());
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_and_sync_assignment ON public.academic_assignments;
CREATE TRIGGER trg_validate_and_sync_assignment
  BEFORE INSERT OR UPDATE ON public.academic_assignments
  FOR EACH ROW EXECUTE FUNCTION public.validate_and_sync_assignment();

-- 7. Notify Enrolled Students when an Assignment is Published
CREATE OR REPLACE FUNCTION public.notify_assignment_published()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_subj record;
BEGIN
  IF NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    SELECT code, name INTO v_subj FROM public.subjects WHERE id = NEW.subject_id LIMIT 1;

    INSERT INTO public.notifications (user_id, title, message, type, reference_id, reference_type)
    SELECT DISTINCT
      p.user_id,
      format('New Assignment: %s', NEW.title),
      format(
        '%s (%s) • Max %s marks • Due %s',
        COALESCE(v_subj.name, 'Subject'),
        COALESCE(v_subj.code, ''),
        NEW.max_marks,
        to_char(NEW.due_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI "UTC"')
      ),
      'assignment_alert',
      NEW.id,
      'academic_assignment'
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE p.user_id IS NOT NULL
      AND COALESCE(s.is_deleted, false) = false
      AND public.is_student_enrolled_for_assignment(s.id, NEW.id);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_assignment_published ON public.academic_assignments;
CREATE TRIGGER trg_notify_assignment_published
  AFTER INSERT OR UPDATE ON public.academic_assignments
  FOR EACH ROW EXECUTE FUNCTION public.notify_assignment_published();

-- 8. Sync Assignment Averages to Continuous Assessment Marks (tc_assignment / pc_homework)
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
  v_scaled_score numeric(4,2);
  v_subject_type text;
  v_teacher_id uuid;
  v_session_id uuid;
  v_offering_id uuid;
  v_existing record;
  v_tc_assign numeric(4,2);
  v_pc_hw numeric(4,2);
BEGIN
  SELECT
    AVG(s.marks_obtained / NULLIF(a.max_marks, 0)),
    (ARRAY_AGG(a.teacher_id ORDER BY s.graded_at DESC NULLS LAST))[1],
    (ARRAY_AGG(a.session_id ORDER BY s.graded_at DESC NULLS LAST))[1],
    (ARRAY_AGG(a.subject_offering_id ORDER BY s.graded_at DESC NULLS LAST))[1]
  INTO v_avg_ratio, v_teacher_id, v_session_id, v_offering_id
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

  v_scaled_score := ROUND(LEAST(5.0, GREATEST(0.0, v_avg_ratio * 5.0)), 2);

  SELECT subject_type INTO v_subject_type FROM public.subjects WHERE id = _subject_id;
  SELECT * INTO v_existing
  FROM public.assessment_marks am
  WHERE am.student_id = _student_id
    AND am.subject_id = _subject_id
    AND am.semester = _semester;

  IF v_session_id IS NULL THEN
    SELECT st.session_id INTO v_session_id FROM public.students st WHERE st.id = _student_id;
  END IF;

  IF v_subject_type = 'practical' THEN
    v_tc_assign := COALESCE(v_existing.tc_assignment, 0);
    v_pc_hw := v_scaled_score;
  ELSE
    v_tc_assign := v_scaled_score;
    v_pc_hw := COALESCE(v_existing.pc_homework, 0);
  END IF;

  INSERT INTO public.assessment_marks (
    student_id, subject_id, semester, teacher_id, session_id, subject_offering_id,
    tc_assignment, pc_homework
  ) VALUES (
    _student_id, _subject_id, _semester, v_teacher_id, v_session_id, v_offering_id,
    v_tc_assign, v_pc_hw
  )
  ON CONFLICT (student_id, subject_id, semester) DO UPDATE
  SET
    teacher_id = COALESCE(EXCLUDED.teacher_id, public.assessment_marks.teacher_id),
    tc_assignment = EXCLUDED.tc_assignment,
    pc_homework = EXCLUDED.pc_homework,
    updated_at = now();
END;
$$;

-- 9. Submission Validation & Security Trigger
CREATE OR REPLACE FUNCTION public.validate_and_sync_submission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_assign record;
  v_is_admin boolean;
  v_is_owning_teacher boolean;
  v_now timestamptz := now();
  v_has_text boolean;
  v_has_file boolean;
BEGIN
  SELECT * INTO v_assign
  FROM public.academic_assignments a
  WHERE a.id = NEW.assignment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment % does not exist', NEW.assignment_id;
  END IF;

  IF NOT public.is_student_enrolled_for_assignment(NEW.student_id, NEW.assignment_id) THEN
    RAISE EXCEPTION 'Student is not actively enrolled for this assignment cohort or has dropped this subject';
  END IF;

  NEW.submission_text := NULLIF(btrim(NEW.submission_text), '');
  NEW.attachment_key := NULLIF(btrim(NEW.attachment_key), '');
  NEW.attachment_name := NULLIF(btrim(NEW.attachment_name), '');
  NEW.attachment_mime := NULLIF(btrim(NEW.attachment_mime), '');
  NEW.feedback := NULLIF(btrim(NEW.feedback), '');
  NEW.resubmission_reason := NULLIF(btrim(NEW.resubmission_reason), '');

  v_has_text := NEW.submission_text IS NOT NULL;
  v_has_file := NEW.attachment_key IS NOT NULL;

  v_is_admin := auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin'::app_role);
  v_is_owning_teacher := auth.uid() IS NOT NULL
    AND public.has_role(auth.uid(), 'teacher'::app_role)
    AND public.get_my_teacher_id() = v_assign.teacher_id;

  -- Student submission / resubmission path
  IF auth.uid() IS NULL OR (NOT v_is_admin AND NOT v_is_owning_teacher) THEN
    IF v_assign.status <> 'published' THEN
      RAISE EXCEPTION 'Submissions are only accepted while the assignment is published';
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.status <> 'resubmission_requested' THEN
      RAISE EXCEPTION 'Submission is already locked (%). Resubmission is only allowed if requested by the instructor.', OLD.status;
    END IF;

    IF v_now > v_assign.due_at AND NOT v_assign.allow_late_submission THEN
      RAISE EXCEPTION 'Submission deadline (%) has passed and late submissions are disabled', v_assign.due_at;
    END IF;

    IF NOT v_has_text AND NOT v_has_file THEN
      RAISE EXCEPTION 'Please provide a written answer or attach a submission file';
    END IF;

    IF v_has_file AND NOT v_assign.allow_file_submission THEN
      RAISE EXCEPTION 'File uploads are disabled for this assignment';
    END IF;

    IF v_has_text AND NOT v_assign.allow_text_submission AND NOT v_has_file THEN
      RAISE EXCEPTION 'Written text-only answers are disabled; please attach a file';
    END IF;

    NEW.is_late := (v_now > v_assign.due_at);
    NEW.status := CASE WHEN NEW.is_late THEN 'late' ELSE 'submitted' END;
    NEW.submitted_at := v_now;
    NEW.attempt_number := CASE WHEN TG_OP = 'INSERT' THEN 1 ELSE COALESCE(OLD.attempt_number, 1) + 1 END;
    -- Prevent any client-side spoofing of instructor fields
    NEW.marks_obtained := NULL;
    NEW.feedback := NULL;
    NEW.resubmission_reason := NULL;
    NEW.graded_by_teacher_id := NULL;
    NEW.graded_at := NULL;
    NEW.reviewed_at := NULL;
  ELSE
    -- Instructor / Admin grading & review path
    IF NEW.marks_obtained IS NOT NULL AND (NEW.marks_obtained < 0 OR NEW.marks_obtained > v_assign.max_marks) THEN
      RAISE EXCEPTION 'Marks obtained (%) must be between 0 and %', NEW.marks_obtained, v_assign.max_marks;
    END IF;

    IF NEW.status = 'graded' THEN
      IF NEW.marks_obtained IS NULL THEN
        RAISE EXCEPTION 'Marks obtained is required when grading a submission';
      END IF;
      NEW.graded_by_teacher_id := COALESCE(NEW.graded_by_teacher_id, public.get_my_teacher_id(), v_assign.teacher_id);
      NEW.graded_at := v_now;
      NEW.reviewed_at := v_now;
      NEW.resubmission_reason := NULL;
    ELSIF NEW.status = 'resubmission_requested' THEN
      IF COALESCE(NEW.resubmission_reason, NEW.feedback) IS NULL THEN
        RAISE EXCEPTION 'Provide a resubmission reason or feedback when requesting resubmission';
      END IF;
      NEW.marks_obtained := NULL;
      NEW.graded_at := NULL;
      NEW.graded_by_teacher_id := NULL;
      NEW.reviewed_at := v_now;
    END IF;
  END IF;

  NEW.updated_at := v_now;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_and_sync_submission ON public.assignment_submissions;
CREATE TRIGGER trg_validate_and_sync_submission
  BEFORE INSERT OR UPDATE ON public.assignment_submissions
  FOR EACH ROW EXECUTE FUNCTION public.validate_and_sync_submission();

-- 10. Post-Submission Audit Event, Notification & Assessment Marks Sync Trigger
CREATE OR REPLACE FUNCTION public.handle_assignment_submission_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_assign record;
  v_stu record;
  v_teacher_user_id uuid;
  v_actor_name text;
  v_event_type text;
  v_note text;
BEGIN
  SELECT a.*, s.code AS subj_code, s.name AS subj_name
  INTO v_assign
  FROM public.academic_assignments a
  JOIN public.subjects s ON s.id = a.subject_id
  WHERE a.id = NEW.assignment_id;

  SELECT st.roll_number, p.user_id AS stu_user_id, p.full_name AS stu_name
  INTO v_stu
  FROM public.students st
  JOIN public.profiles p ON p.id = st.profile_id
  WHERE st.id = NEW.student_id;

  SELECT p.user_id INTO v_teacher_user_id
  FROM public.teachers t
  JOIN public.profiles p ON p.id = t.profile_id
  WHERE t.id = v_assign.teacher_id;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;

  IF TG_OP = 'INSERT' THEN
    v_event_type := CASE WHEN NEW.status = 'late' THEN 'late_submitted' ELSE 'submitted' END;
    v_note := format('Attempt #%s submitted', NEW.attempt_number);
  ELSIF NEW.status = 'graded' AND (OLD.status IS DISTINCT FROM 'graded' OR OLD.marks_obtained IS DISTINCT FROM NEW.marks_obtained OR OLD.feedback IS DISTINCT FROM NEW.feedback) THEN
    v_event_type := 'graded';
    v_note := format('Marks: %s / %s%s', NEW.marks_obtained, v_assign.max_marks, CASE WHEN NEW.feedback IS NOT NULL THEN ' • ' || NEW.feedback ELSE '' END);
  ELSIF NEW.status = 'resubmission_requested' AND OLD.status IS DISTINCT FROM 'resubmission_requested' THEN
    v_event_type := 'resubmission_requested';
    v_note := COALESCE(NEW.resubmission_reason, NEW.feedback, 'Resubmission requested');
  ELSIF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    v_event_type := 'resubmitted';
    v_note := format('Attempt #%s resubmitted%s', NEW.attempt_number, CASE WHEN NEW.is_late THEN ' (Late)' ELSE '' END);
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.assignment_submission_events (
    submission_id, assignment_id, student_id, event_type, attempt_number,
    marks_obtained, note, actor_user_id, actor_name
  ) VALUES (
    NEW.id, NEW.assignment_id, NEW.student_id, v_event_type, NEW.attempt_number,
    NEW.marks_obtained, v_note, auth.uid(), COALESCE(v_actor_name, v_stu.stu_name, 'System')
  );

  -- Synchronize notifications
  IF v_event_type IN ('submitted', 'late_submitted', 'resubmitted') AND v_teacher_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id, reference_type)
    VALUES (
      v_teacher_user_id,
      format('Submission Received: %s', v_assign.title),
      format('%s (Roll %s) %s for %s (%s)', COALESCE(v_stu.stu_name, 'Student'), COALESCE(v_stu.roll_number, '—'), v_event_type, v_assign.subj_name, v_assign.subj_code),
      'assignment_alert',
      NEW.assignment_id,
      'assignment_submission'
    );
  ELSIF v_event_type = 'graded' AND v_stu.stu_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id, reference_type)
    VALUES (
      v_stu.stu_user_id,
      format('Assignment Graded: %s', v_assign.title),
      format('Scored %s / %s in %s (%s)%s', NEW.marks_obtained, v_assign.max_marks, v_assign.subj_name, v_assign.subj_code, CASE WHEN NEW.feedback IS NOT NULL THEN ' — ' || NEW.feedback ELSE '' END),
      'assignment_alert',
      NEW.assignment_id,
      'assignment_submission'
    );
  ELSIF v_event_type = 'resubmission_requested' AND v_stu.stu_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id, reference_type)
    VALUES (
      v_stu.stu_user_id,
      format('Resubmission Requested: %s', v_assign.title),
      format('%s (%s): %s', v_assign.subj_name, v_assign.subj_code, COALESCE(NEW.resubmission_reason, NEW.feedback, 'Please revise and resubmit.')),
      'assignment_alert',
      NEW.assignment_id,
      'assignment_submission'
    );
  END IF;

  -- Synchronize academic continuous assessment marks if enabled
  IF NEW.status = 'graded' AND v_assign.sync_to_assessment THEN
    PERFORM public.sync_student_assignment_assessment_marks(NEW.student_id, v_assign.subject_id, v_assign.semester);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_assignment_submission_after ON public.assignment_submissions;
CREATE TRIGGER trg_handle_assignment_submission_after
  AFTER INSERT OR UPDATE ON public.assignment_submissions
  FOR EACH ROW EXECUTE FUNCTION public.handle_assignment_submission_after();

-- 11. Atomic RPCs for Student Submission, Teacher Review & Cohort Roster
CREATE OR REPLACE FUNCTION public.submit_student_assignment(
  _assignment_id uuid,
  _submission_text text DEFAULT NULL,
  _attachment_key text DEFAULT NULL,
  _attachment_name text DEFAULT NULL,
  _attachment_mime text DEFAULT NULL,
  _attachment_size bigint DEFAULT NULL
)
RETURNS public.assignment_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_student_id uuid;
  v_existing public.assignment_submissions;
  v_result public.assignment_submissions;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit an assignment';
  END IF;

  v_student_id := public.get_my_student_id();
  IF v_student_id IS NULL THEN
    RAISE EXCEPTION 'Only enrolled students can submit assignment answers';
  END IF;

  IF NOT public.is_student_enrolled_for_assignment(v_student_id, _assignment_id) THEN
    RAISE EXCEPTION 'You are not actively enrolled in the subject or student group for this assignment';
  END IF;

  SELECT * INTO v_existing
  FROM public.assignment_submissions s
  WHERE s.assignment_id = _assignment_id AND s.student_id = v_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.assignment_submissions (
      assignment_id, student_id, submission_text,
      attachment_key, attachment_name, attachment_mime, attachment_size
    ) VALUES (
      _assignment_id, v_student_id, _submission_text,
      _attachment_key, _attachment_name, _attachment_mime, _attachment_size
    )
    RETURNING * INTO v_result;
  ELSE
    IF v_existing.status <> 'resubmission_requested' THEN
      RAISE EXCEPTION 'Submission already recorded (%). Ask your instructor to request resubmission before updating.', v_existing.status;
    END IF;

    UPDATE public.assignment_submissions
    SET
      submission_text = _submission_text,
      attachment_key = _attachment_key,
      attachment_name = _attachment_name,
      attachment_mime = _attachment_mime,
      attachment_size = _attachment_size
    WHERE id = v_existing.id
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_assignment_submission(
  _submission_id uuid,
  _action text,
  _marks_obtained numeric DEFAULT NULL,
  _feedback text DEFAULT NULL,
  _resubmission_reason text DEFAULT NULL
)
RETURNS public.assignment_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sub public.assignment_submissions;
  v_assign public.academic_assignments;
  v_teacher_id uuid;
  v_is_admin boolean;
  v_result public.assignment_submissions;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_teacher_id := public.get_my_teacher_id();

  IF NOT v_is_admin AND NOT (public.has_role(auth.uid(), 'teacher'::app_role) AND v_teacher_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Only instructors or administrators can review submissions';
  END IF;

  SELECT * INTO v_sub FROM public.assignment_submissions WHERE id = _submission_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Submission % not found', _submission_id;
  END IF;

  SELECT * INTO v_assign FROM public.academic_assignments WHERE id = v_sub.assignment_id;
  IF NOT v_is_admin AND v_assign.teacher_id <> v_teacher_id THEN
    RAISE EXCEPTION 'Unauthorized: you do not own this assignment';
  END IF;

  IF _action = 'grade' THEN
    UPDATE public.assignment_submissions
    SET
      status = 'graded',
      marks_obtained = _marks_obtained,
      feedback = _feedback,
      resubmission_reason = NULL,
      graded_by_teacher_id = COALESCE(v_teacher_id, v_assign.teacher_id)
    WHERE id = _submission_id
    RETURNING * INTO v_result;
  ELSIF _action = 'request_resubmission' THEN
    UPDATE public.assignment_submissions
    SET
      status = 'resubmission_requested',
      marks_obtained = NULL,
      feedback = _feedback,
      resubmission_reason = COALESCE(NULLIF(btrim(_resubmission_reason), ''), NULLIF(btrim(_feedback), ''), 'Please revise and resubmit')
    WHERE id = _submission_id
    RETURNING * INTO v_result;
  ELSE
    RAISE EXCEPTION 'Unsupported review action %. Use grade or request_resubmission', _action;
  END IF;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_assignment_roster(_assignment_id uuid)
RETURNS TABLE (
  student_id uuid,
  roll_number text,
  registration_number text,
  student_name text,
  student_email text,
  technology_code text,
  semester integer,
  batch_code text,
  section_id uuid,
  submission_id uuid,
  effective_status text,
  is_late boolean,
  attempt_number integer,
  submitted_at timestamptz,
  submission_text text,
  attachment_key text,
  attachment_name text,
  attachment_mime text,
  attachment_size bigint,
  marks_obtained numeric,
  feedback text,
  resubmission_reason text,
  graded_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
#variable_conflict use_column
DECLARE
  v_assign public.academic_assignments;
  v_allowed boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_assign FROM public.academic_assignments WHERE id = _assignment_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_allowed := public.has_role(auth.uid(), 'admin'::app_role)
    OR public.is_hod_for_tech(v_assign.technology_code)
    OR (public.has_role(auth.uid(), 'teacher'::app_role) AND public.get_my_teacher_id() = v_assign.teacher_id);

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Unauthorized: you cannot inspect the roster for this assignment';
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (st.roll_number, st.id)
    st.id AS student_id,
    st.roll_number,
    st.registration_number,
    COALESCE(p.full_name, 'Student') AS student_name,
    p.email AS student_email,
    v_assign.technology_code,
    v_assign.semester,
    COALESCE(ab.batch_code, st.batch) AS batch_code,
    ste.section_id,
    sub.id AS submission_id,
    CASE
      WHEN sub.id IS NOT NULL THEN sub.status
      WHEN now() > v_assign.due_at THEN 'missing'
      ELSE 'pending'
    END AS effective_status,
    COALESCE(sub.is_late, false) AS is_late,
    COALESCE(sub.attempt_number, 0) AS attempt_number,
    sub.submitted_at,
    sub.submission_text,
    sub.attachment_key,
    sub.attachment_name,
    sub.attachment_mime,
    sub.attachment_size,
    sub.marks_obtained,
    sub.feedback,
    sub.resubmission_reason,
    sub.graded_at
  FROM public.students st
  JOIN public.profiles p ON p.id = st.profile_id
  JOIN public.student_term_enrollments ste ON ste.student_id = st.id
  LEFT JOIN public.academic_batches ab ON ab.id = ste.batch_id
  LEFT JOIN public.assignment_submissions sub ON sub.assignment_id = v_assign.id AND sub.student_id = st.id
  WHERE COALESCE(st.is_deleted, false) = false
    AND ste.status = 'active'
    AND ste.technology_code = v_assign.technology_code
    AND ste.semester = v_assign.semester
    AND (v_assign.session_id IS NULL OR ste.session_id = v_assign.session_id)
    AND (
      v_assign.batch_id IS NULL
      OR ste.batch_id = v_assign.batch_id
      OR (v_assign.batch_code IS NOT NULL AND st.batch = v_assign.batch_code)
    )
    AND (v_assign.section_id IS NULL OR ste.section_id = v_assign.section_id)
    AND NOT EXISTS (
      SELECT 1
      FROM public.student_subject_enrollments sse
      WHERE sse.student_id = st.id
        AND sse.subject_id = v_assign.subject_id
        AND sse.semester = v_assign.semester
        AND sse.status IN ('dropped', 'withdrawn')
    )
  ORDER BY st.roll_number ASC, st.id ASC;
END;
$$;

-- 12. Neon RLS Policies
ALTER TABLE public.academic_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_submission_events ENABLE ROW LEVEL SECURITY;

-- academic_assignments RLS
DROP POLICY IF EXISTS "Admins manage all academic assignments" ON public.academic_assignments;
CREATE POLICY "Admins manage all academic assignments"
  ON public.academic_assignments FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs view department academic assignments" ON public.academic_assignments;
CREATE POLICY "HODs view department academic assignments"
  ON public.academic_assignments FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers manage own academic assignments" ON public.academic_assignments;
CREATE POLICY "Teachers manage own academic assignments"
  ON public.academic_assignments FOR ALL
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = public.get_my_teacher_id()
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = public.get_my_teacher_id()
    AND EXISTS (
      SELECT 1 FROM public.teacher_subject_assignments tsa
      WHERE tsa.id = teacher_assignment_id
        AND tsa.teacher_id = public.get_my_teacher_id()
        AND tsa.is_active = true
    )
  );

DROP POLICY IF EXISTS "Students view enrolled academic assignments" ON public.academic_assignments;
CREATE POLICY "Students view enrolled academic assignments"
  ON public.academic_assignments FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND public.can_student_view_assignment(id)
  );

-- assignment_submissions RLS
DROP POLICY IF EXISTS "Admins manage all assignment submissions" ON public.assignment_submissions;
CREATE POLICY "Admins manage all assignment submissions"
  ON public.assignment_submissions FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs view department assignment submissions" ON public.assignment_submissions;
CREATE POLICY "HODs view department assignment submissions"
  ON public.assignment_submissions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.academic_assignments a
      WHERE a.id = assignment_id
        AND public.is_hod_for_tech(a.technology_code)
    )
  );

DROP POLICY IF EXISTS "Teachers view own assignment submissions" ON public.assignment_submissions;
CREATE POLICY "Teachers view own assignment submissions"
  ON public.assignment_submissions FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND public.is_teacher_for_assignment(assignment_id)
  );

DROP POLICY IF EXISTS "Teachers grade own assignment submissions" ON public.assignment_submissions;
CREATE POLICY "Teachers grade own assignment submissions"
  ON public.assignment_submissions FOR UPDATE
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND public.is_teacher_for_assignment(assignment_id)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND public.is_teacher_for_assignment(assignment_id)
  );

DROP POLICY IF EXISTS "Students manage own assignment submissions" ON public.assignment_submissions;
CREATE POLICY "Students manage own assignment submissions"
  ON public.assignment_submissions FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND student_id = public.get_my_student_id()
  );

DROP POLICY IF EXISTS "Students insert own assignment submissions" ON public.assignment_submissions;
CREATE POLICY "Students insert own assignment submissions"
  ON public.assignment_submissions FOR INSERT
  WITH CHECK (
    public.has_role(auth.uid(), 'student'::app_role)
    AND student_id = public.get_my_student_id()
    AND public.can_student_view_assignment(assignment_id)
  );

DROP POLICY IF EXISTS "Students update own resubmission submissions" ON public.assignment_submissions;
CREATE POLICY "Students update own resubmission submissions"
  ON public.assignment_submissions FOR UPDATE
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND student_id = public.get_my_student_id()
    AND status = 'resubmission_requested'
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'student'::app_role)
    AND student_id = public.get_my_student_id()
    AND public.can_student_view_assignment(assignment_id)
  );

-- assignment_submission_events RLS (read-only)
DROP POLICY IF EXISTS "Admins view all submission events" ON public.assignment_submission_events;
CREATE POLICY "Admins view all submission events"
  ON public.assignment_submission_events FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs view department submission events" ON public.assignment_submission_events;
CREATE POLICY "HODs view department submission events"
  ON public.assignment_submission_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.academic_assignments a
      WHERE a.id = assignment_id
        AND public.is_hod_for_tech(a.technology_code)
    )
  );

DROP POLICY IF EXISTS "Teachers view own submission events" ON public.assignment_submission_events;
CREATE POLICY "Teachers view own submission events"
  ON public.assignment_submission_events FOR SELECT
  USING (
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND public.is_teacher_for_assignment(assignment_id)
  );

DROP POLICY IF EXISTS "Students view own submission events" ON public.assignment_submission_events;
CREATE POLICY "Students view own submission events"
  ON public.assignment_submission_events FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND student_id = public.get_my_student_id()
  );

-- 13. Extend Realtime NOTIFY Bridge for Coursework & Marks Sync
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
    WHEN 'assessment_marks' THEN 'marks'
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
  FOREACH t IN ARRAY ARRAY['academic_assignments', 'assignment_submissions', 'assignment_submission_events', 'assessment_marks']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;

-- 14. Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.academic_assignments,
  public.assignment_submissions
TO authenticated;

GRANT SELECT ON public.assignment_submission_events TO authenticated;

REVOKE ALL ON FUNCTION public.submit_student_assignment(uuid, text, text, text, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_student_assignment(uuid, text, text, text, text, bigint) TO authenticated;

REVOKE ALL ON FUNCTION public.review_assignment_submission(uuid, text, numeric, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_assignment_submission(uuid, text, numeric, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.get_assignment_roster(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_assignment_roster(uuid) TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_my_student_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_enrolled_for_assignment(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_student_view_assignment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_for_assignment(uuid) TO authenticated;
