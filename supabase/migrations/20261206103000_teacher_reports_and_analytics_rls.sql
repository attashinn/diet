-- ============================================================================
-- Migration 12: Teacher Reports & Academic Analytics RLS + Validation
-- 1. Department-scoped HOD SELECT policies on teacher_attendance & teacher_performance
-- 2. Teacher attendance integrity trigger (routine ownership, non-cancelled, non-holiday)
-- 3. Realtime notification triggers on teacher_attendance & teacher_performance
-- ============================================================================

-- 1. Department-scoped HOD Read RLS Policies
DROP POLICY IF EXISTS "HODs view department teacher attendance" ON public.teacher_attendance;
CREATE POLICY "HODs view department teacher attendance"
  ON public.teacher_attendance FOR SELECT
  USING (
    public.has_role(auth.uid(), 'hod'::app_role)
    AND (
      EXISTS (
        SELECT 1
        FROM public.teachers t
        WHERE t.id = public.teacher_attendance.teacher_id
          AND public.is_hod_for_tech(COALESCE(t.department_code, t.department))
      )
      OR EXISTS (
        SELECT 1
        FROM public.routines r
        WHERE r.id = public.teacher_attendance.routine_id
          AND public.is_hod_for_tech(r.technology_code)
      )
      OR EXISTS (
        SELECT 1
        FROM public.teacher_subject_assignments tsa
        WHERE tsa.teacher_id = public.teacher_attendance.teacher_id
          AND tsa.is_active = true
          AND public.is_hod_for_tech(tsa.technology_code)
      )
    )
  );

DROP POLICY IF EXISTS "HODs view department teacher performance" ON public.teacher_performance;
CREATE POLICY "HODs view department teacher performance"
  ON public.teacher_performance FOR SELECT
  USING (
    public.has_role(auth.uid(), 'hod'::app_role)
    AND (
      EXISTS (
        SELECT 1
        FROM public.teachers t
        WHERE t.id = public.teacher_performance.teacher_id
          AND public.is_hod_for_tech(COALESCE(t.department_code, t.department))
      )
      OR EXISTS (
        SELECT 1
        FROM public.teacher_subject_assignments tsa
        WHERE tsa.teacher_id = public.teacher_performance.teacher_id
          AND tsa.is_active = true
          AND public.is_hod_for_tech(tsa.technology_code)
      )
    )
  );

-- Also ensure Teachers can write own attendance strictly within active routine ownership & non-holiday
CREATE OR REPLACE FUNCTION public.validate_teacher_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_teacher record;
  v_routine record;
  v_is_admin boolean := auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin'::app_role);
  v_holiday_title text;
BEGIN
  SELECT id, COALESCE(is_deleted, false) AS is_deleted
  INTO v_teacher
  FROM public.teachers
  WHERE id = NEW.teacher_id;

  IF NOT FOUND OR v_teacher.is_deleted THEN
    RAISE EXCEPTION 'Teacher % does not exist or has been removed', NEW.teacher_id;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT v_is_admin THEN
    IF NOT public.has_role(auth.uid(), 'teacher'::app_role) OR public.get_my_teacher_id() IS DISTINCT FROM NEW.teacher_id THEN
      RAISE EXCEPTION 'Unauthorized: teachers may only record completion for their own assigned classes';
    END IF;
  END IF;

  IF NEW.status NOT IN ('pending', 'checked_in', 'checked_out', 'absent') THEN
    RAISE EXCEPTION 'Invalid teacher_attendance status: %', NEW.status;
  END IF;

  IF NEW.routine_id IS NOT NULL THEN
    SELECT id, teacher_id, technology_code, status, COALESCE(is_active, true) AS is_active
    INTO v_routine
    FROM public.routines
    WHERE id = NEW.routine_id;

    IF NOT FOUND OR NOT v_routine.is_active THEN
      RAISE EXCEPTION 'Routine % is not active', NEW.routine_id;
    END IF;

    IF v_routine.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot record completion for a cancelled class routine';
    END IF;

    IF v_routine.status <> 'published' AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Class completion requires a published routine slot';
    END IF;

    IF v_routine.teacher_id IS DISTINCT FROM NEW.teacher_id AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Unauthorized: routine % is not assigned to teacher %', NEW.routine_id, NEW.teacher_id;
    END IF;

    SELECT title INTO v_holiday_title
    FROM public.academic_holidays h
    WHERE h.holiday_date = NEW.date
      AND h.is_active = true
    LIMIT 1;

    IF FOUND AND NEW.status IN ('checked_in', 'checked_out') THEN
      RAISE EXCEPTION 'Cannot record class completion on declared holiday: %', v_holiday_title;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_teacher_attendance ON public.teacher_attendance;
CREATE TRIGGER trg_validate_teacher_attendance
  BEFORE INSERT OR UPDATE ON public.teacher_attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_teacher_attendance();

-- 2. Extend Realtime Notify Bridge for teacher_attendance & teacher_performance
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
    WHEN 'teacher_attendance' THEN 'routines'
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
    WHEN 'teacher_performance' THEN 'marks'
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
  FOREACH t IN ARRAY ARRAY['teacher_attendance', 'teacher_performance']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;

GRANT SELECT ON public.teacher_attendance, public.teacher_performance TO authenticated;
