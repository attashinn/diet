import { describe, expect, it } from 'vitest';
import type { AssessmentBlueprint, AssessmentBlueprintComponent } from './assessment-utils';
import {
  assertVerifiedForPublication,
  computeCumulativeCgpa,
  computeSemesterResultSummary,
  evaluateExamEligibility,
  evaluateSubjectResult,
  getResultOriginLabel,
  resolveGradeForPercentage,
  type GradingRegulation,
} from './examination-utils';

const sampleRegulation: GradingRegulation = {
  id: 'reg-1',
  code: 'BTEB-2022',
  name: 'Verified BTEB Regulation',
  gpa_scale: 4.0,
  pass_percentage: 40,
  separate_theory_practical_pass: true,
  theory_pass_percentage: 40,
  practical_pass_percentage: 40,
  max_referred_subjects: 3,
  exclude_failed_from_cgpa: false,
  is_regulation_verified: true,
  is_active: true,
  bands: [
    { grade_letter: 'A+', grade_point: 4.0, min_percentage: 80, max_percentage: 100, is_passing: true, sort_order: 1 },
    { grade_letter: 'A', grade_point: 3.75, min_percentage: 75, max_percentage: 79.99, is_passing: true, sort_order: 2 },
    { grade_letter: 'A-', grade_point: 3.5, min_percentage: 70, max_percentage: 74.99, is_passing: true, sort_order: 3 },
    { grade_letter: 'B+', grade_point: 3.25, min_percentage: 65, max_percentage: 69.99, is_passing: true, sort_order: 4 },
    { grade_letter: 'B', grade_point: 3.0, min_percentage: 60, max_percentage: 64.99, is_passing: true, sort_order: 5 },
    { grade_letter: 'B-', grade_point: 2.75, min_percentage: 55, max_percentage: 59.99, is_passing: true, sort_order: 6 },
    { grade_letter: 'C+', grade_point: 2.5, min_percentage: 50, max_percentage: 54.99, is_passing: true, sort_order: 7 },
    { grade_letter: 'C', grade_point: 2.25, min_percentage: 45, max_percentage: 49.99, is_passing: true, sort_order: 8 },
    { grade_letter: 'D', grade_point: 2.0, min_percentage: 40, max_percentage: 44.99, is_passing: true, sort_order: 9 },
    { grade_letter: 'F', grade_point: 0.0, min_percentage: 0, max_percentage: 39.99, is_passing: false, sort_order: 10 },
  ],
};

const baseComponents: AssessmentBlueprintComponent[] = [
  {
    id: 'c1',
    blueprint_id: 'bp1',
    component_key: 'tc_midterm',
    label: 'Midterm',
    category: 'theory_continuous',
    max_marks: 20,
    weight_percentage: 100,
    source_type: 'manual',
    is_active: true,
    sort_order: 1,
  },
  {
    id: 'c2',
    blueprint_id: 'bp1',
    component_key: 'theory_exam_marks',
    label: 'Theory Final',
    category: 'theory_exam',
    max_marks: 60,
    weight_percentage: 100,
    source_type: 'manual',
    is_active: true,
    sort_order: 2,
  },
  {
    id: 'c3',
    blueprint_id: 'bp1',
    component_key: 'practical_exam_marks',
    label: 'Practical Final',
    category: 'practical_exam',
    max_marks: 20,
    weight_percentage: 100,
    source_type: 'manual',
    is_active: true,
    sort_order: 3,
  },
];

const emptyMarks = {
  tc_attendance: 0,
  tc_class_test: 0,
  tc_quiz: 0,
  tc_midterm: 0,
  tc_assignment: 0,
  pc_attendance: 0,
  pc_oral: 0,
  pc_homework: 0,
  pc_behavior: 0,
  pc_job: 0,
  pc_report: 0,
  theory_exam_marks: 0,
  practical_exam_marks: 0,
  extra_component_marks: {},
};

const verifiedBlueprint: AssessmentBlueprint = {
  id: 'bp1',
  regulation_name: 'BTEB',
  subject_id: 'sub-1',
  technology_code: '85',
  semester: 3,
  is_curriculum_verified: true,
  notes: null,
  is_active: true,
  components: baseComponents,
};

