-- ============================================================================
-- Migration 2: Scoped Academic RLS Policies & Grants
-- ============================================================================

-- 1. Helper Functions for Scoped Teacher Authorization
CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_student(
  _student_id uuid,
  _subject_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.students s
      JOIN public.teacher_subject_assignments tsa
        ON tsa.is_active = true
       AND tsa.teacher_id = public.get_my_teacher_id()
       AND tsa.technology_code = s.technology
       AND tsa.semester = s.semester
       AND (tsa.batch IS NULL OR tsa.batch = s.batch)
       AND (tsa.batch_id IS NULL OR tsa.batch_id = s.batch_id)
       AND (tsa.section_id IS NULL OR tsa.section_id = s.section_id)
      WHERE s.id = _student_id
        AND COALESCE(s.is_deleted, false) = false
        AND (_subject_id IS NULL OR tsa.subject_id = _subject_id)
        AND NOT EXISTS (
          SELECT 1
          FROM public.student_subject_enrollments sse
          WHERE sse.student_id = s.id
            AND _subject_id IS NOT NULL
            AND sse.subject_id = _subject_id
            AND sse.semester = s.semester
            AND sse.status IN ('dropped', 'withdrawn')
        )
    )
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_assigned_to_class(
  _technology_code text,
  _semester integer,
  _batch text DEFAULT NULL,
  _section_id uuid DEFAULT NULL,
  _subject_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT
    public.has_role(auth.uid(), 'teacher'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.teacher_subject_assignments tsa
      WHERE tsa.is_active = true
        AND tsa.teacher_id = public.get_my_teacher_id()
        AND tsa.technology_code = public.normalize_technology_code(_technology_code)
        AND tsa.semester = _semester
        AND (tsa.batch IS NULL OR _batch IS NULL OR tsa.batch = _batch)
        AND (tsa.section_id IS NULL OR _section_id IS NULL OR tsa.section_id = _section_id)
        AND (_subject_id IS NULL OR tsa.subject_id = _subject_id)
    )
$$;

-- 2. Enable RLS on all new tables
ALTER TABLE public.academic_mapping_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_offerings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_term_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_subject_enrollments ENABLE ROW LEVEL SECURITY;

-- 3. Lookup / Catalog Tables (authenticated SELECT, admin ALL)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['semesters', 'academic_sessions', 'academic_batches', 'academic_sections', 'subject_offerings']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Authenticated users can view %s" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Authenticated users can view %s" ON public.%I FOR SELECT USING (auth.uid() IS NOT NULL);', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "Admins can manage %s" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Admins can manage %s" ON public.%I FOR ALL USING (has_role(auth.uid(), ''admin''::app_role)) WITH CHECK (has_role(auth.uid(), ''admin''::app_role));', t, t);
  END LOOP;
END $$;

-- 4. Review Log Table
DROP POLICY IF EXISTS "Admins can manage academic_mapping_reviews" ON public.academic_mapping_reviews;
CREATE POLICY "Admins can manage academic_mapping_reviews"
  ON public.academic_mapping_reviews
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Teachers can view academic_mapping_reviews" ON public.academic_mapping_reviews;
CREATE POLICY "Teachers can view academic_mapping_reviews"
  ON public.academic_mapping_reviews
  FOR SELECT
  USING (has_role(auth.uid(), 'teacher'::app_role));

-- 5. Student Term Enrollments RLS
DROP POLICY IF EXISTS "Admins can manage student_term_enrollments" ON public.student_term_enrollments;
CREATE POLICY "Admins can manage student_term_enrollments"
  ON public.student_term_enrollments
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Students can view own term enrollments" ON public.student_term_enrollments;
CREATE POLICY "Students can view own term enrollments"
  ON public.student_term_enrollments
  FOR SELECT
  USING (is_student_owner(student_id));

DROP POLICY IF EXISTS "Teachers can view assigned term enrollments" ON public.student_term_enrollments;
CREATE POLICY "Teachers can view assigned term enrollments"
  ON public.student_term_enrollments
  FOR SELECT
  USING (is_teacher_assigned_to_student(student_id, NULL));

-- 6. Student Subject Enrollments RLS
DROP POLICY IF EXISTS "Admins can manage student_subject_enrollments" ON public.student_subject_enrollments;
CREATE POLICY "Admins can manage student_subject_enrollments"
  ON public.student_subject_enrollments
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

