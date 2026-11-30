import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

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

  useEffect(() => { refresh(); }, [refresh]);

  /**
   * Create an invoice and fan it out into student_fees rows for the selected students.
   * Creates a parent `fees` row per (technology) so existing student_fees FK is satisfied.
   */
  const createAndAssign = useCallback(async (
    invoice: Omit<CustomInvoice, 'id' | 'created_at'>,
    studentIds: string[],
  ): Promise<{ ok: boolean; error?: string; assigned: number }> => {
    if (studentIds.length === 0) return { ok: false, error: 'No students selected', assigned: 0 };

    const { data: inv, error: invErr } = await supabase
      .from('custom_invoices')
      .insert({
        title: invoice.title,
        description: invoice.description,
        category: invoice.category,
        amount: invoice.amount,
        due_date: invoice.due_date,
        technology_code: invoice.technology_code,
        semester: invoice.semester,
        batch: invoice.batch,
      })
      .select('id')
      .single();
    if (invErr || !inv) return { ok: false, error: invErr?.message, assigned: 0 };

    // Look up tech codes for involved students
    const { data: studs } = await supabase
      .from('students')
      .select('id, technology, semester')
      .in('id', studentIds);

    const { data: techMap } = await supabase
      .from('technologies')
      .select('code, name_bn');
    const nameToCode = new Map<string, string>();
    (techMap ?? []).forEach((t: { code: string; name_bn: string }) => nameToCode.set(t.name_bn, t.code));

    let assigned = 0;
    for (const s of studs ?? []) {
      const code = /^\d+$/.test(s.technology || '') ? s.technology : (nameToCode.get(s.technology) ?? '00');
      const { data: feeRow, error: feeErr } = await supabase
        .from('fees')
        .insert({
          technology_code: code,
          semester: s.semester ?? 0,
          fee_type: 'custom',
          amount: invoice.amount,
          description: invoice.title,
          deadline: invoice.due_date,
        })
        .select('id')
        .single();
      if (feeErr || !feeRow) continue;

      const { data: sfRow, error: sfErr } = await supabase
        .from('student_fees')
        .insert({
          student_id: s.id,
          fee_id: feeRow.id,
          amount_due: invoice.amount,
          original_amount: invoice.amount,
          due_date: invoice.due_date,
          status: 'pending',
          fee_category: 'custom',
          semester_number: s.semester ?? null,
        })
        .select('id')
        .single();
      if (sfErr || !sfRow) continue;

      await supabase.from('custom_invoice_assignments').insert({
        invoice_id: inv.id,
        student_id: s.id,
        student_fee_id: sfRow.id,
      });
      assigned++;
    }

    refresh();
    return { ok: true, assigned };
  }, [refresh]);

  return { invoices, loading, refresh, createAndAssign };
}
