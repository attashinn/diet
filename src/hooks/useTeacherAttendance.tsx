import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useProfile } from './useProfile';

type AttendanceStatus = 'pending' | 'checked_in' | 'checked_out' | 'absent';

interface TeacherAttendanceRecord {
  id: string;
  teacher_id: string;
  routine_id: string;
  date: string;
  check_in_time: string | null;
  check_out_time: string | null;
  scheduled_start: string;
  scheduled_end: string;
  punctuality_score: number;
  status: AttendanceStatus;
  notes: string | null;
  routine?: {
    id: string;
    start_time: string;
    end_time: string;
    subject?: {
      name: string;
      code: string;
    };
  };
}

export const useTeacherAttendance = (teacherId?: string) => {
  const [records, setRecords] = useState<TeacherAttendanceRecord[]>([]);
  const [todayRecords, setTodayRecords] = useState<TeacherAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const { teacherDetails } = useProfile();

  const actualTeacherId = teacherId || teacherDetails?.id;

  const fetchRecords = async () => {
    if (!actualTeacherId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const today = new Date().toISOString().split('T')[0];

      const { data, error } = await supabase
        .from('teacher_attendance')
        .select(`
          *,
          routine:routines(
            id,
            start_time,
            end_time,
            subject:subjects(name, code)
          )
        `)
        .eq('teacher_id', actualTeacherId)
        .order('date', { ascending: false });

      if (error) throw error;

      const typedData = (data || []) as TeacherAttendanceRecord[];
      setRecords(typedData);
      setTodayRecords(typedData.filter(r => r.date === today));
    } catch (error: any) {
      console.error('Error fetching teacher attendance:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords();
  }, [actualTeacherId]);

  const checkIn = async (routineId: string, scheduledStart: string, scheduledEnd: string) => {
    if (!actualTeacherId) {
      toast({
        title: "Error",
        description: "Teacher record not found",
        variant: "destructive",
      });
      return null;
    }

    try {
      const now = new Date();
      const today = now.toISOString().split('T')[0];
      
      // Calculate punctuality (difference in minutes from scheduled start)
      const [schedHour, schedMin] = scheduledStart.split(':').map(Number);
      const scheduledTime = new Date();
      scheduledTime.setHours(schedHour, schedMin, 0, 0);
      
      const diffMinutes = Math.round((scheduledTime.getTime() - now.getTime()) / 60000);
      
      const { data, error } = await supabase
        .from('teacher_attendance')
        .upsert({
          teacher_id: actualTeacherId,
          routine_id: routineId,
          date: today,
          check_in_time: now.toISOString(),
          scheduled_start: scheduledStart,
          scheduled_end: scheduledEnd,
          punctuality_score: diffMinutes, // Positive = early, 0 = on time, negative = late
          status: 'checked_in'
        }, {
          onConflict: 'teacher_id,routine_id,date'
        })
        .select()
        .single();

      if (error) throw error;

      toast({
        title: "Check-in Successful",
        description: diffMinutes >= 0 
          ? `You checked in ${diffMinutes} minutes early` 
          : `You checked in ${Math.abs(diffMinutes)} minutes late`,
        variant: diffMinutes >= 0 ? "default" : "destructive",
      });

      fetchRecords();
      return data;
    } catch (error: any) {
      console.error('Error checking in:', error);
      toast({
        title: "Error",
        description: "Failed to process check-in",
        variant: "destructive",
      });
      return null;
    }
  };

  const checkOut = async (recordId: string) => {
    try {
      const now = new Date();

      const { data, error } = await supabase
        .from('teacher_attendance')
        .update({
          check_out_time: now.toISOString(),
          status: 'checked_out'
        })
        .eq('id', recordId)
        .select()
        .single();

      if (error) throw error;

      toast({
        title: "Check-out Recorded",
        description: "Class marked as completed",
      });

      fetchRecords();
      return data;
    } catch (error: any) {
      console.error('Error checking out:', error);
      toast({
        title: "Error",
        description: "Failed to record check-out",
        variant: "destructive",
      });
      return null;
    }
  };

  // Check if currently within class time
  const isWithinClassTime = (startTime: string, endTime: string) => {
    const now = new Date();
    const [startHour, startMin] = startTime.split(':').map(Number);
    const [endHour, endMin] = endTime.split(':').map(Number);
    
    const start = new Date();
    start.setHours(startHour, startMin, 0, 0);
    
    const end = new Date();
    end.setHours(endHour, endMin, 0, 0);
    
    // Allow check-in 15 minutes before class starts
    start.setMinutes(start.getMinutes() - 15);
    
    return now >= start && now <= end;
  };

  // Get attendance record for a specific routine today
  const getTodayRecord = (routineId: string) => {
    return todayRecords.find(r => r.routine_id === routineId);
  };

  return {
    records,
    todayRecords,
    loading,
    checkIn,
    checkOut,
    isWithinClassTime,
    getTodayRecord,
    refetch: fetchRecords
  };
};
