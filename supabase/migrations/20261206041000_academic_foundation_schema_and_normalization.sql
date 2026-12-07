-- ============================================================================
-- Migration 1: Academic Foundation Schema, Subject Technology Normalization,
-- Backfills (without inventing records), and Compatibility Sync Triggers
-- ============================================================================

-- 1. Mapping & Ambiguity Review Log
CREATE TABLE IF NOT EXISTS public.academic_mapping_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (
    entity_type IN (
      'subject_duplicate',
      'subject_inactive_conflict',
      'teacher_assignment_scope',
      'teacher_legacy_subjects',
      'student_enrollment',
      'student_section',
      'other'
    )
  ),
  entity_id uuid NULL,
  secondary_entity_id uuid NULL,
  issue_code text NOT NULL,
  description text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'resolved', 'ignored')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS academic_mapping_reviews_dedup_idx
  ON public.academic_mapping_reviews (
    entity_type,
    issue_code,
    COALESCE(entity_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(secondary_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

-- 2. Technology Normalization Helper (reuses public.technologies)
CREATE OR REPLACE FUNCTION public.normalize_technology_code(_raw text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_clean text;
  v_code text;
BEGIN
  IF _raw IS NULL OR btrim(_raw) = '' THEN
    RETURN NULL;
  END IF;

  v_clean := btrim(_raw);

  -- Exact match on code, English name, or Bengali name
  SELECT t.code INTO v_code
  FROM public.technologies t
  WHERE t.code = v_clean
     OR lower(t.name) = lower(v_clean)
     OR t.name_bn = v_clean
  LIMIT 1;
  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  -- Common abbreviations / partial name matches
  v_clean := lower(v_clean);
  IF v_clean IN ('cst', 'cse') OR v_clean LIKE '%computer%' OR v_clean LIKE '%কম্পিউটার%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '85' LIMIT 1;
  ELSIF v_clean IN ('ct', 'ce') OR v_clean LIKE '%civil%' OR v_clean LIKE '%সিভিল%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '64' LIMIT 1;
  ELSIF v_clean IN ('et', 'ee', 'eee') OR v_clean LIKE '%electrical%' OR v_clean LIKE '%ইলেকট্রিক্যাল%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '67' LIMIT 1;
  ELSIF v_clean IN ('mt', 'me') OR v_clean LIKE '%mechanical%' OR v_clean LIKE '%মেকানিক্যাল%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '70' LIMIT 1;
  ELSIF v_clean IN ('at', 'ae') OR v_clean LIKE '%automobile%' OR v_clean LIKE '%অটোমোবাইল%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '62' LIMIT 1;
  ELSIF v_clean IN ('ymt') OR v_clean LIKE '%yarn%' OR v_clean LIKE '%ইয়ার্ন%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '11' LIMIT 1;
  ELSIF v_clean IN ('fmt') OR v_clean LIKE '%fabric%' OR v_clean LIKE '%ফ্যাব্রিক%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '12' LIMIT 1;
  ELSIF v_clean IN ('wpt') OR v_clean LIKE '%wet%' OR v_clean LIKE '%ওয়েট%' THEN
    SELECT code INTO v_code FROM public.technologies WHERE code = '13' LIMIT 1;
  END IF;

  RETURN COALESCE(v_code, btrim(_raw));
END;
$$;

-- 3. Explicit Semesters Lookup Table (1..8)
CREATE TABLE IF NOT EXISTS public.semesters (
  number integer PRIMARY KEY CHECK (number >= 1 AND number <= 8),
  code text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  sort_order integer NOT NULL UNIQUE
);

INSERT INTO public.semesters (number, code, name, sort_order) VALUES
  (1, 'SEM-1', '1st Semester', 1),
  (2, 'SEM-2', '2nd Semester', 2),
  (3, 'SEM-3', '3rd Semester', 3),
  (4, 'SEM-4', '4th Semester', 4),
  (5, 'SEM-5', '5th Semester', 5),
  (6, 'SEM-6', '6th Semester', 6),
  (7, 'SEM-7', '7th Semester', 7),
  (8, 'SEM-8', '8th Semester', 8)
ON CONFLICT (number) DO NOTHING;

-- 4. Explicit Academic Sessions Table
CREATE TABLE IF NOT EXISTS public.academic_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  start_year integer NOT NULL CHECK (start_year >= 2000 AND start_year <= 2100),
  end_year integer NULL CHECK (end_year IS NULL OR end_year >= start_year),
  start_date date NULL,
  end_date date NULL,
  is_current boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS academic_sessions_single_current_idx
  ON public.academic_sessions (is_current)
  WHERE is_current = true;

-- Backfill academic_sessions ONLY from observed existing student batch years
INSERT INTO public.academic_sessions (code, name, start_year, end_year, is_current, is_active)
SELECT DISTINCT
  btrim(s.batch) AS code,
  'Academic Session ' || btrim(s.batch) AS name,
  substring(btrim(s.batch) from '^([0-9]{4})')::integer AS start_year,
  NULL::integer AS end_year,
  (btrim(s.batch) = '2026') AS is_current,
  true
FROM public.students s
WHERE s.batch IS NOT NULL
  AND btrim(s.batch) ~ '^[0-9]{4}'
  AND COALESCE(s.is_deleted, false) = false
ON CONFLICT (code) DO NOTHING;

-- 5. Explicit Academic Batches Table
CREATE TABLE IF NOT EXISTS public.academic_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_code text NOT NULL,
  name text NOT NULL,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  current_semester integer NOT NULL REFERENCES public.semesters(number),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_batches_tech_code_unique UNIQUE (technology_code, batch_code),
  CONSTRAINT academic_batches_id_tech_unique UNIQUE (id, technology_code)
);

-- Backfill academic_batches ONLY from observed existing students
INSERT INTO public.academic_batches (batch_code, name, session_id, technology_code, current_semester, is_active)
SELECT DISTINCT
  btrim(s.batch) AS batch_code,
  'Batch ' || btrim(s.batch) || ' - ' || t.name AS name,
  sess.id AS session_id,
  t.code AS technology_code,
  COALESCE(MAX(s.semester), 1) AS current_semester,
  true
FROM public.students s
JOIN public.technologies t
  ON t.code = public.normalize_technology_code(s.technology)
JOIN public.academic_sessions sess
  ON sess.code = btrim(s.batch)
WHERE s.batch IS NOT NULL
  AND btrim(s.batch) <> ''
  AND COALESCE(s.is_deleted, false) = false
GROUP BY btrim(s.batch), t.name, sess.id, t.code
ON CONFLICT (technology_code, batch_code) DO NOTHING;

-- 6. Explicit Academic Sections Table (student subgroups within a batch + semester)
CREATE TABLE IF NOT EXISTS public.academic_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  semester integer NOT NULL REFERENCES public.semesters(number),
  section_code text NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_sections_batch_tech_fkey
    FOREIGN KEY (batch_id, technology_code) REFERENCES public.academic_batches(id, technology_code) ON DELETE CASCADE,
  CONSTRAINT academic_sections_batch_sem_code_unique UNIQUE (batch_id, semester, section_code),
  CONSTRAINT academic_sections_id_tech_sem_unique UNIQUE (id, technology_code, semester)
);

-- 7. Normalize Subjects & Add Technology/Semester FKs (preserving all 469 rows)
ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS technology_id uuid NULL REFERENCES public.technologies(id) ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS canonical_subject_id uuid NULL REFERENCES public.subjects(id) ON DELETE SET NULL;

-- Replace unconditional (code, technology) unique constraint with active-only partial unique index
-- so duplicate historical rows can be normalized and preserved with is_active = false.
ALTER TABLE public.subjects DROP CONSTRAINT IF EXISTS subjects_code_technology_key;
DROP INDEX IF EXISTS public.subjects_code_technology_active_idx;
CREATE UNIQUE INDEX subjects_code_technology_active_idx
  ON public.subjects (code, technology)
  WHERE is_active = true;

-- Log Electrical duplicate/credit-conflict pairs before deactivating duplicates
INSERT INTO public.academic_mapping_reviews (
  entity_type,
  entity_id,
  secondary_entity_id,
  issue_code,
  description,
  details
)
SELECT
  'subject_duplicate',
  legacy.id,
  canon.id,
  CASE
    WHEN legacy.code = canon.code THEN 'ELECTRICAL_EXACT_CODE_COLLISION'
    ELSE 'ELECTRICAL_SUFFIXED_DUPLICATE'
  END,
  format(
    'Electrical subject %s (%s) normalized from "%s" to technology code "67" as inactive duplicate of %s (%s); verify credit split (%s+%s vs %s+%s).',
    legacy.code,
    legacy.name,
    legacy.technology,
    canon.code,
    canon.id,
    COALESCE(legacy.credit_theory, 0),
    COALESCE(legacy.credit_practical, 0),
    COALESCE(canon.credit_theory, 0),
    COALESCE(canon.credit_practical, 0)
  ),
  jsonb_build_object(
    'legacy_code', legacy.code,
    'legacy_name', legacy.name,
    'legacy_technology', legacy.technology,
    'legacy_semester', legacy.semester,
    'legacy_credits', jsonb_build_object('theory', legacy.credit_theory, 'practical', legacy.credit_practical, 'total', legacy.credit_total),
    'canonical_code', canon.code,
    'canonical_name', canon.name,
    'canonical_is_active', canon.is_active,
    'canonical_credits', jsonb_build_object('theory', canon.credit_theory, 'practical', canon.credit_practical, 'total', canon.credit_total)
  )
FROM public.subjects legacy
LEFT JOIN public.subjects canon
  ON canon.technology = '67'
 AND canon.code = regexp_replace(legacy.code, '-67$', '')
WHERE legacy.technology = 'ইলেকট্রিক্যাল টেকনোলজি'
ON CONFLICT DO NOTHING;

-- Also flag if the canonical '67' subject itself was already inactive (e.g. 21011)
INSERT INTO public.academic_mapping_reviews (
  entity_type,
  entity_id,
  issue_code,
  description,
  details
)
SELECT
  'subject_inactive_conflict',
  s.id,
  'PREEXISTING_INACTIVE_SUBJECT',
  format('Subject %s (%s, tech %s, sem %s) was pre-existing inactive while duplicate 21011-67 was active.', s.code, s.name, s.technology, s.semester),
  jsonb_build_object('code', s.code, 'name', s.name, 'technology', s.technology, 'semester', s.semester)
FROM public.subjects s
WHERE s.technology = '67'
  AND s.is_active = false
  AND s.canonical_subject_id IS NULL
ON CONFLICT DO NOTHING;

-- Link and deactivate the 50 duplicate Electrical ('ইলেকট্রিক্যাল টেকনোলজি') subjects while normalizing technology='67'
UPDATE public.subjects legacy
SET
  canonical_subject_id = (
    SELECT c.id
    FROM public.subjects c
    WHERE c.technology = '67'
      AND c.code = regexp_replace(legacy.code, '-67$', '')
    LIMIT 1
  ),
  is_active = false,
  technology = '67',
  technology_id = t.id
FROM public.technologies t
WHERE t.code = '67'
  AND legacy.technology = 'ইলেকট্রিক্যাল টেকনোলজি';

-- Normalize Computer Science ('85') and Automobile ('62') and any other non-code subjects
UPDATE public.subjects s
SET
  technology = public.normalize_technology_code(s.technology),
  technology_id = t.id
FROM public.technologies t
WHERE t.code = public.normalize_technology_code(s.technology)
  AND (
    s.technology IS DISTINCT FROM t.code
    OR s.technology_id IS DISTINCT FROM t.id
  );

-- Enforce strict NOT NULL and FKs on subjects
ALTER TABLE public.subjects
  ALTER COLUMN technology SET NOT NULL,
  ALTER COLUMN technology_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'subjects_technology_fkey' AND conrelid = 'public.subjects'::regclass
  ) THEN
    ALTER TABLE public.subjects
      ADD CONSTRAINT subjects_technology_fkey
      FOREIGN KEY (technology) REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'subjects_semester_fkey' AND conrelid = 'public.subjects'::regclass
  ) THEN
    ALTER TABLE public.subjects
      ADD CONSTRAINT subjects_semester_fkey
      FOREIGN KEY (semester) REFERENCES public.semesters(number) ON DELETE RESTRICT;
  END IF;
