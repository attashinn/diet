import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface FeeStructureRow {
  id: string;
  technology_code: string;
  fee_group: string;
  admission_fee: number;
  lab_dev_fee: number;
  board_registration_fee: number;
  semester_fee: number;
  monthly_fee: number;
  midterm_fee: number;
  special_course_total: number;
  special_course_installments: number;
  total_package: number;
  is_active: boolean | null;
}

export function useFeeStructure() {
  const [rows, setRows] = useState<FeeStructureRow[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('technology_fee_structure')
      .select('*')
      .order('technology_code');
    setRows((data ?? []) as FeeStructureRow[]);
    setLoading(false);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const update = useCallback(async (id: string, patch: Partial<FeeStructureRow>) => {
    const { error } = await supabase.from('technology_fee_structure').update(patch).eq('id', id);
    if (!error) refresh();
    return error;
  }, [refresh]);

  return { rows, loading, refresh, update };
}
