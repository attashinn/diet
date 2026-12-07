import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import type { Json } from '@/integrations/supabase/types';
import {
  DEFAULT_ATTENDANCE_POLICY,
  type AttendancePolicyConfig,
  type AttendanceReportInputRecord,
  type CanonicalAttendanceStatus,
  normalizeAttendanceStatus,
} from '@/lib/attendance-utils';

export type AttendanceStatus = CanonicalAttendanceStatus;

export interface AttendanceRecord {
  id: string;
  student_id: string;
  subject_id: string;
  routine_id: string | null;
  technology_code: string | null;
  semester: number | null;
  batch_id: string | null;
  section_id: string | null;
  session_id: string | null;
  date: string;
  status: string;
  remarks: string | null;
  correction_reason: string | null;
  recorded_by: string | null;
  marked_at: string;
  updated_at: string;
  created_at: string;
}

export interface AttendanceAuditLogRecord {
  id: string;
  attendance_id: string | null;
  student_id: string;
  subject_id: string;
  routine_id: string | null;
  technology_code: string | null;
  semester: number | null;
  attendance_date: string;
  action: 'created' | 'corrected' | 'deleted';
  previous_status: string | null;
  new_status: string | null;
  previous_remarks: string | null;
  new_remarks: string | null;
  reason: string | null;
  changed_by_name: string | null;
  changed_at: string;
  student?: { roll_number: string; profile?: { full_name: string } | null } | null;
  subject?: { code: string; name: string } | null;
}

export interface EnrolledRoutineStudent {
  id: string;
  roll_number: string;
  name: string;
  technology: string;
  semester: number;
  batch: string | null;
  section_id: string | null;
}

export interface AttendanceInput {
  student_id: string;
  subject_id: string;
  routine_id?: string | null;
  date: string;
  status: AttendanceStatus | 'leave';
  remarks?: string | null;
  correction_reason?: string | null;
  recorded_by?: string;
}

