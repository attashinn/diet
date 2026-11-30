import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface StudentMarkData {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  creditTotal: number;
  // Theory Component (TC)
  tcMidterm: number;
  tcClassTest: number;
  tcQuiz: number;
  tcAssignment: number;
  tcAttendance: number;
  tcTotal: number;
  // Practical Component (PC)
  pcJob: number;
  pcReport: number;
  pcOral: number;
  pcHomework: number;
  pcAttendance: number;
  pcBehavior: number;
  pcTotal: number;
  // Grand Total
  grandTotal: number;
}

export const useStudentMarks = (studentId?: string, semester?: number) => {
  const [marks, setMarks] = useState<StudentMarkData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMarks = async () => {
    if (!studentId) {
      setMarks([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      
      // Get all assessment marks for this student
      let query = supabase
        .from('assessment_marks')
        .select(`
          *,
          subject:subjects(id, code, name, name_bn, subject_type, credit_total)
        `)
        .eq('student_id', studentId);

      if (semester) {
        query = query.eq('semester', semester);
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;

      const marksData: StudentMarkData[] = (data || []).map((record: any) => ({
        subjectId: record.subject_id,
        subjectCode: record.subject?.code || '',
        subjectName: record.subject?.name_bn || record.subject?.name || '',
        subjectType: record.subject?.subject_type || 'theory',
        creditTotal: record.subject?.credit_total || 0,
        tcMidterm: record.tc_midterm || 0,
        tcClassTest: record.tc_class_test || 0,
        tcQuiz: record.tc_quiz || 0,
        tcAssignment: record.tc_assignment || 0,
        tcAttendance: record.tc_attendance || 0,
        tcTotal: record.tc_total || 0,
        pcJob: record.pc_job || 0,
        pcReport: record.pc_report || 0,
        pcOral: record.pc_oral || 0,
        pcHomework: record.pc_homework || 0,
        pcAttendance: record.pc_attendance || 0,
        pcBehavior: record.pc_behavior || 0,
        pcTotal: record.pc_total || 0,
        grandTotal: record.grand_total || 0
      }));

      setMarks(marksData);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMarks();
  }, [studentId, semester]);

  const getTotalMarks = () => {
    return marks.reduce((sum, m) => sum + m.grandTotal, 0);
  };

  const getAveragePercentage = () => {
    if (marks.length === 0) return 0;
    const totalPossible = marks.length * 100; // Assuming each subject is out of 100
    const totalObtained = marks.reduce((sum, m) => sum + m.grandTotal, 0);
    return Math.round((totalObtained / totalPossible) * 100);
  };

  const getMarkBySubjectId = (subjectId: string) => {
    return marks.find(m => m.subjectId === subjectId);
  };

  return {
    marks,
    loading,
    error,
    getTotalMarks,
    getAveragePercentage,
    getMarkBySubjectId,
    refetch: fetchMarks
  };
};
