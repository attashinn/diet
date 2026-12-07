-- ============================================================================
-- Migration 10: Course Materials Management System
-- Subject/chapter/topic organized resources (lecture notes, PDFs, decks,
-- lab manuals, reference links), draft/published/archived lifecycle,
-- automatic student distribution & notifications, private storage ACL & RLS
-- ============================================================================

-- 1. Extend notifications_type_check to permit 'material_published'
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN (
    'class_reminder',
    'fee_reminder',
    'result_published',
    'attendance_alert',
    'assignment_alert',
    'material_published',
    'general',
    'announcement',
    'security_alert'
  ));

-- 2. Course Materials table
CREATE TABLE IF NOT EXISTS public.course_materials (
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
  description text NULL,
  material_type text NOT NULL CHECK (material_type IN ('lecture_note', 'pdf', 'presentation', 'lab_manual', 'reference_link')),
  chapter text NOT NULL DEFAULT 'General' CHECK (char_length(btrim(chapter)) >= 1),
  topic text NOT NULL DEFAULT 'Overview' CHECK (char_length(btrim(topic)) >= 1),
  external_url text NULL,
  attachment_key text NULL,
  attachment_name text NULL,
  attachment_mime text NULL,
  attachment_size bigint NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  published_at timestamptz NULL,
  created_by_user_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_materials_resource_check CHECK (attachment_key IS NOT NULL OR external_url IS NOT NULL),
  CONSTRAINT course_materials_url_check CHECK (external_url IS NULL OR external_url ~* '^https?://')
);

CREATE INDEX IF NOT EXISTS idx_course_materials_teacher ON public.course_materials (teacher_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_course_materials_cohort ON public.course_materials (technology_code, semester, status);
CREATE INDEX IF NOT EXISTS idx_course_materials_subject_chap ON public.course_materials (subject_id, chapter, topic);
CREATE INDEX IF NOT EXISTS idx_course_materials_tsa ON public.course_materials (teacher_assignment_id);

-- 3. Enrollment & Visibility Helpers
CREATE OR REPLACE FUNCTION public.is_student_enrolled_for_material(_student_id uuid, _material_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.course_materials m
    JOIN public.students s ON s.id = _student_id AND COALESCE(s.is_deleted, false) = false
    JOIN public.student_term_enrollments ste
      ON ste.student_id = s.id
     AND ste.status = 'active'
     AND ste.technology_code = m.technology_code
     AND ste.semester = m.semester
     AND (m.session_id IS NULL OR ste.session_id = m.session_id)
     AND (
       m.batch_id IS NULL
       OR ste.batch_id = m.batch_id
       OR (m.batch_code IS NOT NULL AND s.batch = m.batch_code)
     )
     AND (m.section_id IS NULL OR ste.section_id = m.section_id)
    WHERE m.id = _material_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.student_subject_enrollments sse
        WHERE sse.student_id = s.id
          AND sse.subject_id = m.subject_id
          AND sse.semester = m.semester
          AND sse.status IN ('dropped', 'withdrawn')
      )
  )
$$;

CREATE OR REPLACE FUNCTION public.can_student_view_material(_material_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.course_materials m
    WHERE m.id = _material_id
      AND m.status = 'published'
      AND public.get_my_student_id() IS NOT NULL
      AND public.is_student_enrolled_for_material(public.get_my_student_id(), m.id)
  )
$$;

