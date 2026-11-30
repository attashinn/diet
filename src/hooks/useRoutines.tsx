import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface Routine {
  id: string;
  batch_id: string;
  technology_code: string;
  semester: number;
  subject_id: string;
  teacher_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_number: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  subject?: {
    id: string;
    name: string;
    name_bn: string | null;
    code: string;
  };
  teacher?: {
    id: string;
    profile?: {
      full_name: string;
    };
  };
}

interface CreateRoutineInput {
  batch_id: string;
  technology_code: string;
  semester: number;
  subject_id: string;
  teacher_id?: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_number?: string;
}

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_BN = DAYS_EN; // compatibility alias

export const useRoutines = (technologyCode?: string, semester?: number, batch?: string) => {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchRoutines = async () => {
    try {
      setLoading(true);
      let query = supabase
        .from('routines')
        .select(`
          *,
          subject:subjects(id, name, name_bn, code),
          teacher:teachers(id, profile:profiles(full_name))
        `)
        .eq('is_active', true)
        .order('day_of_week')
        .order('start_time');

      if (technologyCode) {
        query = query.eq('technology_code', technologyCode);
      }
      if (semester) {
        query = query.eq('semester', semester);
      }
      if (batch) {
        query = query.eq('batch_id', batch);
      }

      const { data, error } = await query;

      if (error) throw error;
      setRoutines(data || []);
    } catch (error: any) {
      console.error('Error fetching routines:', error);
      toast({
        title: "Error",
        description: "Failed to load class routines",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRoutines();
  }, [technologyCode, semester, batch]);

  const createRoutine = async (input: CreateRoutineInput) => {
    try {
      const { data, error } = await supabase
        .from('routines')
        .insert(input)
        .select()
        .single();

      if (error) throw error;
      
      toast({
        title: "Success",
        description: "Routine entry created successfully",
      });
      
      fetchRoutines();
      return data;
    } catch (error: any) {
      console.error('Error creating routine:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to add routine",
        variant: "destructive",
      });
      return null;
    }
  };

  const updateRoutine = async (id: string, updates: Partial<CreateRoutineInput>) => {
    try {
      const { data, error } = await supabase
        .from('routines')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      
      toast({
        title: "Success",
        description: "Routine updated successfully",
      });
      
      fetchRoutines();
      return data;
    } catch (error: any) {
      console.error('Error updating routine:', error);
      toast({
        title: "Error",
        description: "Failed to update routine",
        variant: "destructive",
      });
      return null;
    }
  };

  const deleteRoutine = async (id: string) => {
    try {
      const { error } = await supabase
        .from('routines')
        .update({ is_active: false })
        .eq('id', id);

      if (error) throw error;
      
      toast({
        title: "Success",
        description: "Routine entry removed",
      });
      
      fetchRoutines();
    } catch (error: any) {
      console.error('Error deleting routine:', error);
      toast({
        title: "Error",
        description: "Failed to remove routine",
        variant: "destructive",
      });
    }
  };

  // Get today's routines
  const getTodayRoutines = () => {
    const today = new Date().getDay();
    return routines.filter(r => r.day_of_week === today);
  };

  // Get routines for a specific day
  const getRoutinesByDay = (dayOfWeek: number) => {
    return routines.filter(r => r.day_of_week === dayOfWeek);
  };

  // Get day name in Bengali
  const getDayName = (dayOfWeek: number) => DAYS_BN[dayOfWeek];

  // Format time for display
  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(':');
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  return {
    routines,
    loading,
    createRoutine,
    updateRoutine,
    deleteRoutine,
    getTodayRoutines,
    getRoutinesByDay,
    getDayName,
    formatTime,
    refetch: fetchRoutines,
    DAYS_BN
  };
};
