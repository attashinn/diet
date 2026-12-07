-- ============================================================================
-- Migration 4: Class Routine Management, Working Days / Periods / Holidays,
-- Allocation & Offering Linkage, Overlap Conflict Prevention, and Scoped RLS
-- ============================================================================

-- 1. Configurable Working Days (0=Sunday .. 6=Saturday)
CREATE TABLE IF NOT EXISTS public.academic_working_days (
  day_of_week integer PRIMARY KEY CHECK (day_of_week >= 0 AND day_of_week <= 6),
  day_name text NOT NULL UNIQUE,
  is_working_day boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.academic_working_days (day_of_week, day_name, is_working_day, sort_order) VALUES
  (0, 'Sunday', true, 0),
  (1, 'Monday', true, 1),
  (2, 'Tuesday', true, 2),
  (3, 'Wednesday', true, 3),
  (4, 'Thursday', true, 4),
  (5, 'Friday', false, 5),
  (6, 'Saturday', false, 6)
ON CONFLICT (day_of_week) DO NOTHING;

-- 2. Configurable Class Periods
CREATE TABLE IF NOT EXISTS public.class_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_number integer NOT NULL UNIQUE CHECK (period_number >= 1),
  name text NOT NULL,
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL,
  is_break boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT class_periods_valid_time CHECK (end_time > start_time)
);

INSERT INTO public.class_periods (period_number, name, start_time, end_time, is_break, is_active) VALUES
  (1, '1st Period', '09:00', '09:45', false, true),
  (2, '2nd Period', '09:45', '10:30', false, true),
  (3, '3rd Period', '10:30', '11:15', false, true),
  (4, '4th Period', '11:30', '12:15', false, true),
  (5, '5th Period', '12:15', '13:00', false, true),
  (6, '6th Period', '13:00', '13:45', false, true)
ON CONFLICT (period_number) DO NOTHING;