END $$;

-- 8. Explicit Subject Offerings Table
CREATE TABLE IF NOT EXISTS public.subject_offerings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  semester integer NOT NULL REFERENCES public.semesters(number) ON DELETE RESTRICT,
  batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE RESTRICT,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subject_offerings_id_subject_tech_sem_unique UNIQUE (id, subject_id, technology_code, semester)
);

CREATE UNIQUE INDEX IF NOT EXISTS subject_offerings_scope_unique_idx
  ON public.subject_offerings (
    subject_id,
    session_id,
    technology_code,
    semester,
    COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

-- 9. Upgrade Teachers Table (link department to technologies without breaking legacy department string)
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS department_code text NULL REFERENCES public.technologies(code) ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS technology_id uuid NULL REFERENCES public.technologies(id) ON UPDATE CASCADE;

UPDATE public.teachers tr
SET
  department_code = t.code,
  technology_id = t.id
FROM public.technologies t
WHERE t.code = public.normalize_technology_code(tr.department)
  AND (
    tr.department_code IS DISTINCT FROM t.code
    OR tr.technology_id IS DISTINCT FROM t.id
  );

-- Report ambiguous legacy teachers.subjects text array and unassigned teachers for review
INSERT INTO public.academic_mapping_reviews (
  entity_type,
  entity_id,
  issue_code,
  description,
  details
)
SELECT
  'teacher_legacy_subjects',
  tr.id,
  'UNRESOLVED_LEGACY_SUBJECT_NAMES',
  format('Teacher %s (%s) has legacy free-text subjects %s; did not invent subject assignments.', COALESCE(tr.employee_id, tr.id::text), COALESCE(tr.department, 'unknown'), COALESCE(tr.subjects::text, '{}')),
  jsonb_build_object('employee_id', tr.employee_id, 'department', tr.department, 'department_code', tr.department_code, 'legacy_subjects', tr.subjects)
FROM public.teachers tr
WHERE COALESCE(tr.is_deleted, false) = false
  AND tr.subjects IS NOT NULL
  AND array_length(tr.subjects, 1) > 0
ON CONFLICT DO NOTHING;

-- 10. Upgrade Students Table (link technology, session, batch, nullable section)
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS technology_id uuid NULL REFERENCES public.technologies(id) ON UPDATE CASCADE,
  ADD COLUMN IF NOT EXISTS session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE RESTRICT;

UPDATE public.students s
SET
  technology = public.normalize_technology_code(s.technology),
  technology_id = t.id
FROM public.technologies t
WHERE t.code = public.normalize_technology_code(s.technology)
  AND (s.technology IS DISTINCT FROM t.code OR s.technology_id IS DISTINCT FROM t.id);

UPDATE public.students s
SET
  session_id = b.session_id,
  batch_id = b.id
FROM public.academic_batches b
WHERE b.technology_code = s.technology
  AND b.batch_code = btrim(s.batch)
  AND (s.session_id IS DISTINCT FROM b.session_id OR s.batch_id IS DISTINCT FROM b.id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'students_technology_fkey' AND conrelid = 'public.students'::regclass
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_technology_fkey
      FOREIGN KEY (technology) REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'students_semester_fkey' AND conrelid = 'public.students'::regclass
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_semester_fkey
      FOREIGN KEY (semester) REFERENCES public.semesters(number) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'students_batch_tech_fkey' AND conrelid = 'public.students'::regclass
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_batch_tech_fkey
      FOREIGN KEY (batch_id, technology) REFERENCES public.academic_batches(id, technology_code) ON DELETE RESTRICT;
  END IF;
END $$;

-- Flag unsectioned students for admin review (do not invent section 'A'/'B')
INSERT INTO public.academic_mapping_reviews (
  entity_type,
  entity_id,
  issue_code,
  description,
  details
)
SELECT
  'student_section',
  s.id,
  'MISSING_EXPLICIT_SECTION',
  format('Student roll %s (tech %s, sem %s, batch %s) has no explicit section; section_id left NULL.', s.roll_number, s.technology, s.semester, COALESCE(s.batch, 'NULL')),
  jsonb_build_object('roll_number', s.roll_number, 'technology', s.technology, 'semester', s.semester, 'batch', s.batch)
FROM public.students s
WHERE COALESCE(s.is_deleted, false) = false
  AND s.section_id IS NULL
ON CONFLICT DO NOTHING;

-- 11. Upgrade teacher_subject_assignments & Backfill Subject Offerings ONLY from Observed Activity
ALTER TABLE public.teacher_subject_assignments
  ADD COLUMN IF NOT EXISTS session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS batch_id uuid NULL REFERENCES public.academic_batches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS subject_offering_id uuid NULL REFERENCES public.subject_offerings(id) ON DELETE RESTRICT;

UPDATE public.teacher_subject_assignments
SET technology_code = public.normalize_technology_code(technology_code)
WHERE technology_code IS DISTINCT FROM public.normalize_technology_code(technology_code);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tsa_technology_code_fkey' AND conrelid = 'public.teacher_subject_assignments'::regclass
  ) THEN
    ALTER TABLE public.teacher_subject_assignments
      ADD CONSTRAINT tsa_technology_code_fkey
      FOREIGN KEY (technology_code) REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tsa_semester_fkey' AND conrelid = 'public.teacher_subject_assignments'::regclass
  ) THEN
    ALTER TABLE public.teacher_subject_assignments
      ADD CONSTRAINT tsa_semester_fkey
      FOREIGN KEY (semester) REFERENCES public.semesters(number) ON DELETE RESTRICT;
  END IF;
