-- ============================================================================
-- Migration 16: Central Admin Portal Governance, Role Conflict Resolution,
-- Account Suspension & Permission Revocation, Privilege Escalation Guards,
-- Institutional Settings, Student Enrollment Sync, Audit Immutability & Legacy Review
-- ============================================================================

-- 1. Account lifecycle columns on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS suspended_by uuid NULL,
  ADD COLUMN IF NOT EXISTS suspension_reason text NULL,
  ADD COLUMN IF NOT EXISTS permissions_revoked_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS revoked_by uuid NULL,
  ADD COLUMN IF NOT EXISTS revocation_reason text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_account_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_account_status_check
      CHECK (account_status IN ('active', 'suspended', 'revoked'));
  END IF;
END $$;

-- 2. Resolve any existing conflicting roles in public.user_roles (e.g. Admin + Accountant overlap)
DO $$
DECLARE
  v_conflict record;
  v_keep_role app_role;
  v_removed_roles text[];
BEGIN
  FOR v_conflict IN
    SELECT
      ur.user_id,
      array_agg(ur.role::text ORDER BY ur.created_at DESC) AS all_roles,
      p.role AS profile_role,
      p.email,
      p.full_name
    FROM public.user_roles ur
    LEFT JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.user_id IS NOT NULL
    GROUP BY ur.user_id, p.role, p.email, p.full_name
    HAVING count(*) > 1
  LOOP
    -- Deterministic canonical role resolution:
    -- Prefer the matching profile.role if it is one of the held roles (not 'admin' unless profile explicitly says admin);
    -- if profile_role is ambiguous, prefer lowest-privilege explicit role instead of accidental admin overlap.
    IF v_conflict.profile_role IN ('accountant', 'hod', 'teacher', 'student', 'admin')
       AND v_conflict.profile_role = ANY(v_conflict.all_roles) THEN
      v_keep_role := v_conflict.profile_role::app_role;
    ELSIF 'accountant' = ANY(v_conflict.all_roles) THEN
      v_keep_role := 'accountant'::app_role;
    ELSIF 'hod' = ANY(v_conflict.all_roles) THEN
      v_keep_role := 'hod'::app_role;
    ELSIF 'teacher' = ANY(v_conflict.all_roles) THEN
      v_keep_role := 'teacher'::app_role;
    ELSIF 'student' = ANY(v_conflict.all_roles) THEN
      v_keep_role := 'student'::app_role;
    ELSE
      v_keep_role := v_conflict.all_roles[1]::app_role;
    END IF;

    SELECT array_agg(ur.role::text)
    INTO v_removed_roles
    FROM public.user_roles ur
    WHERE ur.user_id = v_conflict.user_id
      AND ur.role <> v_keep_role;

    DELETE FROM public.user_roles
    WHERE user_id = v_conflict.user_id
      AND role <> v_keep_role;

    UPDATE public.profiles
    SET role = v_keep_role::text,
        updated_at = now()
    WHERE user_id = v_conflict.user_id
      AND role IS DISTINCT FROM v_keep_role::text;

    INSERT INTO public.activity_logs (
      user_id, user_role, user_name, action, target_type, target_id, details
    ) VALUES (
      NULL,
      'system',
      'System Governance Migration',
      'resolve-role-conflict',
      'role',
      v_conflict.user_id::text,
      jsonb_build_object(
        'email', COALESCE(v_conflict.email, ''),
        'full_name', COALESCE(v_conflict.full_name, ''),
        'kept_role', v_keep_role::text,
        'removed_roles', COALESCE(to_jsonb(v_removed_roles), '[]'::jsonb),
        'previous_roles', to_jsonb(v_conflict.all_roles)
      )
    );
  END LOOP;

  -- Also clean up any single-row profile/user_roles drift so authoritative user_roles matches profiles.role
  UPDATE public.profiles p
  SET role = ur.role::text,
      updated_at = now()
  FROM public.user_roles ur
  WHERE ur.user_id = p.user_id
    AND p.account_status = 'active'
    AND p.role IS DISTINCT FROM ur.role::text;
END $$;

-- Enforce single exclusive active role per user (prevents admin + accountant / multi-role privilege overlaps)
DELETE FROM public.user_roles a
USING public.user_roles b
WHERE a.ctid < b.ctid
  AND a.user_id = b.user_id;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_roles'::regclass
      AND conname = 'user_roles_user_id_unique'
  ) THEN
    ALTER TABLE public.user_roles
      ADD CONSTRAINT user_roles_user_id_unique UNIQUE (user_id);
  END IF;
END $$;

