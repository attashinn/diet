
ALTER TABLE public.realtime_anomaly_rules
ADD COLUMN IF NOT EXISTS cooldown_minutes integer NOT NULL DEFAULT 15;

CREATE INDEX IF NOT EXISTS idx_notifications_ref
  ON public.notifications(reference_type, reference_id, created_at DESC);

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
  v_rule record;
  v_matched_rule record;
  v_last_alert timestamptz;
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

  IF NOT v_allowed THEN
    FOR v_rule IN
      SELECT * FROM public.realtime_anomaly_rules
      WHERE is_active = true AND alert_admins = true
      ORDER BY
        CASE severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
        created_at
    LOOP
      IF public.match_anomaly_rule(_topic, v_rule.pattern, v_rule.match_type) THEN
        v_matched_rule := v_rule;
        EXIT;
      END IF;
    END LOOP;

    IF v_matched_rule.id IS NOT NULL THEN
      -- Throttle: skip if a notification for this rule was created within cooldown window
      SELECT MAX(created_at) INTO v_last_alert
      FROM public.notifications
      WHERE reference_type = 'realtime_anomaly_rule'
        AND reference_id = v_matched_rule.id;

      IF v_last_alert IS NULL
         OR v_last_alert < (now() - make_interval(mins => v_matched_rule.cooldown_minutes))
      THEN
        FOR v_admin_user IN
          SELECT user_id FROM public.user_roles WHERE role = 'admin'
        LOOP
          INSERT INTO public.notifications(user_id, title, message, type, reference_type, reference_id)
          VALUES (
            v_admin_user,
            'সন্দেহজনক রিয়েলটাইম সাবস্ক্রিপশন (' || v_matched_rule.severity || ')',
            'রুল "' || v_matched_rule.name || '" ম্যাচ করেছে। টপিক: ' || _topic,
            'security_alert',
            'realtime_anomaly_rule',
            v_matched_rule.id
          );
        END LOOP;
      END IF;
    END IF;
  END IF;

  RETURN v_allowed;
END;
$$;
