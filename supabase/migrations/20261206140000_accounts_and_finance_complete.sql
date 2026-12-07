-- ============================================================================
-- Migration 15: Complete Accounts & Finance Portal, Atomic Payments,
-- Duplicate Prevention, Reversal Workflow, Institutional Expense Controls,
-- Configurable Policies, Exam/Student Portal Sync & Immutable Audit Trail
-- ============================================================================

-- 1. Extend notify_diet_realtime() preserving all existing mappings + finance tables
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

-- 2. Extend fee_policy_config with institutional portal, examination & permission policies
ALTER TABLE public.fee_policy_config
  ADD COLUMN IF NOT EXISTS restrict_marks_on_overdue boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS require_fee_clearance_for_exams boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS exam_clearance_max_allowed_due numeric(10,2) NOT NULL DEFAULT 0
    CHECK (exam_clearance_max_allowed_due >= 0),
  ADD COLUMN IF NOT EXISTS auto_apply_scholarship_on_billing boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_accountant_apply_waiver boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_accountant_reverse_payment boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_accountant_edit_fee_catalog boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS policy_notes text NULL;

-- Ensure Admin RLS can actually UPDATE fee_policy_config over Data API
GRANT SELECT, INSERT, UPDATE ON TABLE public.fee_policy_config TO authenticated;

-- 3. Extend payments with idempotency, unique receipts, non-cash duplicate checks & reversal state
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  ADD COLUMN IF NOT EXISTS idempotency_key text NULL,
  ADD COLUMN IF NOT EXISTS reversed_by uuid NULL,
  ADD COLUMN IF NOT EXISTS reversed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS reversal_reason text NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency_unique
  ON public.payments (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_receipt_unique
  ON public.payments (receipt_number)
  WHERE receipt_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_noncash_txn_unique
  ON public.payments (lower(btrim(transaction_id)))
  WHERE status = 'posted'
    AND payment_method <> 'cash'
    AND NULLIF(btrim(transaction_id), '') IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_student_date_status
  ON public.payments (student_id, payment_date DESC, status);

-- 4. Extend ledger_entries with institutional expense voucher fields & non-destructive voiding
ALTER TABLE public.ledger_entries
  ADD COLUMN IF NOT EXISTS voucher_number text NULL,
  ADD COLUMN IF NOT EXISTS vendor_or_payee text NULL,
  ADD COLUMN IF NOT EXISTS payment_method text NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'voided')),
  ADD COLUMN IF NOT EXISTS voided_by uuid NULL,
  ADD COLUMN IF NOT EXISTS voided_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS void_reason text NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_entries_date_type_status
  ON public.ledger_entries (entry_date DESC, entry_type, status);

-- Prevent hard-delete of ledger entries or payments (must use reversal / void RPCs)
DROP POLICY IF EXISTS "Admin and accountant can manage ledger" ON public.ledger_entries;
DROP POLICY IF EXISTS "Admin and accountant can view ledger" ON public.ledger_entries;
DROP POLICY IF EXISTS "Admin and accountant insert ledger" ON public.ledger_entries;

CREATE POLICY "Admin and accountant can view ledger"
  ON public.ledger_entries FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'accountant'::app_role)
  );

CREATE POLICY "Admin and accountant insert ledger"
  ON public.ledger_entries FOR INSERT
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'accountant'::app_role)
  );

DROP POLICY IF EXISTS "Admin and accountant can delete student fees" ON public.student_fees;

-- 5. Reversal Requests & Immutable Finance Audit Logs
CREATE TABLE IF NOT EXISTS public.payment_reversal_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  student_fee_id uuid NOT NULL REFERENCES public.student_fees(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  requested_amount numeric(10,2) NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by uuid NULL,
  requested_by_name text NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid NULL,
  reviewed_by_name text NULL,
  reviewed_at timestamptz NULL,
  review_notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reversal_requests_pending_payment
  ON public.payment_reversal_requests (payment_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.finance_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  student_id uuid NULL REFERENCES public.students(id) ON DELETE SET NULL,
  action text NOT NULL,
  amount numeric(12,2) NULL,
  previous_values jsonb NULL,
  new_values jsonb NULL,
  reason text NULL,
  actor_user_id uuid NULL,
  actor_name text NULL,
  actor_role text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_finance_audit_logs_created
  ON public.finance_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_finance_audit_logs_student
  ON public.finance_audit_logs (student_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.guard_immutable_finance_audit_logs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RAISE EXCEPTION 'finance_audit_logs is immutable and cannot be updated or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_immutable_finance_audit_logs ON public.finance_audit_logs;
CREATE TRIGGER trg_guard_immutable_finance_audit_logs
  BEFORE UPDATE OR DELETE ON public.finance_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_finance_audit_logs();

GRANT SELECT, INSERT, UPDATE ON TABLE public.payment_reversal_requests TO authenticated;
GRANT SELECT ON TABLE public.finance_audit_logs TO authenticated;

ALTER TABLE public.payment_reversal_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin and accountant manage reversal requests" ON public.payment_reversal_requests;
CREATE POLICY "Admin and accountant manage reversal requests"
  ON public.payment_reversal_requests FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'accountant'::app_role)
  );

DROP POLICY IF EXISTS "Admin and accountant view finance audit logs" ON public.finance_audit_logs;
CREATE POLICY "Admin and accountant view finance audit logs"
  ON public.finance_audit_logs FOR SELECT
  USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'accountant'::app_role)
  );

-- Attach realtime + updated_at triggers cleanly across finance tables
DO $$
DECLARE
  t text;
  fin_tables text[] := ARRAY[
    'fee_policy_config',
    'technology_fee_structure',
    'late_fine_rules',
    'board_final_exam_fees',
    'fees',
    'student_fees',
    'payments',
    'ledger_entries',
    'custom_invoices',
    'custom_invoice_assignments',
    'scholarships',
    'student_scholarships',
    'payment_reversal_requests',
    'finance_audit_logs'
  ];
BEGIN
  FOREACH t IN ARRAY fin_tables
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_notify_diet_realtime ON public.%I;', t);
    EXECUTE format(
      'CREATE TRIGGER trg_notify_diet_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.notify_diet_realtime();',
      t
    );
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS update_payment_reversal_requests_updated_at ON public.payment_reversal_requests;
CREATE TRIGGER update_payment_reversal_requests_updated_at
  BEFORE UPDATE ON public.payment_reversal_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Helper: internal audit writer