END $$;

-- NULL-safe unique index preventing duplicate active assignments even when batch/section are NULL
CREATE UNIQUE INDEX IF NOT EXISTS tsa_active_assignment_unique_idx
  ON public.teacher_subject_assignments (
    teacher_id,
    subject_id,
    COALESCE(session_id, '00000000-0000-0000-0000-000000000000'::uuid),
    technology_code,
    semester,
    COALESCE(batch, ''),
    COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid)
  )
  WHERE is_active = true;

-- Backfill subject_offerings strictly for subjects actually referenced in existing assignments or marks/attendance
INSERT INTO public.subject_offerings (subject_id, session_id, technology_code, semester, batch_id, section_id, is_active)
SELECT DISTINCT
  tsa.subject_id,
  sess.id,
  tsa.technology_code,
  tsa.semester,
  b.id,
  NULL::uuid,
  tsa.is_active
FROM public.teacher_subject_assignments tsa
CROSS JOIN LATERAL (
  SELECT id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1
) sess
LEFT JOIN public.academic_batches b
  ON b.technology_code = tsa.technology_code
 AND tsa.batch IS NOT NULL
 AND b.batch_code = btrim(tsa.batch)
ON CONFLICT DO NOTHING;

INSERT INTO public.subject_offerings (subject_id, session_id, technology_code, semester, batch_id, section_id, is_active)
SELECT DISTINCT
  am.subject_id,
  COALESCE(st.session_id, sess.id),
  COALESCE(st.technology, sub.technology),
  am.semester,
  st.batch_id,
  st.section_id,
  true
