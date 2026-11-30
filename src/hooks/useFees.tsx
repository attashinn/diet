import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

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
  amount_paid: number;
  due_date: string | null;
  paid_date: string | null;
  status: string;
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
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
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
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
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

  const fetchStudentFees = async () => {
    if (!studentId) {
      setStudentFees([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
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
      setStudentFees(data as StudentFee[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudentFees();
  }, [studentId]);

  const getTotalDue = () => {
    return studentFees.reduce((sum, sf) => sum + (sf.amount_due - sf.amount_paid), 0);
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
    refetch: fetchStudentFees
  };
};

export const usePayments = (studentId?: string) => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPayments = async () => {
    if (!studentId) {
      setPayments([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const { data, error: fetchError } = await supabase
        .from('payments')
        .select('*')
        .eq('student_id', studentId)
        .order('payment_date', { ascending: false });

      if (fetchError) throw fetchError;
      setPayments(data as Payment[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, [studentId]);

  const recordPayment = async (paymentData: Omit<Payment, 'id' | 'created_at'>) => {
    try {
      // Insert payment record
      const { data: payment, error: paymentError } = await supabase
        .from('payments')
        .insert([paymentData])
        .select()
        .single();
      
      if (paymentError) throw paymentError;

      // Update student_fee record
      const { data: studentFee, error: getFeeError } = await supabase
        .from('student_fees')
        .select('amount_paid, amount_due')
        .eq('id', paymentData.student_fee_id)
        .single();

      if (getFeeError) throw getFeeError;

      const newAmountPaid = (studentFee.amount_paid || 0) + paymentData.amount;
      const newStatus = newAmountPaid >= studentFee.amount_due ? 'paid' : 'partial';

      const { error: updateError } = await supabase
        .from('student_fees')
        .update({
          amount_paid: newAmountPaid,
          status: newStatus,
          paid_date: newStatus === 'paid' ? new Date().toISOString().split('T')[0] : null,
          payment_method: paymentData.payment_method
        })
        .eq('id', paymentData.student_fee_id);

      if (updateError) throw updateError;

      await fetchPayments();
      return { data: payment, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  return {
    payments,
    loading,
    error,
    recordPayment,
    refetch: fetchPayments
  };
};