CREATE OR REPLACE FUNCTION public._append_finance_audit_log(
  _entity_type text,
  _entity_id uuid,
  _student_id uuid,
  _action text,
  _amount numeric,
  _previous jsonb,
  _next jsonb,
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor record;
BEGIN
  SELECT COALESCE(p.full_name, 'System') AS full_name, COALESCE(ur.role::text, 'staff') AS role_name
  INTO v_actor
  FROM public.profiles p
  LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
  WHERE p.user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.finance_audit_logs (
    entity_type, entity_id, student_id, action, amount,
    previous_values, new_values, reason,
    actor_user_id, actor_name, actor_role
  ) VALUES (
    _entity_type, _entity_id, _student_id, _action, _amount,
    _previous, _next, NULLIF(btrim(_reason), ''),
    auth.uid(), COALESCE(v_actor.full_name, 'System'), COALESCE(v_actor.role_name, 'staff')
  );
END;
$$;

-- 6. Atomic Payment Collection RPC (Row Lock + Duplicate Guard + Ledger Sync + Receipt)
CREATE OR REPLACE FUNCTION public.receive_student_payment(
  _student_fee_id uuid,
  _amount numeric,
  _payment_method text,
  _payment_date date DEFAULT CURRENT_DATE,
  _transaction_id text DEFAULT NULL,
  _bank_name text DEFAULT NULL,
  _notes text DEFAULT NULL,
  _idempotency_key text DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_sf public.student_fees;
  v_existing public.payments;
  v_payment public.payments;
  v_fee public.fees;
  v_stu_user_id uuid;
  v_profile_id uuid;
  v_outstanding numeric;
  v_new_paid numeric;
  v_new_status text;
  v_clean_txn text := NULLIF(btrim(_transaction_id), '');
  v_clean_key text := NULLIF(btrim(_idempotency_key), '');
  v_receipt text;
  v_ledger_cat text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin'::app_role)
     AND NOT public.has_role(auth.uid(), 'accountant'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized: only Admin or Accountant can collect student payments';
  END IF;

  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  -- Idempotent replay protection
  IF v_clean_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.payments
    WHERE idempotency_key = v_clean_key
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  -- Recompute late fines first before locking invoice row? Lock row immediately to serialize concurrent payments
  SELECT * INTO v_sf
  FROM public.student_fees
  WHERE id = _student_fee_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student invoice % not found', _student_fee_id;
  END IF;

  PERFORM public.recompute_student_late_fines(v_sf.student_id);

  SELECT * INTO v_sf
  FROM public.student_fees
  WHERE id = _student_fee_id
  FOR UPDATE;

  SELECT * INTO v_fee FROM public.fees WHERE id = v_sf.fee_id;

  IF v_sf.status IN ('paid', 'waived') THEN
    RAISE EXCEPTION 'This invoice is already marked as %', v_sf.status;
  END IF;

  v_outstanding := ROUND(
    GREATEST(0, COALESCE(v_sf.amount_due, 0) + COALESCE(v_sf.late_fine_amount, 0) - COALESCE(v_sf.amount_paid, 0)),
    2
  );

  IF ROUND(_amount, 2) > v_outstanding THEN
    RAISE EXCEPTION 'Payment amount (%) exceeds remaining balance (%)', ROUND(_amount, 2), v_outstanding;
  END IF;

  IF COALESCE(_payment_method, 'cash') <> 'cash' AND v_clean_txn IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.status = 'posted'
        AND p.payment_method <> 'cash'
        AND lower(btrim(p.transaction_id)) = lower(v_clean_txn)
    ) THEN
      RAISE EXCEPTION 'Duplicate payment blocked: transaction ID "%" has already been posted', v_clean_txn;
    END IF;
  END IF;

  v_profile_id := public.get_my_profile_id();
  v_receipt := format(
    'RCP-%s-%s',
    to_char(COALESCE(_payment_date, CURRENT_DATE), 'YYYYMMDD'),
    upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6))
  );

  INSERT INTO public.payments (
    student_fee_id, student_id, amount, payment_date, payment_method,
    transaction_id, bank_name, receipt_number, notes, recorded_by,
    status, idempotency_key
  ) VALUES (
    v_sf.id, v_sf.student_id, ROUND(_amount, 2), COALESCE(_payment_date, CURRENT_DATE),
    COALESCE(NULLIF(btrim(_payment_method), ''), 'cash'),
    v_clean_txn, NULLIF(btrim(_bank_name), ''), v_receipt, NULLIF(btrim(_notes), ''),
    v_profile_id, 'posted', v_clean_key
  )
  RETURNING * INTO v_payment;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO v_new_paid
  FROM public.payments p
  WHERE p.student_fee_id = v_sf.id AND p.status = 'posted';

  v_new_status := CASE
    WHEN v_new_paid >= (COALESCE(v_sf.amount_due, 0) + COALESCE(v_sf.late_fine_amount, 0)) THEN 'paid'
    WHEN v_new_paid > 0 THEN 'partial'
    ELSE v_sf.status
  END;

  UPDATE public.student_fees
  SET
    amount_paid = ROUND(v_new_paid, 2),
    status = v_new_status,
    paid_date = CASE WHEN v_new_status = 'paid' THEN COALESCE(_payment_date, CURRENT_DATE) ELSE paid_date END,
    payment_method = COALESCE(NULLIF(btrim(_payment_method), ''), payment_method),
    transaction_id = COALESCE(v_clean_txn, transaction_id),
    recorded_by = COALESCE(v_profile_id, recorded_by),
    updated_at = now()
  WHERE id = v_sf.id;

  v_ledger_cat := CASE COALESCE(v_sf.fee_category, v_fee.fee_type, 'student_fee')
    WHEN 'admission' THEN 'admission_fee'
    WHEN 'midterm' THEN 'exam_fee'
    WHEN 'board_final' THEN 'exam_fee'
    WHEN 'lab_dev' THEN 'lab_fee'
    ELSE 'student_fee'
  END;

  INSERT INTO public.ledger_entries (
    entry_date, entry_type, category, description, amount,
    reference_id, reference_type, recorded_by, voucher_number, payment_method, status
  ) VALUES (
    COALESCE(_payment_date, CURRENT_DATE),
    'revenue',
    v_ledger_cat,
    format('Fee Receipt %s — %s', v_receipt, COALESCE(v_fee.description, COALESCE(v_sf.fee_category, 'Student Fee'))),
    ROUND(_amount, 2),
    v_payment.id,
    'payment',
    v_profile_id,
    v_receipt,
    COALESCE(NULLIF(btrim(_payment_method), ''), 'cash'),
    'posted'
  );

  PERFORM public._append_finance_audit_log(
    'payment',
    v_payment.id,
    v_sf.student_id,
    'payment_posted',
    ROUND(_amount, 2),
    jsonb_build_object('amount_paid', v_sf.amount_paid, 'status', v_sf.status),
    jsonb_build_object('amount_paid', v_new_paid, 'status', v_new_status, 'receipt_number', v_receipt),
    COALESCE(_notes, format('Payment collected via %s', COALESCE(_payment_method, 'cash')))
  );

  SELECT p.user_id INTO v_stu_user_id
  FROM public.students s
  JOIN public.profiles p ON p.id = s.profile_id
  WHERE s.id = v_sf.student_id;

  IF v_stu_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, title, message, type, reference_id, reference_type, is_read, sent_at
    ) VALUES (
      v_stu_user_id,
      format('Payment Receipt %s', v_receipt),
      format('Received BDT %s towards %s. Invoice status: %s.', ROUND(_amount, 2), COALESCE(v_fee.description, 'Fee Invoice'), upper(v_new_status)),
      'general',
      v_payment.id,
      'payment',
      false,
      now()
    );
  END IF;

  RETURN v_payment;