FROM public.assessment_marks am
JOIN public.students st ON st.id = am.student_id
JOIN public.subjects sub ON sub.id = am.subject_id
CROSS JOIN LATERAL (
  SELECT id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1
) sess
WHERE NOT EXISTS (
  SELECT 1 FROM public.subject_offerings so
  WHERE so.subject_id = am.subject_id
    AND so.session_id = COALESCE(st.session_id, sess.id)
    AND so.technology_code = COALESCE(st.technology, sub.technology)
    AND so.semester = am.semester
    AND (so.batch_id IS NULL OR so.batch_id = st.batch_id)
)
ON CONFLICT DO NOTHING;

-- Link existing teacher_subject_assignments rows to session_id, batch_id, and subject_offering_id
UPDATE public.teacher_subject_assignments tsa
SET
  session_id = COALESCE(tsa.session_id, sess.id),
  subject_offering_id = COALESCE(tsa.subject_offering_id, so.id)
FROM (
  SELECT id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1
) sess
JOIN public.subject_offerings so
  ON so.session_id = sess.id
WHERE tsa.batch IS NULL
  AND so.batch_id IS NULL
  AND so.subject_id = tsa.subject_id
  AND so.technology_code = tsa.technology_code
  AND so.semester = tsa.semester
  AND tsa.subject_offering_id IS DISTINCT FROM so.id;

UPDATE public.teacher_subject_assignments tsa
SET
  session_id = COALESCE(tsa.session_id, b.session_id),
  batch_id = COALESCE(tsa.batch_id, b.id),
  subject_offering_id = COALESCE(tsa.subject_offering_id, so.id)
FROM public.academic_batches b
JOIN public.subject_offerings so
  ON so.batch_id = b.id