-- 3. Active-account enforcement inside core PostgreSQL authorization helpers
CREATE OR REPLACE FUNCTION public.is_account_active(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (
      SELECT (COALESCE(p.account_status, 'active') = 'active')
      FROM public.profiles p
      WHERE p.user_id = _user_id
      LIMIT 1
    ),
    false
  )
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.user_id = _user_id
      AND ur.role = _role
      AND COALESCE(p.account_status, 'active') = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid)
RETURNS app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT ur.role
  FROM public.user_roles ur
  JOIN public.profiles p ON p.user_id = ur.user_id
  WHERE ur.user_id = _user_id
    AND COALESCE(p.account_status, 'active') = 'active'
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.get_my_profile_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN COALESCE(p.account_status, 'active') = 'active' THEN p.role
    ELSE NULL
  END
  FROM public.profiles p
  WHERE p.user_id = auth.uid()
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.get_my_student_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT s.id
  FROM public.students s
  JOIN public.profiles p ON p.id = s.profile_id
  WHERE p.user_id = auth.uid()
    AND COALESCE(p.account_status, 'active') = 'active'
    AND COALESCE(s.is_deleted, false) = false
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.get_my_teacher_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT t.id
  FROM public.teachers t
  JOIN public.profiles p ON p.id = t.profile_id
  WHERE p.user_id = auth.uid()
    AND COALESCE(p.account_status, 'active') = 'active'
    AND COALESCE(t.is_deleted, false) = false
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_student_owner(_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    JOIN public.profiles p ON p.id = s.profile_id
    WHERE s.id = _student_id
      AND p.user_id = auth.uid()
      AND COALESCE(p.account_status, 'active') = 'active'
  )
$$;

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
        AND COALESCE(p.account_status, 'active') = 'active'
        AND COALESCE(t.is_deleted, false) = false
        AND public.has_role(auth.uid(), 'hod'::app_role)
      LIMIT 1
    ),
    NULL
  )
$$;

-- 4. Institutional Settings table (singleton operational settings)
CREATE TABLE IF NOT EXISTS public.institution_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_name text NOT NULL DEFAULT 'Daffodil Institute of Engineering & Technology (DIET)',
  short_code text NOT NULL DEFAULT 'DIET',
  bteb_code text NULL,
  eiin_number text NULL,
  email text NULL,
  phone text NULL,
  website text NULL,
  address text NULL,
  current_academic_year text NULL,
  principal_name text NULL,
  registrar_name text NULL,
  allow_public_student_signup boolean NOT NULL DEFAULT true,
  allow_public_teacher_signup boolean NOT NULL DEFAULT false,
  require_approval_for_self_signup boolean NOT NULL DEFAULT false,
  enforce_single_role_per_user boolean NOT NULL DEFAULT true,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.institution_settings (
  institute_name,
  short_code,
  current_academic_year,
  allow_public_student_signup,
  allow_public_teacher_signup,
  enforce_single_role_per_user
)
SELECT
  'Daffodil Institute of Engineering & Technology (DIET)',
  'DIET',
  '2026',
  true,
  true,
  true
WHERE NOT EXISTS (SELECT 1 FROM public.institution_settings);

ALTER TABLE public.institution_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view institution_settings" ON public.institution_settings;
CREATE POLICY "Authenticated users can view institution_settings"
  ON public.institution_settings FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage institution_settings" ON public.institution_settings;
CREATE POLICY "Admins can manage institution_settings"
  ON public.institution_settings FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

GRANT SELECT, INSERT, UPDATE ON public.institution_settings TO authenticated;

-- Tighten technologies write policy explicit WITH CHECK
DROP POLICY IF EXISTS "Admins can manage technologies" ON public.technologies;
CREATE POLICY "Admins can manage technologies"
  ON public.technologies FOR ALL
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- 5. Anti-privilege-escalation triggers & strict RLS on profiles, user_roles & activity_logs
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND COALESCE(account_status, 'active') = 'active'
    AND role IN ('student', 'teacher')
  );

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    (
      user_id = auth.uid()
      AND role = public.get_my_profile_role()
      AND COALESCE(account_status, 'active') = 'active'
    )
    OR public.has_role(auth.uid(), 'admin'::app_role)
  );

