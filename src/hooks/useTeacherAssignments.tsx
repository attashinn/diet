import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';

export interface TeacherAssignment {
  id: string;
  teacher_id: string;
  subject_id: string;
  technology_code: string;
  semester: number;
  batch: string | null;
  session_id: string | null;
  batch_id: string | null;
  section_id: string | null;
  subject_offering_id: string | null;
  scope_all_batches: boolean;
  scope_all_sections: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  teacher: {
    id: string;
    employee_id: string | null;
    designation: string | null;
    department?: string | null;
    department_code?: string | null;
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
    credit_theory?: number | null;
    credit_practical?: number | null;
    credit_total?: number | null;
    subject_type?: string;
    is_active?: boolean | null;
  } | null;
  session?: {
    id: string;
    code: string;
    name: string;
    is_current: boolean;
  } | null;
  batch_ref?: {
    id: string;
    batch_code: string;
    name: string;
  } | null;
  section?: {
    id: string;
    section_code: string;
    name: string;
  } | null;
}

export interface CreateTeacherAssignmentInput {
  teacher_id: string;
  subject_id: string;
  technology_code: string;
  semester: number;
  session_id: string;
  batch_id: string;
  batch?: string;
  section_id?: string | null;
  subject_offering_id?: string | null;
  scope_all_batches?: boolean;
  scope_all_sections?: boolean;
}

export interface UpdateTeacherAssignmentInput {
  teacher_id?: string;
  subject_id?: string;
  technology_code?: string;
  semester?: number;
  session_id?: string;
  batch_id?: string | null;
  batch?: string | null;
  section_id?: string | null;
  subject_offering_id?: string | null;
  scope_all_batches?: boolean;
  scope_all_sections?: boolean;
  is_active?: boolean;
}

interface UseTeacherAssignmentsOptions {
  teacherId?: string;
  sessionId?: string;
  batchId?: string;
  sectionId?: string;
  includeInactive?: boolean;
  enabled?: boolean;
}

export const useTeacherAssignments = (
  technologyCode?: string,
  semester?: number,
  options?: UseTeacherAssignmentsOptions,
) => {
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const teacherId = options?.teacherId;
  const sessionId = options?.sessionId;
  const batchId = options?.batchId;
  const sectionId = options?.sectionId;
  const includeInactive = options?.includeInactive ?? false;
  const enabled = options?.enabled ?? true;

  const fetchAssignments = useCallback(async () => {
    if (!enabled) {
      setAssignments([]);
      setLoading(false);
      return;
    }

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
          session_id,
          batch_id,
          section_id,
          subject_offering_id,
          scope_all_batches,
          scope_all_sections,
          is_active,
          created_at,
          updated_at,
          teacher:teachers!teacher_subject_assignments_teacher_id_fkey (
            id,
            employee_id,
            designation,
            department,
            department_code,
            profile:profiles!teachers_profile_id_fkey (
              full_name,
              email
            )
          ),
          subject:subjects!teacher_subject_assignments_subject_id_fkey (
            id,
            code,
            name,
            name_bn,
            credit_theory,
            credit_practical,
            credit_total,
            subject_type,
            is_active
          ),
          session:academic_sessions (
            id,
            code,
            name,
            is_current
          ),
          batch_ref:academic_batches (
            id,
            batch_code,
            name
          ),
          section:academic_sections (
            id,
            section_code,
            name
          )
        `)
        .order('is_active', { ascending: false })
        .order('semester', { ascending: true });

      if (!includeInactive) {
        query = query.eq('is_active', true);
      }

      if (technologyCode) {
        query = query.eq('technology_code', technologyCode);
      }

      if (semester) {
        query = query.eq('semester', semester);
      }

      if (teacherId) {
        query = query.eq('teacher_id', teacherId);
      }

      if (sessionId) {
        query = query.eq('session_id', sessionId);
      }

      if (batchId) {
        query = query.eq('batch_id', batchId);
      }

      if (sectionId) {
        query = query.eq('section_id', sectionId);
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;
      setAssignments((data || []) as unknown as TeacherAssignment[]);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load teacher assignments');
      setAssignments([]);
    } finally {
      setLoading(false);
    }
  }, [enabled, includeInactive, technologyCode, semester, teacherId, sessionId, batchId, sectionId]);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  useLiveSync(['assignments', 'teachers', 'subjects'], fetchAssignments);

  const assignTeacher = async (assignment: CreateTeacherAssignmentInput) => {
    const payload = {
      teacher_id: assignment.teacher_id,
      subject_id: assignment.subject_id,
      technology_code: assignment.technology_code,
      semester: assignment.semester,
      session_id: assignment.session_id,
      batch_id: assignment.batch_id,
      batch: assignment.batch || null,
      section_id: assignment.section_id || null,
      subject_offering_id: assignment.subject_offering_id || null,
      scope_all_batches: assignment.scope_all_batches ?? false,
      scope_all_sections: assignment.scope_all_sections ?? !assignment.section_id,
      is_active: true,
    };

    const { data, error: insertError } = await supabase
      .from('teacher_subject_assignments')
      .insert([payload])
      .select()
      .single();

    if (!insertError) {
      emitSync('assignments');
      await fetchAssignments();
    }

    return { data, error: insertError };
  };

  const updateAssignment = async (id: string, updates: UpdateTeacherAssignmentInput) => {
    const { data, error: updateError } = await supabase
      .from('teacher_subject_assignments')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (!updateError) {
      emitSync('assignments');
      await fetchAssignments();
    }

    return { data, error: updateError };
  };

  const removeAssignment = async (id: string) => {
    const { error: updateError } = await supabase
      .from('teacher_subject_assignments')
      .update({ is_active: false })
      .eq('id', id);

    if (!updateError) {
      emitSync('assignments');
      await fetchAssignments();
    }

    return { error: updateError };
  };

  const reactivateAssignment = async (id: string) => {
    const { error: updateError } = await supabase
      .from('teacher_subject_assignments')
      .update({ is_active: true })
      .eq('id', id);

    if (!updateError) {
      emitSync('assignments');
      await fetchAssignments();
    }

    return { error: updateError };
  };

  return {
    assignments,
    loading,
    error,
    assignTeacher,
    updateAssignment,
    removeAssignment,
    reactivateAssignment,
    refetch: fetchAssignments,
  };
};