DROP POLICY IF EXISTS "Students can view own subject enrollments" ON public.student_subject_enrollments;
CREATE POLICY "Students can view own subject enrollments"
  ON public.student_subject_enrollments
  FOR SELECT
  USING (is_student_owner(student_id));

DROP POLICY IF EXISTS "Teachers can view assigned subject enrollments" ON public.student_subject_enrollments;
CREATE POLICY "Teachers can view assigned subject enrollments"
  ON public.student_subject_enrollments
  FOR SELECT
  USING (is_teacher_assigned_to_student(student_id, subject_id));

-- 7. Tighten Existing Students & Profiles Policies (batch + section aware)
DROP POLICY IF EXISTS "Teachers can view assigned students" ON public.students;
CREATE POLICY "Teachers can view assigned students"
  ON public.students
  FOR SELECT
  USING (is_teacher_assigned_to_student(id, NULL));

DROP POLICY IF EXISTS "Teachers can update assigned students" ON public.students;
CREATE POLICY "Teachers can update assigned students"
  ON public.students
  FOR UPDATE
  USING (is_teacher_assigned_to_student(id, NULL))
  WITH CHECK (is_teacher_assigned_to_student(id, NULL));

DROP POLICY IF EXISTS "Teachers can view relevant profiles" ON public.profiles;
CREATE POLICY "Teachers can view relevant profiles"
  ON public.profiles
  FOR SELECT
  USING (
    has_role(auth.uid(), 'teacher'::app_role)
    AND (
      auth.uid() = user_id
      OR id IN (
        SELECT s.profile_id
        FROM public.students s
        WHERE s.profile_id IS NOT NULL
          AND is_teacher_assigned_to_student(s.id, NULL)
      )
    )
  );

-- 8. Tighten teacher_subject_assignments (Teachers view own; Admins manage all)
DROP POLICY IF EXISTS "Teachers can view all assignments" ON public.teacher_subject_assignments;
DROP POLICY IF EXISTS "Teachers can view own assignments" ON public.teacher_subject_assignments;
CREATE POLICY "Teachers can view own assignments"
  ON public.teacher_subject_assignments
  FOR SELECT
  USING (
    has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = get_my_teacher_id()
  );

-- 9. Fix Attendance RLS (Add UPDATE, DELETE, Admin access, and scope Teachers to assigned class+subject)
DROP POLICY IF EXISTS "Teachers can manage attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can view all attendance" ON public.attendance;
DROP POLICY IF EXISTS "Admins can manage attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can view assigned attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can insert assigned attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can update assigned attendance" ON public.attendance;
DROP POLICY IF EXISTS "Teachers can delete assigned attendance" ON public.attendance;

CREATE POLICY "Admins can manage attendance"
  ON public.attendance
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers can view assigned attendance"
  ON public.attendance
  FOR SELECT
  USING (is_teacher_assigned_to_student(student_id, subject_id));

CREATE POLICY "Teachers can insert assigned attendance"
  ON public.attendance
  FOR INSERT
  WITH CHECK (
    is_teacher_assigned_to_student(student_id, subject_id)
    AND (recorded_by IS NULL OR recorded_by = get_my_teacher_id())
  );

CREATE POLICY "Teachers can update assigned attendance"
  ON public.attendance
  FOR UPDATE
  USING (
    is_teacher_assigned_to_student(student_id, subject_id)
    AND (recorded_by IS NULL OR recorded_by = get_my_teacher_id())
  )
  WITH CHECK (
    is_teacher_assigned_to_student(student_id, subject_id)
    AND (recorded_by IS NULL OR recorded_by = get_my_teacher_id())
  );

CREATE POLICY "Teachers can delete assigned attendance"
  ON public.attendance
  FOR DELETE
  USING (
    is_teacher_assigned_to_student(student_id, subject_id)
    AND (recorded_by IS NULL OR recorded_by = get_my_teacher_id())
  );

-- 10. Tighten assessment_marks RLS (scope teacher SELECT/INSERT/UPDATE/DELETE to assigned class+subject)
DROP POLICY IF EXISTS "Teachers can view all marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Teachers can view assigned marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Teachers can insert their own marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Teachers can update their marks" ON public.assessment_marks;
DROP POLICY IF EXISTS "Teachers can delete their marks" ON public.assessment_marks;