WHERE tsa.batch IS NOT NULL
  AND b.technology_code = tsa.technology_code
  AND b.batch_code = btrim(tsa.batch)
  AND so.subject_id = tsa.subject_id
  AND so.semester = tsa.semester
  AND tsa.subject_offering_id IS DISTINCT FROM so.id;

-- Flag batch-unscoped assignment for review
INSERT INTO public.academic_mapping_reviews (
  entity_type,
  entity_id,
  secondary_entity_id,
  issue_code,
  description,
  details
)
SELECT
  'teacher_assignment_scope',
  tsa.id,
  tsa.subject_id,
  'UNSCOPED_BATCH_ASSIGNMENT',
  format('Teacher assignment %s (tech %s, sem %s) has batch IS NULL; applies across all batches of tech %s sem %s until scoped.', tsa.id, tsa.technology_code, tsa.semester, tsa.technology_code, tsa.semester),
  jsonb_build_object('teacher_id', tsa.teacher_id, 'subject_id', tsa.subject_id, 'technology_code', tsa.technology_code, 'semester', tsa.semester, 'batch', tsa.batch)
FROM public.teacher_subject_assignments tsa
WHERE tsa.is_active = true
  AND tsa.batch IS NULL
  AND tsa.batch_id IS NULL
ON CONFLICT DO NOTHING;

-- 12. Explicit Student Term Enrollments & Student Subject Enrollments
CREATE TABLE IF NOT EXISTS public.student_term_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  technology_code text NOT NULL REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT,
  semester integer NOT NULL REFERENCES public.semesters(number) ON DELETE RESTRICT,
  batch_id uuid NOT NULL,
  section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'promoted', 'completed', 'dropped')),
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_term_enrollments_batch_tech_fkey
    FOREIGN KEY (batch_id, technology_code) REFERENCES public.academic_batches(id, technology_code) ON DELETE RESTRICT,
  CONSTRAINT student_term_enrollments_unique UNIQUE (student_id, session_id, semester)
);

-- Backfill term enrollments strictly from the existing students rows
INSERT INTO public.student_term_enrollments (student_id, session_id, technology_code, semester, batch_id, section_id, status)
SELECT
  s.id,
  s.session_id,
  s.technology,
  s.semester,
  s.batch_id,
  s.section_id,
  'active'
FROM public.students s
WHERE COALESCE(s.is_deleted, false) = false
  AND s.session_id IS NOT NULL
  AND s.batch_id IS NOT NULL
  AND s.technology IS NOT NULL
  AND s.semester IS NOT NULL
ON CONFLICT (student_id, session_id, semester) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.student_subject_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  term_enrollment_id uuid NULL REFERENCES public.student_term_enrollments(id) ON DELETE CASCADE,
  subject_offering_id uuid NOT NULL REFERENCES public.subject_offerings(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  semester integer NOT NULL REFERENCES public.semesters(number) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'enrolled' CHECK (status IN ('enrolled', 'completed', 'dropped', 'withdrawn')),
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_subject_enrollments_offering_unique UNIQUE (student_id, subject_offering_id),
  CONSTRAINT student_subject_enrollments_subject_term_unique UNIQUE (student_id, subject_id, session_id, semester)
);

-- Backfill student_subject_enrollments strictly from verified existing marks/attendance (no invented subject enrollments!)
INSERT INTO public.student_subject_enrollments (
  student_id,
  term_enrollment_id,
  subject_offering_id,
  subject_id,
  session_id,
  semester,
  status
)
SELECT DISTINCT
  am.student_id,
  ste.id,
  so.id,
  am.subject_id,
  so.session_id,
  am.semester,
  'enrolled'
FROM public.assessment_marks am
JOIN public.students st ON st.id = am.student_id
LEFT JOIN public.student_term_enrollments ste
  ON ste.student_id = st.id
 AND ste.session_id = st.session_id
 AND ste.semester = am.semester
JOIN public.subject_offerings so
  ON so.subject_id = am.subject_id
 AND so.technology_code = st.technology
 AND so.semester = am.semester
 AND (so.batch_id IS NULL OR so.batch_id = st.batch_id)
ON CONFLICT (student_id, subject_id, session_id, semester) DO NOTHING;

-- Report students who have term enrollment but zero/partial subject enrollments for review
INSERT INTO public.academic_mapping_reviews (
  entity_type,
  entity_id,
  issue_code,
  description,
  details
)
SELECT
  'student_enrollment',
  s.id,
  'UNENROLLED_CURRICULUM_SUBJECTS',
  format('Student roll %s (tech %s, sem %s) has %s explicit subject enrollment(s) from verified marks/attendance; remaining semester subjects were NOT fabricated.', s.roll_number, s.technology, s.semester, COALESCE(cnt.enrolled_cnt, 0)),
  jsonb_build_object(
    'roll_number', s.roll_number,
    'technology', s.technology,
    'semester', s.semester,
    'explicit_subject_enrollments', COALESCE(cnt.enrolled_cnt, 0),
    'catalog_subjects_in_term', COALESCE(cat.catalog_cnt, 0)
  )
FROM public.students s
LEFT JOIN (
  SELECT student_id, count(*)::int AS enrolled_cnt
  FROM public.student_subject_enrollments
  GROUP BY student_id
) cnt ON cnt.student_id = s.id
LEFT JOIN (
  SELECT technology, semester, count(*)::int AS catalog_cnt
  FROM public.subjects
  WHERE is_active = true
  GROUP BY technology, semester
) cat ON cat.technology = s.technology AND cat.semester = s.semester
WHERE COALESCE(s.is_deleted, false) = false
ON CONFLICT DO NOTHING;

