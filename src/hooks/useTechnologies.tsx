import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface Technology {
  id: string;
  code: string;
  name: string;
  name_bn: string;
  category: string;
  is_active: boolean;
}

export const DEFAULT_TECHNOLOGIES: Technology[] = [
  { id: '85', code: '85', name: 'Computer Science and Technology (CST)', name_bn: 'Computer Science and Technology', category: 'computer_allied', is_active: true },
  { id: '62', code: '62', name: 'Automobile Technology (AT)', name_bn: 'Automobile Technology', category: 'mechanical_allied', is_active: true },
  { id: '64', code: '64', name: 'Civil Technology (CT)', name_bn: 'Civil Technology', category: 'civil_allied', is_active: true },
  { id: '67', code: '67', name: 'Electrical Technology (ET)', name_bn: 'Electrical Technology', category: 'electrical_allied', is_active: true },
  { id: '70', code: '70', name: 'Mechanical Technology (MT)', name_bn: 'Mechanical Technology', category: 'mechanical_allied', is_active: true },
  { id: '11', code: '11', name: 'Yarn Manufacturing (YMT)', name_bn: 'Yarn Manufacturing', category: 'textile', is_active: true },
  { id: '12', code: '12', name: 'Fabric Manufacturing (FMT)', name_bn: 'Fabric Manufacturing', category: 'textile', is_active: true },
  { id: '13', code: '13', name: 'Wet Processing (WPT)', name_bn: 'Wet Processing', category: 'textile', is_active: true }
];

export const useTechnologies = () => {
  const [technologies, setTechnologies] = useState<Technology[]>(DEFAULT_TECHNOLOGIES);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTechnologies = async () => {
    try {
      const { data, error: fetchError } = await supabase
        .from('technologies')
        .select('*')
        .eq('is_active', true)
        .order('name');

      if (fetchError) throw fetchError;
      if (data && data.length > 0) {
        setTechnologies(data as Technology[]);
      } else {
        setTechnologies(DEFAULT_TECHNOLOGIES);
      }
    } catch (err: any) {
      setError(err.message);
      setTechnologies(DEFAULT_TECHNOLOGIES);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTechnologies();
  }, []);

  return {
    technologies,
    loading,
    error,
    refetch: fetchTechnologies
  };
};
