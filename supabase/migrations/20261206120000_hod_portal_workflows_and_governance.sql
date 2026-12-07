-- ============================================================================
-- Migration 13: Faculty & HOD Portal Complete Governance, Scoped Allocations,
-- Routine Approval Workflow, Department Notices & Admin HOD Lifecycle RPC
-- ============================================================================

-- 1. Ensure notify_diet_realtime handles department_hod_history cleanly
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

-- 2. Department HOD Audit & Appointment History
CREATE TABLE IF NOT EXISTS public.department_hod_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  user_id uuid NULL,
  action text NOT NULL CHECK (action IN ('appointed', 'reassigned', 'revoked', 'superseded')),
  previous_teacher_id uuid NULL REFERENCES public.teachers(id) ON DELETE SET NULL,
  previous_technology_code text NULL,
  reason text NULL,
  acted_by uuid NULL,
  acted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dept_hod_history_tech_acted
  ON public.department_hod_history (technology_code, acted_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.department_hod_history TO authenticated;

ALTER TABLE public.department_hod_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage department_hod_history" ON public.department_hod_history;
CREATE POLICY "Admins manage department_hod_history"
  ON public.department_hod_history
  FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs view own department_hod_history" ON public.department_hod_history;
CREATE POLICY "HODs view own department_hod_history"
  ON public.department_hod_history
  FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP TRIGGER IF EXISTS trg_dept_hod_history_realtime ON public.department_hod_history;
CREATE TRIGGER trg_dept_hod_history_realtime
  AFTER INSERT OR UPDATE OR DELETE ON public.department_hod_history
  FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();

-- 3. Admin-Controlled HOD Appointment, Reassignment & Revocation RPC
CREATE OR REPLACE FUNCTION public.admin_manage_department_hod(
  _action text,
  _technology_code text,
  _teacher_id uuid DEFAULT NULL,
  _reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_action text := lower(btrim(COALESCE(_action, '')));
  v_tech_code text := public.normalize_technology_code(_technology_code);
  v_tech_rec record;
  v_target_rec record;
  v_prev_hod record;
  v_prev_tech_code text;
  v_reason text := NULLIF(btrim(COALESCE(_reason, '')), '');
  v_demoted_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only administrators can appoint, reassign, or revoke Head of Department assignments';
  END IF;

  IF v_action NOT IN ('appoint', 'reassign', 'revoke') THEN
    RAISE EXCEPTION 'Invalid action "%". Allowed: appoint, reassign, revoke', _action;
  END IF;

  IF NULLIF(v_tech_code, '') IS NULL THEN
    RAISE EXCEPTION 'Department / technology code is required';
  END IF;

  SELECT id, code, name INTO v_tech_rec
  FROM public.technologies
  WHERE code = v_tech_code
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Technology / department "%" does not exist', v_tech_code;
  END IF;

  -- Serialize HOD mutations
  PERFORM pg_advisory_xact_lock(hashtext('public.department_hod_lock'));

  IF v_action IN ('appoint', 'reassign') THEN
    IF _teacher_id IS NULL THEN
      RAISE EXCEPTION 'Target faculty member is required for % action', v_action;
    END IF;

    SELECT t.id, t.profile_id, t.department_code, t.department, t.system_role, t.is_deleted,
           p.user_id, p.full_name, p.email
    INTO v_target_rec
    FROM public.teachers t
    JOIN public.profiles p ON p.id = t.profile_id
    WHERE t.id = _teacher_id
    FOR UPDATE OF t;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected faculty member does not exist';
    END IF;
    IF COALESCE(v_target_rec.is_deleted, false) THEN
      RAISE EXCEPTION 'Cannot appoint deleted faculty member as HOD';
    END IF;
    IF v_target_rec.user_id IS NULL THEN
      RAISE EXCEPTION 'Faculty member has no linked user account';
    END IF;

    v_prev_tech_code := CASE
      WHEN lower(COALESCE(v_target_rec.system_role, '')) = 'hod'
      THEN public.normalize_technology_code(COALESCE(v_target_rec.department_code, v_target_rec.department))
      ELSE NULL
    END;

    -- Demote any other active HOD currently serving this target department
    FOR v_prev_hod IN
      SELECT t.id AS teacher_id, t.profile_id, p.user_id, p.full_name
      FROM public.teachers t
      JOIN public.profiles p ON p.id = t.profile_id
      WHERE t.id <> v_target_rec.id
        AND COALESCE(t.is_deleted, false) = false
        AND (
          lower(COALESCE(t.system_role, '')) = 'hod'
          OR EXISTS (
            SELECT 1 FROM public.user_roles ur
            WHERE ur.user_id = p.user_id AND ur.role = 'hod'::app_role
          )
        )
        AND public.normalize_technology_code(COALESCE(t.department_code, t.department)) = v_tech_code
      FOR UPDATE OF t
    LOOP
      UPDATE public.teachers
      SET system_role = 'teacher', updated_at = now()
      WHERE id = v_prev_hod.teacher_id;

      IF v_prev_hod.user_id IS NOT NULL THEN
        UPDATE public.profiles
        SET role = 'teacher', updated_at = now()
        WHERE user_id = v_prev_hod.user_id AND role = 'hod';

        DELETE FROM public.user_roles
        WHERE user_id = v_prev_hod.user_id AND role = 'hod'::app_role;

        INSERT INTO public.user_roles (user_id, role)
        VALUES (v_prev_hod.user_id, 'teacher'::app_role)
        ON CONFLICT (user_id, role) DO NOTHING;

        INSERT INTO public.notifications (user_id, title, message, type, is_read, sent_at)
        VALUES (
          v_prev_hod.user_id,
          'Department Leadership Updated',
          format('Your Head of Department charge for %s (%s) has been reassigned.', v_tech_rec.name, v_tech_code),
          'general',
          false,
          now()
        );
      END IF;

      INSERT INTO public.department_hod_history (
        technology_code, teacher_id, user_id, action, reason, acted_by
      ) VALUES (
        v_tech_code, v_prev_hod.teacher_id, v_prev_hod.user_id, 'superseded',
        COALESCE(v_reason, format('Replaced by %s', v_target_rec.full_name)), v_uid
      );

      v_demoted_count := v_demoted_count + 1;
    END LOOP;

    -- If target teacher previously served as HOD of another department, record transfer cleanly
    IF v_prev_tech_code IS NOT NULL AND v_prev_tech_code <> v_tech_code THEN
      INSERT INTO public.department_hod_history (
        technology_code, teacher_id, user_id, action, previous_technology_code, reason, acted_by
      ) VALUES (
        v_prev_tech_code, v_target_rec.id, v_target_rec.user_id, 'reassigned', v_tech_code,
        COALESCE(v_reason, format('Reassigned to %s (%s)', v_tech_rec.name, v_tech_code)), v_uid
      );
    END IF;

    -- Promote target teacher as active HOD for v_tech_code
    UPDATE public.teachers
    SET
      system_role = 'hod',
      department_code = v_tech_code,
      department = v_tech_rec.name,
      technology_id = v_tech_rec.id,
      updated_at = now()
    WHERE id = v_target_rec.id;

    UPDATE public.profiles
    SET role = 'hod', updated_at = now()
    WHERE user_id = v_target_rec.user_id;

    DELETE FROM public.user_roles
    WHERE user_id = v_target_rec.user_id AND role IN ('teacher'::app_role, 'hod'::app_role);

    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_target_rec.user_id, 'hod'::app_role)
    ON CONFLICT (user_id, role) DO NOTHING;

    INSERT INTO public.department_hod_history (
      technology_code, teacher_id, user_id, action, previous_technology_code, reason, acted_by
    ) VALUES (
      v_tech_code,
      v_target_rec.id,
      v_target_rec.user_id,
      CASE WHEN v_action = 'reassign' OR v_prev_tech_code IS NOT NULL THEN 'reassigned' ELSE 'appointed' END,
      v_prev_tech_code,
      v_reason,
      v_uid
    );

    INSERT INTO public.notifications (user_id, title, message, type, is_read, sent_at)
    VALUES (
      v_target_rec.user_id,
      'Head of Department Appointment',
      format('You have been appointed as Head of Department (HOD) for %s (%s).', v_tech_rec.name, v_tech_code),
      'general',
      false,
      now()
    );

    PERFORM public.log_activity(
      'hod-' || v_action,
      'teacher',
      v_target_rec.id::text,
      jsonb_build_object(
        'teacher_name', v_target_rec.full_name,
        'email', v_target_rec.email,
        'technology_code', v_tech_code,
        'previous_technology_code', v_prev_tech_code,
        'demoted_count', v_demoted_count,
        'reason', v_reason
      )
    );

    RETURN jsonb_build_object(
      'action', v_action,
      'technology_code', v_tech_code,
      'teacher_id', v_target_rec.id,
      'teacher_name', v_target_rec.full_name,
      'demoted_previous_count', v_demoted_count
    );
  END IF;

  -- Action = revoke
  FOR v_prev_hod IN
    SELECT t.id AS teacher_id, t.profile_id, p.user_id, p.full_name, p.email
    FROM public.teachers t
    JOIN public.profiles p ON p.id = t.profile_id
    WHERE COALESCE(t.is_deleted, false) = false
      AND (
        (_teacher_id IS NOT NULL AND t.id = _teacher_id)
        OR (
          _teacher_id IS NULL
          AND public.normalize_technology_code(COALESCE(t.department_code, t.department)) = v_tech_code
          AND (
            lower(COALESCE(t.system_role, '')) = 'hod'
            OR EXISTS (
              SELECT 1 FROM public.user_roles ur
              WHERE ur.user_id = p.user_id AND ur.role = 'hod'::app_role
            )
          )
        )
      )
    FOR UPDATE OF t
  LOOP
    UPDATE public.teachers
    SET system_role = 'teacher', updated_at = now()
    WHERE id = v_prev_hod.teacher_id;

    IF v_prev_hod.user_id IS NOT NULL THEN
      UPDATE public.profiles
      SET role = 'teacher', updated_at = now()
      WHERE user_id = v_prev_hod.user_id AND role = 'hod';

      DELETE FROM public.user_roles
      WHERE user_id = v_prev_hod.user_id AND role = 'hod'::app_role;

      INSERT INTO public.user_roles (user_id, role)
      VALUES (v_prev_hod.user_id, 'teacher'::app_role)
      ON CONFLICT (user_id, role) DO NOTHING;

      INSERT INTO public.notifications (user_id, title, message, type, is_read, sent_at)
      VALUES (
        v_prev_hod.user_id,
        'HOD Privileges Revoked',
        format('Your Head of Department access for %s (%s) has been revoked by administration.', v_tech_rec.name, v_tech_code),
        'general',
        false,
        now()
      );
    END IF;

    INSERT INTO public.department_hod_history (
      technology_code, teacher_id, user_id, action, reason, acted_by
    ) VALUES (
      v_tech_code, v_prev_hod.teacher_id, v_prev_hod.user_id, 'revoked', v_reason, v_uid
    );

    PERFORM public.log_activity(
      'hod-revoke',
      'teacher',
      v_prev_hod.teacher_id::text,
      jsonb_build_object(
        'teacher_name', v_prev_hod.full_name,
        'email', v_prev_hod.email,
        'technology_code', v_tech_code,
        'reason', v_reason
      )
    );

    v_demoted_count := v_demoted_count + 1;
  END LOOP;

  IF v_demoted_count = 0 THEN
    RAISE EXCEPTION 'No active HOD found for department % to revoke', v_tech_code;
  END IF;

  RETURN jsonb_build_object(
    'action', 'revoke',
    'technology_code', v_tech_code,
    'revoked_count', v_demoted_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_manage_department_hod(text, text, uuid, text) TO authenticated;

-- 4. Department-Scoped Allocation & Workload Management RLS for HODs
DROP POLICY IF EXISTS "HODs can manage department assignments" ON public.teacher_subject_assignments;
CREATE POLICY "HODs can manage department assignments"
  ON public.teacher_subject_assignments
  FOR ALL
  USING (public.is_hod_for_tech(technology_code))
  WITH CHECK (public.is_hod_for_tech(technology_code));

-- 5. Routine Monitoring & Approval Workflow Extensions
ALTER TABLE public.routines
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS submitted_by uuid NULL,
  ADD COLUMN IF NOT EXISTS hod_reviewed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS hod_reviewed_by uuid NULL,
  ADD COLUMN IF NOT EXISTS revision_notes text NULL;

ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS routines_status_check;
ALTER TABLE public.routines
  ADD CONSTRAINT routines_status_check
  CHECK (status IN ('draft', 'pending_approval', 'revision_requested', 'published', 'cancelled'));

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
  PERFORM pg_advisory_xact_lock(hashtext('public.routines.schedule_lock'));

  NEW.technology_code := public.normalize_technology_code(NEW.technology_code);
  NEW.room_number := NULLIF(btrim(NEW.room_number), '');

  IF NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'End time (%) must be strictly after start time (%)', NEW.end_time, NEW.start_time;
  END IF;

  -- Synchronize workflow lifecycle timestamps cleanly
  IF NEW.status = 'published' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published' THEN
      NEW.published_at := COALESCE(NEW.published_at, now());
      NEW.published_by := COALESCE(NEW.published_by, auth.uid());
      IF auth.uid() IS NOT NULL AND NEW.hod_reviewed_by IS NULL THEN
        NEW.hod_reviewed_at := COALESCE(NEW.hod_reviewed_at, now());
        NEW.hod_reviewed_by := auth.uid();
      END IF;
    END IF;
    NEW.cancelled_at := NULL;
    NEW.cancellation_reason := NULL;
    NEW.revision_notes := NULL;
  ELSIF NEW.status = 'pending_approval' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'pending_approval' THEN
      NEW.submitted_at := COALESCE(NEW.submitted_at, now());
      NEW.submitted_by := COALESCE(NEW.submitted_by, auth.uid());
    END IF;
    NEW.published_at := NULL;
    NEW.published_by := NULL;
    NEW.cancelled_at := NULL;
    NEW.cancellation_reason := NULL;
  ELSIF NEW.status = 'revision_requested' THEN
    IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'revision_requested' THEN
      NEW.hod_reviewed_at := COALESCE(NEW.hod_reviewed_at, now());
      NEW.hod_reviewed_by := COALESCE(NEW.hod_reviewed_by, auth.uid());
    END IF;
    NEW.published_at := NULL;
    NEW.published_by := NULL;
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

    IF TG_OP = 'INSERT' OR NEW.teacher_assignment_id IS DISTINCT FROM OLD.teacher_assignment_id THEN
      IF NOT COALESCE(v_tsa.is_active, false) THEN
        RAISE EXCEPTION 'Teacher allocation % is inactive and cannot be scheduled', NEW.teacher_assignment_id;
      END IF;
    END IF;

    NEW.teacher_id := v_tsa.teacher_id;
    NEW.subject_id := v_tsa.subject_id;
    NEW.technology_code := v_tsa.technology_code;
    NEW.semester := v_tsa.semester;
    NEW.session_id := COALESCE(NEW.session_id, v_tsa.session_id);
    NEW.batch_uuid := COALESCE(NEW.batch_uuid, v_tsa.batch_id);
    NEW.section_id := COALESCE(NEW.section_id, v_tsa.section_id);
    NEW.subject_offering_id := COALESCE(NEW.subject_offering_id, v_tsa.subject_offering_id);
    IF NULLIF(btrim(NEW.batch_id), '') IS NULL AND v_tsa.batch IS NOT NULL THEN
      NEW.batch_id := v_tsa.batch;
    END IF;

    v_sub_type := v_tsa.subject_type;
    IF v_sub_type = 'theory' AND NEW.class_type <> 'theory' THEN
      RAISE EXCEPTION 'Subject is theory-only; class_type must be theory';
    ELSIF v_sub_type = 'practical' AND NEW.class_type <> 'practical' THEN
      RAISE EXCEPTION 'Subject is practical-only; class_type must be practical';
    END IF;

    SELECT is_working_day, day_name
    INTO v_is_working, v_day_name
    FROM public.academic_working_days
    WHERE day_of_week = NEW.day_of_week;

    IF COALESCE(v_is_working, false) = false THEN
      RAISE EXCEPTION '% is configured as a non-working day and cannot have scheduled classes', COALESCE(v_day_name, 'Selected day');
    END IF;

    IF NEW.status <> 'cancelled' THEN
      SELECT r.id, r.start_time, r.end_time, r.technology_code, r.semester, r.batch_id, r.room_number
      INTO v_conflict
      FROM public.routines r
      WHERE COALESCE(r.is_active, true) = true
        AND r.status <> 'cancelled'
        AND r.id IS DISTINCT FROM NEW.id
        AND r.day_of_week = NEW.day_of_week
        AND r.teacher_id = NEW.teacher_id
        AND (NEW.session_id IS NULL OR r.session_id IS NULL OR r.session_id = NEW.session_id)
        AND r.start_time < NEW.end_time
        AND r.end_time > NEW.start_time
      LIMIT 1;

      IF FOUND THEN
        RAISE EXCEPTION 'Teacher conflict: Instructor is already scheduled from % to % (Room %) on this day',
          v_conflict.start_time, v_conflict.end_time, COALESCE(v_conflict.room_number, 'TBD');
      END IF;

      IF NEW.room_number IS NOT NULL THEN
        SELECT r.id, r.start_time, r.end_time, r.technology_code, r.semester, r.batch_id
        INTO v_conflict
        FROM public.routines r
        WHERE COALESCE(r.is_active, true) = true
          AND r.status <> 'cancelled'
          AND r.id IS DISTINCT FROM NEW.id
          AND r.day_of_week = NEW.day_of_week
          AND r.room_number IS NOT NULL
          AND lower(btrim(r.room_number)) = lower(btrim(NEW.room_number))
          AND (NEW.session_id IS NULL OR r.session_id IS NULL OR r.session_id = NEW.session_id)
          AND r.start_time < NEW.end_time
          AND r.end_time > NEW.start_time
        LIMIT 1;

        IF FOUND THEN
          RAISE EXCEPTION 'Room conflict: Room % is already occupied from % to % (Tech % Sem % Batch %)',
            NEW.room_number, v_conflict.start_time, v_conflict.end_time,
            v_conflict.technology_code, v_conflict.semester, v_conflict.batch_id;
        END IF;
      END IF;

      SELECT r.id, r.start_time, r.end_time, r.room_number
      INTO v_conflict
      FROM public.routines r
      WHERE COALESCE(r.is_active, true) = true
        AND r.status <> 'cancelled'
        AND r.id IS DISTINCT FROM NEW.id
        AND r.day_of_week = NEW.day_of_week
        AND r.technology_code = NEW.technology_code
        AND r.semester = NEW.semester
        AND (NEW.session_id IS NULL OR r.session_id IS NULL OR r.session_id = NEW.session_id)
        AND (
          (NEW.batch_uuid IS NOT NULL AND r.batch_uuid IS NOT NULL AND r.batch_uuid = NEW.batch_uuid)
          OR (NULLIF(btrim(NEW.batch_id), '') IS NOT NULL AND NULLIF(btrim(r.batch_id), '') IS NOT NULL AND btrim(r.batch_id) = btrim(NEW.batch_id))
        )
        AND (
          NEW.section_id IS NULL
          OR r.section_id IS NULL
          OR r.section_id = NEW.section_id
        )
        AND r.start_time < NEW.end_time
        AND r.end_time > NEW.start_time
      LIMIT 1;

      IF FOUND THEN
        RAISE EXCEPTION 'Student group conflict: Batch % already has a class from % to % (Room %)',
          NEW.batch_id, v_conflict.start_time, v_conflict.end_time, COALESCE(v_conflict.room_number, 'TBD');
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS "HODs can manage department routines" ON public.routines;
CREATE POLICY "HODs can manage department routines"
  ON public.routines
  FOR ALL
  USING (public.is_hod_for_tech(technology_code))
  WITH CHECK (public.is_hod_for_tech(technology_code));

-- Routine Approval Workflow RPC (Admin / Department HOD review + Faculty draft submission)
CREATE OR REPLACE FUNCTION public.hod_review_department_routines(
  _routine_ids uuid[],
  _decision text,
  _notes text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_decision text := lower(btrim(COALESCE(_decision, '')));
  v_notes text := NULLIF(btrim(COALESCE(_notes, '')), '');
  v_my_teacher_id uuid;
  v_rec record;
  v_updated integer := 0;
  v_teacher_user_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF _routine_ids IS NULL OR array_length(_routine_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  IF v_decision NOT IN ('submit_for_approval', 'approve_publish', 'request_revision', 'cancel') THEN
    RAISE EXCEPTION 'Invalid routine workflow decision "%"', _decision;
  END IF;

  IF v_decision = 'request_revision' AND v_notes IS NULL THEN
    RAISE EXCEPTION 'Revision notes are required when requesting routine revisions';
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin'::app_role);
  v_my_teacher_id := public.get_my_teacher_id();

  -- Verify permission per target routine row
  FOR v_rec IN
    SELECT r.id, r.technology_code, r.teacher_id, r.status, p.user_id AS teacher_user_id
    FROM public.routines r
    LEFT JOIN public.teachers t ON t.id = r.teacher_id
    LEFT JOIN public.profiles p ON p.id = t.profile_id
    WHERE r.id = ANY(_routine_ids)
    FOR UPDATE OF r
  LOOP
    IF v_decision = 'submit_for_approval' THEN
      IF NOT v_is_admin
         AND NOT public.is_hod_for_tech(v_rec.technology_code)
         AND (v_my_teacher_id IS NULL OR v_rec.teacher_id <> v_my_teacher_id) THEN
        RAISE EXCEPTION 'You are not authorized to submit routine % for approval', v_rec.id;
      END IF;
    ELSE
      IF NOT v_is_admin AND NOT public.is_hod_for_tech(v_rec.technology_code) THEN
        RAISE EXCEPTION 'Only an Admin or the department HOD can % routine %', v_decision, v_rec.id;
      END IF;
    END IF;

    IF v_rec.teacher_user_id IS NOT NULL THEN
      v_teacher_user_ids := array_append(v_teacher_user_ids, v_rec.teacher_user_id);
    END IF;
  END LOOP;

  IF v_decision = 'submit_for_approval' THEN
    UPDATE public.routines
    SET status = 'pending_approval', submitted_at = now(), submitted_by = v_uid, updated_at = now()
    WHERE id = ANY(_routine_ids) AND status IN ('draft', 'revision_requested');
  ELSIF v_decision = 'approve_publish' THEN
    UPDATE public.routines
    SET status = 'published', published_at = now(), published_by = v_uid,
        hod_reviewed_at = now(), hod_reviewed_by = v_uid, revision_notes = NULL, updated_at = now()
    WHERE id = ANY(_routine_ids) AND status IN ('draft', 'pending_approval', 'revision_requested');
  ELSIF v_decision = 'request_revision' THEN
    UPDATE public.routines
    SET status = 'revision_requested', hod_reviewed_at = now(), hod_reviewed_by = v_uid,
        revision_notes = v_notes, updated_at = now()
    WHERE id = ANY(_routine_ids) AND status IN ('draft', 'pending_approval', 'published');
  ELSIF v_decision = 'cancel' THEN
    UPDATE public.routines
    SET status = 'cancelled', cancelled_at = now(),
        cancellation_reason = COALESCE(v_notes, cancellation_reason, 'Cancelled by HOD/Admin'),
        updated_at = now()
    WHERE id = ANY(_routine_ids) AND status <> 'cancelled';
  END IF;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated > 0 AND v_decision IN ('approve_publish', 'request_revision') AND array_length(v_teacher_user_ids, 1) > 0 THEN
    INSERT INTO public.notifications (user_id, title, message, type, is_read, sent_at)
    SELECT DISTINCT uid,
      CASE WHEN v_decision = 'approve_publish' THEN 'Class Routine Approved & Published' ELSE 'Routine Revision Requested' END,
      CASE WHEN v_decision = 'approve_publish'
        THEN format('%s scheduled class slot(s) were approved and published.', v_updated)
        ELSE format('Routine revision requested by HOD: %s', v_notes)
      END,
      'class_reminder',
      false,
      now()
    FROM unnest(v_teacher_user_ids) AS uid
    WHERE uid <> v_uid;
  END IF;

  PERFORM public.log_activity(
    'routine-' || v_decision,
    'routine',
    _routine_ids[1]::text,
    jsonb_build_object('count', v_updated, 'decision', v_decision, 'notes', v_notes)
  );

  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION public.hod_review_department_routines(uuid[], text, text) TO authenticated;

-- 6. Upgrade send_system_notification with Department HOD & Allocated Teacher Scoping
DROP FUNCTION IF EXISTS public.send_system_notification(text, text, text, text, text, uuid);

CREATE OR REPLACE FUNCTION public.send_system_notification(
  _title text,
  _message text,
  _type text DEFAULT 'general'::text,
  _target_type text DEFAULT 'role'::text,
  _role text DEFAULT NULL::text,
  _user_id uuid DEFAULT NULL::uuid,
  _technology_code text DEFAULT NULL::text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_is_hod boolean;
  v_is_teacher boolean;
  v_hod_tech text;
  v_teacher_id uuid;
  v_req_tech text := NULLIF(public.normalize_technology_code(_technology_code), '');
  v_count integer := 0;
  v_target_ids uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin'::app_role);
  v_is_hod := public.has_role(v_uid, 'hod'::app_role);
  v_is_teacher := public.has_role(v_uid, 'teacher'::app_role);

  IF NOT v_is_admin AND NOT v_is_hod AND NOT v_is_teacher THEN
    RAISE EXCEPTION 'Insufficient permissions to send notifications';
  END IF;

  IF _target_type = 'user' THEN
    IF NOT v_is_admin THEN
      RAISE EXCEPTION 'Only administrators can dispatch direct single-user system notifications';
    END IF;
    IF _user_id IS NULL THEN
      RAISE EXCEPTION 'Target user_id is required';
    END IF;
    v_target_ids := ARRAY[_user_id];

  ELSIF v_is_admin THEN
    IF _target_type = 'all' THEN
      SELECT array_agg(DISTINCT p.user_id) INTO v_target_ids
      FROM public.profiles p
      WHERE p.user_id IS NOT NULL;
    ELSIF v_req_tech IS NOT NULL THEN
      SELECT array_agg(DISTINCT uid) INTO v_target_ids
      FROM (
        SELECT p.user_id AS uid
        FROM public.students s
        JOIN public.profiles p ON p.id = s.profile_id
        WHERE p.user_id IS NOT NULL
          AND COALESCE(s.is_deleted, false) = false
          AND public.normalize_technology_code(s.technology) = v_req_tech
          AND COALESCE(_role, 'student') IN ('student', 'all')
        UNION
        SELECT p.user_id AS uid
        FROM public.teachers t
        JOIN public.profiles p ON p.id = t.profile_id
        WHERE p.user_id IS NOT NULL
          AND COALESCE(t.is_deleted, false) = false
          AND public.normalize_technology_code(COALESCE(t.department_code, t.department)) = v_req_tech
          AND COALESCE(_role, 'teacher') IN ('teacher', 'hod', 'all')
      ) sub;
    ELSE
      SELECT array_agg(DISTINCT p.user_id) INTO v_target_ids
      FROM public.profiles p
      LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
      WHERE p.user_id IS NOT NULL
        AND (p.role = _role OR ur.role::text = _role);
    END IF;

  ELSIF v_is_hod THEN
    v_hod_tech := public.get_my_hod_technology_code();
    IF v_hod_tech IS NULL THEN
      RAISE EXCEPTION 'HOD profile has no assigned department';
    END IF;
    IF v_req_tech IS NOT NULL AND v_req_tech <> v_hod_tech THEN
      RAISE EXCEPTION 'HODs can only send department notices within department %', v_hod_tech;
    END IF;

    IF COALESCE(_role, 'student') NOT IN ('student', 'teacher', 'all') THEN
      RAISE EXCEPTION 'HODs can notify students, faculty, or all members of their department';
    END IF;

    SELECT array_agg(DISTINCT uid) INTO v_target_ids
    FROM (
      SELECT p.user_id AS uid
      FROM public.students s
      JOIN public.profiles p ON p.id = s.profile_id
      WHERE p.user_id IS NOT NULL
        AND COALESCE(s.is_deleted, false) = false
        AND public.normalize_technology_code(s.technology) = v_hod_tech
        AND COALESCE(_role, 'student') IN ('student', 'all')
      UNION
      SELECT p.user_id AS uid
      FROM public.teachers t
      JOIN public.profiles p ON p.id = t.profile_id
      WHERE p.user_id IS NOT NULL
        AND p.user_id <> v_uid
        AND COALESCE(t.is_deleted, false) = false
        AND COALESCE(_role, 'student') IN ('teacher', 'all')
        AND (
          public.normalize_technology_code(COALESCE(t.department_code, t.department)) = v_hod_tech
          OR EXISTS (
            SELECT 1 FROM public.teacher_subject_assignments tsa
            WHERE tsa.teacher_id = t.id
              AND tsa.is_active = true
              AND tsa.technology_code = v_hod_tech
          )
        )
    ) sub;

  ELSE
    -- Regular faculty: strictly notify students enrolled in their allocated cohorts
    IF _target_type <> 'role' OR COALESCE(_role, 'student') <> 'student' THEN
      RAISE EXCEPTION 'Teachers can only send class notices to enrolled students';
    END IF;

    v_teacher_id := public.get_my_teacher_id();
    IF v_teacher_id IS NULL THEN
      RETURN 0;
    END IF;

    SELECT array_agg(DISTINCT p.user_id) INTO v_target_ids
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE p.user_id IS NOT NULL
      AND COALESCE(s.is_deleted, false) = false
      AND EXISTS (
        SELECT 1
        FROM public.teacher_subject_assignments tsa
        WHERE tsa.teacher_id = v_teacher_id
          AND tsa.is_active = true
          AND tsa.technology_code = public.normalize_technology_code(s.technology)
          AND tsa.semester = s.semester
          AND (tsa.batch IS NULL OR s.batch IS NULL OR btrim(tsa.batch) = btrim(s.batch))
      );
  END IF;

  IF v_target_ids IS NULL OR array_length(v_target_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notifications (user_id, title, message, type, is_read, sent_at)
  SELECT uid, _title, _message, _type, false, now()
  FROM unnest(v_target_ids) AS uid;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  PERFORM public.log_activity(
    'create',
    'notification',
    COALESCE(v_hod_tech, v_req_tech, _role, _user_id::text, 'all'),
    jsonb_build_object(
      'title', _title,
      'type', _type,
      'target_type', _target_type,
      'role', _role,
      'technology_code', COALESCE(v_hod_tech, v_req_tech),
      'recipient_count', v_count
    )
  );

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.send_system_notification(text, text, text, text, text, uuid, text) TO authenticated;
