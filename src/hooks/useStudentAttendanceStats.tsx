import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface AttendanceStats {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  totalClasses: number;
  present: number;
  absent: number;
  late: number;
  leave: number;
  percentage: number;
}

export const useStudentAttendanceStats = (studentId?: string) => {
  const [stats, setStats] = useState<AttendanceStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    if (!studentId) {
      setStats([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      
      // Get all attendance records for this student
      const { data: attendanceData, error: attendanceError } = await supabase
        .from('attendance')
        .select(`
          *,
          subject:subjects(id, code, name, name_bn)
        `)
        .eq('student_id', studentId);

      if (attendanceError) throw attendanceError;

      // Group by subject and calculate stats
      const subjectMap = new Map<string, AttendanceStats>();

      attendanceData?.forEach((record: any) => {
        const subjectId = record.subject_id;
        
        if (!subjectMap.has(subjectId)) {
          subjectMap.set(subjectId, {
            subjectId,
            subjectCode: record.subject?.code || '',
            subjectName: record.subject?.name_bn || record.subject?.name || '',
            totalClasses: 0,
            present: 0,
            absent: 0,
            late: 0,
            leave: 0,
            percentage: 0
          });
        }

        const stat = subjectMap.get(subjectId)!;
        stat.totalClasses++;
        
        switch (record.status) {
          case 'present':
            stat.present++;
            break;
          case 'absent':
            stat.absent++;
            break;
          case 'late':
            stat.late++;
            break;
          case 'leave':
            stat.leave++;
            break;
        }
      });

      // Calculate percentages
      subjectMap.forEach(stat => {
        if (stat.totalClasses > 0) {
          // Present + Late (counted as present) for percentage calculation
          stat.percentage = Math.round(((stat.present + stat.late) / stat.totalClasses) * 100);
        }
      });

      setStats(Array.from(subjectMap.values()));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, [studentId]);

  const getOverallAttendance = () => {
    if (stats.length === 0) return 0;
    const totalPercentage = stats.reduce((sum, s) => sum + s.percentage, 0);
    return Math.round(totalPercentage / stats.length);
  };

  return {
    stats,
    loading,
    error,
    getOverallAttendance,
    refetch: fetchStats
  };
};
