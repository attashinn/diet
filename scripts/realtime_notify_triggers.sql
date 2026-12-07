-- Real-time PostgreSQL LISTEN/NOTIFY trigger for Neon Function WebSocket push

CREATE OR REPLACE FUNCTION public.notify_diet_realtime()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_topic text;
  v_id text;
BEGIN
  v_topic := CASE TG_TABLE_NAME
    WHEN 'profiles' THEN 'users'
    WHEN 'user_roles' THEN 'roles'
    WHEN 'teachers' THEN 'teachers'
    WHEN 'students' THEN 'students'
    WHEN 'subjects' THEN 'subjects'
    WHEN 'notifications' THEN 'notifications'
    WHEN 'activity_logs' THEN 'activity-logs'
    WHEN 'realtime_anomaly_rules' THEN 'realtime-audit'
    WHEN 'realtime_subscription_audit' THEN 'realtime-audit'
    ELSE 'all'
  END;

  v_id := COALESCE(
    CASE WHEN TG_OP = 'DELETE' THEN OLD.id::text ELSE NEW.id::text END,
    ''
  );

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
$function$;

DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'profiles',
    'user_roles',
    'teachers',
    'students',
    'subjects',
    'notifications',
    'activity_logs',
    'realtime_anomaly_rules',
    'realtime_subscription_audit'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;