-- 13. Upgrade routines, attendance, and assessment_marks with academic term/offering links
ALTER TABLE public.routines
  ADD COLUMN IF NOT EXISTS session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS batch_uuid uuid NULL REFERENCES public.academic_batches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS section_id uuid NULL REFERENCES public.academic_sections(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS subject_offering_id uuid NULL REFERENCES public.subject_offerings(id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'routines_technology_code_fkey' AND conrelid = 'public.routines'::regclass
  ) THEN
    ALTER TABLE public.routines
      ADD CONSTRAINT routines_technology_code_fkey
      FOREIGN KEY (technology_code) REFERENCES public.technologies(code) ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'routines_semester_fkey' AND conrelid = 'public.routines'::regclass
  ) THEN
    ALTER TABLE public.routines
      ADD CONSTRAINT routines_semester_fkey
      FOREIGN KEY (semester) REFERENCES public.semesters(number) ON DELETE RESTRICT;
  END IF;
END $$;

ALTER TABLE public.attendance
  ADD COLUMN IF NOT EXISTS session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS subject_offering_id uuid NULL REFERENCES public.subject_offerings(id) ON DELETE RESTRICT;

-- Fix status check mismatch ('leave' used in UI vs 'excused' in legacy schema)
ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_status_check;
ALTER TABLE public.attendance
  ADD CONSTRAINT attendance_status_check
  CHECK (status = ANY (ARRAY['present'::text, 'absent'::text, 'late'::text, 'excused'::text, 'leave'::text]));

ALTER TABLE public.assessment_marks
  ADD COLUMN IF NOT EXISTS session_id uuid NULL REFERENCES public.academic_sessions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS subject_offering_id uuid NULL REFERENCES public.subject_offerings(id) ON DELETE RESTRICT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'assessment_marks_semester_fkey' AND conrelid = 'public.assessment_marks'::regclass
  ) THEN
    ALTER TABLE public.assessment_marks
      ADD CONSTRAINT assessment_marks_semester_fkey
      FOREIGN KEY (semester) REFERENCES public.semesters(number) ON DELETE RESTRICT;
  END IF;
END $$;

-- Backfill existing assessment_marks rows
UPDATE public.assessment_marks am
SET
  session_id = COALESCE(am.session_id, so.session_id),
  subject_offering_id = COALESCE(am.subject_offering_id, so.id)
FROM public.students st
JOIN public.subject_offerings so
  ON so.technology_code = st.technology
 AND (so.batch_id IS NULL OR so.batch_id = st.batch_id)
WHERE am.student_id = st.id
  AND so.subject_id = am.subject_id
  AND so.semester = am.semester
  AND (am.session_id IS NULL OR am.subject_offering_id IS NULL);

-- 14. Backwards-Compatible Sync Triggers (preserve existing frontend inserts/updates)
CREATE OR REPLACE FUNCTION public.sync_subject_technology_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_code text;
  v_tech_id uuid;
BEGIN
  v_code := public.normalize_technology_code(NEW.technology);
  SELECT id INTO v_tech_id FROM public.technologies WHERE code = v_code LIMIT 1;
  IF v_tech_id IS NOT NULL THEN
    NEW.technology := v_code;
    NEW.technology_id := v_tech_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_subject_technology ON public.subjects;
CREATE TRIGGER trg_sync_subject_technology
  BEFORE INSERT OR UPDATE OF technology, technology_id ON public.subjects
  FOR EACH ROW EXECUTE FUNCTION public.sync_subject_technology_fields();

CREATE OR REPLACE FUNCTION public.sync_teacher_technology_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_code text;
  v_tech_id uuid;
BEGIN
  v_code := COALESCE(
    NULLIF(btrim(NEW.department_code), ''),
    public.normalize_technology_code(NEW.department)
  );
  IF v_code IS NOT NULL THEN
    SELECT id INTO v_tech_id FROM public.technologies WHERE code = v_code LIMIT 1;
    IF v_tech_id IS NOT NULL THEN
      NEW.department_code := v_code;
      NEW.technology_id := v_tech_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_teacher_technology ON public.teachers;
CREATE TRIGGER trg_sync_teacher_technology
  BEFORE INSERT OR UPDATE OF department, department_code ON public.teachers
  FOR EACH ROW EXECUTE FUNCTION public.sync_teacher_technology_fields();

CREATE OR REPLACE FUNCTION public.sync_student_academic_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_code text;
  v_tech_id uuid;
  v_tech_name text;
  v_batch text;
  v_year integer;
  v_sess_id uuid;
  v_batch_id uuid;
