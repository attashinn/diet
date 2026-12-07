import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';

type RpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

export interface LedgerEntry {
  id: string;
  entry_date: string;
  entry_type: 'revenue' | 'expense';
  category: string;
  description: string | null;
  amount: number;
  reference_id: string | null;
  reference_type: string | null;
  recorded_by: string | null;
  voucher_number: string | null;
  vendor_or_payee: string | null;
  payment_method: string | null;
  status: 'posted' | 'voided';
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
  updated_at: string;
}

export const revenueCategories = [
  { value: 'student_fee', label: 'Student Fees' },
  { value: 'admission_fee', label: 'Admission Fee' },
  { value: 'exam_fee', label: 'Examination Fee' },
  { value: 'lab_fee', label: 'Lab & Development Fee' },
  { value: 'other_income', label: 'Other Revenue' },
];

export const expenseCategories = [
  { value: 'salary', label: 'Staff & Faculty Salary' },
  { value: 'utilities', label: 'Utility Bills' },
  { value: 'maintenance', label: 'Campus Maintenance' },
  { value: 'equipment', label: 'Lab Equipment & Hardware' },
  { value: 'stationery', label: 'Stationery & Supplies' },
  { value: 'transport', label: 'Transport & Logistics' },
  { value: 'other_expense', label: 'Other Operating Expense' },
];

export const useLedger = (startDate?: string, endDate?: string) => {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const callRpc = useCallback(async (fn: string, args: Record<string, unknown>) => {
    const caller = supabase.rpc.bind(supabase) as unknown as RpcCaller;
    return caller(fn, args);
  }, []);

  const fetchEntries = useCallback(async () => {
    try {
      setLoading(true);
      let query = supabase
        .from('ledger_entries')
        .select('*')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (startDate) query = query.gte('entry_date', startDate);
      if (endDate) query = query.lte('entry_date', endDate);

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;
      setEntries(
        (data || []).map((row) => ({
          ...row,
          amount: Number(row.amount),
          entry_type: row.entry_type as 'revenue' | 'expense',
          status: (row.status as 'posted' | 'voided') || 'posted',
        })),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ledger entries');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    void fetchEntries();
  }, [fetchEntries]);

  useLiveSync(['fees'], fetchEntries);

  const createEntry = async (
    entry: Omit<
      LedgerEntry,
      'id' | 'created_at' | 'updated_at' | 'status' | 'void_reason' | 'voided_at'
    > & { status?: 'posted' | 'voided' },
  ) => {
    try {
      if (entry.entry_type === 'expense') {
        const { data, error: expErr } = await callRpc('record_institutional_expense', {
          _category: entry.category,
          _amount: entry.amount,
          _entry_date: entry.entry_date,
          _vendor_or_payee: entry.vendor_or_payee || null,
          _payment_method: entry.payment_method || 'cash',
          _voucher_number: entry.voucher_number || null,
          _description: entry.description || null,
        });
        if (expErr) throw new Error(expErr.message);
        emitSync('fees');
        await fetchEntries();
        return { data, error: null };
      }

      const { data, error: insErr } = await supabase
        .from('ledger_entries')
        .insert([
          {
            entry_date: entry.entry_date,
            entry_type: entry.entry_type,
            category: entry.category,
            description: entry.description,
            amount: entry.amount,
            reference_id: entry.reference_id,
            reference_type: entry.reference_type,
            recorded_by: entry.recorded_by,
            voucher_number: entry.voucher_number || null,
            vendor_or_payee: entry.vendor_or_payee || null,
            payment_method: entry.payment_method || null,
            status: 'posted',
          },
        ])
        .select()
        .single();
      if (insErr) throw insErr;
      emitSync('fees');
      await fetchEntries();
      return { data, error: null };
    } catch (err) {
      return {
        data: null,
        error: err instanceof Error ? err : new Error('Failed to create ledger entry'),
      };
    }
  };

  const voidEntry = async (id: string, reason: string) => {
    try {
      const { error: voidErr } = await callRpc('void_ledger_entry', {
        _entry_id: id,
        _reason: reason,
      });
      if (voidErr) throw new Error(voidErr.message || 'Failed to void entry');
      emitSync('fees');
      await fetchEntries();
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err : new Error('Failed to void entry') };
    }
  };

  const getTotalRevenue = () =>
    entries
      .filter((e) => e.entry_type === 'revenue' && e.status !== 'voided')
      .reduce((s, e) => s + e.amount, 0);

  const getTotalExpense = () =>
    entries
      .filter((e) => e.entry_type === 'expense' && e.status !== 'voided')
      .reduce((s, e) => s + e.amount, 0);

  const getNetProfit = () => getTotalRevenue() - getTotalExpense();

  return {
    entries,
    loading,
    error,
    createEntry,
    voidEntry,
    getTotalRevenue,
    getTotalExpense,
    getNetProfit,
    refetch: fetchEntries,
  };
};
