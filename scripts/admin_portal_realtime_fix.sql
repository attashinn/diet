-- Fix Admin Portal RLS policies, constraints, and RPCs on Neon PostgreSQL

-- 1. Allow admins to update any profile (required when editing teachers/students/roles)
DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
CREATE POLICY "Admins can update all profiles"
  ON public.profiles
  FOR UPDATE
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 2. Allow 'announcement' and 'security_alert' in notifications.type
ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type = ANY (ARRAY[
    'class_reminder'::text,
    'fee_reminder'::text,
    'result_published'::text,
    'attendance_alert'::text,
    'general'::text,
    'announcement'::text,
    'security_alert'::text
  ]));

-- 3. Allow admins to view/delete broadcast notifications and teachers to send notifications
DROP POLICY IF EXISTS "Admins can view all notifications" ON public.notifications;
CREATE POLICY "Admins can view all notifications"
  ON public.notifications
  FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins can delete notifications" ON public.notifications;
CREATE POLICY "Admins can delete notifications"
  ON public.notifications
  FOR DELETE
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Teachers can create notifications" ON public.notifications;
CREATE POLICY "Teachers can create notifications"
  ON public.notifications
  FOR INSERT
  WITH CHECK (public.has_role(auth.uid(), 'teacher'::public.app_role));

-- 4. Update promote_user_role to support all 4 roles including admin
CREATE OR REPLACE FUNCTION public.promote_user_role(target_user_id uuid, new_role text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: Only admins can change user roles';
  END IF;

  IF new_role NOT IN ('admin', 'student', 'teacher', 'accountant') THEN
    RAISE EXCEPTION 'Invalid role: %', new_role;
  END IF;

  UPDATE public.profiles
  SET role = new_role, updated_at = NOW()
  WHERE user_id = target_user_id;

  RETURN FOUND;
END;
$function$;

-- 5. Server-side notification broadcaster RPC (replaces Supabase Edge Function)
CREATE OR REPLACE FUNCTION public.send_system_notification(
  _title text,
  _message text,
  _type text DEFAULT 'general'::text,
  _target_type text DEFAULT 'role'::text,
  _role text DEFAULT NULL::text,
  _user_id uuid DEFAULT NULL::uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_is_teacher boolean;
  v_count integer := 0;
  v_target_ids uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin');
  v_is_teacher := public.has_role(v_uid, 'teacher');

  IF NOT v_is_admin AND NOT v_is_teacher THEN
    RAISE EXCEPTION 'Insufficient permissions to send notifications';
  END IF;

  IF NOT v_is_admin AND (_target_type <> 'role' OR _role <> 'student') THEN
    RAISE EXCEPTION 'Teachers can only send notifications to students';
  END IF;

  IF _target_type = 'user' THEN
    IF _user_id IS NULL THEN
      RAISE EXCEPTION 'Target user_id is required';
    END IF;
    v_target_ids := ARRAY[_user_id];
  ELSIF _target_type = 'all' THEN
    SELECT array_agg(DISTINCT user_id) INTO v_target_ids
    FROM public.profiles
    WHERE user_id IS NOT NULL;
  ELSE
    SELECT array_agg(DISTINCT p.user_id) INTO v_target_ids
    FROM public.profiles p
    LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
    WHERE p.user_id IS NOT NULL
      AND (p.role = _role OR ur.role::text = _role);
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
    COALESCE(_role, _user_id::text, 'all'),
    jsonb_build_object(
      'title', _title,
      'type', _type,
      'target_type', _target_type,
      'recipient_count', v_count
    )
  );

  RETURN v_count;
END;
$function$;

-- 6. Safe Admin User Deletion RPC (handles FK references + logs activity)
CREATE OR REPLACE FUNCTION public.admin_delete_user(_target_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_profile record;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Only administrators can delete user accounts';
  END IF;

  IF _target_user_id = v_uid THEN
    RAISE EXCEPTION 'You cannot delete your own admin account';
  END IF;

  SELECT id, email, full_name, role INTO v_profile
  FROM public.profiles
  WHERE user_id = _target_user_id
  LIMIT 1;

  IF v_profile.id IS NOT NULL THEN
    UPDATE public.student_fees SET recorded_by = NULL WHERE recorded_by = v_profile.id;
    UPDATE public.payments SET recorded_by = NULL WHERE recorded_by = v_profile.id;
    DELETE FROM public.profiles WHERE id = v_profile.id;
  END IF;

  DELETE FROM public.notifications WHERE user_id = _target_user_id;
  DELETE FROM public.user_roles WHERE user_id = _target_user_id;

  PERFORM public.log_activity(
    'delete',
    'role',
    _target_user_id::text,
    jsonb_build_object(
      'name', COALESCE(v_profile.full_name, 'Unknown'),
      'email', COALESCE(v_profile.email, ''),
      'role', COALESCE(v_profile.role, '')
    )
  );

  RETURN true;
END;
$function$;

-- 7. Fix infinite recursion in "Users can update their own profile" RLS policy
CREATE OR REPLACE FUNCTION public.get_my_profile_role()
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT role FROM public.profiles WHERE user_id = auth.uid() LIMIT 1
$function$;

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    user_id = auth.uid()
    AND (
      role = public.get_my_profile_role()
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );
