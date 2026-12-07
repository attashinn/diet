-- ============================================================================
-- Migration 3: Teacher Allocation Guardrails, Explicit Scope Flags,
-- Strict Offering/Group Validation, and Admin-Only Review RLS
-- ============================================================================

-- 1. Add explicit opt-in flags on teacher_subject_assignments to prevent unintentionally unscoped allocations
ALTER TABLE public.teacher_subject_assignments
  ADD COLUMN IF NOT EXISTS scope_all_batches boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS scope_all_sections boolean NOT NULL DEFAULT false;

-- Preserve pre-existing unscoped rows explicitly so historical data remains valid while flagged for review
UPDATE public.teacher_subject_assignments
SET
  scope_all_batches = (batch_id IS NULL AND NULLIF(btrim(batch), '') IS NULL),
  scope_all_sections = (section_id IS NULL)
WHERE (batch_id IS NULL AND scope_all_batches = false)
   OR (section_id IS NULL AND scope_all_sections = false);

ALTER TABLE public.teacher_subject_assignments
  DROP CONSTRAINT IF EXISTS tsa_require_batch_or_explicit_flag;
ALTER TABLE public.teacher_subject_assignments
  ADD CONSTRAINT tsa_require_batch_or_explicit_flag
  CHECK (is_active = false OR batch_id IS NOT NULL OR scope_all_batches = true);

-- Legacy 5-column unique constraint omits session_id, section_id, and is_active;
-- tsa_active_assignment_unique_idx enforces full NULL-safe active uniqueness.
ALTER TABLE public.teacher_subject_assignments
  DROP CONSTRAINT IF EXISTS teacher_subject_assignments_teacher_id_subject_id_technolog_key;

-- Ensure admins policy has explicit WITH CHECK
DROP POLICY IF EXISTS "Admins can manage teacher assignments" ON public.teacher_subject_assignments;
CREATE POLICY "Admins can manage teacher assignments"
  ON public.teacher_subject_assignments
  FOR ALL
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Restrict academic_mapping_reviews strictly to administrators
DROP POLICY IF EXISTS "Teachers can view academic_mapping_reviews" ON public.academic_mapping_reviews;

-- Clean up any duplicate PREEXISTING_INACTIVE_SUBJECT entries created if Migration 1 was re-run on already-normalized Electrical duplicates
DELETE FROM public.academic_mapping_reviews
WHERE issue_code = 'PREEXISTING_INACTIVE_SUBJECT'
  AND entity_id IN (
    SELECT id FROM public.subjects WHERE canonical_subject_id IS NOT NULL
  );

-- 2. Harden sync_tsa_academic_refs trigger against inactive subjects, deleted teachers,
-- cross-term mismatches, and missing required batch/section selections
CREATE OR REPLACE FUNCTION public.sync_tsa_academic_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_teacher_deleted boolean;
  v_sub_tech text;
  v_sub_sem integer;
  v_sub_active boolean;
  v_sess_active boolean;
  v_batch_rec record;
  v_sec_rec record;
  v_has_sections boolean;
  v_off_rec record;
  v_off_id uuid;