-- 3. Configurable Academic Holidays
CREATE TABLE IF NOT EXISTS public.academic_holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date date NOT NULL,
  title text NOT NULL,
  holiday_type text NOT NULL DEFAULT 'public' CHECK (holiday_type IN ('public', 'institute', 'exam_break', 'other')),
  session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  description text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS academic_holidays_date_session_unique_idx
  ON public.academic_holidays (holiday_date, COALESCE(session_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE is_active = true;

-- 4. Upgrade public.routines with allocation, class type, period, and publish/cancel lifecycle
ALTER TABLE public.routines
  ADD COLUMN IF NOT EXISTS teacher_assignment_id uuid NULL REFERENCES public.teacher_subject_assignments(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS class_type text NOT NULL DEFAULT 'theory',
  ADD COLUMN IF NOT EXISTS period_id uuid NULL REFERENCES public.class_periods(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS published_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS published_by uuid NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS cancellation_reason text NULL;

ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS routines_class_type_check;
ALTER TABLE public.routines
  ADD CONSTRAINT routines_class_type_check
  CHECK (class_type IN ('theory', 'practical'));

ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS routines_status_check;
ALTER TABLE public.routines
  ADD CONSTRAINT routines_status_check
  CHECK (status IN ('draft', 'published', 'cancelled'));

-- 5. Enforce Allocation Linkage, Working Day, Subject Type, and Schedule Overlap Checks
CREATE OR REPLACE FUNCTION public.validate_and_sync_routine()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tsa record;
  v_sub_type text;
  v_is_working boolean;
  v_day_name text;
  v_conflict record;
BEGIN
  -- Serialize routine writes inside transaction to eliminate race conditions on overlap checks
  PERFORM pg_advisory_xact_lock(hashtext('public.routines.schedule_lock'));

  NEW.technology_code := public.normalize_technology_code(NEW.technology_code);
  NEW.room_number := NULLIF(btrim(NEW.room_number), '');

  IF NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'End time (%) must be strictly after start time (%)', NEW.end_time, NEW.start_time;
  END IF;

  -- Keep publication / cancellation timestamps synchronized
  IF NEW.status = 'published' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published' THEN
      NEW.published_at := COALESCE(NEW.published_at, now());
      NEW.published_by := COALESCE(NEW.published_by, auth.uid());
    END IF;
    NEW.cancelled_at := NULL;
    NEW.cancellation_reason := NULL;
  ELSIF NEW.status = 'cancelled' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'cancelled' THEN
      NEW.cancelled_at := COALESCE(NEW.cancelled_at, now());
    END IF;
  ELSIF NEW.status = 'draft' THEN
    NEW.published_at := NULL;
    NEW.published_by := NULL;
    NEW.cancelled_at := NULL;
    NEW.cancellation_reason := NULL;
  END IF;

  -- Resolve & enforce active teacher_subject_assignments linkage for active routines
  IF COALESCE(NEW.is_active, true) = true THEN
    IF NEW.teacher_assignment_id IS NOT NULL THEN
      SELECT tsa.*, sub.subject_type
      INTO v_tsa
      FROM public.teacher_subject_assignments tsa
      JOIN public.subjects sub ON sub.id = tsa.subject_id
      WHERE tsa.id = NEW.teacher_assignment_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Teacher allocation % does not exist', NEW.teacher_assignment_id;
      END IF;
    ELSE
      -- Resolve uniquely matching active allocation if legacy caller omitted teacher_assignment_id
      IF NEW.teacher_id IS NULL OR NEW.subject_id IS NULL THEN
        RAISE EXCEPTION 'An active teacher allocation (teacher_assignment_id) is required for a routine entry';
      END IF;

      SELECT tsa.*, sub.subject_type
      INTO v_tsa
      FROM public.teacher_subject_assignments tsa
      JOIN public.subjects sub ON sub.id = tsa.subject_id
      WHERE tsa.teacher_id = NEW.teacher_id
        AND tsa.subject_id = NEW.subject_id
        AND tsa.technology_code = NEW.technology_code
        AND tsa.semester = NEW.semester
        AND tsa.is_active = true
        AND (NEW.session_id IS NULL OR tsa.session_id = NEW.session_id)
        AND (tsa.batch_id IS NULL OR NEW.batch_uuid IS NULL OR tsa.batch_id = NEW.batch_uuid)
        AND (tsa.batch IS NULL OR NEW.batch_id IS NULL OR tsa.batch = btrim(NEW.batch_id))
        AND (tsa.section_id IS NULL OR NEW.section_id IS NULL OR tsa.section_id = NEW.section_id)
      ORDER BY (tsa.section_id IS NOT NULL) DESC, (tsa.batch_id IS NOT NULL) DESC
      LIMIT 1;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'No active teacher allocation found for teacher %, subject %, technology %, semester %',
          NEW.teacher_id, NEW.subject_id, NEW.technology_code, NEW.semester;
      END IF;

      NEW.teacher_assignment_id := v_tsa.id;
    END IF;

    -- On active non-cancelled slot creation/editing, ensure allocation is still active
    IF NEW.status <> 'cancelled' AND NOT COALESCE(v_tsa.is_active, false) THEN
      RAISE EXCEPTION 'Teacher allocation % is inactive and cannot be scheduled', NEW.teacher_assignment_id;
    END IF;

    -- Synchronize canonical academic scope fields from the teacher allocation
    NEW.teacher_id := v_tsa.teacher_id;
    NEW.subject_id := v_tsa.subject_id;
    NEW.technology_code := v_tsa.technology_code;
    NEW.semester := v_tsa.semester;
    NEW.session_id := COALESCE(NEW.session_id, v_tsa.session_id);
    NEW.subject_offering_id := COALESCE(NEW.subject_offering_id, v_tsa.subject_offering_id);
    v_sub_type := v_tsa.subject_type;

    -- Enforce batch & section consistency with allocation
    IF v_tsa.batch_id IS NOT NULL THEN
      IF NEW.batch_uuid IS NOT NULL AND NEW.batch_uuid <> v_tsa.batch_id THEN
        RAISE EXCEPTION 'Routine batch does not match allocated teacher batch';
      END IF;
      NEW.batch_uuid := v_tsa.batch_id;
      NEW.batch_id := COALESCE(v_tsa.batch, NEW.batch_id);
    ELSIF NEW.batch_uuid IS NOT NULL THEN
      SELECT batch_code INTO NEW.batch_id
      FROM public.academic_batches
      WHERE id = NEW.batch_uuid
        AND technology_code = NEW.technology_code
        AND (NEW.session_id IS NULL OR session_id = NEW.session_id)
        AND is_active = true
      LIMIT 1;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected batch % does not belong to technology %', NEW.batch_uuid, NEW.technology_code;
      END IF;
    ELSIF NEW.batch_uuid IS NULL AND NULLIF(btrim(NEW.batch_id), '') IS NOT NULL THEN
      SELECT id INTO NEW.batch_uuid
      FROM public.academic_batches
      WHERE technology_code = NEW.technology_code
        AND (NEW.session_id IS NULL OR session_id = NEW.session_id)
        AND batch_code = btrim(NEW.batch_id)
        AND is_active = true
      LIMIT 1;
    END IF;

    IF v_tsa.section_id IS NOT NULL THEN
      IF NEW.section_id IS NOT NULL AND NEW.section_id <> v_tsa.section_id THEN
        RAISE EXCEPTION 'Routine section does not match allocated teacher section';
      END IF;
      NEW.section_id := v_tsa.section_id;
    END IF;

    IF NEW.section_id IS NOT NULL THEN
      PERFORM 1
      FROM public.academic_sections sec
      WHERE sec.id = NEW.section_id
        AND sec.technology_code = NEW.technology_code
        AND sec.semester = NEW.semester
        AND (NEW.batch_uuid IS NULL OR sec.batch_id = NEW.batch_uuid)
        AND sec.is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Selected section % does not match routine batch/technology/semester', NEW.section_id;
      END IF;
    END IF;

    -- Enforce valid class_type vs subject_type
    IF v_sub_type = 'theory' AND NEW.class_type <> 'theory' THEN
      RAISE EXCEPTION 'Subject is theory-only; class_type must be theory';
    ELSIF v_sub_type = 'practical' AND NEW.class_type <> 'practical' THEN
      RAISE EXCEPTION 'Subject is practical-only; class_type must be practical';
    END IF;
  END IF;

  -- Skip working-day & overlap checks when deactivating or cancelling a slot
  IF COALESCE(NEW.is_active, true) = true AND NEW.status <> 'cancelled' THEN
    -- Working day check
    SELECT is_working_day, day_name INTO v_is_working, v_day_name
    FROM public.academic_working_days
    WHERE day_of_week = NEW.day_of_week;

    IF NOT FOUND OR NOT v_is_working THEN
      RAISE EXCEPTION 'Cannot schedule class on non-working day (%). Enable it in Working Days configuration first.',
        COALESCE(v_day_name, NEW.day_of_week::text);
    END IF;

    -- Require classroom for published/scheduled classes
    IF NEW.room_number IS NULL THEN
      RAISE EXCEPTION 'Classroom / Room number is required to prevent room double-booking';
    END IF;

    -- 1) Teacher overlap check
    SELECT r.id, r.start_time, r.end_time, r.room_number
    INTO v_conflict
    FROM public.routines r
    WHERE r.id <> NEW.id
      AND COALESCE(r.is_active, true) = true
      AND r.status <> 'cancelled'
      AND r.day_of_week = NEW.day_of_week
      AND (r.session_id IS NULL OR NEW.session_id IS NULL OR r.session_id = NEW.session_id)
      AND r.teacher_id = NEW.teacher_id
      AND r.start_time < NEW.end_time
      AND r.end_time > NEW.start_time
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'Teacher conflict: Instructor is already scheduled from % to % (Room %) on this day',
        v_conflict.start_time, v_conflict.end_time, COALESCE(v_conflict.room_number, 'N/A');
    END IF;

    -- 2) Classroom overlap check
    SELECT r.id, r.start_time, r.end_time, r.technology_code, r.semester
    INTO v_conflict
    FROM public.routines r
    WHERE r.id <> NEW.id
      AND COALESCE(r.is_active, true) = true
      AND r.status <> 'cancelled'
      AND r.day_of_week = NEW.day_of_week
      AND (r.session_id IS NULL OR NEW.session_id IS NULL OR r.session_id = NEW.session_id)
      AND r.room_number IS NOT NULL
      AND lower(btrim(r.room_number)) = lower(btrim(NEW.room_number))
      AND r.start_time < NEW.end_time
      AND r.end_time > NEW.start_time
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'Classroom conflict: Room "%" is already booked from % to % (Tech %, Sem %) on this day',
        NEW.room_number, v_conflict.start_time, v_conflict.end_time, v_conflict.technology_code, v_conflict.semester;
    END IF;

    -- 3) Student group overlap check (same tech + semester + batch, and overlapping section or whole-batch)
    SELECT r.id, r.start_time, r.end_time
    INTO v_conflict
    FROM public.routines r
    WHERE r.id <> NEW.id
      AND COALESCE(r.is_active, true) = true
      AND r.status <> 'cancelled'
      AND r.day_of_week = NEW.day_of_week
      AND (r.session_id IS NULL OR NEW.session_id IS NULL OR r.session_id = NEW.session_id)
      AND r.technology_code = NEW.technology_code
      AND r.semester = NEW.semester
      AND (
        (r.batch_uuid IS NOT NULL AND NEW.batch_uuid IS NOT NULL AND r.batch_uuid = NEW.batch_uuid)
        OR (r.batch_uuid IS NULL AND NEW.batch_uuid IS NULL AND r.batch_id = NEW.batch_id)
        OR (r.batch_id = NEW.batch_id)
      )
      AND (r.section_id IS NULL OR NEW.section_id IS NULL OR r.section_id = NEW.section_id)
      AND r.start_time < NEW.end_time
      AND r.end_time > NEW.start_time
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'Student group conflict: This batch/section already has a class from % to % on this day',
        v_conflict.start_time, v_conflict.end_time;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_routine_academic_refs ON public.routines;
DROP TRIGGER IF EXISTS trg_validate_and_sync_routine ON public.routines;
CREATE TRIGGER trg_validate_and_sync_routine
  BEFORE INSERT OR UPDATE ON public.routines
  FOR EACH ROW EXECUTE FUNCTION public.validate_and_sync_routine();

-- Updated_at triggers for new schedule configuration tables
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_working_days', 'class_periods', 'academic_holidays']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();', t, t);
  END LOOP;
