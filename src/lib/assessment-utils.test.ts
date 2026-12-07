import { describe, expect, it } from 'vitest';
import {
  computeAssessmentTotals,
  detectAssignmentOverride,
  getMarkComponentValue,
  resolveApplicableBlueprint,
  validateMarksRow,
  withMarkComponentValue,
  type AssessmentBlueprint,
  type AssessmentBlueprintComponent,
  type MarkValuesShape,
} from './assessment-utils';

const sampleComponents: AssessmentBlueprintComponent[] = [
  {
    id: 'c1',
    blueprint_id: 'bp-1',
    component_key: 'tc_attendance',
    label: 'Theory Attendance',
    category: 'theory_continuous',
    max_marks: 10,
    weight_percentage: 100,
    source_type: 'attendance_sync',
    sort_order: 10,
    is_active: true,
  },
  {
    id: 'c2',
    blueprint_id: 'bp-1',
    component_key: 'tc_midterm',
    label: 'Midterm',
    category: 'theory_continuous',
    max_marks: 30,
    weight_percentage: 100,
    source_type: 'manual',
    sort_order: 20,
    is_active: true,
  },
  {
    id: 'c3',
    blueprint_id: 'bp-1',
    component_key: 'tc_assignment',
    label: 'Assignment',
    category: 'theory_continuous',
    max_marks: 10,
    weight_percentage: 100,
    source_type: 'assignment_sync',
    sort_order: 30,
    is_active: true,
  },
  {
    id: 'c4',
    blueprint_id: 'bp-1',
    component_key: 'theory_exam_marks',
    label: 'Final Theory Exam',
    category: 'theory_exam',
    max_marks: 100,
    weight_percentage: 50,
    source_type: 'manual',
    sort_order: 40,
    is_active: true,
  },
  {
    id: 'c5',
    blueprint_id: 'bp-1',
    component_key: 'custom_presentation',
    label: 'Presentation',
    category: 'practical_continuous',
    max_marks: 10,
    weight_percentage: 100,
    source_type: 'manual',
    sort_order: 50,
    is_active: true,
  },
  {
    id: 'c6',
    blueprint_id: 'bp-1',
    component_key: 'pc_job',
    label: 'Disabled Lab Job',
    category: 'practical_continuous',
    max_marks: 40,
    weight_percentage: 100,
    source_type: 'manual',
    sort_order: 60,
    is_active: false,
  },
];

function baseRow(overrides: Partial<MarkValuesShape> = {}): MarkValuesShape {
  return {
    tc_attendance: 8,
    tc_class_test: 0,
    tc_quiz: 0,
    tc_midterm: 24,
    tc_assignment: 9,
    pc_attendance: 0,
    pc_oral: 0,
    pc_homework: 0,
    pc_behavior: 0,
    pc_job: 99, // inactive in sampleComponents, should be ignored by validation and totals
    pc_report: 0,
    theory_exam_marks: 80,
    practical_exam_marks: 0,
    extra_component_marks: { custom_presentation: 9 },
    ...overrides,
  };
}

describe('assessment-utils', () => {
  it('computes raw and weighted totals strictly from active blueprint components', () => {
    const row = baseRow();
    const totals = computeAssessmentTotals(row, sampleComponents);

    expect(totals.byCategory.theory_continuous).toEqual({
      obtained: 41,
      max: 50,
      weightedObtained: 41,
      weightedMax: 50,
    });
    expect(totals.byCategory.theory_exam).toEqual({
      obtained: 80,
      max: 100,
      weightedObtained: 40,
      weightedMax: 50,
    });
    expect(totals.byCategory.practical_continuous).toEqual({
      obtained: 9,
      max: 10,
      weightedObtained: 9,
      weightedMax: 10,
    });
    expect(totals.rawGrandTotal).toBe(130);
    expect(totals.rawGrandMax).toBe(160);
    expect(totals.weightedGrandTotal).toBe(90);
    expect(totals.weightedGrandMax).toBe(110);
    expect(totals.percentage).toBe(81.8);
  });

  it('validates against configured max marks and ignores inactive components', () => {
    const ok = validateMarksRow(baseRow(), sampleComponents);
    expect(ok.valid).toBe(true);
    expect(ok.errors).toEqual([]);

    const bad = validateMarksRow(
      baseRow({ tc_midterm: 35, extra_component_marks: { custom_presentation: -1 } }),
      sampleComponents,
    );
    expect(bad.valid).toBe(false);
    expect(bad.errors.map((e) => e.componentKey)).toEqual(['tc_midterm', 'custom_presentation']);
  });

  it('reads and updates both standard and custom extra component values immutably', () => {
    const row = baseRow();
    expect(getMarkComponentValue(row, 'custom_presentation')).toBe(9);
    const updated = withMarkComponentValue(row, 'custom_presentation', 9.5);
    expect(getMarkComponentValue(updated, 'custom_presentation')).toBe(9.5);
    expect(getMarkComponentValue(row, 'custom_presentation')).toBe(9);
  });

  it('resolves most specific active blueprint without cross-matching other subjects/departments', () => {
    const makeBp = (id: string, patch: Partial<AssessmentBlueprint>): AssessmentBlueprint => ({
      id,
      subject_id: null,
      technology_code: null,
      semester: null,
      regulation_name: id,
      is_curriculum_verified: false,
      notes: null,
      is_active: true,
      components: [],
      ...patch,
    });

    const bps = [
      makeBp('global', {}),
      makeBp('dept-sem', { technology_code: 'CST', semester: 4 }),
      makeBp('subject-exact', { subject_id: 'sub-1', technology_code: 'CST', semester: 4, is_curriculum_verified: true }),
      makeBp('other-subject', { subject_id: 'sub-2', technology_code: 'CST', semester: 4 }),
    ];

    expect(resolveApplicableBlueprint(bps, 'sub-1', 'CST', 4)?.id).toBe('subject-exact');
    expect(resolveApplicableBlueprint(bps, 'sub-3', 'CST', 4)?.id).toBe('dept-sem');
    expect(resolveApplicableBlueprint(bps, 'sub-3', 'ET', 2)?.id).toBe('global');
  });

  it('detects manual overrides vs synced assignment marks cleanly', () => {
    expect(
      detectAssignmentOverride(
        {
          tc_assignment: 8.5,
          pc_homework: 0,
          assignment_synced_score: 8.5,
          assignment_manual_override: false,
        },
        'theory',
      ),
    ).toBe(false);

    expect(
      detectAssignmentOverride(
        {
          tc_assignment: 9.0,
          pc_homework: 0,
          assignment_synced_score: 8.5,
          assignment_manual_override: false,
        },
        'theory',
      ),
    ).toBe(true);
  });
});
