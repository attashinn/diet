-- ============================================================================
-- Migration 6: Timetable Generation Engine Foundation
-- Classrooms & Laboratories, Teacher Availability, Curriculum Weekly Period
-- Requirements, Generation Runs Audit & Scoped Neon RLS
-- ============================================================================

-- 1. Institutional Classrooms & Laboratories (no synthetic seed data)
CREATE TABLE IF NOT EXISTS public.classrooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL,
  name text NOT NULL,
  room_type text NOT NULL CHECK (room_type IN ('classroom', 'laboratory', 'shared')),
  technology_code text NULL REFERENCES public.technologies(code) ON UPDATE CASCADE,
  capacity integer NULL CHECK (capacity IS NULL OR capacity > 0),
  building text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS classrooms_code_active_unique_idx
  ON public.classrooms (lower(btrim(room_code)))
  WHERE is_active = true;

-- 2. Teacher Weekly Availability & Blocked Time Windows
CREATE TABLE IF NOT EXISTS public.teacher_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  day_of_week integer NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6),
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL,
  is_available boolean NOT NULL DEFAULT true,
  notes text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT teacher_availability_valid_time CHECK (end_time > start_time)
);

CREATE UNIQUE INDEX IF NOT EXISTS teacher_availability_unique_window_idx
  ON public.teacher_availability (teacher_id, day_of_week, start_time, end_time, is_available)
  WHERE is_active = true;

-- 3. Optional Curriculum Weekly Period Requirements on Subjects & Subject Offerings
ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS weekly_theory_periods integer NULL CHECK (weekly_theory_periods IS NULL OR weekly_theory_periods >= 0),
  ADD COLUMN IF NOT EXISTS weekly_practical_periods integer NULL CHECK (weekly_practical_periods IS NULL OR weekly_practical_periods >= 0),
  ADD COLUMN IF NOT EXISTS practical_block_size integer NOT NULL DEFAULT 2 CHECK (practical_block_size >= 1 AND practical_block_size <= 4);

ALTER TABLE public.subject_offerings
  ADD COLUMN IF NOT EXISTS weekly_theory_periods integer NULL CHECK (weekly_theory_periods IS NULL OR weekly_theory_periods >= 0),
  ADD COLUMN IF NOT EXISTS weekly_practical_periods integer NULL CHECK (weekly_practical_periods IS NULL OR weekly_practical_periods >= 0),
  ADD COLUMN IF NOT EXISTS practical_block_size integer NULL CHECK (practical_block_size IS NULL OR (practical_block_size >= 1 AND practical_block_size <= 4));

-- 4. Timetable Generation Runs Audit Table
CREATE TABLE IF NOT EXISTS public.routine_generation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  scope_mode text NOT NULL CHECK (scope_mode IN ('single_cohort', 'department', 'institution')),
  technology_code text NULL,
  semester integer NULL,
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE SET NULL,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'discarded', 'failed')),
  total_required_slots integer NOT NULL DEFAULT 0,
  scheduled_slots integer NOT NULL DEFAULT 0,
  unscheduled_slots integer NOT NULL DEFAULT 0,
  missing_prerequisites jsonb NOT NULL DEFAULT '[]'::jsonb,
  unsatisfiable_constraints jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NULL DEFAULT auth.uid(),
  published_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Link routines optionally to structured classrooms & generation runs
ALTER TABLE public.routines
  ADD COLUMN IF NOT EXISTS classroom_id uuid NULL REFERENCES public.classrooms(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS generation_run_id uuid NULL REFERENCES public.routine_generation_runs(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_routines_generation_run ON public.routines (generation_run_id)
  WHERE generation_run_id IS NOT NULL AND COALESCE(is_active, true) = true;

-- 6. Extend validate_and_sync_routine() to enforce structured classroom type & dept when classroom_id is supplied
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
  v_teacher_name text;
  v_classroom record;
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

    -- Synchronize & validate structured classroom/laboratory if referenced
    IF NEW.classroom_id IS NOT NULL THEN
      SELECT * INTO v_classroom
      FROM public.classrooms
      WHERE id = NEW.classroom_id
        AND is_active = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Classroom or laboratory % is inactive or does not exist', NEW.classroom_id;
      END IF;

      IF NEW.class_type = 'theory' AND v_classroom.room_type = 'laboratory' THEN
        RAISE EXCEPTION 'Room "%" is a laboratory-only space and cannot be booked for a theory lecture', v_classroom.room_code;
      ELSIF NEW.class_type = 'practical' AND v_classroom.room_type = 'classroom' THEN
        RAISE EXCEPTION 'Room "%" is a theory classroom and cannot be booked for a practical lab session', v_classroom.room_code;
      END IF;

      IF v_classroom.technology_code IS NOT NULL AND v_classroom.technology_code <> NEW.technology_code THEN
        RAISE EXCEPTION 'Room "%" is assigned exclusively to technology %, cannot book for technology %',
          v_classroom.room_code, v_classroom.technology_code, NEW.technology_code;
      END IF;

      NEW.room_number := btrim(v_classroom.room_code);
    END IF;
  END IF;

  -- Resolve & cache non-PII instructor display name from profiles
  IF NEW.teacher_id IS NOT NULL THEN
    SELECT NULLIF(btrim(p.full_name), '')
    INTO v_teacher_name
    FROM public.teachers t
    JOIN public.profiles p ON p.id = t.profile_id
    WHERE t.id = NEW.teacher_id;

    NEW.teacher_name := COALESCE(v_teacher_name, NEW.teacher_name);
  END IF;

  -- Skip working-day & overlap checks when deactivating or cancelling a slot
  IF COALESCE(NEW.is_active, true) = true AND NEW.status <> 'cancelled' THEN
    SELECT is_working_day, day_name INTO v_is_working, v_day_name
    FROM public.academic_working_days
    WHERE day_of_week = NEW.day_of_week;

    IF NOT FOUND OR NOT v_is_working THEN
      RAISE EXCEPTION 'Cannot schedule class on non-working day (%). Enable it in Working Days configuration first.',
        COALESCE(v_day_name, NEW.day_of_week::text);
    END IF;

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

-- 7. Updated_at triggers
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['classrooms', 'teacher_availability', 'routine_generation_runs']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();', t, t);
  END LOOP;
END $$;

-- 8. RLS Policies & Grants
ALTER TABLE public.classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routine_generation_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view classrooms" ON public.classrooms;
CREATE POLICY "Authenticated users can view classrooms"
  ON public.classrooms
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage classrooms" ON public.classrooms;
CREATE POLICY "Admins can manage classrooms"
  ON public.classrooms
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Teachers can view own availability" ON public.teacher_availability;
CREATE POLICY "Teachers can view own availability"
  ON public.teacher_availability
  FOR SELECT
  USING (has_role(auth.uid(), 'teacher'::app_role) AND teacher_id = get_my_teacher_id());

DROP POLICY IF EXISTS "Admins can manage teacher availability" ON public.teacher_availability;
CREATE POLICY "Admins can manage teacher availability"
  ON public.teacher_availability
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Admins can manage routine generation runs" ON public.routine_generation_runs;
CREATE POLICY "Admins can manage routine generation runs"
  ON public.routine_generation_runs
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.classrooms,
  public.teacher_availability,
  public.routine_generation_runs
TO authenticated;

-- 9. Extend Realtime notifications for generator tables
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
  FOREACH t IN ARRAY ARRAY['classrooms', 'teacher_availability', 'routine_generation_runs']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;