BEGIN
  IF NEW.technology IS NOT NULL THEN
    v_code := public.normalize_technology_code(NEW.technology);
    SELECT id, name INTO v_tech_id, v_tech_name FROM public.technologies WHERE code = v_code LIMIT 1;
    IF v_tech_id IS NOT NULL THEN
      NEW.technology := v_code;
      NEW.technology_id := v_tech_id;
    END IF;
  END IF;

  v_batch := NULLIF(btrim(NEW.batch), '');
  IF v_batch IS NOT NULL THEN
    IF NEW.session_id IS NULL THEN
      SELECT id INTO v_sess_id FROM public.academic_sessions WHERE code = v_batch LIMIT 1;
      IF v_sess_id IS NULL AND v_batch ~ '^[0-9]{4}' THEN
        v_year := substring(v_batch from '^([0-9]{4})')::integer;
        INSERT INTO public.academic_sessions (code, name, start_year, is_current, is_active)
        VALUES (v_batch, 'Academic Session ' || v_batch, v_year, false, true)
        ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code
        RETURNING id INTO v_sess_id;
      ELSIF v_sess_id IS NULL THEN
        SELECT id INTO v_sess_id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1;
      END IF;
      NEW.session_id := v_sess_id;
    END IF;

    IF NEW.batch_id IS NULL AND NEW.technology IS NOT NULL AND NEW.session_id IS NOT NULL THEN
      SELECT id INTO v_batch_id
      FROM public.academic_batches
      WHERE technology_code = NEW.technology AND batch_code = v_batch
      LIMIT 1;

      IF v_batch_id IS NULL THEN
        INSERT INTO public.academic_batches (batch_code, name, session_id, technology_code, current_semester, is_active)
        VALUES (v_batch, 'Batch ' || v_batch || ' - ' || COALESCE(v_tech_name, NEW.technology), NEW.session_id, NEW.technology, COALESCE(NEW.semester, 1), true)
        ON CONFLICT (technology_code, batch_code) DO UPDATE SET batch_code = EXCLUDED.batch_code
        RETURNING id INTO v_batch_id;
      END IF;
      NEW.batch_id := v_batch_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_student_academic_refs ON public.students;
CREATE TRIGGER trg_sync_student_academic_refs
  BEFORE INSERT OR UPDATE OF technology, semester, batch, session_id, batch_id ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.sync_student_academic_refs();

CREATE OR REPLACE FUNCTION public.sync_student_term_enrollment_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF COALESCE(NEW.is_deleted, false) = false
     AND NEW.session_id IS NOT NULL
     AND NEW.batch_id IS NOT NULL
     AND NEW.technology IS NOT NULL
     AND NEW.semester IS NOT NULL THEN
    INSERT INTO public.student_term_enrollments (student_id, session_id, technology_code, semester, batch_id, section_id, status)
    VALUES (NEW.id, NEW.session_id, NEW.technology, NEW.semester, NEW.batch_id, NEW.section_id, 'active')
    ON CONFLICT (student_id, session_id, semester) DO UPDATE
      SET technology_code = EXCLUDED.technology_code,
          batch_id = EXCLUDED.batch_id,
          section_id = EXCLUDED.section_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_student_term_enrollment_after ON public.students;
CREATE TRIGGER trg_sync_student_term_enrollment_after
  AFTER INSERT OR UPDATE OF technology, semester, batch_id, section_id, session_id, is_deleted ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.sync_student_term_enrollment_after();

CREATE OR REPLACE FUNCTION public.sync_tsa_academic_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sub_tech text;
  v_sub_sem integer;
  v_sess_id uuid;
  v_batch_id uuid;
  v_off_id uuid;
BEGIN
  NEW.technology_code := public.normalize_technology_code(NEW.technology_code);

  SELECT technology, semester INTO v_sub_tech, v_sub_sem
  FROM public.subjects WHERE id = NEW.subject_id;

  IF v_sub_tech IS NULL THEN
    RAISE EXCEPTION 'Subject % does not exist', NEW.subject_id;
  END IF;

  IF v_sub_tech <> NEW.technology_code OR v_sub_sem <> NEW.semester THEN
    RAISE EXCEPTION 'Subject % belongs to technology %, semester %; cannot assign to technology %, semester %',
      NEW.subject_id, v_sub_tech, v_sub_sem, NEW.technology_code, NEW.semester;
  END IF;

  IF NEW.session_id IS NULL THEN
    SELECT id INTO v_sess_id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1;
    NEW.session_id := v_sess_id;
  END IF;

  IF NEW.batch_id IS NULL AND NEW.batch IS NOT NULL AND btrim(NEW.batch) <> '' THEN
    SELECT id INTO v_batch_id
    FROM public.academic_batches
    WHERE technology_code = NEW.technology_code AND batch_code = btrim(NEW.batch)
    LIMIT 1;
    NEW.batch_id := v_batch_id;
  END IF;

  IF NEW.subject_offering_id IS NULL AND NEW.session_id IS NOT NULL THEN
    SELECT id INTO v_off_id
    FROM public.subject_offerings
    WHERE subject_id = NEW.subject_id
      AND session_id = NEW.session_id
      AND technology_code = NEW.technology_code
      AND semester = NEW.semester
      AND COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE(NEW.batch_id, '00000000-0000-0000-0000-000000000000'::uuid)
      AND COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE(NEW.section_id, '00000000-0000-0000-0000-000000000000'::uuid)
    LIMIT 1;

    IF v_off_id IS NULL THEN
      INSERT INTO public.subject_offerings (subject_id, session_id, technology_code, semester, batch_id, section_id, is_active)
      VALUES (NEW.subject_id, NEW.session_id, NEW.technology_code, NEW.semester, NEW.batch_id, NEW.section_id, true)
      RETURNING id INTO v_off_id;
    END IF;

    NEW.subject_offering_id := v_off_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_tsa_academic_refs ON public.teacher_subject_assignments;
