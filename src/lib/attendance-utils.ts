export type CanonicalAttendanceStatus = 'present' | 'absent' | 'late' | 'excused';
export type DbAttendanceStatus = CanonicalAttendanceStatus | 'leave';

export interface AttendancePolicyConfig {
  id?: string;
  technology_code: string | null;
  semester: number | null;
  min_attendance_percentage: number;
  warning_threshold_percentage: number;
  count_late_as_present: boolean;
  late_weight: number;
  count_excused_as_present: boolean;
  exclude_excused_from_total: boolean;
  is_active: boolean;
}

export const DEFAULT_ATTENDANCE_POLICY: AttendancePolicyConfig = {
  technology_code: null,
  semester: null,
  min_attendance_percentage: 80,
  warning_threshold_percentage: 70,
  count_late_as_present: true,
  late_weight: 1,
  count_excused_as_present: false,
  exclude_excused_from_total: true,
  is_active: true,
};

export function normalizeAttendanceStatus(status: string): CanonicalAttendanceStatus {
  const s = (status || '').toLowerCase().trim();
  if (s === 'leave' || s === 'excused') return 'excused';
  if (s === 'late') return 'late';
  if (s === 'absent') return 'absent';
  return 'present';
}

export function resolveAttendancePolicy(
  policies: AttendancePolicyConfig[],
  technologyCode?: string | null,
  semester?: number | null,
): AttendancePolicyConfig {
  const active = policies.filter((p) => p.is_active);
  if (technologyCode && semester) {
    const exact = active.find(
      (p) => p.technology_code === technologyCode && p.semester === semester,
    );
    if (exact) return exact;
  }
  if (technologyCode) {
    const dept = active.find((p) => p.technology_code === technologyCode && p.semester === null);
    if (dept) return dept;
  }
  const global = active.find((p) => p.technology_code === null && p.semester === null);
  return global || DEFAULT_ATTENDANCE_POLICY;
}

export interface AttendanceStatusCounts {
  present: number;
  absent: number;
  late: number;
  excused: number;
}

export interface ComputedAttendanceMetrics extends AttendanceStatusCounts {
  totalRecorded: number;
  effectiveTotal: number;
  attendedEquivalent: number;
  percentage: number;
  status: 'eligible' | 'warning' | 'below_minimum';
  minRequiredPercentage: number;
  warningThresholdPercentage: number;
}

export function computeAttendanceMetrics(
  counts: Partial<AttendanceStatusCounts> & { leave?: number },
  policy: AttendancePolicyConfig = DEFAULT_ATTENDANCE_POLICY,
): ComputedAttendanceMetrics {
  const present = counts.present ?? 0;
  const absent = counts.absent ?? 0;
  const late = counts.late ?? 0;
  const excused = (counts.excused ?? 0) + (counts.leave ?? 0);

  const totalRecorded = present + absent + late + excused;
  const effectiveTotal = policy.exclude_excused_from_total && !policy.count_excused_as_present
    ? present + absent + late
    : totalRecorded;

  const lateCredit = policy.count_late_as_present ? late * Number(policy.late_weight ?? 1) : 0;
  const excusedCredit = policy.count_excused_as_present ? excused : 0;
  const attendedEquivalent = present + lateCredit + excusedCredit;

  const percentage =
    effectiveTotal > 0 ? Math.round((attendedEquivalent / effectiveTotal) * 1000) / 10 : 0;

  const minReq = Number(policy.min_attendance_percentage ?? 80);
  const warnReq = Number(policy.warning_threshold_percentage ?? 70);

  const status: 'eligible' | 'warning' | 'below_minimum' =
    effectiveTotal === 0 || percentage >= minReq
      ? 'eligible'
      : percentage >= warnReq
        ? 'warning'
        : 'below_minimum';

  return {
    present,
    absent,
    late,
    excused,
    totalRecorded,
    effectiveTotal,
    attendedEquivalent,
    percentage,
    status,
    minRequiredPercentage: minReq,
    warningThresholdPercentage: warnReq,
  };
}

