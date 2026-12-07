import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { reviewDepartmentRoutinesRpc } from '@/lib/neon-admin';
import type {
  ClassroomRecord,
  GeneratedSlotDraft,
  GenerationScopeMode,
  TeacherAvailabilityRecord,
  TimetableGenerationResult,
} from '@/lib/timetable-generator';

export type RoutineStatus =
  | 'draft'
  | 'pending_approval'
  | 'revision_requested'
  | 'published'
  | 'cancelled';
export type RoutineClassType = 'theory' | 'practical';
export type { ClassroomRecord, TeacherAvailabilityRecord };

export interface Routine {
  id: string;
  batch_id: string;
  batch_uuid: string | null;
  section_id: string | null;
  session_id: string | null;
  subject_offering_id: string | null;
  teacher_assignment_id: string | null;
  technology_code: string;
  semester: number;
  subject_id: string | null;
  teacher_id: string | null;
  teacher_name?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_number: string | null;
  classroom_id?: string | null;
  generation_run_id?: string | null;
  class_type: RoutineClassType;
  period_id: string | null;
  status: RoutineStatus;
  submitted_at?: string | null;
  hod_reviewed_at?: string | null;
  revision_notes?: string | null;
  published_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  subject?: {
    id: string;
    name: string;
    name_bn: string | null;
    code: string;
    subject_type?: string;
  } | null;
  teacher?: {
    id: string;
    employee_id?: string | null;
    profile?: {
      full_name: string;
    } | null;
  } | null;
  section?: {
    id: string;
    section_code: string;
    name: string;
  } | null;
  session?: {
    id: string;
    code: string;
    name: string;
  } | null;
}

export interface WorkingDayConfig {
  day_of_week: number;
  day_name: string;
  is_working_day: boolean;
  sort_order: number;
}

export interface ClassPeriod {
  id: string;
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
  is_active: boolean;
}

export interface AcademicHoliday {
  id: string;
  holiday_date: string;
  title: string;
  holiday_type: 'public' | 'institute' | 'exam_break' | 'other';
  session_id: string | null;
  description: string | null;
  is_active: boolean;
}

export interface CreateRoutineInput {
  batch_id: string;
  batch_uuid?: string | null;
  section_id?: string | null;
  session_id?: string | null;
  subject_offering_id?: string | null;
  teacher_assignment_id: string;
  technology_code: string;
  semester: number;
  subject_id: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_number: string;
  classroom_id?: string | null;
  generation_run_id?: string | null;
  class_type: RoutineClassType;
  period_id?: string | null;
  status?: RoutineStatus;
}

interface UseRoutinesOptions {
  teacherId?: string;
  sectionId?: string;
  sessionId?: string;
  includeCancelled?: boolean;
  enabled?: boolean;
}

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_BN = DAYS_EN;

const toLocalIsoDate = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const useRoutines = (
  technologyCode?: string,
  semester?: number,
  batch?: string,
  options?: UseRoutinesOptions,
) => {
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [workingDays, setWorkingDays] = useState<WorkingDayConfig[]>([]);
  const [periods, setPeriods] = useState<ClassPeriod[]>([]);
  const [holidays, setHolidays] = useState<AcademicHoliday[]>([]);
  const [classrooms, setClassrooms] = useState<ClassroomRecord[]>([]);
  const [teacherAvailability, setTeacherAvailability] = useState<TeacherAvailabilityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const hasLoadedRef = useRef(false);
  const { toast } = useToast();

  const teacherId = options?.teacherId;
  const sectionId = options?.sectionId;
  const sessionId = options?.sessionId;
  const includeCancelled = options?.includeCancelled ?? true;
  const enabled = options?.enabled ?? true;

  useEffect(() => {
    hasLoadedRef.current = false;
  }, [enabled, includeCancelled, technologyCode, semester, batch, teacherId, sectionId, sessionId]);

  const fetchRoutines = useCallback(async () => {
    if (!enabled) {
      setRoutines([]);
      setLoading(false);
      hasLoadedRef.current = false;
      return;
    }

    try {
      if (!hasLoadedRef.current) {
        setLoading(true);
      }
      let query = supabase
        .from('routines')
        .select(`
          *,
          subject:subjects(id, name, name_bn, code, subject_type),
          teacher:teachers(id, employee_id, profile:profiles(full_name)),
          section:academic_sections(id, section_code, name),
          session:academic_sessions(id, code, name)
        `)
        .eq('is_active', true)
        .order('day_of_week')
        .order('start_time');

      if (!includeCancelled) {
        query = query.neq('status', 'cancelled');
      }
      if (technologyCode) {
        query = query.eq('technology_code', technologyCode);
      }
      if (semester) {
        query = query.eq('semester', semester);
      }
      if (batch) {
        query = query.eq('batch_id', batch);
      }
      if (teacherId) {
        query = query.eq('teacher_id', teacherId);
      }
      if (sectionId) {
        query = query.eq('section_id', sectionId);
      }
      if (sessionId) {
        query = query.eq('session_id', sessionId);
      }

      const [routineRes, wdRes, perRes, holRes, roomRes, availRes] = await Promise.all([
        query,
        supabase.from('academic_working_days').select('*').order('sort_order'),
        supabase.from('class_periods').select('*').eq('is_active', true).order('period_number'),
        supabase.from('academic_holidays').select('*').eq('is_active', true).order('holiday_date'),
        supabase.from('classrooms').select('*').eq('is_active', true).order('room_code'),
        supabase.from('teacher_availability').select('*').eq('is_active', true).order('day_of_week').order('start_time'),
      ]);

      if (routineRes.error) throw routineRes.error;
      if (wdRes.error) throw wdRes.error;
      if (perRes.error) throw perRes.error;
      if (holRes.error) throw holRes.error;

      setRoutines((routineRes.data || []) as unknown as Routine[]);
      setWorkingDays((wdRes.data || []) as WorkingDayConfig[]);
      setPeriods((perRes.data || []) as ClassPeriod[]);
      setHolidays((holRes.data || []) as AcademicHoliday[]);
      setClassrooms((roomRes.data || []) as unknown as ClassroomRecord[]);
      setTeacherAvailability((availRes.data || []) as unknown as TeacherAvailabilityRecord[]);
      hasLoadedRef.current = true;
    } catch (error: any) {
      console.error('Error fetching routines:', error);
      toast({
        title: 'Error',
        description: error?.message || 'Failed to load class routines',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [enabled, includeCancelled, technologyCode, semester, batch, teacherId, sectionId, sessionId, toast]);

  useEffect(() => {
    fetchRoutines();
  }, [fetchRoutines]);

  useLiveSync(['routines', 'assignments'], fetchRoutines);

  const createRoutine = async (input: CreateRoutineInput) => {
    try {
      const { data, error } = await supabase
        .from('routines')
        .insert(input)
        .select()
        .single();

      if (error) throw error;

      toast({
        title: 'Success',
        description: input.status === 'published' ? 'Class routine published' : 'Class slot saved as draft',
      });

      emitSync('routines');
      await fetchRoutines();
      return data;
    } catch (error: any) {
      toast({
        title: 'Schedule Conflict / Error',
        description: error?.message || 'Failed to add routine',
        variant: 'destructive',
      });
      return null;
    }
  };

  const updateRoutine = async (id: string, updates: Partial<CreateRoutineInput> & { status?: RoutineStatus; cancellation_reason?: string | null }) => {
    try {
      const { data, error } = await supabase
        .from('routines')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Routine updated successfully',
      });

      emitSync('routines');
      await fetchRoutines();
      return data;
    } catch (error: any) {
      toast({
        title: 'Schedule Conflict / Error',
        description: error?.message || 'Failed to update routine',
        variant: 'destructive',
      });
      return null;
    }
  };

  const publishRoutine = async (id: string) => {
    return updateRoutine(id, { status: 'published' });
  };

  const publishDraftsInScope = async (ids: string[]) => {
    if (ids.length === 0) return false;
    try {
      const { error } = await supabase
        .from('routines')
        .update({ status: 'published' })
        .in('id', ids)
        .eq('status', 'draft');
      if (error) throw error;

      toast({
        title: 'Published',
        description: `${ids.length} schedule slot(s) published to teachers and students`,
      });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: unknown) {
      toast({
        title: 'Publish Failed',
        description: error instanceof Error ? error.message : 'Could not publish routine slots',
        variant: 'destructive',
      });
      return false;
    }
  };

  const reviewRoutineWorkflow = async (
    routineIds: string[],
    decision: 'submit_for_approval' | 'approve_publish' | 'request_revision' | 'cancel',
    notes?: string,
  ) => {
    try {
      const updated = await reviewDepartmentRoutinesRpc({ routineIds, decision, notes });
      const labelMap: Record<typeof decision, string> = {
        submit_for_approval: `${updated} routine slot(s) submitted for HOD approval.`,
        approve_publish: `${updated} routine slot(s) approved and published.`,
        request_revision: `${updated} routine slot(s) returned for revision.`,
        cancel: `${updated} routine slot(s) cancelled.`,
      };
      toast({
        title: 'Routine Workflow Updated',
        description: labelMap[decision],
      });
      await fetchRoutines();
      return true;
    } catch (error: unknown) {
      toast({
        title: 'Workflow Error',
        description: error instanceof Error ? error.message : 'Failed to update routine status',
        variant: 'destructive',
      });
      return false;
    }
  };

  const cancelRoutine = async (id: string, reason?: string) => {
    try {
      const { data, error } = await supabase
        .from('routines')
        .update({
          status: 'cancelled',
          cancellation_reason: reason?.trim() || null,
        })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;

      toast({
        title: 'Class Cancelled',
        description: 'Routine slot marked as cancelled',
      });
      emitSync('routines');
      await fetchRoutines();
      return data;
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.message || 'Failed to cancel routine',
        variant: 'destructive',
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
        title: 'Success',
        description: 'Routine entry removed',
      });

      emitSync('routines');
      await fetchRoutines();
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.message || 'Failed to remove routine',
        variant: 'destructive',
      });
    }
  };

  const toggleWorkingDay = async (dayOfWeek: number, isWorking: boolean) => {
    try {
      const { error } = await supabase
        .from('academic_working_days')
        .update({ is_working_day: isWorking })
        .eq('day_of_week', dayOfWeek);
      if (error) throw error;

      toast({
        title: 'Working Days Updated',
        description: `${DAYS_EN[dayOfWeek]} marked as ${isWorking ? 'working day' : 'non-working day'}`,
      });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.message || 'Failed to update working day',
        variant: 'destructive',
      });
      return false;
    }
  };

  const upsertPeriod = async (period: {
    id?: string;
    period_number: number;
    name: string;
    start_time: string;
    end_time: string;
    is_break?: boolean;
  }) => {
    try {
      if (period.id) {
        const { error } = await supabase
          .from('class_periods')
          .update({
            period_number: period.period_number,
            name: period.name,
            start_time: period.start_time,
            end_time: period.end_time,
            is_break: period.is_break ?? false,
          })
          .eq('id', period.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('class_periods').insert({
          period_number: period.period_number,
          name: period.name,
          start_time: period.start_time,
          end_time: period.end_time,
          is_break: period.is_break ?? false,
          is_active: true,
        });
        if (error) throw error;
      }
      toast({ title: 'Success', description: 'Class period saved' });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.message || 'Failed to save class period',
        variant: 'destructive',
      });
      return false;
    }
  };

  const deletePeriod = async (id: string) => {
    try {
      const { error } = await supabase
        .from('class_periods')
        .update({ is_active: false })
        .eq('id', id);
      if (error) throw error;
      toast({ title: 'Period Removed' });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({ title: 'Error', description: error?.message || 'Failed to remove period', variant: 'destructive' });
      return false;
    }
  };

  const createHoliday = async (input: {
    holiday_date: string;
    title: string;
    holiday_type: 'public' | 'institute' | 'exam_break' | 'other';
    session_id?: string | null;
    description?: string;
  }) => {
    try {
      const { error } = await supabase.from('academic_holidays').insert({
        ...input,
        session_id: input.session_id || null,
        is_active: true,
      });
      if (error) throw error;
      toast({ title: 'Holiday Added', description: `${input.title} on ${input.holiday_date}` });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({ title: 'Error', description: error?.message || 'Failed to add holiday', variant: 'destructive' });
      return false;
    }
  };

  const deleteHoliday = async (id: string) => {
    try {
      const { error } = await supabase
        .from('academic_holidays')
        .update({ is_active: false })
        .eq('id', id);
      if (error) throw error;
      toast({ title: 'Holiday Removed' });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({ title: 'Error', description: error?.message || 'Failed to remove holiday', variant: 'destructive' });
      return false;
    }
  };

  const createClassroom = async (input: {
    room_code: string;
    name: string;
    room_type: 'classroom' | 'laboratory' | 'shared';
    technology_code?: string | null;
    capacity?: number | null;
    building?: string | null;
  }) => {
    try {
      const { error } = await supabase.from('classrooms').insert({
        room_code: input.room_code.trim(),
        name: input.name.trim(),
        room_type: input.room_type,
        technology_code: input.technology_code || null,
        capacity: input.capacity || null,
        building: input.building?.trim() || null,
        is_active: true,
      });
      if (error) throw error;
      toast({ title: 'Classroom Added', description: `${input.room_code} saved` });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({ title: 'Error', description: error?.message || 'Failed to add classroom', variant: 'destructive' });
      return false;
    }
  };

  const deleteClassroom = async (id: string) => {
    try {
      const { error } = await supabase.from('classrooms').update({ is_active: false }).eq('id', id);
      if (error) throw error;
      toast({ title: 'Classroom Removed' });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({ title: 'Error', description: error?.message || 'Failed to remove classroom', variant: 'destructive' });
      return false;
    }
  };

  const createTeacherAvailability = async (input: {
    teacher_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    is_available: boolean;
    notes?: string;
  }) => {
    try {
      const { error } = await supabase.from('teacher_availability').insert({
        teacher_id: input.teacher_id,
        day_of_week: input.day_of_week,
        start_time: input.start_time,
        end_time: input.end_time,
        is_available: input.is_available,
        notes: input.notes?.trim() || null,
        is_active: true,
      });
      if (error) throw error;
      toast({ title: 'Availability Saved' });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({ title: 'Error', description: error?.message || 'Failed to save availability', variant: 'destructive' });
      return false;
    }
  };

  const deleteTeacherAvailability = async (id: string) => {
    try {
      const { error } = await supabase.from('teacher_availability').update({ is_active: false }).eq('id', id);
      if (error) throw error;
      toast({ title: 'Availability Rule Removed' });
      emitSync('routines');
      await fetchRoutines();
      return true;
    } catch (error: any) {
      toast({ title: 'Error', description: error?.message || 'Failed to remove availability', variant: 'destructive' });
      return false;
    }
  };

  const commitGeneratedTimetable = async (params: {
    scopeMode: GenerationScopeMode;
    sessionId: string | null;
    technologyCode?: string | null;
    semester?: number | null;
    batchId?: string | null;
    sectionId?: string | null;
    result: TimetableGenerationResult;
    slots: GeneratedSlotDraft[];
    publishImmediately: boolean;
    replaceExistingDrafts: boolean;
    existingDraftIds: string[];
  }) => {
    const insertedIds: string[] = [];
    let runId: string | null = null;
    try {
      if (params.replaceExistingDrafts && params.existingDraftIds.length > 0) {
        const { error: delDraftErr } = await supabase
          .from('routines')
          .update({ is_active: false })
          .in('id', params.existingDraftIds)
          .eq('status', 'draft');
        if (delDraftErr) throw delDraftErr;
      }

      const { data: runRow, error: runErr } = await supabase
        .from('routine_generation_runs')
        .insert({
          session_id: params.sessionId,
          scope_mode: params.scopeMode,
          technology_code: params.technologyCode || null,
          semester: params.semester || null,
          batch_id: params.batchId || null,
          section_id: params.sectionId || null,
          status: params.publishImmediately ? 'published' : 'draft',
          total_required_slots: params.result.summary.requiredPeriods,
          scheduled_slots: params.slots.reduce((s, r) => s + r.periodSpan, 0),
          unscheduled_slots: params.result.summary.unscheduledPeriods,
          missing_prerequisites: params.result.missingPrerequisites as any,
          unsatisfiable_constraints: params.result.unsatisfiableConstraints as any,
          summary: params.result.summary as any,
          published_at: params.publishImmediately ? new Date().toISOString() : null,
        })
        .select('id')
        .single();

      if (runErr) throw runErr;
      runId = runRow.id;

      const payloads = params.slots.map((slot) => ({
        batch_id: slot.batchCode,
        batch_uuid: slot.batchUuid,
        section_id: slot.sectionId,
        session_id: slot.sessionId,
        subject_offering_id: slot.subjectOfferingId,
        teacher_assignment_id: slot.teacherAssignmentId,
        technology_code: slot.technologyCode,
        semester: slot.semester,
        subject_id: slot.subjectId,
        teacher_id: slot.teacherId,
        day_of_week: slot.dayOfWeek,
        start_time: slot.startTime,
        end_time: slot.endTime,
        room_number: slot.roomNumber,
        classroom_id: slot.classroomId,
        generation_run_id: runId,
        class_type: slot.classType,
        period_id: slot.periodId,
        status: (params.publishImmediately ? 'published' : 'draft') as RoutineStatus,
      }));

      const { data: insertedRows, error: insertErr } = await supabase
        .from('routines')
        .insert(payloads)
        .select('id');

      if (insertErr) throw insertErr;
      for (const r of insertedRows || []) insertedIds.push(r.id);

      toast({
        title: params.publishImmediately ? 'Timetable Generated & Published' : 'Draft Timetable Saved',
        description: `${payloads.length} schedule slot(s) saved across ${params.result.summary.cohortsEvaluated} cohort(s).`,
      });
      emitSync('routines');
      await fetchRoutines();
      return { ok: true, runId, insertedCount: payloads.length };
    } catch (error: any) {
      if (insertedIds.length > 0) {
        await supabase.from('routines').update({ is_active: false }).in('id', insertedIds);
      }
      if (runId) {
        await supabase.from('routine_generation_runs').update({ status: 'failed' }).eq('id', runId);
      }
      toast({
        title: 'Timetable Save / Conflict Error',
        description: error?.message || 'Failed to save generated timetable',
        variant: 'destructive',
      });
      return { ok: false, runId, insertedCount: 0, error: error?.message };
    }
  };

  const isWorkingDay = useCallback(
    (dayOfWeek: number) => {
      const found = workingDays.find((d) => d.day_of_week === dayOfWeek);
      return found ? found.is_working_day : dayOfWeek !== 5 && dayOfWeek !== 6;
    },
    [workingDays],
  );

  const getHolidayForDate = useCallback(
    (date: Date = new Date()) => {
      const iso = toLocalIsoDate(date);
      return holidays.find((h) => h.holiday_date === iso) || null;
    },
    [holidays],
  );

  const getTodayRoutines = () => {
    const today = new Date().getDay();
    return routines.filter((r) => r.day_of_week === today && r.status !== 'cancelled');
  };

  const getRoutinesByDay = (dayOfWeek: number) => {
    return routines.filter((r) => r.day_of_week === dayOfWeek);
  };

  const getRoutineTeacherName = (routine: Routine) =>
    routine.teacher?.profile?.full_name || routine.teacher_name || null;

  const activeRoutines = routines.filter((r) => r.status !== 'cancelled');

  const getDayName = (dayOfWeek: number) => DAYS_BN[dayOfWeek] || '';

  const formatTime = (time: string) => {
    if (!time) return '';
    const [hours, minutes] = time.split(':');
    const hour = parseInt(hours, 10);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  return {
    routines,
    activeRoutines,
    workingDays,
    periods,
    holidays,
    classrooms,
    teacherAvailability,
    loading,
    createRoutine,
    updateRoutine,
    publishRoutine,
    publishDraftsInScope,
    reviewRoutineWorkflow,
    cancelRoutine,
    deleteRoutine,
    toggleWorkingDay,
    upsertPeriod,
    deletePeriod,
    createHoliday,
    deleteHoliday,
    createClassroom,
    deleteClassroom,
    createTeacherAvailability,
    deleteTeacherAvailability,
    commitGeneratedTimetable,
    isWorkingDay,
    getHolidayForDate,
    getTodayRoutines,
    getRoutinesByDay,
    getRoutineTeacherName,
    getDayName,
    formatTime,
    refetch: fetchRoutines,
    DAYS_BN,
  };
};
