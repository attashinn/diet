import {
  computeAssessmentTotals,
  type AssessmentBlueprint,
  type AssessmentBlueprintComponent,
  type AssessmentRosterRow,
} from './assessment-utils';

export type ResultOrigin = 'institutional' | 'official_bteb';

export type ExamSessionStatus =
  | 'draft'
  | 'scheduled'
  | 'ongoing'
  | 'completed'
  | 'published';

export type ExamType =
  | 'semester_final'
  | 'midterm'
  | 'supplementary'
  | 'board_final_record';

export type EligibilityStatus = 'eligible' | 'ineligible' | 'provisional';

export type ResultBatchWorkflowStatus =
  | 'draft'
  | 'submitted'
  | 'hod_verified'
  | 'correction_requested'
  | 'admin_approved'
  | 'locked'
  | 'published';

export type StudentResultStatus = 'passed' | 'referred' | 'failed' | 'withheld';

export interface GradingRegulationBand {
  id?: string;
  regulation_id?: string;
  grade_letter: string;
  grade_point: number;
  min_percentage: number;
  max_percentage: number;
  is_passing: boolean;
  sort_order: number;
}

export interface GradingRegulation {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  gpa_scale: number;
  pass_percentage: number;
  separate_theory_practical_pass: boolean;
  theory_pass_percentage: number;
  practical_pass_percentage: number;
  max_referred_subjects: number;
  exclude_failed_from_cgpa: boolean;
  is_regulation_verified: boolean;
  verified_by?: string | null;
  verified_at?: string | null;
  verification_notes?: string | null;
  is_active: boolean;
  bands: GradingRegulationBand[];
}

export interface ExamEligibilityInput {
  isActiveEnrollment: boolean;
  attendancePercentage: number | null;
  minAttendanceRequired: number;
  attendanceRecordedCount: number;
  totalDue: number;
  hasRestrictedFee: boolean;
  requireAttendanceClearance?: boolean;
  requireFeeClearance?: boolean;
  adminOverrideEligible?: boolean | null;
  overrideReason?: string | null;
}

export interface ExamEligibilityResult {
  isEligible: boolean;
  status: EligibilityStatus;
  reasons: string[];
}

export interface SubjectEvaluationInput {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  credits: number;
  markRow: Pick<
    AssessmentRosterRow,
    | 'tc_attendance'
    | 'tc_class_test'
    | 'tc_quiz'
    | 'tc_midterm'
    | 'tc_assignment'
    | 'pc_attendance'
    | 'pc_oral'
    | 'pc_homework'
    | 'pc_behavior'
    | 'pc_job'
    | 'pc_report'
    | 'theory_exam_marks'
    | 'practical_exam_marks'
    | 'extra_component_marks'
  >;
  components: AssessmentBlueprintComponent[];
  blueprint?: AssessmentBlueprint | null;
}

export interface EvaluatedSubjectResult {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  credits: number;
  earnedCredits: number;
  tcObtained: number;
  tcMax: number;
  pcObtained: number;
  pcMax: number;
  theoryExamObtained: number;
  theoryExamMax: number;
  practicalExamObtained: number;
  practicalExamMax: number;
  theoryPercentage: number | null;
  practicalPercentage: number | null;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  gradeLetter: string;
  gradePoint: number;
  isPassed: boolean;
  isReferred: boolean;
  failureReasons: string[];
  isBlueprintVerified: boolean;
}

export interface ReferredSubjectItem {
  subject_id: string;
  subject_code: string;
  subject_name: string;
  credits: number;
  percentage: number;
  reasons: string[];
}

export interface ComputedSemesterResult {
  resultStatus: StudentResultStatus;
  gpa: number;
  totalSubjects: number;
  passedSubjects: number;
  referredSubjects: ReferredSubjectItem[];
  totalCredits: number;
  earnedCredits: number;
  totalObtainedMarks: number;
  totalMaxMarks: number;
  overallPercentage: number;
}

export interface PublicationReadinessCheck {
  canPublish: boolean;
  blockers: string[];
}

export function getResultOriginLabel(origin: ResultOrigin): string {
  return origin === 'official_bteb' ? 'Official BTEB Result' : 'Institutional Result';
}

export function getResultOriginDisclaimer(origin: ResultOrigin): string {
  if (origin === 'official_bteb') {
    return 'Official BTEB Board Result Record — published against a verified BTEB gazette / board reference.';
  }
  return 'Institutional Examination Result — issued by Daffodil Institute of Engineering & Technology (DIET) internal examination cell. Distinct from official BTEB board gazette results unless formally published as Official BTEB Result.';
}

