import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useLiveSync } from '@/lib/realtime-sync';
import {
  computeAttendanceMetrics,
  DEFAULT_ATTENDANCE_POLICY,
  normalizeAttendanceStatus,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
} from '@/lib/attendance-utils';
import {
  computeOverallStudentAttendance,
  type OverallAttendanceSummary,
} from '@/lib/student-portal-utils';

export interface AttendanceStats {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  totalClasses: number;
  effectiveTotal: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  leave: number;
  percentage: number;
  minRequiredPercentage: number;
  warningThresholdPercentage: number;
  status: 'eligible' | 'warning' | 'below_minimum';
}

interface AttendanceQueryRow {
  subject_id: string;
  status: string;
  technology_code?: string | null;
  semester?: number | null;
  subject?: {
    id: string;
    code: string;
    name: string;
    name_bn?: string | null;
  } | null;
}

export const useStudentAttendanceStats = (
  studentId?: string,
  technologyCode?: string | null,
  semester?: number | null,
) => {
  const [stats, setStats] = useState<AttendanceStats[]>([]);
  const [activePolicy, setActivePolicy] = useState<AttendancePolicyConfig>(DEFAULT_ATTENDANCE_POLICY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedForRef = useRef<string | null>(null);

  const fetchStats = useCallback(
    async (background = false) => {
      if (!studentId) {
        loadedForRef.current = null;
        setStats([]);
        setLoading(false);
        return;
      }

      try {
        if (!background && loadedForRef.current !== studentId) {
          setLoading(true);
        }

        const [attRes, polRes] = await Promise.all([
          supabase
            .from('attendance')
            .select(`
              subject_id,
              status,
              technology_code,
              semester,
              subject:subjects(id, code, name, name_bn)
            `)
            .eq('student_id', studentId),
          supabase
            .from('attendance_policies')
            .select('*')
            .eq('is_active', true),
        ]);

        if (attRes.error) throw attRes.error;

        const policies = (polRes.data || []) as unknown as AttendancePolicyConfig[];
        const resolvedPolicy = resolveAttendancePolicy(policies, technologyCode, semester);
        setActivePolicy(resolvedPolicy);

        const subjectBuckets = new Map<
          string,
          {
            subjectId: string;
            subjectCode: string;
            subjectName: string;
            tech: string | null;
            sem: number | null;
            present: number;
            absent: number;
            late: number;
            excused: number;
          }
        >();

        const rows = (attRes.data || []) as unknown as AttendanceQueryRow[];
        for (const record of rows) {
          const subjectId = record.subject_id;
          if (!subjectBuckets.has(subjectId)) {
            subjectBuckets.set(subjectId, {
              subjectId,
              subjectCode: record.subject?.code || '',
              subjectName: record.subject?.name || record.subject?.name_bn || 'Subject',
              tech: record.technology_code || technologyCode || null,
              sem: record.semester ?? semester ?? null,
              present: 0,
              absent: 0,
              late: 0,
              excused: 0,
            });
          }
          const bucket = subjectBuckets.get(subjectId)!;
          const norm = normalizeAttendanceStatus(record.status);
          bucket[norm] += 1;
        }

        const computed: AttendanceStats[] = Array.from(subjectBuckets.values()).map((bucket) => {
          const pol = resolveAttendancePolicy(policies, bucket.tech, bucket.sem);
          const metrics = computeAttendanceMetrics(bucket, pol);
          return {
            subjectId: bucket.subjectId,
            subjectCode: bucket.subjectCode,
            subjectName: bucket.subjectName,
            totalClasses: metrics.totalRecorded,
            effectiveTotal: metrics.effectiveTotal,
            present: metrics.present,
            absent: metrics.absent,
            late: metrics.late,
            excused: metrics.excused,
            leave: metrics.excused,
            percentage: metrics.percentage,
            minRequiredPercentage: metrics.minRequiredPercentage,
            warningThresholdPercentage: metrics.warningThresholdPercentage,
            status: metrics.status,
          };
        });

        setStats(computed);
        loadedForRef.current = studentId;
        setError(null);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load attendance statistics');
      } finally {
        setLoading(false);
      }
    },
    [studentId, technologyCode, semester],
  );

  useEffect(() => {
    void fetchStats(false);
  }, [fetchStats]);

  useLiveSync(['attendance', 'routines'], () => fetchStats(true), {
    enabled: Boolean(studentId),
    intervalMs: 10000,
  });

  const getOverallSummary = (): OverallAttendanceSummary =>
    computeOverallStudentAttendance(stats, activePolicy);

  const getOverallAttendance = (): number | null =>
    computeOverallStudentAttendance(stats, activePolicy).percentage;

  return {
    stats,
    activePolicy,
    loading,
    error,
    getOverallAttendance,
    getOverallSummary,
    refetch: () => fetchStats(false),
  };
};
