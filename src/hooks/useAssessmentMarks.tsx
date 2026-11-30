import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface AssessmentMark {
  id: string;
  student_id: string;
  subject_id: string;
  semester: number;
  teacher_id: string | null;
  // Theory Component
  tc_attendance: number | null;
  tc_class_test: number | null;
  tc_quiz: number | null;
  tc_midterm: number | null;
  tc_assignment: number | null;
  tc_total: number | null;
  // Practical Component
  pc_attendance: number | null;
  pc_oral: number | null;
  pc_homework: number | null;
  pc_behavior: number | null;
  pc_job: number | null;
  pc_report: number | null;
  pc_total: number | null;
  // Grand Total
  grand_total: number | null;
  created_at: string;
  updated_at: string;
}

export interface AssessmentMarkInput {
  student_id: string;
  subject_id: string;
  semester: number;
  teacher_id?: string;
  tc_attendance?: number;
  tc_class_test?: number;
  tc_quiz?: number;
  tc_midterm?: number;
  tc_assignment?: number;
  pc_attendance?: number;
  pc_oral?: number;
  pc_homework?: number;
  pc_behavior?: number;
  pc_job?: number;
  pc_report?: number;
}

export const useAssessmentMarks = (subjectId?: string, semester?: number) => {
  const [marks, setMarks] = useState<AssessmentMark[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMarks = async () => {
    if (!subjectId) {
      setMarks([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      let query = supabase
        .from('assessment_marks')
        .select('*')
        .eq('subject_id', subjectId);

      if (semester) {
        query = query.eq('semester', semester);
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;
      setMarks(data as AssessmentMark[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMarks();
  }, [subjectId, semester]);

  const upsertMark = async (input: AssessmentMarkInput) => {
    try {
      // Calculate totals
      const tcTotal = (input.tc_attendance || 0) + 
                      (input.tc_class_test || 0) + 
                      (input.tc_quiz || 0) + 
                      (input.tc_midterm || 0) + 
                      (input.tc_assignment || 0);

      const pcTotal = (input.pc_attendance || 0) + 
                      (input.pc_oral || 0) + 
                      (input.pc_homework || 0) + 
                      (input.pc_behavior || 0) + 
                      (input.pc_job || 0) + 
                      (input.pc_report || 0);

      const grandTotal = tcTotal + pcTotal;

      const dataToUpsert = {
        ...input,
        tc_total: tcTotal,
        pc_total: pcTotal,
        grand_total: grandTotal
      };

      // Check if record exists
      const { data: existingData } = await supabase
        .from('assessment_marks')
        .select('id')
        .eq('student_id', input.student_id)
        .eq('subject_id', input.subject_id)
        .eq('semester', input.semester)
        .maybeSingle();

      let result;
      if (existingData) {
        // Update existing record
        result = await supabase
          .from('assessment_marks')
          .update(dataToUpsert)
          .eq('id', existingData.id)
          .select()
          .single();
      } else {
        // Insert new record
        result = await supabase
          .from('assessment_marks')
          .insert([dataToUpsert])
          .select()
          .single();
      }

      if (result.error) throw result.error;
      
      await fetchMarks();
      return { data: result.data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const bulkUpsertMarks = async (inputs: AssessmentMarkInput[]) => {
    try {
      for (const input of inputs) {
        const result = await upsertMark(input);
        if (result.error) throw result.error;
      }
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  const getMarkByStudentId = (studentId: string) => {
    return marks.find(m => m.student_id === studentId);
  };

  return {
    marks,
    loading,
    error,
    upsertMark,
    bulkUpsertMarks,
    getMarkByStudentId,
    refetch: fetchMarks
  };
};