export function formatResultBatchStatusLabel(status: ResultBatchWorkflowStatus): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'submitted':
      return 'Submitted to HOD';
    case 'hod_verified':
      return 'HOD Verified';
    case 'correction_requested':
      return 'Correction Requested';
    case 'admin_approved':
      return 'Admin Approved';
    case 'locked':
      return 'Locked';
    case 'published':
      return 'Published';
  }
}

export function evaluateExamEligibility(input: ExamEligibilityInput): ExamEligibilityResult {
  const reasons: string[] = [];
  const requireAttendance = input.requireAttendanceClearance ?? true;
  const requireFees = input.requireFeeClearance ?? true;

  if (!input.isActiveEnrollment) {
    reasons.push('Student does not have an active term enrollment');
  }

  if (requireAttendance) {
    if (input.attendanceRecordedCount > 0 && input.attendancePercentage !== null) {
      if (input.attendancePercentage < input.minAttendanceRequired) {
        reasons.push(
          `Attendance ${input.attendancePercentage.toFixed(1)}% is below required ${input.minAttendanceRequired.toFixed(1)}%`,
        );
      }
    }
  }

  if (requireFees) {
    if (input.hasRestrictedFee || input.totalDue > 0) {
      reasons.push(
        input.totalDue > 0
          ? `Outstanding dues of BDT ${Math.round(input.totalDue)} pending`
          : 'Fee restriction flag active on student account',
      );
    }
  }

  if (input.adminOverrideEligible === true) {
    return {
      isEligible: true,
      status: reasons.length > 0 ? 'provisional' : 'eligible',
      reasons:
        reasons.length > 0
          ? [
              ...reasons,
              `Override granted${input.overrideReason ? `: ${input.overrideReason}` : ''}`,
            ]
          : [],
    };
  }

  if (input.adminOverrideEligible === false) {
    return {
      isEligible: false,
      status: 'ineligible',
      reasons: [
        ...reasons,
        `Withheld by administrator${input.overrideReason ? `: ${input.overrideReason}` : ''}`,
      ],
    };
  }

  return {
    isEligible: reasons.length === 0,
    status: reasons.length === 0 ? 'eligible' : 'ineligible',
    reasons,
  };
}

export function resolveGradeForPercentage(
  percentage: number,
  bands: GradingRegulationBand[],
): { gradeLetter: string; gradePoint: number; isPassingBand: boolean } {
  if (!bands || bands.length === 0) {
    return { gradeLetter: 'N/A', gradePoint: 0, isPassingBand: false };
  }

  const clamped = Math.max(0, Math.min(100, percentage));
  const sorted = [...bands].sort((a, b) => b.min_percentage - a.min_percentage);

  for (const band of sorted) {
    if (clamped >= band.min_percentage && clamped <= band.max_percentage) {
      return {
        gradeLetter: band.grade_letter,
        gradePoint: Number(band.grade_point),
        isPassingBand: Boolean(band.is_passing),
      };
    }
  }

  // Fallback for fractional rounding near boundaries (e.g., 79.999)
  const fallback = sorted.find((b) => clamped >= b.min_percentage) || sorted[sorted.length - 1];
  return {
    gradeLetter: fallback.grade_letter,
    gradePoint: Number(fallback.grade_point),
    isPassingBand: Boolean(fallback.is_passing),
  };
}