BEGIN
  NEW.technology_code := public.normalize_technology_code(NEW.technology_code);

  -- Validate teacher is active
  SELECT COALESCE(is_deleted, false) INTO v_teacher_deleted
  FROM public.teachers
  WHERE id = NEW.teacher_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher % does not exist', NEW.teacher_id;
  END IF;
  IF v_teacher_deleted THEN
    RAISE EXCEPTION 'Deleted teacher % cannot be allocated', NEW.teacher_id;
  END IF;

  -- Validate subject exists, is active, and matches technology + semester
  SELECT technology, semester, COALESCE(is_active, false)
  INTO v_sub_tech, v_sub_sem, v_sub_active
  FROM public.subjects
  WHERE id = NEW.subject_id;

  IF v_sub_tech IS NULL THEN
    RAISE EXCEPTION 'Subject % does not exist', NEW.subject_id;
  END IF;
  IF COALESCE(NEW.is_active, true) AND NOT v_sub_active THEN
    RAISE EXCEPTION 'Inactive or archived subject % cannot be allocated', NEW.subject_id;
  END IF;
  IF v_sub_tech <> NEW.technology_code OR v_sub_sem <> NEW.semester THEN
    RAISE EXCEPTION 'Subject % belongs to technology %, semester %; cannot allocate to technology %, semester %',
      NEW.subject_id, v_sub_tech, v_sub_sem, NEW.technology_code, NEW.semester;
  END IF;

  -- Resolve & validate academic session
  IF NEW.session_id IS NULL THEN
    SELECT id INTO NEW.session_id
    FROM public.academic_sessions
    WHERE is_current = true AND is_active = true
    ORDER BY start_year DESC
    LIMIT 1;
  END IF;

  IF NEW.session_id IS NULL THEN
    RAISE EXCEPTION 'An active academic session is required for teacher allocation';
  END IF;

  SELECT is_active INTO v_sess_active
  FROM public.academic_sessions
  WHERE id = NEW.session_id;
  IF NOT FOUND OR NOT v_sess_active THEN
    RAISE EXCEPTION 'Academic session % is missing or inactive', NEW.session_id;
  END IF;

  -- Resolve & validate batch (student group)
  IF NEW.batch_id IS NOT NULL THEN
    SELECT id, batch_code, technology_code, session_id, is_active
    INTO v_batch_rec
    FROM public.academic_batches
    WHERE id = NEW.batch_id;

    IF NOT FOUND OR NOT v_batch_rec.is_active THEN
      RAISE EXCEPTION 'Academic batch % is missing or inactive', NEW.batch_id;
    END IF;
    IF v_batch_rec.technology_code <> NEW.technology_code OR v_batch_rec.session_id <> NEW.session_id THEN
      RAISE EXCEPTION 'Batch % does not belong to technology % and session %',
        NEW.batch_id, NEW.technology_code, NEW.session_id;
    END IF;
    NEW.batch := v_batch_rec.batch_code;
    NEW.scope_all_batches := false;
  ELSIF NULLIF(btrim(NEW.batch), '') IS NOT NULL THEN
    SELECT id, batch_code
    INTO v_batch_rec
    FROM public.academic_batches
    WHERE technology_code = NEW.technology_code
      AND session_id = NEW.session_id
      AND batch_code = btrim(NEW.batch)
      AND is_active = true
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Batch "%" does not exist for technology % in the selected session',
        btrim(NEW.batch), NEW.technology_code;
    END IF;
    NEW.batch_id := v_batch_rec.id;
    NEW.batch := v_batch_rec.batch_code;
    NEW.scope_all_batches := false;
  ELSIF COALESCE(NEW.scope_all_batches, false) = false AND COALESCE(NEW.is_active, true) = true THEN
    RAISE EXCEPTION 'Batch selection is required to avoid unintentionally unscoped allocations';
  ELSE
    NEW.batch := NULL;
  END IF;

  -- Resolve & validate section
  IF NEW.section_id IS NOT NULL THEN
    IF NEW.batch_id IS NULL THEN
      RAISE EXCEPTION 'Cannot assign section % without a batch', NEW.section_id;
    END IF;

    SELECT id, batch_id, technology_code, semester, is_active
    INTO v_sec_rec
    FROM public.academic_sections
    WHERE id = NEW.section_id;

    IF NOT FOUND OR NOT v_sec_rec.is_active THEN
      RAISE EXCEPTION 'Academic section % is missing or inactive', NEW.section_id;
    END IF;
    IF v_sec_rec.batch_id <> NEW.batch_id
       OR v_sec_rec.technology_code <> NEW.technology_code
       OR v_sec_rec.semester <> NEW.semester THEN
      RAISE EXCEPTION 'Section % does not match batch %, technology %, semester %',
        NEW.section_id, NEW.batch_id, NEW.technology_code, NEW.semester;
    END IF;
    NEW.scope_all_sections := false;
  ELSIF NEW.batch_id IS NOT NULL AND COALESCE(NEW.is_active, true) = true THEN
    SELECT EXISTS (
      SELECT 1 FROM public.academic_sections
      WHERE batch_id = NEW.batch_id AND semester = NEW.semester AND is_active = true
    ) INTO v_has_sections;

    IF v_has_sections AND COALESCE(NEW.scope_all_sections, false) = false THEN
      RAISE EXCEPTION 'Section selection is required because active sections exist for batch % semester %',
        NEW.batch, NEW.semester;
    END IF;
  END IF;

  -- Resolve, validate, or link subject_offering_id matching this exact allocation scope
  IF NEW.subject_offering_id IS NOT NULL THEN
    SELECT id, subject_id, session_id, technology_code, semester, batch_id, section_id
    INTO v_off_rec
    FROM public.subject_offerings
    WHERE id = NEW.subject_offering_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Subject offering % does not exist', NEW.subject_offering_id;
    END IF;
    IF v_off_rec.subject_id <> NEW.subject_id
       OR v_off_rec.session_id <> NEW.session_id
       OR v_off_rec.technology_code <> NEW.technology_code
       OR v_off_rec.semester <> NEW.semester
       OR v_off_rec.batch_id IS DISTINCT FROM NEW.batch_id
       OR v_off_rec.section_id IS DISTINCT FROM NEW.section_id THEN
      -- Re-resolve matching subject offering when scope fields changed during edit
      NEW.subject_offering_id := NULL;
    END IF;
  END IF;

  IF NEW.subject_offering_id IS NULL THEN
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
  BEFORE INSERT OR UPDATE ON public.teacher_subject_assignments
  FOR EACH ROW EXECUTE FUNCTION public.sync_tsa_academic_refs();