export const useAttendance = (
  subjectId?: string,
  date?: string,
  routineId?: string,
) => {
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [policies, setPolicies] = useState<AttendancePolicyConfig[]>([DEFAULT_ATTENDANCE_POLICY]);
  const [auditLogs, setAuditLogs] = useState<AttendanceAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPolicies = useCallback(async () => {
    try {
      const { data, error: polErr } = await supabase
        .from('attendance_policies')
        .select('*')
        .eq('is_active', true)
        .order('technology_code', { ascending: true, nullsFirst: true });

      if (!polErr && data && data.length > 0) {
        setPolicies(data as unknown as AttendancePolicyConfig[]);
      }
    } catch (err) {
      console.warn('Could not load attendance policies:', err);
    }
  }, []);

  const fetchAttendance = useCallback(async () => {
    if (!date || (!routineId && !subjectId)) {
      setAttendance([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      let query = supabase
        .from('attendance')
        .select('*')
        .eq('date', date);

      if (routineId) {
        query = query.eq('routine_id', routineId);
      } else if (subjectId) {
        query = query.eq('subject_id', subjectId);
      }

      const { data, error: fetchError } = await query.order('created_at', { ascending: true });
      if (fetchError) throw fetchError;

      const normalized = ((data || []) as AttendanceRecord[]).map((row) => ({
        ...row,
        status: normalizeAttendanceStatus(row.status),
      }));
      setAttendance(normalized);
      setError(null);
    } catch (err: any) {
      setError(err.message);
      setAttendance([]);
    } finally {
      setLoading(false);
    }
  }, [date, routineId, subjectId]);

  const fetchAuditLogs = useCallback(async (filters?: {
    technologyCode?: string;
    semester?: number;
    subjectId?: string;
    date?: string;
  }) => {
    try {
      let query = supabase
        .from('attendance_audit_logs')
        .select(`
          *,
          student:students(roll_number, profile:profiles!students_profile_id_fkey(full_name)),
          subject:subjects(code, name)
        `)
        .order('changed_at', { ascending: false })
        .limit(100);

      if (filters?.technologyCode) query = query.eq('technology_code', filters.technologyCode);
      if (filters?.semester) query = query.eq('semester', filters.semester);
      if (filters?.subjectId) query = query.eq('subject_id', filters.subjectId);
      if (filters?.date) query = query.eq('attendance_date', filters.date);

      const { data, error: logErr } = await query;
      if (logErr) throw logErr;
      setAuditLogs((data || []) as unknown as AttendanceAuditLogRecord[]);
      return (data || []) as unknown as AttendanceAuditLogRecord[];
    } catch (err: any) {
      console.warn('Error loading attendance audit logs:', err);
      return [];
    }
  }, []);

  useEffect(() => {
    void fetchPolicies();
  }, [fetchPolicies]);

  useEffect(() => {
    void fetchAttendance();
  }, [fetchAttendance]);

  const refreshAll = useCallback(async () => {
    await Promise.all([fetchPolicies(), fetchAttendance()]);
  }, [fetchPolicies, fetchAttendance]);

  useLiveSync(['attendance', 'routines', 'assignments'], refreshAll);

  const getEnrolledStudentsForRoutine = useCallback(async (routine: {
    technology_code: string;
    semester: number;
    session_id: string | null;
    batch_id: string;
    batch_uuid: string | null;
    section_id: string | null;
    subject_id: string | null;
  }): Promise<{ students: EnrolledRoutineStudent[]; error: string | null }> => {
    try {
      let enrQuery = supabase
        .from('student_term_enrollments')
        .select(`
          student_id,
          section_id,
          batch_id,
          student:students!inner(
            id,
            roll_number,
            technology,
            semester,
            batch,
            section_id,
            is_deleted,
            profile:profiles!students_profile_id_fkey(full_name)
          )
        `)
        .eq('status', 'active')
        .eq('technology_code', routine.technology_code)
        .eq('semester', routine.semester);

      if (routine.session_id) {
        enrQuery = enrQuery.eq('session_id', routine.session_id);
      }
      if (routine.batch_uuid) {
        enrQuery = enrQuery.eq('batch_id', routine.batch_uuid);
      }
      if (routine.section_id) {
        enrQuery = enrQuery.eq('section_id', routine.section_id);
      }

      const [enrRes, droppedRes] = await Promise.all([
        enrQuery,
        routine.subject_id
          ? supabase
              .from('student_subject_enrollments')
              .select('student_id')
              .eq('subject_id', routine.subject_id)
              .eq('semester', routine.semester)
              .in('status', ['dropped', 'withdrawn'])
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (enrRes.error) throw enrRes.error;
      const droppedIds = new Set(((droppedRes as any).data || []).map((d: any) => d.student_id));

      const seen = new Set<string>();
      const list: EnrolledRoutineStudent[] = [];
      for (const row of (enrRes.data || []) as any[]) {
        const s = row.student;
        if (!s || s.is_deleted || seen.has(s.id) || droppedIds.has(s.id)) continue;
        if (!routine.batch_uuid && routine.batch_id && s.batch && s.batch !== routine.batch_id) continue;
        seen.add(s.id);
        list.push({
          id: s.id,
          roll_number: s.roll_number,
          name: s.profile?.full_name || 'N/A',
          technology: s.technology,
          semester: s.semester,
          batch: s.batch,
          section_id: row.section_id || s.section_id,
        });
      }

      list.sort((a, b) => a.roll_number.localeCompare(b.roll_number));
      return { students: list, error: null };
    } catch (err: any) {
      return { students: [], error: err?.message || 'Failed to retrieve enrolled students' };
    }
  }, []);

  /**
   * Atomically submit or correct attendance for a scheduled class routine via RPC.
   */
  const submitRoutineAttendance = async (params: {
    routineId: string;
    date: string;
    entries: Array<{ student_id: string; status: AttendanceStatus; remarks?: string | null }>;
    correctionReason?: string;
    allowUpdate?: boolean;
  }) => {
    try {
      const { data, error: rpcErr } = await supabase.rpc('submit_class_attendance', {
        _routine_id: params.routineId,
        _date: params.date,
        _entries: params.entries as unknown as Json,
        _correction_reason: params.correctionReason?.trim() || null,
        _allow_update: params.allowUpdate ?? true,
      });

      if (rpcErr) throw rpcErr;
      emitSync('attendance');
      await fetchAttendance();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  /**
   * Backward-compatible save helper (uses atomic RPC when routine_id is present).
   */
  const saveAttendance = async (records: AttendanceInput[], options?: { correctionReason?: string; allowUpdate?: boolean }) => {
    if (records.length === 0) return { data: [], error: null };

    const firstRoutineId = records[0].routine_id;
    if (firstRoutineId) {
      return submitRoutineAttendance({
        routineId: firstRoutineId,
        date: records[0].date,
        entries: records.map((r) => ({
          student_id: r.student_id,
          status: normalizeAttendanceStatus(r.status),
          remarks: r.remarks ?? null,
        })),
        correctionReason: options?.correctionReason || records[0].correction_reason || undefined,
        allowUpdate: options?.allowUpdate ?? true,
      });
    }

    try {
      const { data, error: upsertErr } = await supabase
        .from('attendance')
        .upsert(
          records.map((r) => ({
            student_id: r.student_id,
            subject_id: r.subject_id,
            date: r.date,
            status: normalizeAttendanceStatus(r.status),
            remarks: r.remarks ?? null,
            correction_reason: r.correction_reason ?? null,
            recorded_by: r.recorded_by,
          })),
          { onConflict: 'student_id,subject_id,date' },
        )
        .select();

      if (upsertErr) throw upsertErr;
      emitSync('attendance');
      await fetchAttendance();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const fetchAttendanceReportRecords = useCallback(
    async (filters: {
      startDate?: string;
      endDate?: string;
      technologyCode?: string;
      semester?: number;
      subjectId?: string;
    }): Promise<{ records: AttendanceReportInputRecord[]; error: string | null }> => {
      try {
        let query = supabase
          .from('attendance')
          .select(`
            id,
            student_id,
            subject_id,
            routine_id,
            technology_code,
            semester,
            date,
            status,
            remarks,
            student:students(
              id,
              roll_number,
              semester,
              technology,
              profile:profiles!students_profile_id_fkey(full_name)
            ),
            subject:subjects(id, code, name)
          `)
          .order('date', { ascending: false });

        if (filters.startDate) query = query.gte('date', filters.startDate);
        if (filters.endDate) query = query.lte('date', filters.endDate);
        if (filters.technologyCode) query = query.eq('technology_code', filters.technologyCode);
        if (filters.semester) query = query.eq('semester', filters.semester);
        if (filters.subjectId) query = query.eq('subject_id', filters.subjectId);

        const { data, error: repErr } = await query;
        if (repErr) throw repErr;
        return {
          records: (data || []) as unknown as AttendanceReportInputRecord[],
          error: null,
        };
      } catch (err: any) {
        return { records: [], error: err?.message || 'Failed to load attendance report' };
      }
    },
    [],
  );

  const upsertAttendancePolicy = async (input: {
    id?: string;
    technology_code: string | null;
    semester: number | null;
    min_attendance_percentage: number;
    warning_threshold_percentage: number;
    count_late_as_present: boolean;
    late_weight: number;
    count_excused_as_present: boolean;
    exclude_excused_from_total: boolean;
  }) => {
    try {
      if (input.id) {
        const { error: upErr } = await supabase
          .from('attendance_policies')
          .update({
            min_attendance_percentage: input.min_attendance_percentage,
            warning_threshold_percentage: input.warning_threshold_percentage,
            count_late_as_present: input.count_late_as_present,
            late_weight: input.late_weight,
            count_excused_as_present: input.count_excused_as_present,
            exclude_excused_from_total: input.exclude_excused_from_total,
          })
          .eq('id', input.id);
        if (upErr) throw upErr;
      } else {
        // Deactivate any identical-scope active policy before inserting new config
        let deactivateQ = supabase
          .from('attendance_policies')
          .update({ is_active: false })
          .eq('is_active', true);

        deactivateQ = input.technology_code
          ? deactivateQ.eq('technology_code', input.technology_code)
          : deactivateQ.is('technology_code', null);
        deactivateQ = input.semester
          ? deactivateQ.eq('semester', input.semester)
          : deactivateQ.is('semester', null);
        await deactivateQ;

        const { error: insErr } = await supabase.from('attendance_policies').insert({
          technology_code: input.technology_code,
          semester: input.semester,
          min_attendance_percentage: input.min_attendance_percentage,
          warning_threshold_percentage: input.warning_threshold_percentage,
          count_late_as_present: input.count_late_as_present,
          late_weight: input.late_weight,
          count_excused_as_present: input.count_excused_as_present,
          exclude_excused_from_total: input.exclude_excused_from_total,
          is_active: true,
        });
        if (insErr) throw insErr;
      }

      emitSync('attendance');
      await fetchPolicies();
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  return {
    attendance,
    policies,
    auditLogs,
    loading,
    error,
    getEnrolledStudentsForRoutine,
    submitRoutineAttendance,
    saveAttendance,
    fetchAttendanceReportRecords,
    fetchAuditLogs,
    upsertAttendancePolicy,
    refetch: fetchAttendance,
    refetchPolicies: fetchPolicies,
  };
};
