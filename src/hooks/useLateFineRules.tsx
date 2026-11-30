import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface LateFineRule {
  id: string;
  technology_code: string | null;
  fee_type: string;
  fine_type: 'flat' | 'per_day';
  amount: number;
  grace_days: number;
  max_fine: number | null;
  is_active: boolean;
}

export function useLateFineRules() {
  const [rules, setRules] = useState<LateFineRule[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('late_fine_rules')
      .select('*')
      .order('technology_code', { nullsFirst: true })
      .order('fee_type');
    setRules((data ?? []) as LateFineRule[]);
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const upsert = useCallback(async (row: Partial<LateFineRule> & { fee_type: string; fine_type: 'flat' | 'per_day' }) => {
    const payload = {
      technology_code: row.technology_code ?? null,
      fee_type: row.fee_type,
      fine_type: row.fine_type,
      amount: row.amount ?? 0,
      grace_days: row.grace_days ?? 0,
      max_fine: row.max_fine ?? null,
      is_active: row.is_active ?? true,
    };
    let error;
    if (row.id) {
      ({ error } = await supabase.from('late_fine_rules').update(payload).eq('id', row.id));
    } else {
      ({ error } = await supabase.from('late_fine_rules').insert(payload));
    }
    if (!error) refresh();
    return error;
  }, [refresh]);

  const remove = useCallback(async (id: string) => {
    const { error } = await supabase.from('late_fine_rules').delete().eq('id', id);
    if (!error) refresh();
    return error;
  }, [refresh]);

  return { rules, loading, refresh, upsert, remove };
}
