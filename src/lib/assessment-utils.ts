import type { Json } from '@/integrations/supabase/types';

export type AssessmentCategory =
  | 'theory_continuous'
  | 'practical_continuous'
  | 'theory_exam'
  | 'practical_exam';

export type AssessmentSourceType = 'manual' | 'assignment_sync' | 'attendance_sync';

export type AssessmentWorkflowStatus = 'draft' | 'submitted' | 'reviewed' | 'locked';

export interface AssessmentBlueprintComponent {
  id: string;
  blueprint_id: string;
  component_key: string;
  label: string;
  category: AssessmentCategory;
  max_marks: number;
  weight_percentage: number;
  source_type: AssessmentSourceType;
  sort_order: number;
  is_active: boolean;
}

export interface AssessmentBlueprint {
  id: string;
  subject_id: string | null;
  technology_code: string | null;
  semester: number | null;
  regulation_name: string;
  is_curriculum_verified: boolean;
  notes: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  components: AssessmentBlueprintComponent[];
}

export interface MarkValuesShape {
  tc_attendance: number;
  tc_class_test: number;
  tc_quiz: number;
  tc_midterm: number;
  tc_assignment: number;
  pc_attendance: number;
  pc_oral: number;
  pc_homework: number;
  pc_behavior: number;
  pc_job: number;
  pc_report: number;
  theory_exam_marks: number;
  practical_exam_marks: number;
  extra_component_marks: Record<string, number>;
}

export interface AssessmentRosterRow extends MarkValuesShape {
  student_id: string;
  roll_number: string;
  registration_number: string;
  student_name: string;
  batch_code: string | null;
  section_id: string | null;
  mark_id: string | null;
  tc_total: number;
  pc_total: number;
  grand_total: number;
  assignment_avg_scaled: number | null;
  assignment_synced_score: number | null;
  assignment_manual_override: boolean;
  attendance_classes_held: number;
  attendance_present: number;
  attendance_percentage: number;
  workflow_status: AssessmentWorkflowStatus;
  is_released: boolean;
  remarks: string | null;
  correction_reason: string | null;
}

export const STANDARD_MARK_KEYS = new Set<keyof Omit<MarkValuesShape, 'extra_component_marks'>>([
  'tc_attendance',
  'tc_class_test',
  'tc_quiz',
  'tc_midterm',
  'tc_assignment',
  'pc_attendance',
  'pc_oral',
  'pc_homework',
  'pc_behavior',
  'pc_job',
  'pc_report',
  'theory_exam_marks',
  'practical_exam_marks',
]);

export const ASSESSMENT_CATEGORY_LABELS: Record<AssessmentCategory, string> = {
  theory_continuous: 'Theory Continuous',
  practical_continuous: 'Practical Continuous',
  theory_exam: 'Theory Examination',
  practical_exam: 'Practical Examination',
};

export function parseExtraComponentMarks(raw: Json | Record<string, unknown> | null | undefined): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    const num = Number(val);
    if (Number.isFinite(num)) {
      result[key] = num;
    }
  }
  return result;
}

export function getMarkComponentValue(row: MarkValuesShape, componentKey: string): number {
  if (STANDARD_MARK_KEYS.has(componentKey as keyof Omit<MarkValuesShape, 'extra_component_marks'>)) {
    const val = row[componentKey as keyof Omit<MarkValuesShape, 'extra_component_marks'>];
    return Number.isFinite(Number(val)) ? Number(val) : 0;
  }
  const extraVal = row.extra_component_marks?.[componentKey];
  return Number.isFinite(Number(extraVal)) ? Number(extraVal) : 0;
}

export function withMarkComponentValue<T extends MarkValuesShape>(
  row: T,
  componentKey: string,
  value: number,
): T {
  const safeVal = Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
  if (STANDARD_MARK_KEYS.has(componentKey as keyof Omit<MarkValuesShape, 'extra_component_marks'>)) {
    return {
      ...row,
      [componentKey]: safeVal,
    };
  }
  return {
    ...row,
    extra_component_marks: {
      ...(row.extra_component_marks || {}),
      [componentKey]: safeVal,
    },
  };
}

export interface CategoryTotalBreakdown {
  obtained: number;
  max: number;
  weightedObtained: number;
  weightedMax: number;
}