CREATE OR REPLACE FUNCTION public.guard_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_allow_teacher_signup boolean;
BEGIN
  -- Direct SQL migrations & SECURITY DEFINER internal calls reset/bypass auth.uid() or run as admin
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin'::app_role);
  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Unauthorized: cannot create profile for another user';
    END IF;
    IF NEW.role NOT IN ('student', 'teacher') THEN
      RAISE EXCEPTION 'Privilege escalation blocked: self-registration cannot assign role "%"', NEW.role;
    END IF;
    IF NEW.role = 'teacher' THEN
      SELECT COALESCE(allow_public_teacher_signup, false)
      INTO v_allow_teacher_signup
      FROM public.institution_settings
      LIMIT 1;
      IF NOT COALESCE(v_allow_teacher_signup, false) THEN
        RAISE EXCEPTION 'Public teacher self-registration is disabled by institutional policy';
      END IF;
    END IF;
    IF COALESCE(NEW.account_status, 'active') <> 'active'
       OR NEW.suspended_at IS NOT NULL
       OR NEW.permissions_revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Privilege escalation blocked: cannot set account lifecycle fields';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
       OR NEW.suspended_by IS DISTINCT FROM OLD.suspended_by
       OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
       OR NEW.permissions_revoked_at IS DISTINCT FROM OLD.permissions_revoked_at
       OR NEW.revoked_by IS DISTINCT FROM OLD.revoked_by
       OR NEW.revocation_reason IS DISTINCT FROM OLD.revocation_reason THEN
      RAISE EXCEPTION 'Privilege escalation blocked: only administrators can modify roles or account status';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_privilege_escalation ON public.profiles;
CREATE TRIGGER trg_guard_profile_privilege_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_privilege_escalation();

-- Make activity_logs strictly immutable (append-only)
CREATE OR REPLACE FUNCTION public.guard_immutable_activity_logs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  RAISE EXCEPTION 'activity_logs records are immutable and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_immutable_activity_logs ON public.activity_logs;
CREATE TRIGGER trg_guard_immutable_activity_logs
  BEFORE UPDATE OR DELETE ON public.activity_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_immutable_activity_logs();