export function evaluateSubjectResult(
  input: SubjectEvaluationInput,
  regulation: GradingRegulation,
): EvaluatedSubjectResult {
  const activeComponents = input.components.filter((c) => c.is_active);
  const totals = computeAssessmentTotals(input.markRow, activeComponents);

  const tc = totals.byCategory.theory_continuous;
  const pc = totals.byCategory.practical_continuous;
  const te = totals.byCategory.theory_exam;
  const pe = totals.byCategory.practical_exam;

  const theoryObtained = tc.weightedObtained + te.weightedObtained;
  const theoryMax = tc.weightedMax + te.weightedMax;
  const practicalObtained = pc.weightedObtained + pe.weightedObtained;
  const practicalMax = pc.weightedMax + pe.weightedMax;

  const theoryPercentage =
    theoryMax > 0 ? Math.round((theoryObtained / theoryMax) * 10000) / 100 : null;
  const practicalPercentage =
    practicalMax > 0 ? Math.round((practicalObtained / practicalMax) * 10000) / 100 : null;

  const totalObtained = Math.round(totals.weightedGrandTotal * 100) / 100;
  const totalMax = Math.round(totals.weightedGrandMax * 100) / 100;
  const percentage =
    totalMax > 0 ? Math.round((totalObtained / totalMax) * 10000) / 100 : 0;

  const failureReasons: string[] = [];

  if (totalMax <= 0) {
    failureReasons.push('No active grading components configured for subject');
  } else {
    if (percentage < regulation.pass_percentage) {
      failureReasons.push(
        `Overall ${percentage.toFixed(1)}% below pass mark ${regulation.pass_percentage}%`,
      );
    }

    if (regulation.separate_theory_practical_pass) {
      if (theoryPercentage !== null && theoryPercentage < regulation.theory_pass_percentage) {
        failureReasons.push(
          `Theory ${theoryPercentage.toFixed(1)}% below theory pass mark ${regulation.theory_pass_percentage}%`,
        );
      }
      if (
        practicalPercentage !== null &&
        practicalPercentage < regulation.practical_pass_percentage
      ) {
        failureReasons.push(
          `Practical ${practicalPercentage.toFixed(1)}% below practical pass mark ${regulation.practical_pass_percentage}%`,
        );
      }
    }
  }

  const bandMatch = resolveGradeForPercentage(percentage, regulation.bands);
  if (!bandMatch.isPassingBand && failureReasons.length === 0) {
    failureReasons.push(`Grade ${bandMatch.gradeLetter} is non-passing under regulation`);
  }

  const isPassed = failureReasons.length === 0;
  const failingBand = [...regulation.bands]
    .filter((b) => !b.is_passing)
    .sort((a, b) => b.min_percentage - a.min_percentage)[0];

  const finalGradeLetter = isPassed
    ? bandMatch.gradeLetter
    : failingBand?.grade_letter || 'F';
  const finalGradePoint = isPassed
    ? Math.min(regulation.gpa_scale, bandMatch.gradePoint)
    : Number(failingBand?.grade_point ?? 0);

  const safeCredits = Number.isFinite(input.credits) && input.credits > 0 ? Number(input.credits) : 1;

  return {
    subjectId: input.subjectId,
    subjectCode: input.subjectCode,
    subjectName: input.subjectName,
    subjectType: input.subjectType,
    credits: safeCredits,
    earnedCredits: isPassed ? safeCredits : 0,
    tcObtained: Math.round(tc.weightedObtained * 100) / 100,
    tcMax: Math.round(tc.weightedMax * 100) / 100,
    pcObtained: Math.round(pc.weightedObtained * 100) / 100,
    pcMax: Math.round(pc.weightedMax * 100) / 100,
    theoryExamObtained: Math.round(te.weightedObtained * 100) / 100,
    theoryExamMax: Math.round(te.weightedMax * 100) / 100,
    practicalExamObtained: Math.round(pe.weightedObtained * 100) / 100,
    practicalExamMax: Math.round(pe.weightedMax * 100) / 100,
    theoryPercentage,
    practicalPercentage,
    totalObtained,
    totalMax,
    percentage,
    gradeLetter: finalGradeLetter,
    gradePoint: finalGradePoint,
    isPassed,
    isReferred: !isPassed,
    failureReasons,
    isBlueprintVerified: Boolean(input.blueprint?.is_curriculum_verified),
  };
}

export function computeSemesterResultSummary(
  subjects: EvaluatedSubjectResult[],
  regulation: GradingRegulation,
): ComputedSemesterResult {
  if (subjects.length === 0) {
    return {
      resultStatus: 'withheld',
      gpa: 0,
      totalSubjects: 0,
      passedSubjects: 0,
      referredSubjects: [],
      totalCredits: 0,
      earnedCredits: 0,
      totalObtainedMarks: 0,
      totalMaxMarks: 0,
      overallPercentage: 0,
    };
  }

  let totalCredits = 0;
  let earnedCredits = 0;
  let weightedGpSum = 0;
  let passedCreditSum = 0;
  let passedGpSum = 0;
  let totalObtainedMarks = 0;
  let totalMaxMarks = 0;
  const referredSubjects: ReferredSubjectItem[] = [];

  for (const subj of subjects) {
    totalCredits += subj.credits;
    totalObtainedMarks += subj.totalObtained;
    totalMaxMarks += subj.totalMax;

    if (subj.isPassed) {
      earnedCredits += subj.credits;
      passedCreditSum += subj.credits;
      passedGpSum += subj.credits * subj.gradePoint;
    } else {
      referredSubjects.push({
        subject_id: subj.subjectId,
        subject_code: subj.subjectCode,
        subject_name: subj.subjectName,
        credits: subj.credits,
        percentage: subj.percentage,
        reasons: subj.failureReasons,
      });
    }
    weightedGpSum += subj.credits * subj.gradePoint;
  }

  let gpa = 0;
  if (regulation.exclude_failed_from_cgpa) {
    gpa = passedCreditSum > 0 ? Math.round((passedGpSum / passedCreditSum) * 100) / 100 : 0;
  } else {
    gpa = totalCredits > 0 ? Math.round((weightedGpSum / totalCredits) * 100) / 100 : 0;
  }

  const referredCount = referredSubjects.length;
  let resultStatus: StudentResultStatus = 'passed';
  if (referredCount > 0) {
    resultStatus =
      referredCount <= regulation.max_referred_subjects ? 'referred' : 'failed';
  }

  const overallPercentage =
    totalMaxMarks > 0 ? Math.round((totalObtainedMarks / totalMaxMarks) * 10000) / 100 : 0;

  return {
    resultStatus,
    gpa: Math.min(regulation.gpa_scale, gpa),
    totalSubjects: subjects.length,
    passedSubjects: subjects.length - referredCount,
    referredSubjects,
    totalCredits: Math.round(totalCredits * 100) / 100,
    earnedCredits: Math.round(earnedCredits * 100) / 100,
    totalObtainedMarks: Math.round(totalObtainedMarks * 100) / 100,
    totalMaxMarks: Math.round(totalMaxMarks * 100) / 100,
    overallPercentage,
  };
}