describe('examination-utils', () => {
  it('evaluates student eligibility from attendance, active enrollment, dues, and overrides', () => {
    expect(
      evaluateExamEligibility({
        isActiveEnrollment: true,
        attendancePercentage: 85,
        minAttendanceRequired: 80,
        attendanceRecordedCount: 10,
        totalDue: 0,
        hasRestrictedFee: false,
      }),
    ).toEqual({ isEligible: true, status: 'eligible', reasons: [] });

    const ineligible = evaluateExamEligibility({
      isActiveEnrollment: true,
      attendancePercentage: 68,
      minAttendanceRequired: 80,
      attendanceRecordedCount: 12,
      totalDue: 1500,
      hasRestrictedFee: true,
    });
    expect(ineligible.isEligible).toBe(false);
    expect(ineligible.status).toBe('ineligible');
    expect(ineligible.reasons).toHaveLength(2);

    const provisional = evaluateExamEligibility({
      isActiveEnrollment: true,
      attendancePercentage: 72,
      minAttendanceRequired: 80,
      attendanceRecordedCount: 12,
      totalDue: 0,
      hasRestrictedFee: false,
      adminOverrideEligible: true,
      overrideReason: 'Medical certificate approved by Principal',
    });
    expect(provisional.isEligible).toBe(true);
    expect(provisional.status).toBe('provisional');
    expect(provisional.reasons.some((r) => r.includes('Medical certificate'))).toBe(true);
  });

  it('resolves grading bands and enforces separate theory/practical pass thresholds', () => {
    expect(resolveGradeForPercentage(82, sampleRegulation.bands).gradeLetter).toBe('A+');
    expect(resolveGradeForPercentage(42, sampleRegulation.bands).gradePoint).toBe(2.0);

    // 70% overall (18/20 + 48/60 = 66/80 = 82.5% theory, 4/20 = 20% practical => FAIL practical)
    const failedPractical = evaluateSubjectResult(
      {
        subjectId: 'sub-1',
        subjectCode: '68531',
        subjectName: 'Computer Architecture',
        subjectType: 'theory',
        credits: 4,
        markRow: {
          ...emptyMarks,
          tc_midterm: 18,
          theory_exam_marks: 48,
          practical_exam_marks: 4,
        },
        components: baseComponents,
        blueprint: verifiedBlueprint,
      },
      sampleRegulation,
    );

    expect(failedPractical.totalObtained).toBe(70);
    expect(failedPractical.totalMax).toBe(100);
    expect(failedPractical.isPassed).toBe(false);
    expect(failedPractical.isReferred).toBe(true);
    expect(failedPractical.gradeLetter).toBe('F');
    expect(failedPractical.gradePoint).toBe(0);
    expect(failedPractical.failureReasons[0]).toContain('Practical 20.0%');
  });

  it('computes credit-weighted semester GPA, referred-subject status, and cumulative CGPA', () => {
    const passedSubj = evaluateSubjectResult(
      {
        subjectId: 's1',
        subjectCode: '68531',
        subjectName: 'Data Structures',
        subjectType: 'theory',
        credits: 4,
        markRow: { ...emptyMarks, tc_midterm: 16, theory_exam_marks: 48, practical_exam_marks: 16 },
        components: baseComponents,
        blueprint: verifiedBlueprint,
      },
      sampleRegulation,
    );
    expect(passedSubj.percentage).toBe(80);
    expect(passedSubj.gradePoint).toBe(4.0);

    const lowPassSubj = evaluateSubjectResult(
      {
        subjectId: 's2',
        subjectCode: '68532',
        subjectName: 'Discrete Math',
        subjectType: 'theory',
        credits: 2,
        markRow: { ...emptyMarks, tc_midterm: 10, theory_exam_marks: 30, practical_exam_marks: 10 },
        components: baseComponents,
        blueprint: verifiedBlueprint,
      },
      sampleRegulation,
    );
    expect(lowPassSubj.percentage).toBe(50);
    expect(lowPassSubj.gradePoint).toBe(2.5);

    const semPassed = computeSemesterResultSummary([passedSubj, lowPassSubj], sampleRegulation);
    // (4*4.0 + 2*2.5) / 6 = 21 / 6 = 3.50
    expect(semPassed.resultStatus).toBe('passed');
    expect(semPassed.gpa).toBe(3.5);
    expect(semPassed.totalCredits).toBe(6);
    expect(semPassed.earnedCredits).toBe(6);

    const referredSubj = evaluateSubjectResult(
      {
        subjectId: 's3',
        subjectCode: '68533',
        subjectName: 'Digital Electronics',
        subjectType: 'theory',
        credits: 3,
        markRow: { ...emptyMarks, tc_midterm: 5, theory_exam_marks: 10, practical_exam_marks: 10 },
        components: baseComponents,
        blueprint: verifiedBlueprint,
      },
      sampleRegulation,
    );

    const semReferred = computeSemesterResultSummary([passedSubj, referredSubj], sampleRegulation);
    expect(semReferred.resultStatus).toBe('referred');
    expect(semReferred.referredSubjects).toHaveLength(1);
    expect(semReferred.referredSubjects[0].subject_code).toBe('68533');

    const cgpa = computeCumulativeCgpa(
      [
        { semester: 1, gpa: 3.5, totalCredits: 18, earnedCredits: 18, resultOrigin: 'institutional', resultStatus: 'passed' },
        { semester: 2, gpa: 3.8, totalCredits: 22, earnedCredits: 22, resultOrigin: 'institutional', resultStatus: 'passed' },
        { semester: 2, gpa: 3.9, totalCredits: 22, earnedCredits: 22, resultOrigin: 'official_bteb', resultStatus: 'passed' },
      ],
      { originFilter: 'institutional' },
    );
    // (3.5*18 + 3.8*22) / 40 = (63 + 83.6) / 40 = 3.665 -> 3.67
    expect(cgpa.semestersIncluded).toBe(2);
    expect(cgpa.cgpa).toBe(3.67);
    expect(getResultOriginLabel('official_bteb')).toBe('Official BTEB Result');
    expect(getResultOriginLabel('institutional')).toBe('Institutional Result');
  });

  it('blocks publication unless grading regulation, curriculum blueprints, and approvals are verified', () => {
    const blocked = assertVerifiedForPublication({
      regulation: { ...sampleRegulation, is_regulation_verified: false },
      workflowStatus: 'draft',
      unverifiedSubjectCodes: ['68531'],
      resultOrigin: 'official_bteb',
      boardReference: '',
    });
    expect(blocked.canPublish).toBe(false);
    expect(blocked.blockers).toHaveLength(4);

    const ready = assertVerifiedForPublication({
      regulation: sampleRegulation,
      workflowStatus: 'admin_approved',
      unverifiedSubjectCodes: [],
      resultOrigin: 'institutional',
    });
    expect(ready.canPublish).toBe(true);
    expect(ready.blockers).toHaveLength(0);
  });
});