END $$;

-- Helpful indexes for routine conflict checks & queries
CREATE INDEX IF NOT EXISTS idx_routines_day_active ON public.routines (day_of_week, status) WHERE COALESCE(is_active, true) = true;
CREATE INDEX IF NOT EXISTS idx_routines_teacher_day ON public.routines (teacher_id, day_of_week) WHERE COALESCE(is_active, true) = true;
CREATE INDEX IF NOT EXISTS idx_routines_group_day ON public.routines (technology_code, semester, batch_id, day_of_week) WHERE COALESCE(is_active, true) = true;

-- 6. Enable RLS & Enforce Strict Permissions
ALTER TABLE public.academic_working_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routines ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_working_days', 'class_periods', 'academic_holidays']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Authenticated users can view %s" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Authenticated users can view %s" ON public.%I FOR SELECT USING (auth.uid() IS NOT NULL);', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "Admins can manage %s" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Admins can manage %s" ON public.%I FOR ALL USING (has_role(auth.uid(), ''admin''::app_role)) WITH CHECK (has_role(auth.uid(), ''admin''::app_role));', t, t);
  END LOOP;
END $$;

-- Replace routines RLS policies: Admin manages all; Teachers see ONLY their assigned published/cancelled routines;
-- Students see ONLY published/cancelled routines for their active enrolled classes.
DROP POLICY IF EXISTS "Admins can manage routines" ON public.routines;
DROP POLICY IF EXISTS "Students can view routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can view routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can insert assigned routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can update assigned routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can delete assigned routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can view assigned published routines" ON public.routines;
DROP POLICY IF EXISTS "Students can view enrolled published routines" ON public.routines;

