import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface PerformanceMetrics {
  studentPerformanceScore: number;
  studentAttendanceScore: number;
  punctualityScore: number;
  overallScore: number;
  totalClasses: number;
  classesTaken: number;
  avgStudentMarks: number;
  avgStudentAttendance: number;
  avgPunctuality: number;
}

type PeriodType = 'daily' | 'weekly' | 'monthly';

interface PerformanceRecord {
  id: string;
  teacher_id: string;
  period_type: PeriodType;
  period_start: string;
  period_end: string;
  student_performance_score: number;
  student_attendance_score: number;
  punctuality_score: number;
  overall_score: number;
  total_classes: number;
  classes_taken: number;
}

export const useTeacherPerformance = (teacherId?: string) => {
  const [performance, setPerformance] = useState<PerformanceMetrics | null>(null);
  const [history, setHistory] = useState<PerformanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const calculatePerformance = async () => {
    if (!teacherId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);

      // Get teacher's subject assignments
      const { data: assignments } = await supabase
        .from('teacher_subject_assignments')
        .select('subject_id, technology_code, semester')
        .eq('teacher_id', teacherId)
        .eq('is_active', true);

      if (!assignments || assignments.length === 0) {
        setPerformance({
          studentPerformanceScore: 0,
          studentAttendanceScore: 0,
          punctualityScore: 0,
          overallScore: 0,
          totalClasses: 0,
          classesTaken: 0,
          avgStudentMarks: 0,
          avgStudentAttendance: 0,
          avgPunctuality: 0
        });
        setLoading(false);
        return;
      }

      const subjectIds = assignments.map(a => a.subject_id);

      // 1. Calculate Student Performance Score (based on avg marks)
      const { data: marks } = await supabase
        .from('assessment_marks')
        .select('grand_total')
        .in('subject_id', subjectIds)
        .eq('teacher_id', teacherId)
        .not('grand_total', 'is', null);

      const avgMarks = marks && marks.length > 0
        ? marks.reduce((sum, m) => sum + (m.grand_total || 0), 0) / marks.length
        : 0;
      
      // Convert to 0-100 scale (assuming max marks is 100)
      const studentPerformanceScore = Math.min(avgMarks, 100);

      // 2. Calculate Student Attendance Score
      const { data: attendanceData } = await supabase
        .from('attendance')
        .select('status')
        .in('subject_id', subjectIds)
        .eq('recorded_by', teacherId);

      let studentAttendanceScore = 0;
      if (attendanceData && attendanceData.length > 0) {
        const presentCount = attendanceData.filter(a => a.status === 'present').length;
        studentAttendanceScore = (presentCount / attendanceData.length) * 100;
      }

      // 3. Calculate Punctuality Score
      const { data: teacherAttendance } = await supabase
        .from('teacher_attendance')
        .select('punctuality_score, status')
        .eq('teacher_id', teacherId)
        .in('status', ['checked_in', 'checked_out']);

      let punctualityScore = 100;
      let avgPunctuality = 0;
      if (teacherAttendance && teacherAttendance.length > 0) {
        // Average punctuality (positive = early, negative = late)
        avgPunctuality = teacherAttendance.reduce((sum, t) => sum + (t.punctuality_score || 0), 0) / teacherAttendance.length;
        
        // Convert to 0-100 scale
        // Perfect score if on time or early, reduce for lateness
        if (avgPunctuality >= 0) {
          punctualityScore = 100;
        } else {
          // Deduct 5 points per minute late, minimum 0
          punctualityScore = Math.max(0, 100 + (avgPunctuality * 5));
        }
      }

      // 4. Count classes
      const { data: routines } = await supabase
        .from('routines')
        .select('id')
        .eq('teacher_id', teacherId)
        .eq('is_active', true);

      const totalClasses = (routines?.length || 0) * 4; // Assuming 4 weeks
      const classesTaken = teacherAttendance?.filter(t => t.status === 'checked_out').length || 0;

      // 5. Calculate Overall Score (weighted average)
      const overallScore = (
        (studentPerformanceScore * 0.4) + // 40% weight
        (studentAttendanceScore * 0.3) +  // 30% weight
        (punctualityScore * 0.3)          // 30% weight
      );

      setPerformance({
        studentPerformanceScore: Math.round(studentPerformanceScore * 10) / 10,
        studentAttendanceScore: Math.round(studentAttendanceScore * 10) / 10,
        punctualityScore: Math.round(punctualityScore * 10) / 10,
        overallScore: Math.round(overallScore * 10) / 10,
        totalClasses,
        classesTaken,
        avgStudentMarks: Math.round(avgMarks * 10) / 10,
        avgStudentAttendance: Math.round(studentAttendanceScore * 10) / 10,
        avgPunctuality: Math.round(avgPunctuality * 10) / 10
      });

      // Fetch history records
      const historyResult = await supabase
        .from('teacher_performance')
        .select('*')
        .eq('teacher_id', teacherId)
        .order('period_start', { ascending: false })
        .limit(30);

      setHistory((historyResult.data || []) as PerformanceRecord[]);

    } catch (error: any) {
      console.error('Error calculating performance:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    calculatePerformance();
  }, [teacherId]);

  // Get performance grade
  const getGrade = (score: number) => {
    if (score >= 90) return { grade: 'A+', label: 'Outstanding', color: 'text-success' };
    if (score >= 80) return { grade: 'A', label: 'Excellent', color: 'text-success' };
    if (score >= 70) return { grade: 'B+', label: 'Very Good', color: 'text-primary' };
    if (score >= 60) return { grade: 'B', label: 'Good', color: 'text-primary' };
    if (score >= 50) return { grade: 'C', label: 'Average', color: 'text-warning' };
    return { grade: 'D', label: 'Needs Improvement', color: 'text-destructive' };
  };

  return {
    performance,
    history,
    loading,
    getGrade,
    refetch: calculatePerformance
  };
};
