-- ============================================================================
-- Migration 8: Complete Attendance Management System
-- Routine-linked multi-session attendance, duplicate & holiday/cancelled guards,
-- atomic submit RPC, audit history, configurable thresholds, HOD RLS & sync
-- ============================================================================

-- 0. Ensure profiles_role_check permits 'hod' role alongside existing roles
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'teacher', 'student', 'accountant', 'hod'));

-- 1. Upgrade public.attendance schema
ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS routine_id uuid NULL REFERENCES public.routines(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS technology_code text NULL,
  ADD COLUMN IF NOT EXISTS semester integer NULL,
  ADD COLUMN IF NOT EXISTS batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS remarks text NULL,
  ADD COLUMN IF NOT EXISTS correction_reason text NULL,
  ADD COLUMN IF NOT EXISTS marked_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_by uuid NULL;

UPDATE public.attendance a
SET
  technology_code = COALESCE(a.technology_code, s.technology),
  semester = COALESCE(a.semester, s.semester),
  batch_id = COALESCE(a.batch_id, s.batch_id),
  section_id = COALESCE(a.section_id, s.section_id)
FROM public.students s
WHERE s.id = a.student_id
  AND (a.technology_code IS NULL OR a.semester IS NULL);

ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_status_check
  CHECK (status IN ('present', 'absent', 'late', 'excused', 'leave'));

-- Support multiple classes (routines) of the same subject on the same day while preventing duplicates
ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_student_id_subject_id_date_key;
DROP INDEX IF EXISTS public.attendance_routine_student_date_unique_idx;
CREATE UNIQUE INDEX attendance_routine_student_date_unique_idx
  ON public.attendance (student_id, routine_id, date)
  WHERE routine_id IS NOT NULL;

DROP INDEX IF EXISTS public.attendance_legacy_student_subject_date_unique_idx;
CREATE UNIQUE INDEX attendance_legacy_student_subject_date_unique_idx
  ON public.attendance (student_id, subject_id, date)
  WHERE routine_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_attendance_routine_date ON public.attendance (routine_id, date)
  WHERE routine_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_attendance_tech_sem_date ON public.attendance (technology_code, semester, date);
CREATE INDEX IF NOT EXISTS idx_attendance_student_subject ON public.attendance (student_id, subject_id, date);

-- 2. Configurable Minimum Attendance Policies
CREATE TABLE IF NOT EXISTS public.attendance_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  technology_code text NULL REFERENCES public.technologies(code) ON UPDATE CASCADE,
  semester integer NULL CHECK (semester IS NULL OR (semester >= 1 AND semester <= 8)),
  min_attendance_percentage numeric(5,2) NOT NULL DEFAULT 80.00 CHECK (min_attendance_percentage >= 0 AND min_attendance_percentage <= 100),
  warning_threshold_percentage numeric(5,2) NOT NULL DEFAULT 70.00 CHECK (warning_threshold_percentage >= 0 AND warning_threshold_percentage <= 100),
  count_late_as_present boolean NOT NULL DEFAULT true,
  late_weight numeric(3,2) NOT NULL DEFAULT 1.00 CHECK (late_weight >= 0 AND late_weight <= 1),
  count_excused_as_present boolean NOT NULL DEFAULT false,
  exclude_excused_from_total boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_policies_warning_lte_min CHECK (warning_threshold_percentage <= min_attendance_percentage)
);

CREATE UNIQUE INDEX IF NOT EXISTS attendance_policies_scope_unique_idx
  ON public.attendance_policies (COALESCE(technology_code, ''), COALESCE(semester, 0))
  WHERE is_active = true;

INSERT INTO public.attendance_policies (
  technology_code,
  semester,
  min_attendance_percentage,
  warning_threshold_percentage,
  count_late_as_present,
  late_weight,
  count_excused_as_present,
  exclude_excused_from_total
)
SELECT NULL, NULL, 80.00, 70.00, true, 1.00, false, true
WHERE NOT EXISTS (
  SELECT 1 FROM public.attendance_policies WHERE technology_code IS NULL AND semester IS NULL AND is_active = true
);

-- 3. Immutable Attendance Audit History
CREATE TABLE IF NOT EXISTS public.attendance_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id uuid NULL,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  routine_id uuid NULL REFERENCES public.routines(id) ON DELETE SET NULL,
  technology_code text NULL,
  semester integer NULL,
  attendance_date date NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'corrected', 'deleted')),
  previous_status text NULL,
  new_status text NULL,
  previous_remarks text NULL,
  new_remarks text NULL,
  reason text NULL,
  changed_by_user_id uuid NULL,
  changed_by_teacher_id uuid NULL REFERENCES public.teachers(id) ON DELETE SET NULL,
  changed_by_name text NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_audit_logs_date ON public.attendance_audit_logs (attendance_date DESC, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_audit_logs_tech ON public.attendance_audit_logs (technology_code, semester, attendance_date DESC);

-- 4. HOD Role Helpers (strict department isolation)
CREATE OR REPLACE FUNCTION public.get_my_hod_technology_code()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (
      SELECT public.normalize_technology_code(COALESCE(t.department_code, t.department))
      FROM public.teachers t
      JOIN public.profiles p ON p.id = t.profile_id
      WHERE p.user_id = auth.uid()
        AND COALESCE(t.is_deleted, false) = false
        AND (public.has_role(auth.uid(), 'hod'::app_role) OR lower(COALESCE(t.system_role, '')) = 'hod')
      LIMIT 1
    ),
    NULL
  )
$$;

