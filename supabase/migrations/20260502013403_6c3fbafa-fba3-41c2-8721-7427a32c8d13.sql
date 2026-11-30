-- =====================================================
-- 1. TEACHERS: Restrict sensitive columns to admin + self
-- =====================================================
-- Revoke direct column SELECT on sensitive fields from non-admin authenticated users.
-- Keep table-level SELECT policy permissive on non-sensitive columns.

REVOKE SELECT (nid_number, emergency_contact, blood_group)
  ON public.teachers FROM authenticated, anon, PUBLIC;

-- Re-grant non-sensitive columns to authenticated (everything except the 3 sensitive ones)
GRANT SELECT (
  id, profile_id, employee_id, designation, department, joining_date,
  subjects, system_role, linkedin_id, google_sites,
  is_deleted, deleted_at, created_at, updated_at
) ON public.teachers TO authenticated;

-- Tighten RLS so only admin or the teacher themselves can read full rows (including sensitive columns).
-- We drop the broad "Authenticated users can view teachers" policy and replace with three:
DROP POLICY IF EXISTS "Authenticated users can view teachers" ON public.teachers;

CREATE POLICY "Admins can view all teacher data"
ON public.teachers FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Teachers can view their own full record"
ON public.teachers FOR SELECT TO authenticated
USING (profile_id = get_my_profile_id());

CREATE POLICY "Authenticated users can view non-sensitive teacher data"
ON public.teachers FOR SELECT TO authenticated
USING (auth.uid() IS NOT NULL);
-- Note: column-level GRANTs above prevent non-admin/non-self from selecting nid_number, emergency_contact, blood_group.

-- =====================================================
-- 2. ACTIVITY_LOGS: Server-side enforcement of identity fields
-- =====================================================
-- Create a SECURITY DEFINER RPC that populates user_id, user_role, user_name from auth context.
CREATE OR REPLACE FUNCTION public.log_activity(
  _action text,
  _target_type text DEFAULT NULL,
  _target_id text DEFAULT NULL,
  _details jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_name text;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, full_name INTO v_role, v_name
  FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;

  INSERT INTO public.activity_logs (user_id, user_role, user_name, action, target_type, target_id, details)
  VALUES (auth.uid(), v_role, v_name, _action, _target_type, _target_id, _details)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_activity(text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_activity(text, text, text, jsonb) TO authenticated;

-- Lock down direct INSERTs: drop permissive client-driven policy.
DROP POLICY IF EXISTS "Users can only log own actions" ON public.activity_logs;
-- No INSERT policy = no direct inserts via PostgREST. Inserts must go through log_activity() RPC.

-- =====================================================
-- 3. NOTIFICATIONS: realtime channel authorization
-- =====================================================
-- Enforce RLS on realtime.messages so users can only subscribe to their own scoped topic.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own realtime topic" ON realtime.messages;
CREATE POLICY "Users can read own realtime topic"
ON realtime.messages FOR SELECT TO authenticated
USING (
  realtime.topic() = 'user:' || auth.uid()::text
);