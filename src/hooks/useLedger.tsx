import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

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

  const fetchEntries = async () => {
    try {
      setLoading(true);
      let query = supabase
        .from('ledger_entries')
        .select('*')
        .order('entry_date', { ascending: false });

      if (startDate) query = query.gte('entry_date', startDate);
      if (endDate) query = query.lte('entry_date', endDate);

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;
      setEntries((data || []) as LedgerEntry[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEntries();
  }, [startDate, endDate]);

  const createEntry = async (entry: Omit<LedgerEntry, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      const { data, error } = await supabase
        .from('ledger_entries')
        .insert([entry])
        .select()
        .single();
      if (error) throw error;
      await fetchEntries();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const deleteEntry = async (id: string) => {
    try {
      const { error } = await supabase.from('ledger_entries').delete().eq('id', id);
      if (error) throw error;
      await fetchEntries();
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  const getTotalRevenue = () => entries.filter(e => e.entry_type === 'revenue').reduce((s, e) => s + e.amount, 0);
  const getTotalExpense = () => entries.filter(e => e.entry_type === 'expense').reduce((s, e) => s + e.amount, 0);
  const getNetProfit = () => getTotalRevenue() - getTotalExpense();

  return {
    entries,
    loading,
    error,
    createEntry,
    deleteEntry,
    getTotalRevenue,
    getTotalExpense,
    getNetProfit,
    refetch: fetchEntries,
  };
};