CREATE OR REPLACE FUNCTION public.is_hod_for_tech(_tech_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    public.get_my_hod_technology_code() IS NOT NULL
    AND _tech_code IS NOT NULL
    AND public.get_my_hod_technology_code() = public.normalize_technology_code(_tech_code)
$$;

-- 5. Database-Level Validation Trigger for Attendance
CREATE OR REPLACE FUNCTION public.validate_and_sync_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_stu record;
  v_routine record;
  v_holiday record;
  v_is_working boolean;
  v_day_name text;
  v_enrolled boolean;
  v_off_id uuid;
  v_teacher_id uuid;
BEGIN
  IF NEW.status NOT IN ('present', 'absent', 'late', 'excused', 'leave') THEN
    RAISE EXCEPTION 'Invalid attendance status: %. Allowed: present, absent, late, excused', NEW.status;
  END IF;

  -- Resolve student record cleanly
  SELECT s.id, s.technology, s.semester, s.session_id, s.batch, s.batch_id, s.section_id, COALESCE(s.is_deleted, false) AS is_deleted
  INTO v_stu
  FROM public.students s
  WHERE s.id = NEW.student_id;

  IF NOT FOUND OR v_stu.is_deleted THEN
    RAISE EXCEPTION 'Student % does not exist or has been removed', NEW.student_id;
  END IF;

  NEW.session_id := COALESCE(NEW.session_id, v_stu.session_id);
  IF NEW.session_id IS NULL THEN
    SELECT id INTO NEW.session_id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1;
  END IF;

  -- Default teacher_id when caller omitted recorded_by
  IF NEW.recorded_by IS NULL THEN
    v_teacher_id := public.get_my_teacher_id();
    IF v_teacher_id IS NOT NULL THEN
      NEW.recorded_by := v_teacher_id;
    END IF;
  END IF;

  -- Holiday check (prevents attendance on any active academic holiday)
  SELECT h.title, h.holiday_date INTO v_holiday
  FROM public.academic_holidays h
  WHERE h.holiday_date = NEW.date
    AND h.is_active = true
    AND (h.session_id IS NULL OR NEW.session_id IS NULL OR h.session_id = NEW.session_id)
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Cannot mark attendance on academic holiday "%" (%)', v_holiday.title, NEW.date;
  END IF;

  -- When linked to a scheduled class routine entry
  IF NEW.routine_id IS NOT NULL THEN
    SELECT * INTO v_routine
    FROM public.routines r
    WHERE r.id = NEW.routine_id;

    IF NOT FOUND OR COALESCE(v_routine.is_active, true) = false THEN
      RAISE EXCEPTION 'Scheduled routine % does not exist or is inactive', NEW.routine_id;
    END IF;

    IF v_routine.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot mark attendance for a cancelled class (% - %)',
        v_routine.start_time, v_routine.end_time;
    END IF;

    IF v_routine.status <> 'published' THEN
      RAISE EXCEPTION 'Cannot mark attendance for an unpublished draft routine slot';
    END IF;

    IF EXTRACT(DOW FROM NEW.date)::integer <> v_routine.day_of_week THEN
      RAISE EXCEPTION 'Attendance date % (day %) does not match scheduled class day (%)',
        NEW.date, EXTRACT(DOW FROM NEW.date)::integer, v_routine.day_of_week;
    END IF;

    SELECT is_working_day, day_name INTO v_is_working, v_day_name
    FROM public.academic_working_days
    WHERE day_of_week = v_routine.day_of_week;

    IF NOT FOUND OR NOT v_is_working THEN
      RAISE EXCEPTION 'Cannot mark attendance on non-working day (%)', COALESCE(v_day_name, v_routine.day_of_week::text);
    END IF;

    -- Synchronize canonical academic scope directly from the routine entry
    NEW.subject_id := COALESCE(v_routine.subject_id, NEW.subject_id);
    NEW.session_id := COALESCE(v_routine.session_id, NEW.session_id);
    NEW.subject_offering_id := COALESCE(v_routine.subject_offering_id, NEW.subject_offering_id);
    NEW.technology_code := v_routine.technology_code;
    NEW.semester := v_routine.semester;
    NEW.batch_id := COALESCE(v_routine.batch_uuid, v_stu.batch_id);
    NEW.section_id := COALESCE(v_routine.section_id, v_stu.section_id);

    -- Enforce student active enrollment in the scheduled class cohort (and not dropped from subject)
    SELECT EXISTS (
      SELECT 1
      FROM public.student_term_enrollments ste
      WHERE ste.student_id = NEW.student_id
        AND ste.status = 'active'
        AND ste.technology_code = v_routine.technology_code
        AND ste.semester = v_routine.semester
        AND (v_routine.session_id IS NULL OR ste.session_id = v_routine.session_id)
        AND (
          (v_routine.batch_uuid IS NOT NULL AND ste.batch_id = v_routine.batch_uuid)
          OR (v_routine.batch_uuid IS NULL AND (v_stu.batch IS NULL OR v_routine.batch_id = v_stu.batch))
        )
        AND (v_routine.section_id IS NULL OR ste.section_id = v_routine.section_id)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.student_subject_enrollments sse
      WHERE sse.student_id = NEW.student_id
        AND sse.subject_id = NEW.subject_id
        AND sse.semester = v_routine.semester
        AND sse.status IN ('dropped', 'withdrawn')
    ) INTO v_enrolled;

    IF NOT v_enrolled THEN
      RAISE EXCEPTION 'Student % is not actively enrolled in this scheduled class (Tech %, Sem %, Batch %)',
        NEW.student_id, v_routine.technology_code, v_routine.semester, v_routine.batch_id;
    END IF;
  ELSE
    -- Legacy / unscheduled compatibility path
    NEW.technology_code := COALESCE(NEW.technology_code, v_stu.technology);
    NEW.semester := COALESCE(NEW.semester, v_stu.semester);
    NEW.batch_id := COALESCE(NEW.batch_id, v_stu.batch_id);
    NEW.section_id := COALESCE(NEW.section_id, v_stu.section_id);
  END IF;

  IF NEW.subject_offering_id IS NULL AND NEW.session_id IS NOT NULL AND NEW.technology_code IS NOT NULL AND NEW.semester IS NOT NULL THEN
    SELECT id INTO v_off_id
    FROM public.subject_offerings
    WHERE subject_id = NEW.subject_id
      AND session_id = NEW.session_id
      AND technology_code = NEW.technology_code
      AND semester = NEW.semester
      AND (batch_id IS NULL OR batch_id = NEW.batch_id)
      AND (section_id IS NULL OR section_id = NEW.section_id)
    ORDER BY (batch_id IS NOT NULL) DESC, (section_id IS NOT NULL) DESC
    LIMIT 1;
    NEW.subject_offering_id := v_off_id;
  END IF;

  NEW.remarks := NULLIF(btrim(NEW.remarks), '');
  NEW.correction_reason := NULLIF(btrim(NEW.correction_reason), '');
  NEW.updated_at := now();
  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);

  IF TG_OP = 'INSERT' THEN
    NEW.marked_at := COALESCE(NEW.marked_at, now());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_attendance_refs ON public.attendance;
DROP TRIGGER IF EXISTS trg_validate_and_sync_attendance ON public.attendance;
CREATE TRIGGER trg_validate_and_sync_attendance
  BEFORE INSERT OR UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.validate_and_sync_attendance();

-- 6. Tamper-proof Audit History Trigger
CREATE OR REPLACE FUNCTION public.log_attendance_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor_name text;
  v_actor_teacher_id uuid;