CREATE TRIGGER trg_sync_tsa_academic_refs
  BEFORE INSERT OR UPDATE OF teacher_id, subject_id, technology_code, semester, batch, session_id, batch_id, section_id ON public.teacher_subject_assignments
  FOR EACH ROW EXECUTE FUNCTION public.sync_tsa_academic_refs();

CREATE OR REPLACE FUNCTION public.sync_routine_academic_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_sess_id uuid;
  v_batch_id uuid;
  v_off_id uuid;
BEGIN
  NEW.technology_code := public.normalize_technology_code(NEW.technology_code);

  IF NEW.batch_uuid IS NULL AND NEW.batch_id IS NOT NULL AND btrim(NEW.batch_id) <> '' THEN
    SELECT id, session_id INTO v_batch_id, v_sess_id
    FROM public.academic_batches
    WHERE technology_code = NEW.technology_code
      AND batch_code = btrim(NEW.batch_id)
    LIMIT 1;
    NEW.batch_uuid := v_batch_id;
  END IF;

  IF NEW.session_id IS NULL THEN
    NEW.session_id := v_sess_id;
    IF NEW.session_id IS NULL THEN
      SELECT id INTO NEW.session_id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1;
    END IF;
  END IF;

  IF NEW.subject_offering_id IS NULL AND NEW.subject_id IS NOT NULL AND NEW.session_id IS NOT NULL THEN
    SELECT id INTO v_off_id
    FROM public.subject_offerings
    WHERE subject_id = NEW.subject_id
      AND session_id = NEW.session_id
      AND technology_code = NEW.technology_code
      AND semester = NEW.semester
      AND (batch_id IS NULL OR batch_id = NEW.batch_uuid)
      AND (section_id IS NULL OR section_id = NEW.section_id)
    ORDER BY (batch_id IS NOT NULL) DESC, (section_id IS NOT NULL) DESC
    LIMIT 1;
    NEW.subject_offering_id := v_off_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_routine_academic_refs ON public.routines;
CREATE TRIGGER trg_sync_routine_academic_refs
  BEFORE INSERT OR UPDATE OF technology_code, semester, batch_id, subject_id, session_id, batch_uuid, section_id ON public.routines
  FOR EACH ROW EXECUTE FUNCTION public.sync_routine_academic_refs();

CREATE OR REPLACE FUNCTION public.sync_student_activity_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tech text;
  v_sem integer;
  v_sess_id uuid;
  v_batch_id uuid;
  v_sec_id uuid;
  v_off_id uuid;
BEGIN
  SELECT s.technology, s.semester, s.session_id, s.batch_id, s.section_id
  INTO v_tech, v_sem, v_sess_id, v_batch_id, v_sec_id
  FROM public.students s
  WHERE s.id = NEW.student_id;

  IF NEW.session_id IS NULL THEN
    NEW.session_id := v_sess_id;
    IF NEW.session_id IS NULL THEN
      SELECT id INTO NEW.session_id FROM public.academic_sessions WHERE is_current = true ORDER BY start_year DESC LIMIT 1;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'assessment_marks' THEN
    v_sem := COALESCE(NEW.semester, v_sem);
  END IF;

  IF NEW.subject_offering_id IS NULL AND NEW.session_id IS NOT NULL AND v_tech IS NOT NULL AND v_sem IS NOT NULL THEN
    SELECT id INTO v_off_id
    FROM public.subject_offerings
    WHERE subject_id = NEW.subject_id
      AND session_id = NEW.session_id
      AND technology_code = v_tech
      AND semester = v_sem
      AND (batch_id IS NULL OR batch_id = v_batch_id)
      AND (section_id IS NULL OR section_id = v_sec_id)
    ORDER BY (batch_id IS NOT NULL) DESC, (section_id IS NOT NULL) DESC
    LIMIT 1;
    NEW.subject_offering_id := v_off_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_attendance_refs ON public.attendance;
CREATE TRIGGER trg_sync_attendance_refs
  BEFORE INSERT OR UPDATE OF student_id, subject_id, session_id ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.sync_student_activity_refs();

DROP TRIGGER IF EXISTS trg_sync_assessment_marks_refs ON public.assessment_marks;
CREATE TRIGGER trg_sync_assessment_marks_refs
  BEFORE INSERT OR UPDATE OF student_id, subject_id, semester, session_id ON public.assessment_marks
  FOR EACH ROW EXECUTE FUNCTION public.sync_student_activity_refs();

-- Updated_at triggers for new tables
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['academic_sessions', 'academic_batches', 'academic_sections', 'subject_offerings', 'student_term_enrollments', 'student_subject_enrollments']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS update_%s_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER update_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();', t, t);
  END LOOP;
END $$;

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_students_tech_sem_batch ON public.students (technology, semester, batch) WHERE COALESCE(is_deleted, false) = false;
CREATE INDEX IF NOT EXISTS idx_tsa_teacher_active ON public.teacher_subject_assignments (teacher_id, technology_code, semester) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_subject_offerings_term ON public.subject_offerings (session_id, technology_code, semester);
CREATE INDEX IF NOT EXISTS idx_ste_student ON public.student_term_enrollments (student_id, session_id, semester);
CREATE INDEX IF NOT EXISTS idx_sse_student ON public.student_subject_enrollments (student_id, subject_id);
