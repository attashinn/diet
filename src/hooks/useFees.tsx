import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { computeFeeOutstanding } from '@/lib/finance-utils';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';

type RpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

export interface Fee {
  id: string;
  technology_code: string;
  semester: number;
  batch: string | null;
  fee_type: string;
  amount: number;
  description: string | null;
  academic_year: string | null;
  deadline: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudentFee {
  id: string;
  student_id: string;
  fee_id: string;
  amount_due: number;
  original_amount?: number | null;
  waiver_percentage?: number | null;
  amount_paid: number;
  late_fine_amount?: number | null;
  due_date: string | null;
  paid_date: string | null;
  status: string;
  is_restricted?: boolean | null;
  fee_category?: string | null;
  payment_method: string | null;
  transaction_id: string | null;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
  updated_at: string;
  fee?: Fee;
  student?: {
    id: string;
    roll_number: string;
    registration_number: string | null;
    profile?: {
      full_name: string;
      email: string;
    };
  };
}

export interface Payment {
  id: string;
  student_fee_id: string;
  student_id: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  transaction_id: string | null;
  receipt_number: string | null;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
}

export const useFees = (technologyCode?: string, semester?: number) => {
  const [fees, setFees] = useState<Fee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFees = async () => {
    try {
      setLoading(true);
      let query = supabase
        .from('fees')
        .select('*')
        .eq('is_active', true)
        .order('fee_type');

      if (technologyCode) {
        query = query.eq('technology_code', technologyCode);
      }
      if (semester) {
        query = query.eq('semester', semester);
      }

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;
      setFees(data as Fee[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFees();
  }, [technologyCode, semester]);

  const createFee = async (feeData: Omit<Fee, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      const { data, error } = await supabase
        .from('fees')
        .insert([feeData])
        .select()
        .single();
      
      if (error) throw error;
      await fetchFees();
      emitSync('fees');
      return { data, error: null };
    } catch (err: unknown) {
      return { data: null, error: err instanceof Error ? err : new Error('Failed to create fee') };
    }
  };

  const updateFee = async (id: string, feeData: Partial<Fee>) => {
    try {
      const { data, error } = await supabase
        .from('fees')
        .update(feeData)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      await fetchFees();
      emitSync('fees');
      return { data, error: null };
    } catch (err: unknown) {
      return { data: null, error: err instanceof Error ? err : new Error('Failed to update fee') };
    }
  };

  return {
    fees,
    loading,
    error,
    createFee,
    updateFee,
    refetch: fetchFees
  };
};

export const useStudentFees = (studentId?: string) => {
  const [studentFees, setStudentFees] = useState<StudentFee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedForRef = useRef<string | null>(null);

  const fetchStudentFees = useCallback(async (background = false) => {
    if (!studentId) {
      loadedForRef.current = null;
      setStudentFees([]);
      setLoading(false);
      return;
    }

    try {
      if (!background && loadedForRef.current !== studentId) {
        setLoading(true);
      }
      const { data, error: fetchError } = await supabase
        .from('student_fees')
        .select(`
          *,
          fee:fees(*),
          student:students(
            id,
            roll_number,
            registration_number,
            profile:profiles(full_name, email)
          )
        `)
        .eq('student_id', studentId)
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      setStudentFees((data || []) as StudentFee[]);
      loadedForRef.current = studentId;
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load fees');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void fetchStudentFees(false);
  }, [fetchStudentFees]);

  useLiveSync(['fees', 'students'], () => fetchStudentFees(true), {
    enabled: Boolean(studentId),
    intervalMs: 12000,
  });

  const getTotalDue = () => {
    return studentFees.reduce(
      (sum, sf) =>
        sum +
        computeFeeOutstanding({
          amount_due: sf.amount_due,
          amount_paid: sf.amount_paid,
          late_fine_amount: sf.late_fine_amount ?? 0,
          status: sf.status,
        }),
      0,
    );
  };

  const getTotalPaid = () => {
    return studentFees.reduce((sum, sf) => sum + sf.amount_paid, 0);
  };

  return {
    studentFees,
    loading,
    error,
    getTotalDue,
    getTotalPaid,
    refetch: () => fetchStudentFees(false),
  };
};

export const usePayments = (studentId?: string) => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedForRef = useRef<string | null>(null);

  const fetchPayments = useCallback(async (background = false) => {
    if (!studentId) {
      loadedForRef.current = null;
      setPayments([]);
      setLoading(false);
      return;
    }

    try {
      if (!background && loadedForRef.current !== studentId) {
        setLoading(true);
      }
      const { data, error: fetchError } = await supabase
        .from('payments')
        .select('*')
        .eq('student_id', studentId)
        .order('payment_date', { ascending: false });

      if (fetchError) throw fetchError;
      setPayments((data || []) as Payment[]);
      loadedForRef.current = studentId;
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load payments');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void fetchPayments(false);
  }, [fetchPayments]);

  useLiveSync(['fees', 'students'], () => fetchPayments(true), {
    enabled: Boolean(studentId),
    intervalMs: 12000,
  });

  const recordPayment = async (paymentData: Omit<Payment, 'id' | 'created_at'>) => {
    try {
      const caller = supabase.rpc.bind(supabase) as unknown as RpcCaller;
      const { data: payment, error: paymentError } = await caller('receive_student_payment', {
        _student_fee_id: paymentData.student_fee_id,
        _amount: paymentData.amount,
        _payment_method: paymentData.payment_method,
        _payment_date: paymentData.payment_date || new Date().toISOString().split('T')[0],
        _transaction_id: paymentData.transaction_id || null,
        _bank_name: null,
        _notes: paymentData.notes || null,
        _idempotency_key: crypto.randomUUID(),
      });

      if (paymentError) throw new Error(paymentError.message || 'Failed to record payment');

      await fetchPayments(false);
      emitSync(['fees', 'exams', 'notifications']);
      return { data: payment, error: null };
    } catch (err: unknown) {
      return { data: null, error: err instanceof Error ? err : new Error('Failed to record payment') };
    }
  };

  return {
    payments,
    loading,
    error,
    recordPayment,
    refetch: () => fetchPayments(false),
  };
};
