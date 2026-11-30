-- =====================================================
-- 1. Audit table for realtime subscriptions
-- =====================================================
CREATE TABLE IF NOT EXISTS public.realtime_subscription_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  topic text NOT NULL,
  allowed boolean NOT NULL,
  reason text,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rt_audit_user ON public.realtime_subscription_audit(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rt_audit_unexpected ON public.realtime_subscription_audit(allowed, created_at DESC) WHERE allowed = false;

ALTER TABLE public.realtime_subscription_audit ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view subscription audit"
ON public.realtime_subscription_audit FOR SELECT TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- No client INSERT/UPDATE/DELETE policies — all writes go through the SECURITY DEFINER function below.

-- =====================================================
-- 2. Helper: log subscription + alert admins on anomalies
-- =====================================================
CREATE OR REPLACE FUNCTION public.audit_realtime_subscription(_topic text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_expected text;
  v_allowed boolean;
  v_reason text;
  v_admin_user uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  v_expected := 'user:' || v_uid::text;
  v_allowed := (_topic = v_expected);
  v_reason := CASE WHEN v_allowed
    THEN 'matched_own_topic'
    ELSE 'topic_mismatch_expected_' || v_expected
  END;

  INSERT INTO public.realtime_subscription_audit(user_id, topic, allowed, reason)
  VALUES (v_uid, _topic, v_allowed, v_reason);

  -- On anomaly: notify all admins
  IF NOT v_allowed THEN
    FOR v_admin_user IN
      SELECT user_id FROM public.user_roles WHERE role = 'admin'
    LOOP
      INSERT INTO public.notifications(user_id, title, message, type, reference_type, reference_id)
      VALUES (
        v_admin_user,
        'সন্দেহজনক রিয়েলটাইম সাবস্ক্রিপশন',
        'একজন ব্যবহারকারী অপ্রত্যাশিত টপিকে সাবস্ক্রাইব করার চেষ্টা করেছেন: ' || _topic,
        'security_alert',
        'realtime_subscription_audit',
        NULL
      );
    END LOOP;
  END IF;

  RETURN v_allowed;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.audit_realtime_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_realtime_subscription(text) TO authenticated;

-- =====================================================
-- 3. Replace realtime.messages policy to call the auditor
-- =====================================================
DROP POLICY IF EXISTS "Users can read own realtime topic" ON realtime.messages;

CREATE POLICY "Users can read own realtime topic"
ON realtime.messages FOR SELECT TO authenticated
USING (
  public.audit_realtime_subscription(realtime.topic())
);

-- =====================================================
-- 4. Allow admins to also create security_alert notifications via trigger context
-- (already covered: notifications table allows admin INSERT; this function runs as DEFINER)
-- =====================================================