END;
$$;

-- 7. Payment Reversal Request & Admin Execution Workflow
CREATE OR REPLACE FUNCTION public.request_payment_reversal(
  _payment_id uuid,
  _reason text
)
RETURNS public.payment_reversal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_pay public.payments;
  v_actor_name text;
  v_req public.payment_reversal_requests;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin'::app_role)
     AND NOT public.has_role(auth.uid(), 'accountant'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NULLIF(btrim(_reason), '') IS NULL THEN
    RAISE EXCEPTION 'A detailed reason is required to request a payment reversal';
  END IF;

  SELECT * INTO v_pay FROM public.payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment % not found', _payment_id;
  END IF;

  IF v_pay.status = 'reversed' THEN
    RAISE EXCEPTION 'This payment has already been reversed';
  END IF;

  SELECT COALESCE(full_name, 'Staff') INTO v_actor_name
  FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;

  INSERT INTO public.payment_reversal_requests (
    payment_id, student_fee_id, student_id, requested_amount,
    reason, status, requested_by, requested_by_name
  ) VALUES (
    v_pay.id, v_pay.student_fee_id, v_pay.student_id, v_pay.amount,
    btrim(_reason), 'pending', auth.uid(), COALESCE(v_actor_name, 'Staff')
  )
  RETURNING * INTO v_req;

  PERFORM public._append_finance_audit_log(
    'payment_reversal_request',
    v_req.id,
    v_pay.student_id,
    'reversal_requested',
    v_pay.amount,
    jsonb_build_object('payment_status', v_pay.status),
    jsonb_build_object('request_status', 'pending'),
    btrim(_reason)
  );

  RETURN v_req;
END;
$$;

CREATE OR REPLACE FUNCTION public.reverse_student_payment(
  _payment_id uuid,
  _reason text
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_cfg public.fee_policy_config;
  v_is_admin boolean := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_acc boolean := public.has_role(auth.uid(), 'accountant'::app_role);
  v_pay public.payments;
  v_sf public.student_fees;
  v_new_paid numeric;
  v_new_status text;
  v_stu_user_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_cfg FROM public.fee_policy_config LIMIT 1;

  IF NOT v_is_admin AND NOT (v_is_acc AND COALESCE(v_cfg.allow_accountant_reverse_payment, false)) THEN
    RAISE EXCEPTION 'Only Admin can approve and execute payment reversals unless explicitly enabled in Fee Policy';
  END IF;

  IF NULLIF(btrim(_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Reversal reason is mandatory';
  END IF;

  SELECT * INTO v_pay FROM public.payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment % not found', _payment_id;
  END IF;

  IF v_pay.status = 'reversed' THEN
    RAISE EXCEPTION 'Payment % is already reversed', _payment_id;
  END IF;

  SELECT * INTO v_sf FROM public.student_fees WHERE id = v_pay.student_fee_id FOR UPDATE;

  UPDATE public.payments
  SET
    status = 'reversed',
    reversed_by = auth.uid(),
    reversed_at = now(),
    reversal_reason = btrim(_reason)
  WHERE id = v_pay.id
  RETURNING * INTO v_pay;

  SELECT COALESCE(SUM(p.amount), 0)
  INTO v_new_paid
  FROM public.payments p
  WHERE p.student_fee_id = v_sf.id AND p.status = 'posted';

  v_new_status := CASE
    WHEN v_new_paid >= (COALESCE(v_sf.amount_due, 0) + COALESCE(v_sf.late_fine_amount, 0)) THEN 'paid'
    WHEN v_new_paid > 0 THEN 'partial'
    WHEN v_sf.due_date IS NOT NULL AND v_sf.due_date < CURRENT_DATE THEN 'overdue'
    ELSE 'pending'
  END;

  UPDATE public.student_fees
  SET
    amount_paid = ROUND(v_new_paid, 2),
    status = v_new_status,
    paid_date = CASE WHEN v_new_status = 'paid' THEN paid_date ELSE NULL END,
    updated_at = now()
  WHERE id = v_sf.id;

  -- Mark linked ledger revenue entry voided so cash reports immediately subtract the reversed receipt
  UPDATE public.ledger_entries
  SET
    status = 'voided',
    voided_by = auth.uid(),
    voided_at = now(),
    void_reason = format('Reversed payment %s: %s', COALESCE(v_pay.receipt_number, v_pay.id::text), btrim(_reason)),
    updated_at = now()
  WHERE reference_type = 'payment'
    AND reference_id = v_pay.id
    AND status = 'posted';

  PERFORM public._append_finance_audit_log(
    'payment',
    v_pay.id,
    v_pay.student_id,
    'payment_reversed',
    v_pay.amount,
    jsonb_build_object('status', 'posted', 'invoice_paid', v_sf.amount_paid, 'invoice_status', v_sf.status),
    jsonb_build_object('status', 'reversed', 'invoice_paid', v_new_paid, 'invoice_status', v_new_status),
    btrim(_reason)
  );

  SELECT p.user_id INTO v_stu_user_id
  FROM public.students s
  JOIN public.profiles p ON p.id = s.profile_id
  WHERE s.id = v_pay.student_id;

  IF v_stu_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, title, message, type, reference_id, reference_type, is_read, sent_at
    ) VALUES (
      v_stu_user_id,
      format('Payment Reversed (%s)', COALESCE(v_pay.receipt_number, 'Receipt')),
      format('Payment of BDT %s was reversed (%s). Updated invoice balance restored.', v_pay.amount, btrim(_reason)),
      'general',
      v_pay.id,
      'payment_reversal',
      false,
      now()
    );
  END IF;

  RETURN v_pay;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_payment_reversal(
  _request_id uuid,
  _decision text,
  _notes text DEFAULT NULL
)
RETURNS public.payment_reversal_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_req public.payment_reversal_requests;
  v_actor_name text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only Admin can approve or reject payment reversal requests';
  END IF;

  IF _decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid reversal review decision: %', _decision;
  END IF;

  SELECT * INTO v_req FROM public.payment_reversal_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reversal request % not found', _request_id;
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Reversal request has already been reviewed (%)', v_req.status;
  END IF;

  SELECT COALESCE(full_name, 'Admin') INTO v_actor_name
  FROM public.profiles WHERE user_id = auth.uid() LIMIT 1;

  IF _decision = 'approved' THEN
    PERFORM public.reverse_student_payment(
      v_req.payment_id,
      COALESCE(NULLIF(btrim(_notes), ''), v_req.reason)
    );
  END IF;

  UPDATE public.payment_reversal_requests
  SET
    status = _decision,
    reviewed_by = auth.uid(),
    reviewed_by_name = COALESCE(v_actor_name, 'Admin'),
    reviewed_at = now(),
    review_notes = NULLIF(btrim(_notes), ''),
    updated_at = now()
  WHERE id = v_req.id
  RETURNING * INTO v_req;

  IF _decision = 'rejected' THEN
    PERFORM public._append_finance_audit_log(
      'payment_reversal_request',
      v_req.id,
      v_req.student_id,
      'reversal_rejected',
      v_req.requested_amount,
      jsonb_build_object('status', 'pending'),
      jsonb_build_object('status', 'rejected'),
      COALESCE(_notes, 'Reversal request declined by Admin')
    );
  END IF;

  RETURN v_req;
END;
$$;

-- 8. Fee Waiver Adjustment RPC + Institutional Expense & Void RPCs
CREATE OR REPLACE FUNCTION public.apply_student_fee_waiver(
  _student_fee_id uuid,
  _waiver_percentage numeric,
  _reason text
)
RETURNS public.student_fees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_cfg public.fee_policy_config;
  v_sf public.student_fees;
  v_base numeric;
  v_new_due numeric;
  v_new_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_cfg FROM public.fee_policy_config LIMIT 1;
  IF NOT public.has_role(auth.uid(), 'admin'::app_role)
     AND NOT (public.has_role(auth.uid(), 'accountant'::app_role) AND COALESCE(v_cfg.allow_accountant_apply_waiver, false)) THEN
    RAISE EXCEPTION 'Only Admin can apply invoice waivers unless enabled in Fee Policy';
  END IF;

  IF _waiver_percentage < 0 OR _waiver_percentage > 100 THEN
    RAISE EXCEPTION 'Waiver percentage must be between 0 and 100';
  END IF;
  IF NULLIF(btrim(_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Waiver reason is required';
  END IF;

  SELECT * INTO v_sf FROM public.student_fees WHERE id = _student_fee_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student invoice % not found', _student_fee_id;
  END IF;

  v_base := COALESCE(v_sf.original_amount, v_sf.amount_due);
  v_new_due := ROUND(v_base * (1.0 - (_waiver_percentage / 100.0)), 2);

  IF v_new_due + COALESCE(v_sf.late_fine_amount, 0) < COALESCE(v_sf.amount_paid, 0) THEN
    RAISE EXCEPTION 'Net due after waiver (%) cannot be less than already paid (%). Reverse excess payment first.', v_new_due, v_sf.amount_paid;
  END IF;

  v_new_status := CASE
    WHEN _waiver_percentage = 100 AND COALESCE(v_sf.late_fine_amount, 0) = 0 THEN 'waived'
    WHEN COALESCE(v_sf.amount_paid, 0) >= (v_new_due + COALESCE(v_sf.late_fine_amount, 0)) THEN 'paid'
    WHEN COALESCE(v_sf.amount_paid, 0) > 0 THEN 'partial'
    WHEN v_sf.due_date IS NOT NULL AND v_sf.due_date < CURRENT_DATE THEN 'overdue'
    ELSE 'pending'
  END;

  UPDATE public.student_fees
  SET
    original_amount = v_base,
    waiver_percentage = _waiver_percentage,
    amount_due = v_new_due,
    status = v_new_status,
    updated_at = now()
  WHERE id = v_sf.id
  RETURNING * INTO v_sf;

  PERFORM public._append_finance_audit_log(
    'student_fee',
    v_sf.id,
    v_sf.student_id,
    'waiver_applied',
    v_new_due,
    jsonb_build_object('original_amount', v_base, 'previous_waiver', v_sf.waiver_percentage),
    jsonb_build_object('waiver_percentage', _waiver_percentage, 'amount_due', v_new_due, 'status', v_new_status),
    btrim(_reason)
  );

  RETURN v_sf;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_institutional_expense(
  _category text,
  _amount numeric,
  _entry_date date,
  _vendor_or_payee text,
  _payment_method text,
  _voucher_number text DEFAULT NULL,
  _description text DEFAULT NULL
)
RETURNS public.ledger_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_entry public.ledger_entries;
  v_voucher text;
  v_profile_id uuid := public.get_my_profile_id();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin'::app_role)
     AND NOT public.has_role(auth.uid(), 'accountant'::app_role) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Expense amount must be greater than zero';
  END IF;
  IF NULLIF(btrim(_category), '') IS NULL THEN
    RAISE EXCEPTION 'Expense category is required';
  END IF;

  v_voucher := COALESCE(
    NULLIF(btrim(_voucher_number), ''),
    format('EXP-%s-%s', to_char(COALESCE(_entry_date, CURRENT_DATE), 'YYYYMMDD'), upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 5)))
  );

  INSERT INTO public.ledger_entries (
    entry_date, entry_type, category, description, amount,
    voucher_number, vendor_or_payee, payment_method, status, recorded_by
  ) VALUES (
    COALESCE(_entry_date, CURRENT_DATE), 'expense', btrim(_category), NULLIF(btrim(_description), ''),
    ROUND(_amount, 2), v_voucher, NULLIF(btrim(_vendor_or_payee), ''),
    COALESCE(NULLIF(btrim(_payment_method), ''), 'cash'), 'posted', v_profile_id
  )
  RETURNING * INTO v_entry;

  PERFORM public._append_finance_audit_log(
    'ledger_entry',
    v_entry.id,
    NULL,
    'expense_recorded',
    v_entry.amount,
    NULL,
    jsonb_build_object('category', v_entry.category, 'voucher_number', v_voucher, 'vendor', _vendor_or_payee),
    COALESCE(_description, format('Institutional expense recorded (%s)', v_voucher))
  );

  RETURN v_entry;
END;
$$;

CREATE OR REPLACE FUNCTION public.void_ledger_entry(
  _entry_id uuid,
  _reason text
)
RETURNS public.ledger_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_entry public.ledger_entries;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only Admin can void posted ledger entries';
  END IF;

  IF NULLIF(btrim(_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Void reason is mandatory';
  END IF;

  SELECT * INTO v_entry FROM public.ledger_entries WHERE id = _entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ledger entry % not found', _entry_id;
  END IF;
  IF v_entry.status = 'voided' THEN
    RAISE EXCEPTION 'Ledger entry is already voided';
  END IF;
  IF v_entry.reference_type = 'payment' AND EXISTS (
    SELECT 1 FROM public.payments p WHERE p.id = v_entry.reference_id AND p.status = 'posted'
  ) THEN
    RAISE EXCEPTION 'Cannot void a ledger entry tied to an active payment. Reverse the payment receipt instead.';
  END IF;

  UPDATE public.ledger_entries
  SET
    status = 'voided',
    voided_by = auth.uid(),
    voided_at = now(),
    void_reason = btrim(_reason),
    updated_at = now()
  WHERE id = v_entry.id
  RETURNING * INTO v_entry;

  PERFORM public._append_finance_audit_log(
    'ledger_entry',
    v_entry.id,
    NULL,
    'ledger_entry_voided',
    v_entry.amount,
    jsonb_build_object('status', 'posted'),
    jsonb_build_object('status', 'voided'),
    btrim(_reason)
  );

  RETURN v_entry;
END;
$$;

-- 9. Upgrade generate_semester_fees to apply configured scholarships cleanly & bulk billing + custom invoice RPCs
CREATE OR REPLACE FUNCTION public.generate_semester_fees(_student_id uuid, _semester integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_code text;
  v_struct record;
  v_cfg record;
  v_stu record;
  v_admission_date date;
  v_sem_start date;
  v_year text;
  v_inserted int := 0;
  v_fee_id uuid;
  v_existing int;
  v_month int;
  v_due date;
  v_board record;
  v_waiver_pct numeric := 0;
  v_monthly_net numeric;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'accountant'::app_role)) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF _semester < 1 OR _semester > 8 THEN
    RAISE EXCEPTION 'Semester must be 1..8';
  END IF;

  v_code := public.resolve_student_tech_code(_student_id);
  IF v_code IS NULL THEN RAISE EXCEPTION 'Could not resolve technology'; END IF;

  SELECT * INTO v_struct FROM public.technology_fee_structure WHERE technology_code = v_code;
  IF NOT FOUND THEN RAISE EXCEPTION 'No fee structure for tech %', v_code; END IF;

  SELECT * INTO v_cfg FROM public.fee_policy_config LIMIT 1;
  SELECT id, admission_date, admission_gpa, is_golden_a_plus INTO v_stu
  FROM public.students WHERE id = _student_id;

  v_admission_date := COALESCE(v_stu.admission_date, CURRENT_DATE);
  v_sem_start := v_admission_date + ((_semester - 1) * 180);
  v_year := to_char(v_sem_start, 'YYYY');

  SELECT COUNT(*) INTO v_existing
  FROM public.student_fees
  WHERE student_id = _student_id
    AND semester_number = _semester
    AND fee_category IN ('semester', 'monthly', 'midterm', 'board_final', 'special_course');
  IF v_existing > 0 THEN
    RETURN 0;
  END IF;

  -- Check configurable automatic scholarship waiver on monthly tuition
  IF COALESCE(v_cfg.auto_apply_scholarship_on_billing, true) THEN
    SELECT ss.applied_percentage INTO v_waiver_pct
    FROM public.student_scholarships ss
    WHERE ss.student_id = _student_id AND ss.status = 'approved'
    ORDER BY ss.applied_percentage DESC
    LIMIT 1;

    IF v_waiver_pct IS NULL AND COALESCE(v_stu.admission_gpa, 0) > 0 THEN
      IF COALESCE(v_stu.is_golden_a_plus, false) AND v_stu.admission_gpa >= 5.0 THEN
        SELECT s.waiver_percentage INTO v_waiver_pct
        FROM public.scholarships s
        WHERE s.is_active = true AND (lower(s.name) LIKE '%golden%' OR s.waiver_percentage = 100)
        ORDER BY s.waiver_percentage DESC LIMIT 1;
      END IF;
      IF v_waiver_pct IS NULL THEN
        SELECT s.waiver_percentage INTO v_waiver_pct
        FROM public.scholarships s
        WHERE s.is_active = true
          AND lower(s.name) NOT LIKE '%golden%'
          AND v_stu.admission_gpa >= s.min_gpa
          AND v_stu.admission_gpa <= s.max_gpa
        ORDER BY s.waiver_percentage DESC LIMIT 1;
      END IF;
    END IF;
    v_waiver_pct := COALESCE(v_waiver_pct, 0);
  END IF;

  -- Semester fee
  v_due := date_trunc('month', v_sem_start)::date + (v_cfg.semester_fee_due_day - 1);
  INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
  VALUES (v_code, _semester, 'semester', v_struct.semester_fee, 'Semester Fee ' || _semester, v_year, v_due)
  RETURNING id INTO v_fee_id;
  INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
  VALUES (_student_id, v_fee_id, v_struct.semester_fee, v_struct.semester_fee, v_due, 'pending', 'semester', _semester);
  v_inserted := v_inserted + 1;

  -- 6 monthly tuitions (scholarship waiver applies to monthly tuition per DIET policy)
  v_monthly_net := ROUND(v_struct.monthly_fee * (1.0 - (v_waiver_pct / 100.0)), 2);
  FOR v_month IN 1..6 LOOP
    v_due := date_trunc('month', v_sem_start + ((v_month - 1) * 30))::date + (v_cfg.monthly_fee_due_day - 1);
    INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
    VALUES (v_code, _semester, 'monthly', v_struct.monthly_fee,
            'Monthly Tuition (Sem ' || _semester || ' Month ' || v_month || ')', v_year, v_due)
    RETURNING id INTO v_fee_id;
    INSERT INTO public.student_fees (
      student_id, fee_id, amount_due, original_amount, waiver_percentage,
      due_date, status, fee_category, semester_number, month_number
    ) VALUES (
      _student_id, v_fee_id, v_monthly_net, v_struct.monthly_fee, v_waiver_pct,
      v_due, CASE WHEN v_monthly_net = 0 THEN 'waived' ELSE 'pending' END, 'monthly', _semester, ((_semester - 1) * 6) + v_month
    );
    v_inserted := v_inserted + 1;
  END LOOP;

  -- Midterm
  v_due := v_sem_start + 90;
  INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
  VALUES (v_code, _semester, 'midterm', v_struct.midterm_fee, 'Mid-Term Exam Fee (Sem ' || _semester || ')', v_year, v_due)
  RETURNING id INTO v_fee_id;
  INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
  VALUES (_student_id, v_fee_id, v_struct.midterm_fee, v_struct.midterm_fee, v_due, 'pending', 'midterm', _semester);
  v_inserted := v_inserted + 1;

  -- Special course installment
  IF _semester = ANY (v_cfg.special_course_semesters) THEN
    DECLARE v_sc_amt numeric := ROUND(v_struct.special_course_total / GREATEST(1, v_struct.special_course_installments), 2);
    BEGIN
      v_due := v_sem_start + 150;
      INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
      VALUES (v_code, _semester, 'special_course', v_sc_amt, 'Special Course Installment (' || _semester || '/' || v_struct.special_course_installments || ')', v_year, v_due)
      RETURNING id INTO v_fee_id;
      INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
      VALUES (_student_id, v_fee_id, v_sc_amt, v_sc_amt, v_due, 'pending', 'special_course', _semester);
      v_inserted := v_inserted + 1;
    END;
  END IF;

  -- Board final (configured row or policy default when board fee exists)
  SELECT * INTO v_board FROM public.board_final_exam_fees
  WHERE technology_code = v_code AND semester = _semester
    AND (academic_year = v_year OR academic_year IS NULL)
    AND is_active = true
  ORDER BY academic_year NULLS LAST LIMIT 1;
  IF FOUND THEN
    v_due := COALESCE(v_board.due_date, v_sem_start + 160);
    INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, academic_year, deadline)
    VALUES (v_code, _semester, 'board_final', v_board.amount, 'Board Final Exam Fee (Sem ' || _semester || ')', v_year, v_due)
    RETURNING id INTO v_fee_id;
    INSERT INTO public.student_fees (student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number)
    VALUES (_student_id, v_fee_id, v_board.amount, v_board.amount, v_due, 'pending', 'board_final', _semester);
    v_inserted := v_inserted + 1;
  END IF;

  RETURN v_inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public.bulk_generate_cohort_semester_fees(
  _technology_code text,
  _semester integer,
  _batch text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_stu record;
  v_cnt integer := 0;
  v_fees_created integer := 0;
  v_one integer;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'accountant'::app_role)) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  FOR v_stu IN
    SELECT DISTINCT st.id
    FROM public.students st
    LEFT JOIN public.student_term_enrollments ste
      ON ste.student_id = st.id AND ste.status = 'active'
    WHERE COALESCE(st.is_deleted, false) = false
      AND COALESCE(ste.technology_code, public.resolve_student_tech_code(st.id)) = _technology_code
      AND COALESCE(ste.semester, st.semester) = _semester
      AND (_batch IS NULL OR btrim(_batch) = '' OR st.batch = btrim(_batch))
  LOOP
    v_one := public.generate_semester_fees(v_stu.id, _semester);
    v_cnt := v_cnt + 1;
    v_fees_created := v_fees_created + COALESCE(v_one, 0);
  END LOOP;

  RETURN jsonb_build_object('processed_students', v_cnt, 'fees_created', v_fees_created);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_and_assign_custom_invoice(
  _title text,
  _description text,
  _category text,
  _amount numeric,
  _due_date date,
  _technology_code text,
  _semester integer,
  _batch text,
  _student_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_inv_id uuid;
  v_stu_id uuid;
  v_stu record;
  v_fee_id uuid;
  v_sf_id uuid;
  v_code text;
  v_assigned integer := 0;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'accountant'::app_role)) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF _student_ids IS NULL OR array_length(_student_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'At least one student is required';
  END IF;

  INSERT INTO public.custom_invoices (
    title, description, category, amount, due_date, technology_code, semester, batch, created_by
  ) VALUES (
    btrim(_title), NULLIF(btrim(_description), ''), _category, ROUND(_amount, 2), _due_date,
    NULLIF(btrim(_technology_code), ''), _semester, NULLIF(btrim(_batch), ''), auth.uid()
  )
  RETURNING id INTO v_inv_id;

  FOREACH v_stu_id IN ARRAY _student_ids
  LOOP
    SELECT s.id, s.semester, p.user_id INTO v_stu
    FROM public.students s
    LEFT JOIN public.profiles p ON p.id = s.profile_id
    WHERE s.id = v_stu_id AND COALESCE(s.is_deleted, false) = false;
    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_code := COALESCE(public.resolve_student_tech_code(v_stu_id), '00');

    INSERT INTO public.fees (technology_code, semester, fee_type, amount, description, deadline)
    VALUES (v_code, COALESCE(v_stu.semester, 0), 'custom', ROUND(_amount, 2), btrim(_title), _due_date)
    RETURNING id INTO v_fee_id;

    INSERT INTO public.student_fees (
      student_id, fee_id, amount_due, original_amount, due_date, status, fee_category, semester_number
    ) VALUES (
      v_stu.id, v_fee_id, ROUND(_amount, 2), ROUND(_amount, 2), _due_date, 'pending', 'custom', v_stu.semester
    )
    RETURNING id INTO v_sf_id;

    INSERT INTO public.custom_invoice_assignments (invoice_id, student_id, student_fee_id)
    VALUES (v_inv_id, v_stu.id, v_sf_id);

    IF v_stu.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (
        user_id, title, message, type, reference_id, reference_type, is_read, sent_at
      ) VALUES (
        v_stu.user_id,
        format('New Fee Invoice: %s', btrim(_title)),
        format('Amount due: BDT %s%s.', ROUND(_amount, 2), CASE WHEN _due_date IS NOT NULL THEN format(' (Due %s)', _due_date) ELSE '' END),
        'general',
        v_sf_id,
        'custom_invoice',
        false,
        now()
      );
    END IF;

    v_assigned := v_assigned + 1;
  END LOOP;

  PERFORM public._append_finance_audit_log(
    'custom_invoice',
    v_inv_id,
    NULL,
    'custom_invoice_assigned',
    ROUND(_amount * v_assigned, 2),
    NULL,
    jsonb_build_object('title', btrim(_title), 'assigned_students', v_assigned, 'per_student', ROUND(_amount, 2)),
    format('Custom invoice "%s" assigned to %s student(s)', btrim(_title), v_assigned)
  );

  RETURN jsonb_build_object('invoice_id', v_inv_id, 'assigned', v_assigned);
END;
$$;

-- 10. Sync evaluate_exam_session_eligibility with configurable fee_policy_config
CREATE OR REPLACE FUNCTION public.evaluate_exam_session_eligibility(
  _exam_session_id uuid,
  _technology_code text DEFAULT NULL,
  _semester integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_session public.exam_sessions;
  v_fee_cfg public.fee_policy_config;
  v_is_admin boolean;
  v_is_hod boolean;
  v_target_tech text;
  v_target_sem integer;
  v_stu record;
  v_policy record;
  v_min_att numeric(5,2);
  v_present numeric;
  v_eff_total numeric;
  v_att_pct numeric(5,2);
  v_total_due numeric(10,2);
  v_has_restricted boolean;
  v_reasons text[];
  v_existing public.exam_eligibility;
  v_eligible boolean;
  v_status text;
  v_admit text;
  v_issued_at timestamptz;
  v_evaluated integer := 0;
  v_cnt_eligible integer := 0;
  v_cnt_provisional integer := 0;
  v_cnt_ineligible integer := 0;
  v_max_allowed_due numeric(10,2);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_session FROM public.exam_sessions WHERE id = _exam_session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exam session % not found', _exam_session_id;
  END IF;

  SELECT * INTO v_fee_cfg FROM public.fee_policy_config LIMIT 1;
  v_max_allowed_due := COALESCE(v_fee_cfg.exam_clearance_max_allowed_due, 0);

  v_target_tech := COALESCE(NULLIF(btrim(_technology_code), ''), v_session.technology_code);
  v_target_sem := COALESCE(_semester, v_session.semester);

  v_is_admin := public.has_role(auth.uid(), 'admin'::app_role);
  v_is_hod := public.has_role(auth.uid(), 'hod'::app_role);

  IF NOT v_is_admin THEN
    IF NOT v_is_hod THEN
      RAISE EXCEPTION 'Only Admin or HOD can evaluate exam eligibility';
    END IF;
    IF v_target_tech IS NULL THEN
      v_target_tech := public.get_my_hod_technology_code();
    END IF;
    IF NOT public.is_hod_for_tech(v_target_tech) THEN
      RAISE EXCEPTION 'HOD is restricted to evaluating eligibility within their own department';
    END IF;
  END IF;

  FOR v_stu IN
    SELECT
      st.id AS student_id,
      st.roll_number,
      ste.technology_code,
      ste.semester,
      ste.batch_id,
      ste.section_id
    FROM public.students st
    JOIN public.student_term_enrollments ste ON ste.student_id = st.id
    WHERE COALESCE(st.is_deleted, false) = false
      AND ste.status = 'active'
      AND (v_session.session_id IS NULL OR ste.session_id = v_session.session_id)
      AND (v_target_tech IS NULL OR ste.technology_code = v_target_tech)
      AND (v_target_sem IS NULL OR ste.semester = v_target_sem)
  LOOP
    PERFORM public.recompute_student_late_fines(v_stu.student_id);

    SELECT * INTO v_policy
    FROM public.attendance_policies ap
    WHERE ap.is_active = true
      AND (ap.technology_code IS NULL OR ap.technology_code = v_stu.technology_code)
      AND (ap.semester IS NULL OR ap.semester = v_stu.semester)
    ORDER BY
      (ap.technology_code IS NOT NULL) DESC,
      (ap.semester IS NOT NULL) DESC,
      ap.created_at DESC
    LIMIT 1;

    v_min_att := COALESCE(v_session.min_attendance_override, v_policy.min_attendance_percentage, 80.00);

    SELECT
      COALESCE(SUM(
        CASE
          WHEN a.status = 'present' THEN 1.0
          WHEN a.status = 'late' AND COALESCE(v_policy.count_late_as_present, true) THEN COALESCE(v_policy.late_weight, 1.0)
          WHEN a.status IN ('excused', 'leave') AND COALESCE(v_policy.count_excused_as_present, false) THEN 1.0
          ELSE 0.0
        END
      ), 0),
      COALESCE(COUNT(*) FILTER (
        WHERE NOT (
          COALESCE(v_policy.exclude_excused_from_total, true)
          AND NOT COALESCE(v_policy.count_excused_as_present, false)
          AND a.status IN ('excused', 'leave')
        )
      ), 0)
    INTO v_present, v_eff_total
    FROM public.attendance a
    WHERE a.student_id = v_stu.student_id
      AND (a.semester IS NULL OR a.semester = v_stu.semester);

    IF v_eff_total > 0 THEN
      v_att_pct := ROUND((v_present / v_eff_total) * 100, 1);
    ELSE
      v_att_pct := NULL;
    END IF;

    SELECT
      COALESCE(SUM(GREATEST(0, sf.amount_due + COALESCE(sf.late_fine_amount, 0) - sf.amount_paid)), 0),
      BOOL_OR(COALESCE(sf.is_restricted, false) AND sf.status NOT IN ('paid', 'waived'))
    INTO v_total_due, v_has_restricted
    FROM public.student_fees sf
    WHERE sf.student_id = v_stu.student_id
      AND sf.status NOT IN ('paid', 'waived');

    v_reasons := ARRAY[]::text[];
    IF v_session.require_attendance_clearance AND v_att_pct IS NOT NULL AND v_att_pct < v_min_att THEN
      v_reasons := array_append(
        v_reasons,
        format('Attendance %s%% is below required %s%%', v_att_pct, v_min_att)
      );
    END IF;

    IF v_session.require_fee_clearance
       AND COALESCE(v_fee_cfg.require_fee_clearance_for_exams, true)
       AND (COALESCE(v_has_restricted, false) OR COALESCE(v_total_due, 0) > v_max_allowed_due) THEN
      v_reasons := array_append(
        v_reasons,
        CASE
          WHEN COALESCE(v_total_due, 0) > v_max_allowed_due
            THEN format('Outstanding dues of BDT %s exceed exam clearance limit BDT %s', ROUND(v_total_due, 0), ROUND(v_max_allowed_due, 0))
          ELSE 'Fee restriction flag active'
        END
      );
    END IF;

    SELECT * INTO v_existing
    FROM public.exam_eligibility ee
    WHERE ee.exam_session_id = _exam_session_id
      AND ee.student_id = v_stu.student_id;

    IF FOUND AND v_existing.override_by IS NOT NULL THEN
      v_eligible := v_existing.is_eligible;
      v_status := v_existing.eligibility_status;
      IF v_existing.override_reason IS NOT NULL THEN
        v_reasons := array_append(v_reasons, format('Manual override: %s', v_existing.override_reason));
      END IF;
    ELSE
      v_eligible := (array_length(v_reasons, 1) IS NULL);
      v_status := CASE WHEN v_eligible THEN 'eligible' ELSE 'ineligible' END;
    END IF;

    IF v_eligible THEN
      v_admit := COALESCE(
        v_existing.admit_card_number,
        format(
          'ADM-%s-S%s-%s-%s',
          upper(v_stu.technology_code),
          v_stu.semester,
          to_char(v_session.start_date, 'YYYY'),
          upper(COALESCE(NULLIF(regexp_replace(v_stu.roll_number, '[^A-Za-z0-9]', '', 'g'), ''), substring(v_stu.student_id::text, 1, 6)))
        ) || '-' || upper(substring(_exam_session_id::text, 1, 4))
      );
      v_issued_at := COALESCE(v_existing.admit_card_issued_at, now());
    ELSE
      v_admit := NULL;
      v_issued_at := NULL;
    END IF;

    INSERT INTO public.exam_eligibility (
      exam_session_id, student_id, technology_code, semester, batch_id, section_id,
      attendance_percentage, min_attendance_required, fee_cleared, total_due,
      is_eligible, eligibility_status, ineligibility_reasons,
      admit_card_number, admit_card_issued_at, evaluated_at
    ) VALUES (
      _exam_session_id, v_stu.student_id, v_stu.technology_code, v_stu.semester, v_stu.batch_id, v_stu.section_id,
      v_att_pct, v_min_att, (NOT COALESCE(v_has_restricted, false) AND COALESCE(v_total_due, 0) <= v_max_allowed_due), COALESCE(v_total_due, 0),
      v_eligible, v_status, v_reasons,
      v_admit, v_issued_at, now()
    )
    ON CONFLICT (exam_session_id, student_id) DO UPDATE
    SET
      technology_code = EXCLUDED.technology_code,
      semester = EXCLUDED.semester,
      batch_id = EXCLUDED.batch_id,
      section_id = EXCLUDED.section_id,
      attendance_percentage = EXCLUDED.attendance_percentage,
      min_attendance_required = EXCLUDED.min_attendance_required,
      fee_cleared = EXCLUDED.fee_cleared,
      total_due = EXCLUDED.total_due,
      is_eligible = EXCLUDED.is_eligible,
      eligibility_status = EXCLUDED.eligibility_status,
      ineligibility_reasons = EXCLUDED.ineligibility_reasons,
      admit_card_number = EXCLUDED.admit_card_number,
      admit_card_issued_at = EXCLUDED.admit_card_issued_at,
      evaluated_at = now(),
      updated_at = now();

    v_evaluated := v_evaluated + 1;
    IF v_status = 'eligible' THEN
      v_cnt_eligible := v_cnt_eligible + 1;
    ELSIF v_status = 'provisional' THEN
      v_cnt_provisional := v_cnt_provisional + 1;
    ELSE
      v_cnt_ineligible := v_cnt_ineligible + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'evaluated', v_evaluated,
    'eligible', v_cnt_eligible,
    'provisional', v_cnt_provisional,
    'ineligible', v_cnt_ineligible
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.receive_student_payment(uuid, numeric, text, date, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_payment_reversal(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_student_payment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_payment_reversal(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_student_fee_waiver(uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_institutional_expense(text, numeric, date, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.void_ledger_entry(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_semester_fees(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bulk_generate_cohort_semester_fees(text, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_and_assign_custom_invoice(text, text, text, numeric, date, text, integer, text, uuid[]) TO authenticated;

-- 11) Accountant read access to active students & cohort enrollments for billing, search & clearance verification
DROP POLICY IF EXISTS "Accountants can view active students" ON public.students;
CREATE POLICY "Accountants can view active students"
  ON public.students FOR SELECT
  USING (
    public.has_role(auth.uid(), 'accountant'::app_role)
    AND COALESCE(is_deleted, false) = false
  );

DROP POLICY IF EXISTS "Accountants can view student term enrollments" ON public.student_term_enrollments;
CREATE POLICY "Accountants can view student term enrollments"
  ON public.student_term_enrollments FOR SELECT
  USING (
    public.has_role(auth.uid(), 'accountant'::app_role)
  );