export interface ComputedAssessmentTotals {
  byCategory: Record<AssessmentCategory, CategoryTotalBreakdown>;
  rawGrandTotal: number;
  rawGrandMax: number;
  weightedGrandTotal: number;
  weightedGrandMax: number;
  percentage: number | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeAssessmentTotals(
  row: MarkValuesShape,
  components: AssessmentBlueprintComponent[],
): ComputedAssessmentTotals {
  const byCategory: Record<AssessmentCategory, CategoryTotalBreakdown> = {
    theory_continuous: { obtained: 0, max: 0, weightedObtained: 0, weightedMax: 0 },
    practical_continuous: { obtained: 0, max: 0, weightedObtained: 0, weightedMax: 0 },
    theory_exam: { obtained: 0, max: 0, weightedObtained: 0, weightedMax: 0 },
    practical_exam: { obtained: 0, max: 0, weightedObtained: 0, weightedMax: 0 },
  };

  for (const comp of components) {
    if (!comp.is_active) continue;
    const val = getMarkComponentValue(row, comp.component_key);
    const maxMarks = Number(comp.max_marks || 0);
    const weightFactor = Number(comp.weight_percentage ?? 100) / 100;
    const bucket = byCategory[comp.category];
    if (!bucket) continue;
    bucket.obtained = round2(bucket.obtained + val);
    bucket.max = round2(bucket.max + maxMarks);
    bucket.weightedObtained = round2(bucket.weightedObtained + val * weightFactor);
    bucket.weightedMax = round2(bucket.weightedMax + maxMarks * weightFactor);
  }

  const rawGrandTotal = round2(
    byCategory.theory_continuous.obtained +
      byCategory.practical_continuous.obtained +
      byCategory.theory_exam.obtained +
      byCategory.practical_exam.obtained,
  );
  const rawGrandMax = round2(
    byCategory.theory_continuous.max +
      byCategory.practical_continuous.max +
      byCategory.theory_exam.max +
      byCategory.practical_exam.max,
  );
  const weightedGrandTotal = round2(
    byCategory.theory_continuous.weightedObtained +
      byCategory.practical_continuous.weightedObtained +
      byCategory.theory_exam.weightedObtained +
      byCategory.practical_exam.weightedObtained,
  );
  const weightedGrandMax = round2(
    byCategory.theory_continuous.weightedMax +
      byCategory.practical_continuous.weightedMax +
      byCategory.theory_exam.weightedMax +
      byCategory.practical_exam.weightedMax,
  );

  const percentage =
    weightedGrandMax > 0 ? Math.round((weightedGrandTotal / weightedGrandMax) * 1000) / 10 : null;

  return {
    byCategory,
    rawGrandTotal,
    rawGrandMax,
    weightedGrandTotal,
    weightedGrandMax,
    percentage,
  };
}

export interface MarkValidationError {
  componentKey: string;
  label: string;
  message: string;
}

export function validateMarksRow(
  row: MarkValuesShape,
  components: AssessmentBlueprintComponent[],
): { valid: boolean; errors: MarkValidationError[] } {
  const errors: MarkValidationError[] = [];
  for (const comp of components) {
    if (!comp.is_active) continue;
    const val = getMarkComponentValue(row, comp.component_key);
    if (!Number.isFinite(val)) {
      errors.push({
        componentKey: comp.component_key,
        label: comp.label,
        message: `${comp.label} must be a valid number.`,
      });
      continue;
    }
    if (val < 0) {
      errors.push({
        componentKey: comp.component_key,
        label: comp.label,
        message: `${comp.label} cannot be negative.`,
      });
    } else if (val > comp.max_marks) {
      errors.push({
        componentKey: comp.component_key,
        label: comp.label,
        message: `${comp.label} (${val}) exceeds configured maximum (${comp.max_marks}).`,
      });
    }
  }
  return { valid: errors.length === 0, errors };
}

export function resolveApplicableBlueprint(
  blueprints: AssessmentBlueprint[],
  subjectId: string,
  technologyCode?: string | null,
  semester?: number | null,
): AssessmentBlueprint | null {
  const matching = blueprints.filter(
    (bp) =>
      bp.is_active &&
      (bp.subject_id === null || bp.subject_id === subjectId) &&
      (bp.technology_code === null || bp.technology_code === technologyCode) &&
      (bp.semester === null || bp.semester === semester),
  );
  if (matching.length === 0) return null;

  matching.sort((a, b) => {
    const scoreA =
      (a.subject_id ? 8 : 0) +
      (a.technology_code ? 4 : 0) +
      (a.semester ? 2 : 0) +
      (a.is_curriculum_verified ? 1 : 0);
    const scoreB =
      (b.subject_id ? 8 : 0) +
      (b.technology_code ? 4 : 0) +
      (b.semester ? 2 : 0) +
      (b.is_curriculum_verified ? 1 : 0);
    return scoreB - scoreA;
  });

  return matching[0];
}

export function formatWorkflowStatusLabel(
  status: string | null | undefined,
  isReleased?: boolean | null,
): string {
  const normalized = (status || 'draft').toLowerCase();
  const base =
    normalized === 'submitted'
      ? 'Submitted for Review'
      : normalized === 'reviewed'
        ? 'Reviewed'
        : normalized === 'locked'
          ? 'Locked'
          : 'Draft';
  return isReleased ? `${base} • Released` : base;
}

export function detectAssignmentOverride(
  row: Pick<AssessmentRosterRow, 'tc_assignment' | 'pc_homework' | 'assignment_synced_score' | 'assignment_manual_override'>,
  subjectType?: string | null,
): boolean {
  if (row.assignment_synced_score === null || row.assignment_synced_score === undefined) {
    return Boolean(row.assignment_manual_override);
  }
  const activeField = subjectType === 'practical' ? row.pc_homework : row.tc_assignment;
  return Math.abs(Number(activeField || 0) - Number(row.assignment_synced_score)) > 0.005;
}
