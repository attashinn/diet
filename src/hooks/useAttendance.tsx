import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface AttendanceRecord {
  id: string;
  student_id: string;
  subject_id: string;
  date: string;
  status: string;
  recorded_by: string | null;
  created_at: string;
}

export interface AttendanceInput {
  student_id: string;
  subject_id: string;
  date: string;
  status: 'present' | 'absent' | 'late' | 'leave';
  recorded_by?: string;
}

export const useAttendance = (subjectId?: string, date?: string) => {
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAttendance = async () => {
    if (!subjectId || !date) {
      setAttendance([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const { data, error: fetchError } = await supabase
        .from('attendance')
        .select('*')
        .eq('subject_id', subjectId)
        .eq('date', date);

      if (fetchError) throw fetchError;
      setAttendance(data as AttendanceRecord[]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAttendance();
  }, [subjectId, date]);

  const saveAttendance = async (records: AttendanceInput[]) => {
    try {
      // First delete existing records for this date and subject
      if (records.length > 0) {
        await supabase
          .from('attendance')
          .delete()
          .eq('subject_id', records[0].subject_id)
          .eq('date', records[0].date);
      }

      // Insert new records
      const { data, error } = await supabase
        .from('attendance')
        .insert(records)
        .select();

      if (error) throw error;
      
      await fetchAttendance();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const getAttendanceStats = async (subjectId: string, startDate?: string, endDate?: string) => {
    try {
      let query = supabase
        .from('attendance')
        .select('*')
        .eq('subject_id', subjectId);

      if (startDate) {
        query = query.gte('date', startDate);
      }
      if (endDate) {
        query = query.lte('date', endDate);
      }

      const { data, error } = await query;
      if (error) throw error;

      const stats = {
        total: data.length,
        present: data.filter(r => r.status === 'present').length,
        absent: data.filter(r => r.status === 'absent').length,
        late: data.filter(r => r.status === 'late').length,
        leave: data.filter(r => r.status === 'leave').length,
      };

      return { stats, error: null };
    } catch (err: any) {
      return { stats: null, error: err };
    }
  };

  return {
    attendance,
    loading,
    error,
    saveAttendance,
    getAttendanceStats,
    refetch: fetchAttendance
  };
};
