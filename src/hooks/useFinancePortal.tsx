import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { DEFAULT_FEE_POLICY, type FeePolicyConfig } from '@/lib/finance-utils';

type RpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

export interface PaymentRecord {
  id: string;
  student_fee_id: string;
  student_id: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  transaction_id: string | null;
  bank_name: string | null;
  receipt_number: string | null;
  notes: string | null;
  status: 'posted' | 'reversed';
  reversed_at: string | null;
  reversal_reason: string | null;
  created_at: string;
  student_name?: string;
  roll_number?: string;
  registration_number?: string | null;
  technology?: string;
  semester?: number | null;
  fee_description?: string | null;
  fee_category?: string | null;
}

export interface PaymentReversalRequestRecord {
  id: string;
  payment_id: string;
  student_fee_id: string;
  student_id: string;
  requested_amount: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_by_name: string | null;
  requested_at: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  receipt_number?: string | null;
  student_name?: string;
  roll_number?: string;
}

export interface FinanceAuditLogRecord {
  id: string;
  entity_type: string;
  entity_id: string;
  student_id: string | null;
  action: string;
  amount: number | null;
  reason: string | null;
  actor_name: string | null;
  actor_role: string | null;
  created_at: string;
}

export function useFeePolicy() {
  const [policy, setPolicy] = useState<FeePolicyConfig>(DEFAULT_FEE_POLICY);
  const [loading, setLoading] = useState(true);

  const fetchPolicy = useCallback(async () => {
    try {
      const { data } = await supabase.from('fee_policy_config').select('*').limit(1).maybeSingle();
      if (data) {
        setPolicy({
          id: data.id,
          semester_fee_due_day: data.semester_fee_due_day,
          monthly_fee_due_day: data.monthly_fee_due_day,
          special_course_semesters: data.special_course_semesters || [1, 2, 3, 4],
          default_board_final_fee: Number(data.default_board_final_fee),
          restrict_marks_on_overdue: Boolean(data.restrict_marks_on_overdue),
          require_fee_clearance_for_exams: Boolean(data.require_fee_clearance_for_exams),
          exam_clearance_max_allowed_due: Number(data.exam_clearance_max_allowed_due ?? 0),
          auto_apply_scholarship_on_billing: Boolean(data.auto_apply_scholarship_on_billing),
          allow_accountant_apply_waiver: Boolean(data.allow_accountant_apply_waiver),
          allow_accountant_reverse_payment: Boolean(data.allow_accountant_reverse_payment),
          allow_accountant_edit_fee_catalog: Boolean(data.allow_accountant_edit_fee_catalog),
          policy_notes: data.policy_notes,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPolicy();
  }, [fetchPolicy]);

  useLiveSync(['fees'], fetchPolicy);

  const updatePolicy = useCallback(
    async (updates: Partial<FeePolicyConfig>) => {
      if (!policy.id) throw new Error('Fee policy record not initialized');
      const { error } = await supabase
        .from('fee_policy_config')
        .update({
          semester_fee_due_day: updates.semester_fee_due_day,
          monthly_fee_due_day: updates.monthly_fee_due_day,
          special_course_semesters: updates.special_course_semesters,
          default_board_final_fee: updates.default_board_final_fee,
          restrict_marks_on_overdue: updates.restrict_marks_on_overdue,
          require_fee_clearance_for_exams: updates.require_fee_clearance_for_exams,
          exam_clearance_max_allowed_due: updates.exam_clearance_max_allowed_due,
          auto_apply_scholarship_on_billing: updates.auto_apply_scholarship_on_billing,
          allow_accountant_apply_waiver: updates.allow_accountant_apply_waiver,
          allow_accountant_reverse_payment: updates.allow_accountant_reverse_payment,
          allow_accountant_edit_fee_catalog: updates.allow_accountant_edit_fee_catalog,
          policy_notes: updates.policy_notes,
        })
        .eq('id', policy.id);
      if (error) throw new Error(error.message);
      emitSync(['fees', 'exams']);
      await fetchPolicy();
    },
    [fetchPolicy, policy.id],
  );

  return { policy, loading, refetch: fetchPolicy, updatePolicy };
}

export function useFinanceOperations(options?: {
  studentId?: string | null;
  includeAuditAndReversals?: boolean;
  enabled?: boolean;
}) {
  const enabled = options?.enabled ?? true;
  const studentId = options?.studentId ?? null;
  const includeAudit = options?.includeAuditAndReversals ?? false;

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [reversalRequests, setReversalRequests] = useState<PaymentReversalRequestRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<FinanceAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const callRpc = useCallback(async (fn: string, args: Record<string, unknown>) => {
    const caller = supabase.rpc.bind(supabase) as unknown as RpcCaller;
    return caller(fn, args);
  }, []);

  const fetchAll = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      let payQuery = supabase
        .from('payments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (studentId) {
        payQuery = payQuery.eq('student_id', studentId);
      }

      const [payRes, revRes, logRes] = await Promise.all([
        payQuery,
        includeAudit
          ? supabase
              .from('payment_reversal_requests')
              .select('*')
              .order('requested_at', { ascending: false })
              .limit(100)
          : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null }),
        includeAudit
          ? supabase
              .from('finance_audit_logs')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(150)
          : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null }),
      ]);

      const rawPayments = payRes.data || [];
      const studentIds = Array.from(new Set(rawPayments.map((p) => p.student_id)));
      const feeIds = Array.from(new Set(rawPayments.map((p) => p.student_fee_id)));

      const [stuLookup, sfLookup] = await Promise.all([
        studentIds.length > 0
          ? supabase
              .from('students')
              .select('id, roll_number, registration_number, technology, semester, profile_id')
              .in('id', studentIds)
          : Promise.resolve({ data: [], error: null }),
        feeIds.length > 0
          ? supabase
              .from('student_fees')
              .select('id, fee_category, fee:fees(description, fee_type)')
              .in('id', feeIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      const profileIds = Array.from(
        new Set(
          (stuLookup.data || [])
            .map((s) => s.profile_id)
            .filter((x): x is string => Boolean(x)),
        ),
      );
      const profLookup =
        profileIds.length > 0
          ? await supabase.from('profiles').select('id, full_name').in('id', profileIds)
          : { data: [] };

      const profMap = new Map((profLookup.data || []).map((p) => [p.id, p.full_name]));
      const stuMap = new Map(
        (stuLookup.data || []).map((s) => [
          s.id,
          {
            roll_number: s.roll_number,
            registration_number: s.registration_number,
            technology: s.technology || '',
            semester: s.semester,
            student_name: (s.profile_id ? profMap.get(s.profile_id) : undefined) || `Roll ${s.roll_number}`,
          },
        ]),
      );
      const sfMap = new Map(
        (sfLookup.data || []).map((sf) => {
          const feeObj = Array.isArray(sf.fee) ? sf.fee[0] : sf.fee;
          return [
            sf.id,
            {
              fee_category: sf.fee_category || feeObj?.fee_type || null,
              fee_description: feeObj?.description || sf.fee_category || 'Fee Payment',
            },
          ];
        }),
      );

      const mappedPayments: PaymentRecord[] = rawPayments.map((p) => {
        const st = stuMap.get(p.student_id);
        const sf = sfMap.get(p.student_fee_id);
        return {
          id: p.id,
          student_fee_id: p.student_fee_id,
          student_id: p.student_id,
          amount: Number(p.amount),
          payment_date: p.payment_date,
          payment_method: p.payment_method,
          transaction_id: p.transaction_id,
          bank_name: p.bank_name,
          receipt_number: p.receipt_number,
          notes: p.notes,
          status: (p.status as 'posted' | 'reversed') || 'posted',
          reversed_at: p.reversed_at,
          reversal_reason: p.reversal_reason,
          created_at: p.created_at,
          student_name: st?.student_name,
          roll_number: st?.roll_number,
          registration_number: st?.registration_number,
          technology: st?.technology,
          semester: st?.semester,
          fee_category: sf?.fee_category || null,
          fee_description: sf?.fee_description || null,
        };
      });

      const payById = new Map(mappedPayments.map((p) => [p.id, p]));

      setPayments(mappedPayments);
      setReversalRequests(
        (revRes.data || []).map((r) => {
          const rec = r as Record<string, unknown>;
          const pay = payById.get(String(rec.payment_id));
          return {
            id: String(rec.id),
            payment_id: String(rec.payment_id),
            student_fee_id: String(rec.student_fee_id),
            student_id: String(rec.student_id),
            requested_amount: Number(rec.requested_amount ?? 0),
            reason: String(rec.reason ?? ''),
            status: (rec.status as 'pending' | 'approved' | 'rejected') || 'pending',
            requested_by_name: (rec.requested_by_name as string | null) ?? null,
            requested_at: String(rec.requested_at ?? ''),
            reviewed_by_name: (rec.reviewed_by_name as string | null) ?? null,
            reviewed_at: (rec.reviewed_at as string | null) ?? null,
            review_notes: (rec.review_notes as string | null) ?? null,
            receipt_number: pay?.receipt_number || null,
            student_name: pay?.student_name,
            roll_number: pay?.roll_number,
          };
        }),
      );
      setAuditLogs(
        (logRes.data || []).map((l) => {
          const rec = l as Record<string, unknown>;
          return {
            id: String(rec.id),
            entity_type: String(rec.entity_type),
            entity_id: String(rec.entity_id),
            student_id: (rec.student_id as string | null) ?? null,
            action: String(rec.action),
            amount: rec.amount !== null && rec.amount !== undefined ? Number(rec.amount) : null,
            reason: (rec.reason as string | null) ?? null,
            actor_name: (rec.actor_name as string | null) ?? null,
            actor_role: (rec.actor_role as string | null) ?? null,
            created_at: String(rec.created_at),
          };
        }),
      );
    } finally {
      setLoading(false);
    }
  }, [enabled, studentId, includeAudit]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useLiveSync(['fees'], fetchAll, { enabled });

  const receivePayment = useCallback(
    async (payload: {
      studentFeeId: string;
      amount: number;
      paymentMethod: string;
      paymentDate?: string;
      transactionId?: string | null;
      bankName?: string | null;
      notes?: string | null;
      idempotencyKey?: string;
    }) => {
      const { data, error } = await callRpc('receive_student_payment', {
        _student_fee_id: payload.studentFeeId,
        _amount: payload.amount,
        _payment_method: payload.paymentMethod,
        _payment_date: payload.paymentDate || new Date().toISOString().slice(0, 10),
        _transaction_id: payload.transactionId || null,
        _bank_name: payload.bankName || null,
        _notes: payload.notes || null,
        _idempotency_key: payload.idempotencyKey || null,
      });
      if (error) throw new Error(error.message || 'Payment collection failed');
      emitSync(['fees', 'exams', 'notifications']);
      await fetchAll();
      return data as PaymentRecord;
    },
    [callRpc, fetchAll],
  );

  const requestReversal = useCallback(
    async (paymentId: string, reason: string) => {
      const { data, error } = await callRpc('request_payment_reversal', {
        _payment_id: paymentId,
        _reason: reason,
      });
      if (error) throw new Error(error.message || 'Failed to request reversal');
      emitSync('fees');
      await fetchAll();
      return data;
    },
    [callRpc, fetchAll],
  );

  const reviewReversal = useCallback(
    async (requestId: string, decision: 'approved' | 'rejected', notes?: string) => {
      const { data, error } = await callRpc('review_payment_reversal', {
        _request_id: requestId,
        _decision: decision,
        _notes: notes || null,
      });
      if (error) throw new Error(error.message || 'Failed to review reversal request');
      emitSync(['fees', 'exams', 'notifications']);
      await fetchAll();
      return data;
    },
    [callRpc, fetchAll],
  );

  const reversePayment = useCallback(
    async (paymentId: string, reason: string) => {
      const { data, error } = await callRpc('reverse_student_payment', {
        _payment_id: paymentId,
        _reason: reason,
      });
      if (error) throw new Error(error.message || 'Failed to reverse payment');
      emitSync(['fees', 'exams', 'notifications']);
      await fetchAll();
      return data;
    },
    [callRpc, fetchAll],
  );

  const applyWaiver = useCallback(
    async (studentFeeId: string, waiverPercentage: number, reason: string) => {
      const { data, error } = await callRpc('apply_student_fee_waiver', {
        _student_fee_id: studentFeeId,
        _waiver_percentage: waiverPercentage,
        _reason: reason,
      });
      if (error) throw new Error(error.message || 'Failed to apply waiver');
      emitSync(['fees', 'exams']);
      await fetchAll();
      return data;
    },
    [callRpc, fetchAll],
  );

  const bulkGenerateSemesterFees = useCallback(
    async (technologyCode: string, semester: number, batch?: string | null) => {
      const { data, error } = await callRpc('bulk_generate_cohort_semester_fees', {
        _technology_code: technologyCode,
        _semester: semester,
        _batch: batch || null,
      });
      if (error) throw new Error(error.message || 'Bulk semester fee generation failed');
      emitSync('fees');
      return data as { processed_students: number; fees_created: number };
    },
    [callRpc],
  );

  return {
    payments,
    reversalRequests,
    auditLogs,
    loading,
    refetch: fetchAll,
    receivePayment,
    requestReversal,
    reviewReversal,
    reversePayment,
    applyWaiver,
    bulkGenerateSemesterFees,
  };
}
