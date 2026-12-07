import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';

type RpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

export interface CustomInvoice {
  id: string;
  title: string;
  description: string | null;
  category: 'picnic' | 'tour' | 'workshop' | 'seminar' | 'other';
  amount: number;
  due_date: string | null;
  technology_code: string | null;
  semester: number | null;
  batch: string | null;
  created_at: string;
}

export function useCustomInvoices() {
  const [invoices, setInvoices] = useState<CustomInvoice[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('custom_invoices')
      .select('*')
      .order('created_at', { ascending: false });
    setInvoices((data ?? []) as CustomInvoice[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useLiveSync(['fees'], refresh);

  const createAndAssign = useCallback(
    async (
      invoice: Omit<CustomInvoice, 'id' | 'created_at'>,
      studentIds: string[],
    ): Promise<{ ok: boolean; error?: string; assigned: number }> => {
      if (studentIds.length === 0) {
        return { ok: false, error: 'No students selected', assigned: 0 };
      }

      const caller = supabase.rpc.bind(supabase) as unknown as RpcCaller;
      const { data, error } = await caller('create_and_assign_custom_invoice', {
        _title: invoice.title,
        _description: invoice.description || null,
        _category: invoice.category,
        _amount: invoice.amount,
        _due_date: invoice.due_date || null,
        _technology_code: invoice.technology_code || null,
        _semester: invoice.semester ?? null,
        _batch: invoice.batch || null,
        _student_ids: studentIds,
      });

      if (error) {
        return { ok: false, error: error.message || 'Failed to create custom invoice', assigned: 0 };
      }

      emitSync(['fees', 'notifications']);
      await refresh();
      const result = data as { assigned?: number } | null;
      return { ok: true, assigned: Number(result?.assigned ?? 0) };
    },
    [refresh],
  );

  return { invoices, loading, refresh, createAndAssign };
}