BEGIN
  SELECT p.full_name, t.id
  INTO v_actor_name, v_actor_teacher_id
  FROM public.profiles p
  LEFT JOIN public.teachers t ON t.profile_id = p.id
  WHERE p.user_id = auth.uid()
  LIMIT 1;

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.attendance_audit_logs (
      attendance_id, student_id, subject_id, routine_id, technology_code, semester, attendance_date,
      action, previous_status, new_status, previous_remarks, new_remarks, reason,
      changed_by_user_id, changed_by_teacher_id, changed_by_name
    ) VALUES (
      NEW.id, NEW.student_id, NEW.subject_id, NEW.routine_id, NEW.technology_code, NEW.semester, NEW.date,
      'created', NULL, NEW.status, NULL, NEW.remarks, COALESCE(NEW.correction_reason, 'Initial submission'),
      auth.uid(), COALESCE(v_actor_teacher_id, NEW.recorded_by), COALESCE(v_actor_name, 'System / Admin')
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status IS DISTINCT FROM NEW.status OR OLD.remarks IS DISTINCT FROM NEW.remarks THEN
      INSERT INTO public.attendance_audit_logs (
        attendance_id, student_id, subject_id, routine_id, technology_code, semester, attendance_date,
        action, previous_status, new_status, previous_remarks, new_remarks, reason,
        changed_by_user_id, changed_by_teacher_id, changed_by_name
      ) VALUES (
        NEW.id, NEW.student_id, NEW.subject_id, NEW.routine_id, NEW.technology_code, NEW.semester, NEW.date,
        'corrected', OLD.status, NEW.status, OLD.remarks, NEW.remarks,
        COALESCE(NEW.correction_reason, 'Attendance correction'),
        auth.uid(), COALESCE(v_actor_teacher_id, NEW.recorded_by), COALESCE(v_actor_name, 'System / Admin')
      );
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.attendance_audit_logs (
      attendance_id, student_id, subject_id, routine_id, technology_code, semester, attendance_date,
      action, previous_status, new_status, previous_remarks, new_remarks, reason,
      changed_by_user_id, changed_by_teacher_id, changed_by_name
    ) VALUES (
      OLD.id, OLD.student_id, OLD.subject_id, OLD.routine_id, OLD.technology_code, OLD.semester, OLD.date,
      'deleted', OLD.status, NULL, OLD.remarks, NULL, 'Record deleted',
      auth.uid(), COALESCE(v_actor_teacher_id, OLD.recorded_by), COALESCE(v_actor_name, 'System / Admin')
    );
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_attendance_audit ON public.attendance;
CREATE TRIGGER trg_log_attendance_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.log_attendance_audit();

-- 7. Atomic Bulk Save / Correction RPC (SECURITY DEFINER with strict auth.uid(), role, instructor & trigger checks)
CREATE OR REPLACE FUNCTION public.submit_class_attendance(
  _routine_id uuid,
  _date date,
  _entries jsonb,
  _correction_reason text DEFAULT NULL,
  _allow_update boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_routine record;
  v_entry jsonb;
  v_student_id uuid;
  v_status text;
  v_remarks text;
  v_existing record;
  v_created integer := 0;
  v_corrected integer := 0;
  v_unchanged integer := 0;
  v_seen_students uuid[] := ARRAY[]::uuid[];
  v_teacher_id uuid;
  v_existing_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit attendance';
  END IF;

  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'teacher'::app_role)) THEN
    RAISE EXCEPTION 'Only authorized teachers or administrators can record class attendance';
  END IF;

  IF _routine_id IS NULL THEN
    RAISE EXCEPTION 'A scheduled class routine is required';
  END IF;

  IF _entries IS NULL OR jsonb_typeof(_entries) <> 'array' OR jsonb_array_length(_entries) = 0 THEN
    RAISE EXCEPTION 'At least one student attendance entry is required';
  END IF;

  SELECT * INTO v_routine FROM public.routines WHERE id = _routine_id;
  IF NOT FOUND OR COALESCE(v_routine.is_active, true) = false THEN
    RAISE EXCEPTION 'Scheduled class routine % does not exist', _routine_id;
  END IF;

  v_teacher_id := public.get_my_teacher_id();

  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    IF v_teacher_id IS NULL OR (
      v_routine.teacher_id <> v_teacher_id
      AND NOT EXISTS (
        SELECT 1 FROM public.teacher_subject_assignments tsa
        WHERE tsa.id = v_routine.teacher_assignment_id
          AND tsa.teacher_id = v_teacher_id
          AND tsa.is_active = true
      )
    ) THEN
      RAISE EXCEPTION 'Unauthorized: you are not the assigned instructor for this scheduled class';
    END IF;
  END IF;

  IF NOT _allow_update THEN
    SELECT count(*) INTO v_existing_count
    FROM public.attendance a
    WHERE a.routine_id = _routine_id AND a.date = _date;

    IF v_existing_count > 0 THEN
      RAISE EXCEPTION 'Attendance already submitted for this class on %. Use Correction mode to modify.', _date;
    END IF;
  END IF;

  FOR v_entry IN SELECT * FROM jsonb_array_elements(_entries)
  LOOP
    v_student_id := (v_entry->>'student_id')::uuid;
    v_status := lower(btrim(COALESCE(v_entry->>'status', '')));
    v_remarks := NULLIF(btrim(v_entry->>'remarks'), '');

    IF v_student_id = ANY(v_seen_students) THEN
      RAISE EXCEPTION 'Duplicate student entry % in attendance submission', v_student_id;
    END IF;
    v_seen_students := array_append(v_seen_students, v_student_id);

    SELECT id, status, remarks INTO v_existing
    FROM public.attendance a
    WHERE a.student_id = v_student_id AND a.routine_id = _routine_id AND a.date = _date
    FOR UPDATE;

    IF NOT FOUND THEN
      INSERT INTO public.attendance (
        student_id, subject_id, routine_id, date, status, remarks, correction_reason, recorded_by
      ) VALUES (
        v_student_id, v_routine.subject_id, _routine_id, _date, v_status, v_remarks,
        NULLIF(btrim(_correction_reason), ''), COALESCE(v_teacher_id, v_routine.teacher_id)
      );
      v_created := v_created + 1;
    ELSIF v_existing.status IS DISTINCT FROM v_status OR v_existing.remarks IS DISTINCT FROM v_remarks THEN
      UPDATE public.attendance
      SET status = v_status,
          remarks = v_remarks,
          correction_reason = COALESCE(NULLIF(btrim(_correction_reason), ''), 'Attendance correction')
      WHERE id = v_existing.id;
      v_corrected := v_corrected + 1;
    ELSE
      v_unchanged := v_unchanged + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'routine_id', _routine_id,
    'date', _date,
    'created_count', v_created,
    'corrected_count', v_corrected,
    'unchanged_count', v_unchanged,
    'saved_count', v_created + v_corrected + v_unchanged
  );
