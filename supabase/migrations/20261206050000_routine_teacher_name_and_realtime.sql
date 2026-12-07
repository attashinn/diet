-- ============================================================================
-- Migration 5: Routine Assigned Teacher Display Name & Realtime Cancellation Sync
-- ============================================================================

-- 1. Persist canonical teacher display name on public.routines so students (whose
--    profiles RLS does not expose instructor PII) still see the assigned
--    instructor's full name for their enrolled published routines.
ALTER TABLE public.routines
  ADD COLUMN IF NOT EXISTS teacher_name text NULL;

UPDATE public.routines r
SET teacher_name = NULLIF(btrim(p.full_name), '')
FROM public.teachers t
JOIN public.profiles p ON p.id = t.profile_id
WHERE r.teacher_id = t.id
  AND p.full_name IS NOT NULL
  AND btrim(p.full_name) <> ''
  AND r.teacher_name IS DISTINCT FROM NULLIF(btrim(p.full_name), '');

-- 2. Extend validate_and_sync_routine() to keep teacher_name synchronized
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

-- 3. Keep routines.teacher_name updated if an instructor's profile name is edited
CREATE OR REPLACE FUNCTION public.sync_routine_teacher_name_from_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.routines r
  SET teacher_name = NULLIF(btrim(NEW.full_name), '')
  FROM public.teachers t
  WHERE t.profile_id = NEW.id
    AND r.teacher_id = t.id
    AND r.teacher_name IS DISTINCT FROM NULLIF(btrim(NEW.full_name), '');

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_routine_teacher_name_on_profile_update ON public.profiles;
CREATE TRIGGER trg_sync_routine_teacher_name_on_profile_update
  AFTER UPDATE OF full_name ON public.profiles
  FOR EACH ROW
  WHEN (OLD.full_name IS DISTINCT FROM NEW.full_name)
  EXECUTE FUNCTION public.sync_routine_teacher_name_from_profile();

-- 4. Propagate routine, schedule-config, and allocation changes to Neon LISTEN/NOTIFY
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
    'routines',
    'academic_working_days',
    'class_periods',
    'academic_holidays',
    'teacher_subject_assignments'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;