export function computeCumulativeCgpa(
  semesterRows: Array<{
    semester: number;
    gpa: number;
    totalCredits: number;
    earnedCredits: number;
    resultOrigin: ResultOrigin;
    resultStatus: StudentResultStatus;
  }>,
  options?: {
    originFilter?: ResultOrigin;
    useEarnedCreditsOnly?: boolean;
    maxScale?: number;
  },
): {
  cgpa: number;
  totalCredits: number;
  earnedCredits: number;
  semestersIncluded: number;
} {
  const filtered = options?.originFilter
    ? semesterRows.filter((r) => r.resultOrigin === options.originFilter)
    : semesterRows;

  // Deduplicate by semester keeping latest entry if already ordered, using valid credit weights
  const valid = filtered.filter((r) => r.resultStatus !== 'withheld' && r.totalCredits > 0);
  if (valid.length === 0) {
    return { cgpa: 0, totalCredits: 0, earnedCredits: 0, semestersIncluded: 0 };
  }

  let creditWeightSum = 0;
  let weightedSum = 0;
  let totalCredits = 0;
  let earnedCredits = 0;

  for (const row of valid) {
    totalCredits += row.totalCredits;
    earnedCredits += row.earnedCredits;
    const weight = options?.useEarnedCreditsOnly ? row.earnedCredits : row.totalCredits;
    if (weight > 0) {
      creditWeightSum += weight;
      weightedSum += row.gpa * weight;
    }
  }

  const raw = creditWeightSum > 0 ? Math.round((weightedSum / creditWeightSum) * 100) / 100 : 0;
  const maxScale = options?.maxScale ?? 4;

  return {
    cgpa: Math.min(maxScale, raw),
    totalCredits: Math.round(totalCredits * 100) / 100,
    earnedCredits: Math.round(earnedCredits * 100) / 100,
    semestersIncluded: valid.length,
  };
}

export function assertVerifiedForPublication(params: {
  regulation: Pick<GradingRegulation, 'name' | 'code' | 'is_regulation_verified' | 'bands'> | null;
  workflowStatus: ResultBatchWorkflowStatus;
  unverifiedSubjectCodes: string[];
  resultOrigin: ResultOrigin;
  boardReference?: string | null;
}): PublicationReadinessCheck {
  const blockers: string[] = [];

  if (!params.regulation) {
    blockers.push('No grading regulation linked to this result batch');
  } else {
    if (!params.regulation.is_regulation_verified) {
      blockers.push(
        `Grading regulation "${params.regulation.name}" (${params.regulation.code}) is not verified against official BTEB rules`,
      );
    }
    if (!params.regulation.bands || params.regulation.bands.length === 0) {
      blockers.push('Grading regulation has no configured grade bands');
    }
  }

  if (params.unverifiedSubjectCodes.length > 0) {
    blockers.push(
      `Unverified curriculum blueprint on subject(s): ${params.unverifiedSubjectCodes.join(', ')}`,
    );
  }

  if (params.workflowStatus !== 'admin_approved' && params.workflowStatus !== 'locked') {
    blockers.push(
      `Workflow must be Admin Approved or Locked before publication (currently: ${params.workflowStatus})`,
    );
  }

  if (params.resultOrigin === 'official_bteb' && !params.boardReference?.trim()) {
    blockers.push('Official BTEB result publication requires a board gazette / publication reference');
  }

  return {
    canPublish: blockers.length === 0,
    blockers,
  };
}