END;
$$;

-- 8. RLS Policies across Attendance, Audit Logs, Policies & HOD Department Portal Scoping
ALTER TABLE public.attendance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_audit_logs ENABLE ROW LEVEL SECURITY;

-- Policies table RLS
DROP POLICY IF EXISTS "Authenticated users can view attendance policies" ON public.attendance_policies;
CREATE POLICY "Authenticated users can view attendance policies"
  ON public.attendance_policies FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage attendance policies" ON public.attendance_policies;
CREATE POLICY "Admins can manage attendance policies"
  ON public.attendance_policies FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs can manage department attendance policies" ON public.attendance_policies;
CREATE POLICY "HODs can manage department attendance policies"
  ON public.attendance_policies FOR ALL
  USING (public.is_hod_for_tech(technology_code))
  WITH CHECK (public.is_hod_for_tech(technology_code));

-- Audit logs RLS (read-only for authorized roles; trigger populates rows)
DROP POLICY IF EXISTS "Admins can view all attendance audit logs" ON public.attendance_audit_logs;
CREATE POLICY "Admins can view all attendance audit logs"
  ON public.attendance_audit_logs FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs can view department attendance audit logs" ON public.attendance_audit_logs;
CREATE POLICY "HODs can view department attendance audit logs"
  ON public.attendance_audit_logs FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers can view assigned attendance audit logs" ON public.attendance_audit_logs;
CREATE POLICY "Teachers can view assigned attendance audit logs"
  ON public.attendance_audit_logs FOR SELECT
  USING (public.is_teacher_assigned_to_student(student_id, subject_id));

DROP POLICY IF EXISTS "Students can view own attendance audit logs" ON public.attendance_audit_logs;
CREATE POLICY "Students can view own attendance audit logs"
  ON public.attendance_audit_logs FOR SELECT
  USING (public.is_student_owner(student_id));