export interface AttendanceReportInputRecord {
  id: string;
  student_id: string;
  subject_id: string;
  routine_id: string | null;
  technology_code: string | null;
  semester: number | null;
  date: string;
  status: string;
  remarks?: string | null;
  student?: {
    id: string;
    roll_number: string;
    semester: number;
    technology: string;
    profile?: { full_name: string } | null;
  } | null;
  subject?: {
    id: string;
    code: string;
    name: string;
  } | null;
}

export interface StudentAttendanceReportRow {
  studentId: string;
  rollNumber: string;
  studentName: string;
  technologyCode: string;
  semester: number;
  metrics: ComputedAttendanceMetrics;
}

export interface SubjectAttendanceReportRow {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  distinctSessions: number;
  metrics: ComputedAttendanceMetrics;
}

export function buildStudentAttendanceReport(
  records: AttendanceReportInputRecord[],
  policies: AttendancePolicyConfig[],
): StudentAttendanceReportRow[] {
  const byStudent = new Map<
    string,
    {
      rollNumber: string;
      studentName: string;
      technologyCode: string;
      semester: number;
      counts: AttendanceStatusCounts;
    }
  >();

  for (const r of records) {
    const key = r.student_id;
    if (!byStudent.has(key)) {
      byStudent.set(key, {
        rollNumber: r.student?.roll_number || '—',
        studentName: r.student?.profile?.full_name || 'Student',
        technologyCode: r.technology_code || r.student?.technology || '',
        semester: r.semester ?? r.student?.semester ?? 1,
        counts: { present: 0, absent: 0, late: 0, excused: 0 },
      });
    }
    const row = byStudent.get(key)!;
    const norm = normalizeAttendanceStatus(r.status);
    row.counts[norm] += 1;
  }

  return Array.from(byStudent.entries())
    .map(([studentId, info]) => {
      const policy = resolveAttendancePolicy(policies, info.technologyCode, info.semester);
      return {
        studentId,
        rollNumber: info.rollNumber,
        studentName: info.studentName,
        technologyCode: info.technologyCode,
        semester: info.semester,
        metrics: computeAttendanceMetrics(info.counts, policy),
      };
    })
    .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber));
}

export function buildSubjectAttendanceReport(
  records: AttendanceReportInputRecord[],
  policies: AttendancePolicyConfig[],
): SubjectAttendanceReportRow[] {
  const bySubject = new Map<
    string,
    {
      subjectCode: string;
      subjectName: string;
      technologyCode: string | null;
      semester: number | null;
      sessions: Set<string>;
      counts: AttendanceStatusCounts;
    }
  >();

  for (const r of records) {
    const key = r.subject_id;
    if (!bySubject.has(key)) {
      bySubject.set(key, {
        subjectCode: r.subject?.code || '',
        subjectName: r.subject?.name || 'Subject',
        technologyCode: r.technology_code,
        semester: r.semester,
        sessions: new Set<string>(),
        counts: { present: 0, absent: 0, late: 0, excused: 0 },
      });
    }
    const entry = bySubject.get(key)!;
    entry.sessions.add(`${r.date}:${r.routine_id || 'legacy'}`);
    const norm = normalizeAttendanceStatus(r.status);
    entry.counts[norm] += 1;
  }

  return Array.from(bySubject.entries())
    .map(([subjectId, info]) => {
      const policy = resolveAttendancePolicy(policies, info.technologyCode, info.semester);
      return {
        subjectId,
        subjectCode: info.subjectCode,
        subjectName: info.subjectName,
        distinctSessions: info.sessions.size,
        metrics: computeAttendanceMetrics(info.counts, policy),
      };
    })
    .sort((a, b) => a.subjectCode.localeCompare(b.subjectCode));
}