CREATE POLICY "Teachers can view assigned marks"
  ON public.assessment_marks
  FOR SELECT
  USING (is_teacher_assigned_to_student(student_id, subject_id));

CREATE POLICY "Teachers can insert their own marks"
  ON public.assessment_marks
  FOR INSERT
  WITH CHECK (
    has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = get_my_teacher_id()
    AND is_teacher_assigned_to_student(student_id, subject_id)
  );

CREATE POLICY "Teachers can update their marks"
  ON public.assessment_marks
  FOR UPDATE
  USING (
    has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = get_my_teacher_id()
    AND is_teacher_assigned_to_student(student_id, subject_id)
  )
  WITH CHECK (
    has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = get_my_teacher_id()
    AND is_teacher_assigned_to_student(student_id, subject_id)
  );

CREATE POLICY "Teachers can delete their marks"
  ON public.assessment_marks
  FOR DELETE
  USING (
    has_role(auth.uid(), 'teacher'::app_role)
    AND teacher_id = get_my_teacher_id()
    AND is_teacher_assigned_to_student(student_id, subject_id)
  );

-- 11. Tighten routines RLS (scope students to own tech/semester; scope teachers writes to own assigned class)
DROP POLICY IF EXISTS "Students can view routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers and admins can manage routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can view routines" ON public.routines;
DROP POLICY IF EXISTS "Admins can manage routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can insert assigned routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can update assigned routines" ON public.routines;
DROP POLICY IF EXISTS "Teachers can delete assigned routines" ON public.routines;

CREATE POLICY "Admins can manage routines"
  ON public.routines
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Students can view routines"
  ON public.routines
  FOR SELECT
  USING (
    has_role(auth.uid(), 'student'::app_role)
    AND EXISTS (
      SELECT 1
      FROM public.students s
      JOIN public.profiles p ON p.id = s.profile_id
      WHERE p.user_id = auth.uid()
        AND COALESCE(s.is_deleted, false) = false
        AND s.technology = routines.technology_code
        AND s.semester = routines.semester
        AND (s.batch IS NULL OR routines.batch_id = s.batch)
    )
  );

CREATE POLICY "Teachers can view routines"
  ON public.routines
  FOR SELECT
  USING (has_role(auth.uid(), 'teacher'::app_role));

CREATE POLICY "Teachers can insert assigned routines"
  ON public.routines
  FOR INSERT
  WITH CHECK (
    has_role(auth.uid(), 'teacher'::app_role)
    AND (teacher_id IS NULL OR teacher_id = get_my_teacher_id())
    AND is_teacher_assigned_to_class(technology_code, semester, batch_id, section_id, subject_id)
  );

CREATE POLICY "Teachers can update assigned routines"
  ON public.routines
  FOR UPDATE
  USING (
    has_role(auth.uid(), 'teacher'::app_role)
    AND (teacher_id IS NULL OR teacher_id = get_my_teacher_id())
    AND is_teacher_assigned_to_class(technology_code, semester, batch_id, section_id, subject_id)
  )
  WITH CHECK (
    has_role(auth.uid(), 'teacher'::app_role)
    AND (teacher_id IS NULL OR teacher_id = get_my_teacher_id())
    AND is_teacher_assigned_to_class(technology_code, semester, batch_id, section_id, subject_id)
  );

CREATE POLICY "Teachers can delete assigned routines"
  ON public.routines
  FOR DELETE
  USING (
    has_role(auth.uid(), 'teacher'::app_role)
    AND (teacher_id IS NULL OR teacher_id = get_my_teacher_id())
    AND is_teacher_assigned_to_class(technology_code, semester, batch_id, section_id, subject_id)
  );

-- 12. Grants for Neon Data API / PostgREST roles
GRANT USAGE ON SCHEMA public TO anonymous, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.academic_mapping_reviews,
  public.semesters,
  public.academic_sessions,
  public.academic_batches,
  public.academic_sections,
  public.subject_offerings,
  public.student_term_enrollments,
  public.student_subject_enrollments
TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.normalize_technology_code(text),
  public.is_teacher_assigned_to_student(uuid, uuid),
  public.is_teacher_assigned_to_class(text, integer, text, uuid, uuid)
TO authenticated;