-- Strengthen attendance table RLS with HOD department visibility & strict routine assignment checks
DROP POLICY IF EXISTS "HODs can view department attendance" ON public.attendance;
CREATE POLICY "HODs can view department attendance"
  ON public.attendance FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers can insert assigned attendance" ON public.attendance;
CREATE POLICY "Teachers can insert assigned attendance"
  ON public.attendance FOR INSERT
  WITH CHECK (
    public.is_teacher_assigned_to_student(student_id, subject_id)
    AND (recorded_by IS NULL OR recorded_by = public.get_my_teacher_id())
    AND (
      routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.routines r
        WHERE r.id = attendance.routine_id
          AND (r.teacher_id = public.get_my_teacher_id()
               OR EXISTS (
                 SELECT 1 FROM public.teacher_subject_assignments tsa
                 WHERE tsa.id = r.teacher_assignment_id
                   AND tsa.teacher_id = public.get_my_teacher_id()
                   AND tsa.is_active = true
               ))
      )
    )
  );

DROP POLICY IF EXISTS "Teachers can update assigned attendance" ON public.attendance;
CREATE POLICY "Teachers can update assigned attendance"
  ON public.attendance FOR UPDATE
  USING (
    public.is_teacher_assigned_to_student(student_id, subject_id)
    AND (recorded_by IS NULL OR recorded_by = public.get_my_teacher_id())
    AND (
      routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.routines r
        WHERE r.id = attendance.routine_id
          AND r.teacher_id = public.get_my_teacher_id()
      )
    )
  )
  WITH CHECK (
    public.is_teacher_assigned_to_student(student_id, subject_id)
    AND (recorded_by IS NULL OR recorded_by = public.get_my_teacher_id())
    AND (
      routine_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.routines r
        WHERE r.id = attendance.routine_id
          AND r.teacher_id = public.get_my_teacher_id()
      )
    )
  );

-- Extend HOD read visibility to their department's students, profiles, allocations, enrollments & routines
DROP POLICY IF EXISTS "HODs can view department students" ON public.students;
CREATE POLICY "HODs can view department students"
  ON public.students FOR SELECT
  USING (public.is_hod_for_tech(technology));

DROP POLICY IF EXISTS "HODs can view department profiles" ON public.profiles;
CREATE POLICY "HODs can view department profiles"
  ON public.profiles FOR SELECT
  USING (
    public.get_my_hod_technology_code() IS NOT NULL
    AND (
      auth.uid() = user_id
      OR id IN (SELECT s.profile_id FROM public.students s WHERE s.profile_id IS NOT NULL AND public.is_hod_for_tech(s.technology))
      OR id IN (SELECT t.profile_id FROM public.teachers t WHERE t.profile_id IS NOT NULL AND public.is_hod_for_tech(COALESCE(t.department_code, t.department)))
    )
  );

DROP POLICY IF EXISTS "HODs can view department term enrollments" ON public.student_term_enrollments;
CREATE POLICY "HODs can view department term enrollments"
  ON public.student_term_enrollments FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "HODs can view department subject enrollments" ON public.student_subject_enrollments;
CREATE POLICY "HODs can view department subject enrollments"
  ON public.student_subject_enrollments FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = student_subject_enrollments.student_id
        AND public.is_hod_for_tech(s.technology)
    )
  );

DROP POLICY IF EXISTS "HODs can view department assignments" ON public.teacher_subject_assignments;
CREATE POLICY "HODs can view department assignments"
  ON public.teacher_subject_assignments FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "HODs can view department routines" ON public.routines;
CREATE POLICY "HODs can view department routines"
  ON public.routines FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

-- 9. Updated_at triggers & Realtime pg_notify propagation
DROP TRIGGER IF EXISTS update_attendance_policies_updated_at ON public.attendance_policies;
CREATE TRIGGER update_attendance_policies_updated_at
  BEFORE UPDATE ON public.attendance_policies
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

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
  FOREACH t IN ARRAY ARRAY['attendance', 'attendance_audit_logs', 'attendance_policies']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;

-- 10. Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.attendance,
  public.attendance_policies
TO authenticated;

GRANT SELECT ON public.attendance_audit_logs TO authenticated;
REVOKE ALL ON FUNCTION public.submit_class_attendance(uuid, date, jsonb, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_class_attendance(uuid, date, jsonb, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_hod_technology_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_hod_for_tech(text) TO authenticated;
