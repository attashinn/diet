
-- Anomaly rules table
CREATE TABLE public.realtime_anomaly_rules (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  description text,
  pattern text NOT NULL,
  match_type text NOT NULL DEFAULT 'regex',
  severity text NOT NULL DEFAULT 'medium',
  alert_admins boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.realtime_anomaly_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view anomaly rules"
ON public.realtime_anomaly_rules FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can insert anomaly rules"
ON public.realtime_anomaly_rules FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can update anomaly rules"
ON public.realtime_anomaly_rules FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can delete anomaly rules"
ON public.realtime_anomaly_rules FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER update_realtime_anomaly_rules_updated_at
BEFORE UPDATE ON public.realtime_anomaly_rules
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_anomaly_rules_active ON public.realtime_anomaly_rules(is_active) WHERE is_active = true;

-- Match helper
CREATE OR REPLACE FUNCTION public.match_anomaly_rule(_topic text, _pattern text, _match_type text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  RETURN CASE _match_type
    WHEN 'exact'  THEN _topic = _pattern
    WHEN 'prefix' THEN _topic LIKE (_pattern || '%')
    WHEN 'like'   THEN _topic LIKE _pattern
    WHEN 'regex'  THEN _topic ~ _pattern
    ELSE false
  END;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.match_anomaly_rule(text, text, text) FROM PUBLIC, anon;

-- Updated audit function: only alert when an active rule matches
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
    -- Find first matching active rule that requests admin alerts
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

  RETURN v_allowed;
END;
$$;

-- Seed default catch-all rule
INSERT INTO public.realtime_anomaly_rules (name, description, pattern, match_type, severity, alert_admins, is_active)
VALUES (
  'নন-ইউজার টপিক',
  'যেকোনো টপিক যা user:<uuid> ফরম্যাটে নয়',
  '^(?!user:).*',
  'regex',
  'medium',
  true,
  true
);
