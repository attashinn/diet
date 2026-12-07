import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useLiveSync } from '@/lib/realtime-sync';
import {
  computeAssessmentTotals,
  parseExtraComponentMarks,
  resolveApplicableBlueprint,
  type AssessmentBlueprint,
  type AssessmentBlueprintComponent,
  type AssessmentCategory,
  type AssessmentSourceType,
} from '@/lib/assessment-utils';
import {
  computeAttendanceMetrics,
  normalizeAttendanceStatus,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
} from '@/lib/attendance-utils';
import {
  buildTeachingWorkloadAndCompletionReport,
  formatUtcIsoDate,
  round1,
  type HolidayRule,
  type ReportAllocationInput,
  type ReportRoutineInput,
  type ReportTeacherAttendanceInput,
  type WorkingDayRule,
} from '@/lib/reports-analytics-utils';

export interface PerformanceMetrics {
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

export interface PerformanceRecord {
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

  const calculatePerformance = useCallback(async () => {
    if (!teacherId) {
      setPerformance(null);
      setHistory([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);

      const now = new Date();
      const monthStart = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
      const todayIso = formatUtcIsoDate(now);

      const [allocRes, marksRes, bpRes, compRes, sheetsRes, attRes] = await Promise.all([
        supabase
          .from('teacher_subject_assignments')
          .select('id, teacher_id, subject_id, technology_code, semester, is_active')
          .eq('teacher_id', teacherId)
          .eq('is_active', true),
        supabase
          .from('assessment_marks')
          .select('*, subject:subjects(id, technology)')
          .eq('teacher_id', teacherId),
        supabase.from('assessment_blueprints').select('*').eq('is_active', true),
        supabase.from('assessment_blueprint_components').select('*').order('sort_order'),
        supabase.from('assessment_sheets').select('id, blueprint_id').eq('teacher_id', teacherId),
        supabase
          .from('attendance')
          .select('id, student_id, subject_id, routine_id, technology_code, semester, date, status')
          .eq('recorded_by', teacherId),
      ]);

      const [polRes, taRes, routinesRes, wdRes, holRes, historyRes] = await Promise.all([
        supabase.from('attendance_policies').select('*').eq('is_active', true),
        supabase
          .from('teacher_attendance')
          .select('id, teacher_id, routine_id, date, punctuality_score, status')
          .eq('teacher_id', teacherId),
        supabase
          .from('routines')
          .select('id, teacher_id, subject_id, technology_code, semester, day_of_week, start_time, end_time, status, is_active')
          .eq('teacher_id', teacherId)
          .eq('is_active', true),
        supabase.from('academic_working_days').select('day_of_week, is_working_day'),
        supabase.from('academic_holidays').select('holiday_date, is_active').eq('is_active', true),
        supabase
          .from('teacher_performance')
          .select('*')
          .eq('teacher_id', teacherId)
          .order('period_start', { ascending: false })
          .limit(30),
      ]);

      const compMap = new Map<string, AssessmentBlueprintComponent[]>();
      for (const c of compRes.data || []) {
        const list = compMap.get(c.blueprint_id) || [];
        list.push({
          id: c.id,
          blueprint_id: c.blueprint_id,
          component_key: c.component_key,
          label: c.label,
          category: c.category as AssessmentCategory,
          max_marks: Number(c.max_marks),
          weight_percentage: Number(c.weight_percentage),
          source_type: c.source_type as AssessmentSourceType,
          sort_order: Number(c.sort_order),
          is_active: Boolean(c.is_active),
        });
        compMap.set(c.blueprint_id, list);
      }

      const blueprints: AssessmentBlueprint[] = (bpRes.data || []).map((b) => ({
        id: b.id,
        subject_id: b.subject_id,
        technology_code: b.technology_code,
        semester: b.semester,
        regulation_name: b.regulation_name,
        is_curriculum_verified: b.is_curriculum_verified,
        notes: b.notes,
        is_active: b.is_active,
        components: compMap.get(b.id) || [],
      }));

      const sheetBpMap = new Map<string, string | null>();
      for (const s of sheetsRes.data || []) {
        sheetBpMap.set(s.id, s.blueprint_id);
      }

      const marks = marksRes.data || [];
      let totalWeighted = 0;
      let totalWeightedMax = 0;
      for (const m of marks) {
        const bpId = m.sheet_id ? sheetBpMap.get(m.sheet_id) : null;
        const tech = (m.subject as { technology?: string | null } | null)?.technology || null;
        const bp =
          (bpId ? blueprints.find((b) => b.id === bpId) || null : null) ||
          resolveApplicableBlueprint(blueprints, m.subject_id, tech, m.semester);
        const totals = computeAssessmentTotals(
          {
            tc_attendance: Number(m.tc_attendance || 0),
            tc_class_test: Number(m.tc_class_test || 0),
            tc_quiz: Number(m.tc_quiz || 0),
            tc_midterm: Number(m.tc_midterm || 0),
            tc_assignment: Number(m.tc_assignment || 0),
            pc_attendance: Number(m.pc_attendance || 0),
            pc_oral: Number(m.pc_oral || 0),
            pc_homework: Number(m.pc_homework || 0),
            pc_behavior: Number(m.pc_behavior || 0),
            pc_job: Number(m.pc_job || 0),
            pc_report: Number(m.pc_report || 0),
            theory_exam_marks: Number(m.theory_exam_marks || 0),
            practical_exam_marks: Number(m.practical_exam_marks || 0),
            extra_component_marks: parseExtraComponentMarks(m.extra_component_marks),
          },
          bp?.components || [],
        );
        totalWeighted += totals.weightedGrandTotal;
        totalWeightedMax += totals.weightedGrandMax;
      }

      const studentPerformanceScore =
        totalWeightedMax > 0 ? Math.min(100, round1((totalWeighted / totalWeightedMax) * 100)) : 0;

      const attRows = attRes.data || [];
      const counts = { present: 0, absent: 0, late: 0, excused: 0 };
      for (const r of attRows) counts[normalizeAttendanceStatus(r.status)] += 1;
      const policies = (polRes.data || []) as unknown as AttendancePolicyConfig[];
      const policy = resolveAttendancePolicy(policies, null, null);
      const attMetrics = computeAttendanceMetrics(counts, policy);
      const studentAttendanceScore = attMetrics.effectiveTotal > 0 ? attMetrics.percentage : 0;

      const taRows = (taRes.data || []) as unknown as ReportTeacherAttendanceInput[];
      const checkedRecords = taRows.filter((t) => t.status === 'checked_in' || t.status === 'checked_out');
      let avgPunctuality = 0;
      let punctualityScore = 0;
      if (checkedRecords.length > 0) {
        avgPunctuality =
          checkedRecords.reduce((sum, t) => sum + Number(t.punctuality_score || 0), 0) /
          checkedRecords.length;
        punctualityScore =
          avgPunctuality >= 0 ? 100 : Math.max(0, 100 + avgPunctuality * 5);
      }

      const workloadRows = buildTeachingWorkloadAndCompletionReport({
        allocations: (allocRes.data || []) as unknown as ReportAllocationInput[],
        routines: (routinesRes.data || []) as unknown as ReportRoutineInput[],
        teacherAttendanceRecords: taRows,
        studentAttendanceRecords: attRows,
        workingDays: wdRes.data || [],
        holidays: holRes.data || [],
        dateFrom: monthStart,
        dateTo: todayIso,
      });

      const teacherWorkload = workloadRows[0];
      const totalClasses = teacherWorkload?.scheduledClassesInRange ?? 0;
      const classesTaken = teacherWorkload?.completedClassesInRange ?? 0;

      const overallScore =
        studentPerformanceScore * 0.4 +
        studentAttendanceScore * 0.3 +
        punctualityScore * 0.3;

      setPerformance({
        studentPerformanceScore: round1(studentPerformanceScore),
        studentAttendanceScore: round1(studentAttendanceScore),
        punctualityScore: round1(punctualityScore),
        overallScore: round1(overallScore),
        totalClasses,
        classesTaken,
        avgStudentMarks: round1(studentPerformanceScore),
        avgStudentAttendance: round1(studentAttendanceScore),
        avgPunctuality: round1(avgPunctuality),
      });

      setHistory((historyRes.data || []) as unknown as PerformanceRecord[]);
    } catch (error: unknown) {
      console.error('Error calculating performance:', error);
    } finally {
      setLoading(false);
    }
  }, [teacherId]);

  useEffect(() => {
    void calculatePerformance();
  }, [calculatePerformance]);

  useLiveSync(['marks', 'attendance', 'routines', 'assignments'], calculatePerformance, {
    enabled: Boolean(teacherId),
  });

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
    refetch: calculatePerformance,
  };
};
