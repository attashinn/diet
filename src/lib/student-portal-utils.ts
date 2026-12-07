import {
  computeAttendanceMetrics,
  DEFAULT_ATTENDANCE_POLICY,
  type AttendancePolicyConfig,
} from '@/lib/attendance-utils';

export type StudentDashboardTab =
  | 'overview'
  | 'routine'
  | 'attendance'
  | 'assignments'
  | 'materials'
  | 'marks'
  | 'notices'
  | 'fees';

export const ALLOWED_STUDENT_DASHBOARD_TABS: readonly StudentDashboardTab[] = [
  'overview',
  'routine',
  'attendance',
  'assignments',
  'materials',
  'marks',
  'notices',
  'fees',
] as const;

export function normalizeStudentTab(tab: string | null | undefined): StudentDashboardTab {
  if (!tab) return 'overview';
  const normalized = tab.trim().toLowerCase();
  if ((ALLOWED_STUDENT_DASHBOARD_TABS as readonly string[]).includes(normalized)) {
    return normalized as StudentDashboardTab;
  }
  return 'overview';
}

export interface SubjectAttendanceBucketLike {
  present: number;
  absent: number;
  late: number;
  excused: number;
  effectiveTotal: number;
  totalClasses: number;
}

export interface OverallAttendanceSummary {
  percentage: number | null;
  totalClasses: number;
  effectiveTotal: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  status: 'eligible' | 'warning' | 'below_minimum' | 'pending';
  minRequiredPercentage: number;
  warningThresholdPercentage: number;
}

/**
 * Computes overall student attendance across all subject buckets weighted by class counts
 * (rather than an unweighted average of per-subject percentages). Returns percentage = null
 * when no effective classes have been recorded yet.
 */
export function computeOverallStudentAttendance(
  stats: SubjectAttendanceBucketLike[],
  policy: AttendancePolicyConfig = DEFAULT_ATTENDANCE_POLICY,
): OverallAttendanceSummary {
  const minRequired = policy.min_attendance_percentage ?? 80;
  const warningThreshold = policy.warning_threshold_percentage ?? 70;

  if (stats.length === 0) {
    return {
      percentage: null,
      totalClasses: 0,
      effectiveTotal: 0,
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      status: 'pending',
      minRequiredPercentage: minRequired,
      warningThresholdPercentage: warningThreshold,
    };
  }

  const totals = stats.reduce(
    (acc, s) => {
      acc.present += s.present;
      acc.absent += s.absent;
      acc.late += s.late;
      acc.excused += s.excused;
      return acc;
    },
    { present: 0, absent: 0, late: 0, excused: 0 },
  );

  const metrics = computeAttendanceMetrics(totals, policy);

  if (metrics.effectiveTotal === 0) {
    return {
      percentage: null,
      totalClasses: metrics.totalRecorded,
      effectiveTotal: 0,
      present: metrics.present,
      absent: metrics.absent,
      late: metrics.late,
      excused: metrics.excused,
      status: 'pending',
      minRequiredPercentage: metrics.minRequiredPercentage,
      warningThresholdPercentage: metrics.warningThresholdPercentage,
    };
  }

  return {
    percentage: Math.round(metrics.percentage),
    totalClasses: metrics.totalRecorded,
    effectiveTotal: metrics.effectiveTotal,
    present: metrics.present,
    absent: metrics.absent,
    late: metrics.late,
    excused: metrics.excused,
    status: metrics.status,
    minRequiredPercentage: metrics.minRequiredPercentage,
    warningThresholdPercentage: metrics.warningThresholdPercentage,
  };
}

export interface SubjectLike {
  id: string;
}

export interface StudentSubjectEnrollmentFilter {
  enrolledSubjectIds?: string[];
  excludedSubjectIds?: string[];
}

/**
 * Filters term subjects using the student's actual `student_subject_enrollments` records:
 * - Always excludes dropped or withdrawn subjects.
 * - When active subject enrollments are recorded for the term, restricts to those subjects.
 * - Falls back cleanly when a legacy cohort has no explicit `student_subject_enrollments` rows yet.
 */
export function filterEnrolledSubjects<T extends SubjectLike>(
  subjects: T[],
  enrollment?: StudentSubjectEnrollmentFilter | null,
): T[] {
  if (!enrollment) return subjects;
  const excluded = new Set(enrollment.excludedSubjectIds || []);
  const enrolled = new Set(enrollment.enrolledSubjectIds || []);

  return subjects.filter((subject) => {
    if (excluded.has(subject.id)) return false;
    if (enrolled.size > 0 && !enrolled.has(subject.id)) return false;
    return true;
  });
}

export interface StudentRoutineLike {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  status?: string | null;
}

export interface TodayRoutineSummary<T extends StudentRoutineLike> {
  activeToday: T[];
  cancelledToday: T[];
}

export function summarizeStudentRoutinesToday<T extends StudentRoutineLike>(
  routines: T[],
  dayOfWeek: number,
): TodayRoutineSummary<T> {
  const forDay = routines
    .filter((r) => r.day_of_week === dayOfWeek)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  return {
    activeToday: forDay.filter((r) => r.status !== 'cancelled'),
    cancelledToday: forDay.filter((r) => r.status === 'cancelled'),
  };
}

export interface ReleasedMarkLike {
  subjectId: string;
  weightedTotal: number;
  weightedMax: number;
  isReleased: boolean;
}

export interface MarksOverviewSummary {
  releasedCount: number;
  percentage: number | null;
  totalObtained: number;
  totalMax: number;
}

export function summarizeStudentMarksOverview(
  marks: ReleasedMarkLike[],
  isRestricted: boolean,
): MarksOverviewSummary {
  if (isRestricted) {
    return {
      releasedCount: 0,
      percentage: null,
      totalObtained: 0,
      totalMax: 0,
    };
  }

  const released = marks.filter((m) => m.isReleased && m.weightedMax > 0);
  if (released.length === 0) {
    return {
      releasedCount: 0,
      percentage: null,
      totalObtained: 0,
      totalMax: 0,
    };
  }

  const totalObtained = released.reduce((sum, m) => sum + m.weightedTotal, 0);
  const totalMax = released.reduce((sum, m) => sum + m.weightedMax, 0);

  return {
    releasedCount: released.length,
    percentage: totalMax > 0 ? Math.round((totalObtained / totalMax) * 100) : null,
    totalObtained: Number(totalObtained.toFixed(2)),
    totalMax: Number(totalMax.toFixed(2)),
  };
}
