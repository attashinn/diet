import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useLiveSync } from '@/lib/realtime-sync';
import type { StudentFeeRow } from '@/lib/fees/calc';

export interface DueSummaryRow {
  category: string;
  total_due: number;
  total_paid: number;
  total_fine: number;
  outstanding: number;
  items_count: number;
}

export function useStudentDues(studentId?: string | null) {
  const [fees, setFees] = useState<StudentFeeRow[]>([]);
  const [summary, setSummary] = useState<DueSummaryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!studentId) {
      setFees([]); setSummary([]); return;
    }
    setLoading(true); setError(null);
    try {
      // recompute fines first (server-side, cheap)
      await supabase.rpc('recompute_student_late_fines', { _student_id: studentId });

      const [{ data: feeData, error: fErr }, { data: sumData, error: sErr }] = await Promise.all([
        supabase
          .from('student_fees')
          .select(`
            id, student_id, fee_id, amount_due, original_amount, waiver_percentage, amount_paid, late_fine_amount,
            due_date, paid_date, status, is_restricted, fee_category, semester_number, month_number,
            fee:fees!student_fees_fee_id_fkey ( fee_type, description, technology_code )
          `)
          .eq('student_id', studentId)
          .order('due_date', { ascending: true, nullsFirst: false }),
        supabase.rpc('student_due_summary', { _student_id: studentId }),
      ]);

      if (fErr) throw fErr;
      if (sErr) throw sErr;
      setFees((feeData ?? []) as unknown as StudentFeeRow[]);
      setSummary((sumData ?? []) as DueSummaryRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => { refresh(); }, [refresh]);
  useLiveSync(['fees'], refresh, { enabled: Boolean(studentId) });

  return { fees, summary, loading, error, refresh };
}