-- 6. Central Admin Governance RPCs
CREATE OR REPLACE FUNCTION public.admin_assign_user_role(
  _target_user_id uuid,
  _new_role app_role,
  _reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile record;
  v_prev_role text;
  v_reason text := NULLIF(btrim(COALESCE(_reason, '')), '');
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only active administrators can assign or change user roles';
  END IF;

  IF _target_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user ID is required';
  END IF;

  IF _target_user_id = v_uid AND _new_role <> 'admin'::app_role THEN
    RAISE EXCEPTION 'Self-lockout blocked: you cannot remove your own administrator role';
  END IF;

  SELECT id, user_id, full_name, email, role, account_status
  INTO v_profile
  FROM public.profiles
  WHERE user_id = _target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  IF COALESCE(v_profile.account_status, 'active') = 'suspended' THEN
    RAISE EXCEPTION 'Reactivate this suspended account before modifying its role';
  END IF;

  SELECT role::text INTO v_prev_role
  FROM public.user_roles
  WHERE user_id = _target_user_id
  LIMIT 1;

  -- Replace any pre-existing role(s) atomically to prevent conflicting role overlaps
  DELETE FROM public.user_roles
  WHERE user_id = _target_user_id;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (_target_user_id, _new_role)
  ON CONFLICT (user_id) DO UPDATE
    SET role = EXCLUDED.role,
        created_at = now();

  UPDATE public.profiles
  SET
    role = _new_role::text,
    account_status = 'active',
    permissions_revoked_at = NULL,
    revoked_by = NULL,
    revocation_reason = NULL,
    updated_at = now()
  WHERE id = v_profile.id;

  -- Keep faculty system_role synced when role is changed to/from HOD
  UPDATE public.teachers
  SET
    system_role = CASE
      WHEN _new_role = 'hod'::app_role THEN 'hod'
      WHEN _new_role = 'teacher'::app_role THEN 'teacher'
      WHEN _new_role = 'admin'::app_role THEN 'admin'
      ELSE COALESCE(system_role, 'teacher')
    END,
    updated_at = now()
  WHERE profile_id = v_profile.id
    AND COALESCE(is_deleted, false) = false;

  PERFORM public.log_activity(
    'role-change',
    'role',
    _target_user_id::text,
    jsonb_build_object(
      'name', v_profile.full_name,
      'email', v_profile.email,
      'previous_role', COALESCE(v_prev_role, v_profile.role),
      'role', _new_role::text,
      'reason', v_reason
    )
  );

  RETURN jsonb_build_object(
    'user_id', _target_user_id,
    'previous_role', COALESCE(v_prev_role, v_profile.role),
    'role', _new_role::text,
    'account_status', 'active'
  );
END;
$$;

-- Upgrade legacy promote_user_role RPC to route through the same authoritative single-role logic
CREATE OR REPLACE FUNCTION public.promote_user_role(target_user_id uuid, new_role text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF new_role NOT IN ('admin', 'hod', 'teacher', 'student', 'accountant') THEN
    RAISE EXCEPTION 'Invalid role: %', new_role;
  END IF;

  PERFORM public.admin_assign_user_role(target_user_id, new_role::app_role, 'Updated via promote_user_role');
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_account_status(
  _target_user_id uuid,
  _status text,
  _reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile record;
  v_norm_status text := lower(btrim(COALESCE(_status, '')));
  v_reason text := NULLIF(btrim(COALESCE(_reason, '')), '');
  v_action text;
  v_removed_role text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only active administrators can suspend, revoke, or reactivate accounts';
  END IF;

  IF _target_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user ID is required';
  END IF;

  IF v_norm_status NOT IN ('active', 'suspended', 'revoked') THEN
    RAISE EXCEPTION 'Invalid account status "%". Allowed: active, suspended, revoked', _status;
  END IF;

  IF _target_user_id = v_uid AND v_norm_status <> 'active' THEN
    RAISE EXCEPTION 'Self-lockout blocked: you cannot suspend or revoke your own admin account';
  END IF;

  SELECT id, user_id, full_name, email, role, account_status
  INTO v_profile
  FROM public.profiles
  WHERE user_id = _target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;

  IF v_norm_status = 'suspended' THEN
    UPDATE public.profiles
    SET
      account_status = 'suspended',
      suspended_at = now(),
      suspended_by = v_uid,
      suspension_reason = COALESCE(v_reason, 'Suspended by administrator'),
      updated_at = now()
    WHERE id = v_profile.id;
    v_action := 'account-suspend';

  ELSIF v_norm_status = 'revoked' THEN
    SELECT role::text INTO v_removed_role
    FROM public.user_roles
    WHERE user_id = _target_user_id
    LIMIT 1;

    DELETE FROM public.user_roles
    WHERE user_id = _target_user_id;

    UPDATE public.teachers
    SET system_role = NULL,
        updated_at = now()
    WHERE profile_id = v_profile.id;

    UPDATE public.profiles
    SET
      account_status = 'revoked',
      permissions_revoked_at = now(),
      revoked_by = v_uid,
      revocation_reason = COALESCE(v_reason, 'Permissions revoked by administrator'),
      updated_at = now()
    WHERE id = v_profile.id;
    v_action := 'permissions-revoke';

  ELSE
    UPDATE public.profiles
    SET
      account_status = 'active',
      suspended_at = NULL,
      suspended_by = NULL,
      suspension_reason = NULL,
      permissions_revoked_at = NULL,
      revoked_by = NULL,
      revocation_reason = NULL,
      updated_at = now()
    WHERE id = v_profile.id;
    v_action := 'account-reactivate';
  END IF;

  PERFORM public.log_activity(
    v_action,
    'role',
    _target_user_id::text,
    jsonb_build_object(
      'name', v_profile.full_name,
      'email', v_profile.email,
      'previous_status', v_profile.account_status,
      'new_status', v_norm_status,
      'removed_role', v_removed_role,
      'reason', v_reason
    )
  );

  RETURN jsonb_build_object(
    'user_id', _target_user_id,
    'account_status', v_norm_status,
    'removed_role', v_removed_role
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_role_conflict(
  _target_user_id uuid,
  _keep_role app_role,
  _reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_result jsonb;
BEGIN
  v_result := public.admin_assign_user_role(
    _target_user_id,
    _keep_role,
    COALESCE(NULLIF(btrim(_reason), ''), 'Resolved role conflict via Admin Governance')
  );

  PERFORM public.log_activity(
    'resolve-role-conflict',
    'role',
    _target_user_id::text,
    v_result || jsonb_build_object('reason', COALESCE(_reason, 'Resolved conflict'))
  );

  RETURN v_result;
END;
$$;

-- Update admin_manage_department_hod so it checks active status & stays compatible with UNIQUE (user_id)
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

  PERFORM pg_advisory_xact_lock(hashtext('public.department_hod_lock'));

  IF v_action IN ('appoint', 'reassign') THEN
    IF _teacher_id IS NULL THEN
      RAISE EXCEPTION 'Target faculty member is required for % action', v_action;
    END IF;

    SELECT t.id, t.profile_id, t.department_code, t.department, t.system_role, t.is_deleted,
           p.user_id, p.full_name, p.email, p.account_status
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
    IF COALESCE(v_target_rec.account_status, 'active') <> 'active' THEN
      RAISE EXCEPTION 'Cannot appoint a suspended or revoked user as HOD';
    END IF;

    v_prev_tech_code := CASE
      WHEN lower(COALESCE(v_target_rec.system_role, '')) = 'hod'
      THEN public.normalize_technology_code(COALESCE(v_target_rec.department_code, v_target_rec.department))
      ELSE NULL
    END;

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

        INSERT INTO public.user_roles (user_id, role)
        VALUES (v_prev_hod.user_id, 'teacher'::app_role)
        ON CONFLICT (user_id) DO UPDATE
          SET role = 'teacher'::app_role;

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

    IF v_prev_tech_code IS NOT NULL AND v_prev_tech_code <> v_tech_code THEN
      INSERT INTO public.department_hod_history (
        technology_code, teacher_id, user_id, action, previous_technology_code, reason, acted_by
      ) VALUES (
        v_prev_tech_code, v_target_rec.id, v_target_rec.user_id, 'reassigned', v_tech_code,
        COALESCE(v_reason, format('Reassigned to %s (%s)', v_tech_rec.name, v_tech_code)), v_uid
      );
    END IF;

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

    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_target_rec.user_id, 'hod'::app_role)
    ON CONFLICT (user_id) DO UPDATE
      SET role = 'hod'::app_role;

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

      INSERT INTO public.user_roles (user_id, role)
      VALUES (v_prev_hod.user_id, 'teacher'::app_role)
      ON CONFLICT (user_id) DO UPDATE
        SET role = 'teacher'::app_role;

      INSERT INTO public.notifications (user_id, title, message, type, is_read, sent_at)
      VALUES (
        v_prev_hod.user_id,
        'Head of Department Role Revoked',
        format('Your Head of Department authority for %s (%s) has been revoked by administration.', v_tech_rec.name, v_tech_code),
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
    RAISE EXCEPTION 'No active HOD found for department %', v_tech_code;
  END IF;

  RETURN jsonb_build_object(
    'action', 'revoke',
    'technology_code', v_tech_code,
    'revoked_count', v_demoted_count
  );
END;
$$;

-- Student cohort & term enrollment sync RPC for Admin Portal admission/updates
CREATE OR REPLACE FUNCTION public.admin_enroll_student(
  _student_id uuid,
  _technology_code text,
  _semester integer,
  _session_id uuid DEFAULT NULL,
  _batch_id uuid DEFAULT NULL,
  _section_id uuid DEFAULT NULL,
  _generate_fees boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tech_code text := public.normalize_technology_code(_technology_code);
  v_session_id uuid := _session_id;
  v_batch_rec record;
  v_batch_code text := NULL;
  v_section_rec record;
  v_student record;
  v_term_id uuid;
  v_fee_result jsonb := NULL;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only active administrators can manage student term enrollment';
  END IF;

  IF NULLIF(v_tech_code, '') IS NULL THEN
    RAISE EXCEPTION 'Technology / department code is required';
  END IF;

  IF _semester IS NULL OR _semester < 1 OR _semester > 8 THEN
    RAISE EXCEPTION 'Semester must be between 1 and 8';
  END IF;

  SELECT s.id, s.roll_number, s.technology, s.semester, s.batch, s.batch_id, s.section_id
  INTO v_student
  FROM public.students s
  WHERE s.id = _student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student record not found';
  END IF;

  IF _batch_id IS NOT NULL THEN
    SELECT id, batch_code, session_id, technology_code
    INTO v_batch_rec
    FROM public.academic_batches
    WHERE id = _batch_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected academic batch does not exist';
    END IF;
    IF v_batch_rec.technology_code <> v_tech_code THEN
      RAISE EXCEPTION 'Batch belongs to technology %, not %', v_batch_rec.technology_code, v_tech_code;
    END IF;
    v_batch_code := v_batch_rec.batch_code;
    v_session_id := COALESCE(v_session_id, v_batch_rec.session_id);
  END IF;

  IF _section_id IS NOT NULL THEN
    SELECT id, batch_id, session_id, technology_code, semester, section_code
    INTO v_section_rec
    FROM public.academic_sections
    WHERE id = _section_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected section does not exist';
    END IF;
    IF _batch_id IS NOT NULL AND v_section_rec.batch_id <> _batch_id THEN
      RAISE EXCEPTION 'Section does not belong to selected batch';
    END IF;
    v_session_id := COALESCE(v_session_id, v_section_rec.session_id);
  END IF;

  IF v_session_id IS NULL THEN
    SELECT id INTO v_session_id
    FROM public.academic_sessions
    WHERE is_active = true
    ORDER BY is_current DESC, start_year DESC
    LIMIT 1;
  END IF;

  IF v_session_id IS NULL THEN
    RAISE EXCEPTION 'No active academic session configured';
  END IF;

  UPDATE public.students
  SET
    technology = v_tech_code,
    semester = _semester,
    batch_id = COALESCE(_batch_id, batch_id),
    batch = COALESCE(v_batch_code, batch),
    section_id = _section_id,
    updated_at = now()
  WHERE id = _student_id;

  UPDATE public.student_term_enrollments
  SET status = 'promoted',
      updated_at = now()
  WHERE student_id = _student_id
    AND status = 'active'
    AND (session_id <> v_session_id OR technology_code <> v_tech_code OR semester <> _semester);

  SELECT id INTO v_term_id
  FROM public.student_term_enrollments
  WHERE student_id = _student_id
    AND session_id = v_session_id
    AND semester = _semester
  LIMIT 1;

  IF v_term_id IS NULL AND _batch_id IS NOT NULL THEN
    INSERT INTO public.student_term_enrollments (
      student_id, session_id, technology_code, semester, batch_id, section_id, status
    ) VALUES (
      _student_id, v_session_id, v_tech_code, _semester, _batch_id, _section_id, 'active'
    )
    RETURNING id INTO v_term_id;
  ELSIF v_term_id IS NOT NULL THEN
    UPDATE public.student_term_enrollments
    SET
      technology_code = v_tech_code,
      batch_id = COALESCE(_batch_id, batch_id),
      section_id = _section_id,
      status = 'active',
      updated_at = now()
    WHERE id = v_term_id;
  END IF;

  IF COALESCE(_generate_fees, false) THEN
    v_fee_result := public.generate_semester_fees(_student_id, _semester);
  END IF;

  PERFORM public.log_activity(
    'update',
    'student',
    _student_id::text,
    jsonb_build_object(
      'action', 'admin_enroll_student',
      'roll_number', v_student.roll_number,
      'technology_code', v_tech_code,
      'semester', _semester,
      'session_id', v_session_id,
      'batch_id', _batch_id,
      'section_id', _section_id,
      'term_enrollment_id', v_term_id
    )
  );

  RETURN jsonb_build_object(
    'student_id', _student_id,
    'term_enrollment_id', v_term_id,
    'technology_code', v_tech_code,
    'semester', _semester,
    'fee_generation', v_fee_result
  );
END;
$$;

-- Manual Admin review of unresolved legacy academic mappings (never auto-approves uncertain records)
CREATE OR REPLACE FUNCTION public.admin_review_academic_mapping(
  _review_id uuid,
  _decision text,
  _notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_decision text := lower(btrim(COALESCE(_decision, '')));
  v_notes text := NULLIF(btrim(COALESCE(_notes, '')), '');
  v_rec record;
  v_profile record;
  v_resolved_at timestamptz;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only active administrators can review legacy academic mappings';
  END IF;

  IF v_decision NOT IN ('pending_review', 'resolved', 'ignored') THEN
    RAISE EXCEPTION 'Invalid review decision "%". Allowed: pending_review, resolved, ignored', _decision;
  END IF;

  SELECT * INTO v_rec
  FROM public.academic_mapping_reviews
  WHERE id = _review_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Legacy mapping review record not found';
  END IF;

  SELECT full_name, email INTO v_profile
  FROM public.profiles
  WHERE user_id = v_uid
  LIMIT 1;

  v_resolved_at := CASE WHEN v_decision = 'pending_review' THEN NULL ELSE now() END;

  UPDATE public.academic_mapping_reviews
  SET
    status = v_decision,
    resolved_at = v_resolved_at,
    details = COALESCE(v_rec.details, '{}'::jsonb) || jsonb_build_object(
      'reviewed_by', COALESCE(v_profile.full_name, v_profile.email, v_uid::text),
      'reviewed_by_user_id', v_uid::text,
      'reviewed_at', now(),
      'review_notes', v_notes,
      'previous_status', v_rec.status
    )
  WHERE id = _review_id;

  PERFORM public.log_activity(
    'legacy-mapping-review',
    'academic_mapping',
    _review_id::text,
    jsonb_build_object(
      'issue_code', v_rec.issue_code,
      'entity_type', v_rec.entity_type,
      'previous_status', v_rec.status,
      'new_status', v_decision,
      'notes', v_notes
    )
  );

  RETURN jsonb_build_object(
    'id', _review_id,
    'status', v_decision,
    'resolved_at', v_resolved_at
  );
END;
$$;

-- Institutional Settings & Attendance Policy Admin RPCs
CREATE OR REPLACE FUNCTION public.admin_update_institution_settings(
  _institute_name text,
  _short_code text DEFAULT 'DIET',
  _bteb_code text DEFAULT NULL,
  _eiin_number text DEFAULT NULL,
  _email text DEFAULT NULL,
  _phone text DEFAULT NULL,
  _website text DEFAULT NULL,
  _address text DEFAULT NULL,
  _current_academic_year text DEFAULT NULL,
  _principal_name text DEFAULT NULL,
  _registrar_name text DEFAULT NULL,
  _allow_public_student_signup boolean DEFAULT true,
  _allow_public_teacher_signup boolean DEFAULT true,
  _require_approval_for_self_signup boolean DEFAULT false,
  _enforce_single_role_per_user boolean DEFAULT true
)
RETURNS public.institution_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing_id uuid;
  v_saved public.institution_settings;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only active administrators can update institutional settings';
  END IF;

  IF NULLIF(btrim(COALESCE(_institute_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Institute name is required';
  END IF;

  SELECT id INTO v_existing_id
  FROM public.institution_settings
  LIMIT 1;

  IF v_existing_id IS NULL THEN
    INSERT INTO public.institution_settings (
      institute_name, short_code, bteb_code, eiin_number, email, phone, website, address,
      current_academic_year, principal_name, registrar_name,
      allow_public_student_signup, allow_public_teacher_signup,
      require_approval_for_self_signup, enforce_single_role_per_user,
      updated_by, updated_at
    ) VALUES (
      btrim(_institute_name), COALESCE(NULLIF(btrim(_short_code), ''), 'DIET'),
      NULLIF(btrim(_bteb_code), ''), NULLIF(btrim(_eiin_number), ''),
      NULLIF(btrim(_email), ''), NULLIF(btrim(_phone), ''),
      NULLIF(btrim(_website), ''), NULLIF(btrim(_address), ''),
      NULLIF(btrim(_current_academic_year), ''), NULLIF(btrim(_principal_name), ''),
      NULLIF(btrim(_registrar_name), ''),
      COALESCE(_allow_public_student_signup, true), COALESCE(_allow_public_teacher_signup, true),
      COALESCE(_require_approval_for_self_signup, false), COALESCE(_enforce_single_role_per_user, true),
      v_uid, now()
    )
    RETURNING * INTO v_saved;
  ELSE
    UPDATE public.institution_settings
    SET
      institute_name = btrim(_institute_name),
      short_code = COALESCE(NULLIF(btrim(_short_code), ''), 'DIET'),
      bteb_code = NULLIF(btrim(_bteb_code), ''),
      eiin_number = NULLIF(btrim(_eiin_number), ''),
      email = NULLIF(btrim(_email), ''),
      phone = NULLIF(btrim(_phone), ''),
      website = NULLIF(btrim(_website), ''),
      address = NULLIF(btrim(_address), ''),
      current_academic_year = NULLIF(btrim(_current_academic_year), ''),
      principal_name = NULLIF(btrim(_principal_name), ''),
      registrar_name = NULLIF(btrim(_registrar_name), ''),
      allow_public_student_signup = COALESCE(_allow_public_student_signup, true),
      allow_public_teacher_signup = COALESCE(_allow_public_teacher_signup, true),
      require_approval_for_self_signup = COALESCE(_require_approval_for_self_signup, false),
      enforce_single_role_per_user = COALESCE(_enforce_single_role_per_user, true),
      updated_by = v_uid,
      updated_at = now()
    WHERE id = v_existing_id
    RETURNING * INTO v_saved;
  END IF;

  PERFORM public.log_activity(
    'settings-update',
    'institution_settings',
    v_saved.id::text,
    jsonb_build_object(
      'institute_name', v_saved.institute_name,
      'short_code', v_saved.short_code,
      'allow_public_teacher_signup', v_saved.allow_public_teacher_signup,
      'allow_public_student_signup', v_saved.allow_public_student_signup
    )
  );

  RETURN v_saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_attendance_policy(
  _min_attendance_percentage numeric,
  _warning_threshold_percentage numeric,
  _count_late_as_present boolean,
  _late_weight numeric,
  _count_excused_as_present boolean,
  _exclude_excused_from_total boolean
)
RETURNS public.attendance_policies
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_existing_id uuid;
  v_saved public.attendance_policies;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only active administrators can update institutional attendance policies';
  END IF;

  IF _min_attendance_percentage < 0 OR _min_attendance_percentage > 100 THEN
    RAISE EXCEPTION 'Minimum attendance percentage must be between 0 and 100';
  END IF;

  IF _warning_threshold_percentage < 0 OR _warning_threshold_percentage > 100 THEN
    RAISE EXCEPTION 'Warning threshold percentage must be between 0 and 100';
  END IF;

  SELECT id INTO v_existing_id
  FROM public.attendance_policies
  WHERE is_active = true
    AND technology_code IS NULL
    AND semester IS NULL
  LIMIT 1;

  IF v_existing_id IS NULL THEN
    INSERT INTO public.attendance_policies (
      technology_code, semester, min_attendance_percentage, warning_threshold_percentage,
      count_late_as_present, late_weight, count_excused_as_present, exclude_excused_from_total, is_active
    ) VALUES (
      NULL, NULL, _min_attendance_percentage, _warning_threshold_percentage,
      _count_late_as_present, _late_weight, _count_excused_as_present, _exclude_excused_from_total, true
    )
    RETURNING * INTO v_saved;
  ELSE
    UPDATE public.attendance_policies
    SET
      min_attendance_percentage = _min_attendance_percentage,
      warning_threshold_percentage = _warning_threshold_percentage,
      count_late_as_present = _count_late_as_present,
      late_weight = _late_weight,
      count_excused_as_present = _count_excused_as_present,
      exclude_excused_from_total = _exclude_excused_from_total,
      updated_at = now()
    WHERE id = v_existing_id
    RETURNING * INTO v_saved;
  END IF;

  PERFORM public.log_activity(
    'settings-update',
    'attendance_policy',
    v_saved.id::text,
    jsonb_build_object(
      'min_attendance_percentage', v_saved.min_attendance_percentage,
      'warning_threshold_percentage', v_saved.warning_threshold_percentage,
      'count_late_as_present', v_saved.count_late_as_present
    )
  );

  RETURN v_saved;
END;
$$;

-- 7. Extend notify_diet_realtime() with institution_settings & academic structure tables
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
    WHEN 'institution_settings' THEN 'settings'
    WHEN 'technologies' THEN 'subjects'
    WHEN 'academic_sessions' THEN 'assignments'
    WHEN 'academic_batches' THEN 'assignments'
    WHEN 'academic_sections' THEN 'assignments'
    WHEN 'academic_mapping_reviews' THEN 'assignments'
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
    WHEN 'grading_regulations' THEN 'exams'
    WHEN 'grading_regulation_bands' THEN 'exams'
    WHEN 'exam_sessions' THEN 'exams'
    WHEN 'exam_routines' THEN 'exams'
    WHEN 'exam_eligibility' THEN 'exams'
    WHEN 'semester_result_batches' THEN 'exams'
    WHEN 'student_semester_results' THEN 'exams'
    WHEN 'student_subject_results' THEN 'exams'
    WHEN 'result_correction_logs' THEN 'exams'
    WHEN 'fee_policy_config' THEN 'fees'
    WHEN 'technology_fee_structure' THEN 'fees'
    WHEN 'late_fine_rules' THEN 'fees'
    WHEN 'board_final_exam_fees' THEN 'fees'
    WHEN 'fees' THEN 'fees'
    WHEN 'student_fees' THEN 'fees'
    WHEN 'payments' THEN 'fees'
    WHEN 'ledger_entries' THEN 'fees'
    WHEN 'custom_invoices' THEN 'fees'
    WHEN 'custom_invoice_assignments' THEN 'fees'
    WHEN 'scholarships' THEN 'fees'
    WHEN 'student_scholarships' THEN 'fees'
    WHEN 'payment_reversal_requests' THEN 'fees'
    WHEN 'finance_audit_logs' THEN 'fees'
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

DROP TRIGGER IF EXISTS trg_notify_institution_settings_realtime ON public.institution_settings;
CREATE TRIGGER trg_notify_institution_settings_realtime
  AFTER INSERT OR UPDATE OR DELETE ON public.institution_settings
  FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();

DROP TRIGGER IF EXISTS trg_notify_academic_mapping_reviews_realtime ON public.academic_mapping_reviews;
CREATE TRIGGER trg_notify_academic_mapping_reviews_realtime
  AFTER INSERT OR UPDATE OR DELETE ON public.academic_mapping_reviews
  FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();

-- Grant RPC executions cleanly to authenticated users (server-side role checks enforce admin)
GRANT EXECUTE ON FUNCTION public.is_account_active(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_user_role(uuid, app_role, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_account_status(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_role_conflict(uuid, app_role, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_enroll_student(uuid, text, integer, uuid, uuid, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_academic_mapping(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_institution_settings(text, text, text, text, text, text, text, text, text, text, text, boolean, boolean, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_attendance_policy(numeric, numeric, boolean, numeric, boolean, boolean) TO authenticated;
