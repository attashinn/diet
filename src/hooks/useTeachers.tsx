import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface Teacher {
  id: string;
  employee_id: string | null;
  designation: string | null;
  department: string | null;
  system_role: string | null;
  profile: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    avatar_url: string | null;
  } | null;
}

export const useTeachers = () => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTeachers = async () => {
    try {
      setLoading(true);
      const { data, error: fetchError } = await supabase
        .from('teachers')
        .select(`
          id,
          employee_id,
          designation,
          department,
          system_role,
          profile:profiles!teachers_profile_id_fkey (
            id,
            full_name,
            email,
            phone,
            avatar_url
          )
        `)
        .or('is_deleted.eq.false,is_deleted.is.null')
        .order('employee_id');

      if (fetchError) throw fetchError;
      setTeachers(data as Teacher[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTeachers();
  }, []);

  return {
    teachers,
    loading,
    error,
    refetch: fetchTeachers
  };
};
