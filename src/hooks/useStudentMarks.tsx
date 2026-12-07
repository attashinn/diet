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
  type CategoryTotalBreakdown,
  type MarkValuesShape,
} from '@/lib/assessment-utils';

export interface StudentMarkData {
  markId: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  semester: number;
  creditTotal: number;
  // Legacy continuous components preserved for backwards compatibility
  tcMidterm: number;
  tcClassTest: number;
  tcQuiz: number;
  tcAssignment: number;
  tcAttendance: number;
  tcTotal: number;
  pcJob: number;
  pcReport: number;
  pcOral: number;
  pcHomework: number;
  pcAttendance: number;
  pcBehavior: number;
  pcTotal: number;
  // Extended components
  theoryExamMarks: number;
  practicalExamMarks: number;
  extraComponentMarks: Record<string, number>;
  grandTotal: number;
  // Workflow & Blueprint-computed performance (no hardcoded pass/fail rules)
  workflowStatus: string;
  isReleased: boolean;
  remarks: string | null;
  regulationName: string;
  isCurriculumVerified: boolean;
  components: AssessmentBlueprintComponent[];
  markValues: MarkValuesShape;
  categoryTotals: Record<AssessmentCategory, CategoryTotalBreakdown>;
  weightedTotal: number;
  weightedMax: number;
  percentage: number | null;
}

export const useStudentMarks = (studentId?: string, semester?: number) => {
  const [marks, setMarks] = useState<StudentMarkData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMarks = useCallback(async () => {
    if (!studentId) {
      setMarks([]);
      setLoading(false);
      return;
    }

    try {
      setLoading((prev) => (marks.length === 0 ? true : prev));

      let marksQuery = supabase
        .from('assessment_marks')
        .select(`
          *,
          subject:subjects(id, code, name, name_bn, subject_type, credit_total, technology),
          sheet:assessment_sheets(id, blueprint_id, workflow_status, is_released, technology_code)
        `)
        .eq('student_id', studentId)
        .eq('is_released', true);

      if (semester) {
        marksQuery = marksQuery.eq('semester', semester);
      }

      const [marksRes, bpRes, compRes] = await Promise.all([
        marksQuery,
        supabase.from('assessment_blueprints').select('*').eq('is_active', true),
        supabase
          .from('assessment_blueprint_components')
          .select('*')
          .order('sort_order', { ascending: true }),
      ]);

      if (marksRes.error) throw marksRes.error;
      if (bpRes.error) throw bpRes.error;
      if (compRes.error) throw compRes.error;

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

      const marksData: StudentMarkData[] = (marksRes.data || []).map((record: any) => {
        const extraMarks = parseExtraComponentMarks(record.extra_component_marks);
        const markValues: MarkValuesShape = {
          tc_attendance: Number(record.tc_attendance || 0),
          tc_class_test: Number(record.tc_class_test || 0),
          tc_quiz: Number(record.tc_quiz || 0),
          tc_midterm: Number(record.tc_midterm || 0),
          tc_assignment: Number(record.tc_assignment || 0),
          pc_attendance: Number(record.pc_attendance || 0),
          pc_oral: Number(record.pc_oral || 0),
          pc_homework: Number(record.pc_homework || 0),
          pc_behavior: Number(record.pc_behavior || 0),
          pc_job: Number(record.pc_job || 0),
          pc_report: Number(record.pc_report || 0),
          theory_exam_marks: Number(record.theory_exam_marks || 0),
          practical_exam_marks: Number(record.practical_exam_marks || 0),
          extra_component_marks: extraMarks,
        };

        const techCode = record.sheet?.technology_code || record.subject?.technology || null;
        const matchedBlueprint =
          (record.sheet?.blueprint_id
            ? blueprints.find((b) => b.id === record.sheet.blueprint_id) || null
            : null) || resolveApplicableBlueprint(blueprints, record.subject_id, techCode, record.semester);

        const components = matchedBlueprint?.components || [];
        const totals = computeAssessmentTotals(markValues, components);

        return {
          markId: record.id,
          subjectId: record.subject_id,
          subjectCode: record.subject?.code || '',
          subjectName: record.subject?.name_bn || record.subject?.name || '',
          subjectType: record.subject?.subject_type || 'theory',
          semester: Number(record.semester || semester || 1),
          creditTotal: Number(record.subject?.credit_total || 0),
          tcMidterm: markValues.tc_midterm,
          tcClassTest: markValues.tc_class_test,
          tcQuiz: markValues.tc_quiz,
          tcAssignment: markValues.tc_assignment,
          tcAttendance: markValues.tc_attendance,
          tcTotal: Number(record.tc_total || 0),
          pcJob: markValues.pc_job,
          pcReport: markValues.pc_report,
          pcOral: markValues.pc_oral,
          pcHomework: markValues.pc_homework,
          pcAttendance: markValues.pc_attendance,
          pcBehavior: markValues.pc_behavior,
          pcTotal: Number(record.pc_total || 0),
          theoryExamMarks: markValues.theory_exam_marks,
          practicalExamMarks: markValues.practical_exam_marks,
          extraComponentMarks: extraMarks,
          grandTotal: Number(record.grand_total || 0),
          workflowStatus: record.sheet?.workflow_status || record.workflow_status || 'reviewed',
          isReleased: Boolean(record.is_released),
          remarks: record.remarks ?? null,
          regulationName:
            matchedBlueprint?.regulation_name || 'Configured Subject Blueprint',
          isCurriculumVerified: Boolean(matchedBlueprint?.is_curriculum_verified),
          components,
          markValues,
          categoryTotals: totals.byCategory,
          weightedTotal: totals.weightedGrandTotal,
          weightedMax: totals.weightedGrandMax,
          percentage: totals.percentage,
        };
      });

      setMarks(marksData);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [studentId, semester]);

  useEffect(() => {
    void fetchMarks();
  }, [fetchMarks]);

  useLiveSync(['marks', 'coursework'], fetchMarks, { enabled: Boolean(studentId) });

  const getTotalMarks = () => {
    return marks.reduce((sum, m) => sum + m.weightedTotal, 0);
  };

  const getAveragePercentage = (): number | null => {
    if (marks.length === 0) return null;
    const totalMax = marks.reduce((sum, m) => sum + m.weightedMax, 0);
    if (totalMax <= 0) return null;
    const totalObtained = marks.reduce((sum, m) => sum + m.weightedTotal, 0);
    return Math.round((totalObtained / totalMax) * 1000) / 10;
  };

  const getMarkBySubjectId = (subjectId: string) => {
    return marks.find((m) => m.subjectId === subjectId);
  };

  return {
    marks,
    loading,
    error,
    getTotalMarks,
    getAveragePercentage,
    getMarkBySubjectId,
    refetch: fetchMarks,
  };
};