CREATE POLICY "Admins can manage routines"
  ON public.routines
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers can view assigned published routines"
  ON public.routines
  FOR SELECT
  USING (
    has_role(auth.uid(), 'teacher'::app_role)
    AND COALESCE(is_active, true) = true
    AND (status = 'published' OR (status = 'cancelled' AND published_at IS NOT NULL))
    AND (
      teacher_id = get_my_teacher_id()
      OR (
        teacher_assignment_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.teacher_subject_assignments tsa
          WHERE tsa.id = routines.teacher_assignment_id
            AND tsa.teacher_id = get_my_teacher_id()
            AND tsa.is_active = true
        )
      )
    )
  );

CREATE POLICY "Students can view enrolled published routines"
  ON public.routines
  FOR SELECT
  USING (
    has_role(auth.uid(), 'student'::app_role)
    AND COALESCE(is_active, true) = true
    AND (status = 'published' OR (status = 'cancelled' AND published_at IS NOT NULL))
    AND EXISTS (
      SELECT 1
      FROM public.student_term_enrollments ste
      JOIN public.students s ON s.id = ste.student_id
      JOIN public.profiles p ON p.id = s.profile_id
      WHERE p.user_id = auth.uid()
        AND COALESCE(s.is_deleted, false) = false
        AND ste.status = 'active'
        AND ste.technology_code = routines.technology_code
        AND ste.semester = routines.semester
        AND (routines.session_id IS NULL OR ste.session_id = routines.session_id)
        AND (
          (routines.batch_uuid IS NOT NULL AND ste.batch_id = routines.batch_uuid)
          OR (routines.batch_uuid IS NULL AND (s.batch IS NULL OR routines.batch_id = s.batch))
        )
        AND (routines.section_id IS NULL OR ste.section_id = routines.section_id)
        AND NOT EXISTS (
          SELECT 1
          FROM public.student_subject_enrollments sse
          WHERE sse.student_id = s.id
            AND sse.subject_id = routines.subject_id
            AND sse.semester = routines.semester
            AND sse.status IN ('dropped', 'withdrawn')
        )
    )
  );

-- Grants for Neon Data API roles
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.academic_working_days,
  public.class_periods,
  public.academic_holidays
TO authenticated;
