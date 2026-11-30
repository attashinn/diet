import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface TeacherAssignment {
  id: string;
  teacher_id: string;
  subject_id: string;
  technology_code: string;
  semester: number;
  batch: string | null;
  is_active: boolean;
  teacher: {
    id: string;
    employee_id: string | null;
    designation: string | null;
    profile: {
      full_name: string;
      email: string;
    } | null;
  } | null;
  subject: {
    id: string;
    code: string;
    name: string;
    name_bn: string | null;
  } | null;
}

export const useTeacherAssignments = (technologyCode?: string, semester?: number) => {
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAssignments = async () => {
    try {
      setLoading(true);
      let query = supabase
        .from('teacher_subject_assignments')
        .select(`
          id,
          teacher_id,
          subject_id,
          technology_code,
          semester,
          batch,
          is_active,
          teacher:teachers!teacher_subject_assignments_teacher_id_fkey (
            id,
            employee_id,
            designation,
            profile:profiles!teachers_profile_id_fkey (
              full_name,
              email
            )
          ),
          subject:subjects!teacher_subject_assignments_subject_id_fkey (
            id,
            code,
            name,
            name_bn
          )
        `)
        .eq('is_active', true)
        .order('semester');

      if (technologyCode) {
        query = query.eq('technology_code', technologyCode);
      }

      if (semester) {
        query = query.eq('semester', semester);
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;
      setAssignments(data as TeacherAssignment[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignments();
  }, [technologyCode, semester]);

  const assignTeacher = async (assignment: {
    teacher_id: string;
    subject_id: string;
    technology_code: string;
    semester: number;
    batch?: string;
  }) => {
    const { data, error } = await supabase
      .from('teacher_subject_assignments')
      .insert([assignment])
      .select()
      .single();

    if (!error) {
      await fetchAssignments();
    }

    return { data, error };
  };

  const removeAssignment = async (id: string) => {
    const { error } = await supabase
      .from('teacher_subject_assignments')
      .update({ is_active: false })
      .eq('id', id);

    if (!error) {
      setAssignments(assignments.filter(a => a.id !== id));
    }

    return { error };
  };

  return {
    assignments,
    loading,
    error,
    assignTeacher,
    removeAssignment,
    refetch: fetchAssignments
  };
};