-- 4. Validation & Scope Synchronization Trigger
CREATE OR REPLACE FUNCTION public.validate_and_sync_course_material()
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

  IF COALESCE(v_tsa.is_active, false) = false AND (TG_OP = 'INSERT' OR NEW.status <> 'archived') THEN
    RAISE EXCEPTION 'Cannot publish or modify active course materials under an inactive teacher allocation';
  END IF;

  v_is_admin := auth.uid() IS NOT NULL AND public.has_role(auth.uid(), 'admin'::app_role);
  v_actor_teacher_id := public.get_my_teacher_id();

  IF auth.uid() IS NOT NULL AND NOT v_is_admin THEN
    IF v_actor_teacher_id IS NULL OR v_actor_teacher_id <> v_tsa.teacher_id THEN
      RAISE EXCEPTION 'Unauthorized: you can only manage course materials for your own allocated subjects';
    END IF;
  END IF;

  -- Synchronize canonical academic scope from active allocation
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

  NEW.title := btrim(NEW.title);
  NEW.description := NULLIF(btrim(NEW.description), '');
  NEW.chapter := COALESCE(NULLIF(btrim(NEW.chapter), ''), 'General');
  NEW.topic := COALESCE(NULLIF(btrim(NEW.topic), ''), 'Overview');
  NEW.external_url := NULLIF(btrim(NEW.external_url), '');
  NEW.attachment_key := NULLIF(btrim(NEW.attachment_key), '');
  NEW.attachment_name := NULLIF(btrim(NEW.attachment_name), '');
  NEW.attachment_mime := NULLIF(btrim(NEW.attachment_mime), '');

  IF NEW.material_type = 'reference_link' AND NEW.external_url IS NULL THEN
    RAISE EXCEPTION 'A valid https:// or http:// reference URL is required for reference link materials';
  END IF;

  IF NEW.material_type <> 'reference_link' AND NEW.attachment_key IS NULL AND NEW.external_url IS NULL THEN
    RAISE EXCEPTION 'Please upload a resource file or provide a reference link';
  END IF;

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

DROP TRIGGER IF EXISTS trg_validate_and_sync_course_material ON public.course_materials;
CREATE TRIGGER trg_validate_and_sync_course_material
  BEFORE INSERT OR UPDATE ON public.course_materials
  FOR EACH ROW EXECUTE FUNCTION public.validate_and_sync_course_material();

-- 5. Distribute Notifications to Enrolled Students on Publication
CREATE OR REPLACE FUNCTION public.notify_course_material_published()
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
      format('New Study Material: %s', NEW.title),
      format(
        '%s (%s) • %s / %s',
        COALESCE(v_subj.name, 'Subject'),
        COALESCE(v_subj.code, ''),
        NEW.chapter,
        NEW.topic
      ),
      'material_published',
      NEW.id,
      'course_material'
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE p.user_id IS NOT NULL
      AND COALESCE(s.is_deleted, false) = false
      AND public.is_student_enrolled_for_material(s.id, NEW.id);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_course_material_published ON public.course_materials;
CREATE TRIGGER trg_notify_course_material_published
  AFTER INSERT OR UPDATE ON public.course_materials
  FOR EACH ROW EXECUTE FUNCTION public.notify_course_material_published();

-- 6. Neon RLS Policies on course_materials
ALTER TABLE public.course_materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage all course materials" ON public.course_materials;
CREATE POLICY "Admins manage all course materials"
  ON public.course_materials FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "HODs view department course materials" ON public.course_materials;
CREATE POLICY "HODs view department course materials"
  ON public.course_materials FOR SELECT
  USING (public.is_hod_for_tech(technology_code));

DROP POLICY IF EXISTS "Teachers manage own course materials" ON public.course_materials;
CREATE POLICY "Teachers manage own course materials"
  ON public.course_materials FOR ALL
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

DROP POLICY IF EXISTS "Students view published enrolled course materials" ON public.course_materials;
CREATE POLICY "Students view published enrolled course materials"
  ON public.course_materials FOR SELECT
  USING (
    public.has_role(auth.uid(), 'student'::app_role)
    AND public.can_student_view_material(id)
  );

-- 7. Extend Realtime NOTIFY Bridge for Course Materials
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

DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.course_materials;
CREATE TRIGGER trg_notify_diet_realtime
  AFTER INSERT OR UPDATE OR DELETE ON public.course_materials
  FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();

-- 8. Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_materials TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_student_enrolled_for_material(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_student_view_material(uuid) TO authenticated;
