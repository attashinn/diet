import {
  computeAssessmentTotals,
  parseExtraComponentMarks,
  resolveApplicableBlueprint,
  type AssessmentBlueprint,
  type MarkValuesShape,
} from './assessment-utils';
import {
  computeAttendanceMetrics,
  normalizeAttendanceStatus,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
  type AttendanceReportInputRecord,
  type ComputedAttendanceMetrics,
} from './attendance-utils';
import type { Json } from '@/integrations/supabase/types';

export interface WorkingDayRule {
  day_of_week: number;
  day_name?: string;
  is_working_day: boolean;
}

export interface HolidayRule {
  holiday_date: string;
  title?: string;
  technology_code?: string | null;
  is_active: boolean;
}

export interface ReportRoutineInput {
  id: string;
  teacher_id: string | null;
  subject_id: string;
  technology_code: string;
  semester: number;
  batch_id?: string | null;
  batch_uuid?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_number?: string | null;
  class_type?: string | null;
  status: string;
  is_active?: boolean | null;
  subject?: {
    id: string;
    code: string;
    name: string;
  } | null;
  teacher?: {
    id: string;
    employee_id?: string | null;
    department?: string | null;
    department_code?: string | null;
    profile?: { full_name: string } | null;
  } | null;
}

export interface ReportAllocationInput {
  id: string;
  teacher_id: string;
  subject_id: string;
  technology_code: string;
  semester: number;
  batch?: string | null;
  batch_id?: string | null;
  section_id?: string | null;
  is_active: boolean;
  subject?: {
    id: string;
    code: string;
    name: string;
  } | null;
  teacher?: {
    id: string;
    employee_id?: string | null;
    department?: string | null;
    department_code?: string | null;
    profile?: { full_name: string } | null;
  } | null;
  batch_ref?: {
    id: string;
    batch_code: string;
    name: string;
  } | null;
}

export interface ReportStudentInput {
  id: string;
  roll_number: string;
  registration_number?: string | null;
  semester: number | null;
  technology: string | null;
  batch?: string | null;
  batch_id?: string | null;
  section_id?: string | null;
  session_id?: string | null;
  profile?: { full_name: string; email?: string | null } | null;
}

export interface ReportTermEnrollmentInput {
  student_id: string;
  technology_code: string;
  semester: number;
  session_id?: string | null;
  batch_id?: string | null;
  section_id?: string | null;
  status: string;
}

export interface ReportSubjectEnrollmentInput {
  student_id: string;
  subject_id: string;
  semester: number;
  status: string;
}

export interface ReportAssignmentInput {
  id: string;
  teacher_assignment_id: string;
  teacher_id: string;
  subject_id: string;
  technology_code: string;
  semester: number;
  session_id?: string | null;
  batch_id?: string | null;
  batch_code?: string | null;
  section_id?: string | null;
  title: string;
  max_marks: number;
  due_at: string;
  published_at?: string | null;
  created_at?: string | null;
  status: string;
  subject?: { id: string; code: string; name: string } | null;
}

export interface ReportSubmissionInput {
  id: string;
  assignment_id: string;
  student_id: string;
  status: string;
  is_late: boolean;
  marks_obtained: number | null;
  submitted_at: string;
}

export interface ReportAssessmentMarkInput {
  id: string;
  student_id: string;
  subject_id: string;
  semester: number;
  teacher_id: string | null;
  sheet_id?: string | null;
  tc_attendance: number | null;
  tc_class_test: number | null;
  tc_quiz: number | null;
  tc_midterm: number | null;
  tc_assignment: number | null;
  pc_attendance: number | null;
  pc_oral: number | null;
  pc_homework: number | null;
  pc_behavior: number | null;
  pc_job: number | null;
  pc_report: number | null;
  theory_exam_marks?: number | null;
  practical_exam_marks?: number | null;
  extra_component_marks?: Json | null;
  workflow_status?: string | null;
  is_released?: boolean | null;
  subject?: { id: string; code: string; name: string; technology?: string | null } | null;
  student?: { id: string; technology?: string | null; semester?: number | null } | null;
}

export interface ReportAssessmentSheetInput {
  id: string;
  teacher_assignment_id: string;
  teacher_id: string;
  subject_id: string;
  technology_code: string;
  semester: number;
  blueprint_id: string | null;
  workflow_status: string;
  is_released: boolean;
}

export interface ReportTeacherAttendanceInput {
  id: string;
  teacher_id: string;
  routine_id: string | null;
  date: string;
  punctuality_score: number | null;
  status: string;
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function parseUtcIsoDate(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function formatUtcIsoDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeRoutineDurationHours(startTime: string, endTime: string): number {
  const parseMins = (t: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})/.exec((t || '').trim());
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const s = parseMins(startTime);
  const e = parseMins(endTime);
  if (s === null || e === null || e <= s) return 0;
  return Math.round(((e - s) / 60) * 100) / 100;
}

export function countScheduledClassOccurrences(
  routine: Pick<ReportRoutineInput, 'day_of_week' | 'technology_code' | 'status' | 'is_active'>,
  dateFrom: string,
  dateTo: string,
  workingDays: WorkingDayRule[],
  holidays: HolidayRule[],
): number {
  if (routine.status !== 'published' || routine.is_active === false) {
    return 0;
  }
  const start = parseUtcIsoDate(dateFrom);
  const end = parseUtcIsoDate(dateTo);
  if (!start || !end || start.getTime() > end.getTime()) {
    return 0;
  }

  const workingMap = new Map<number, boolean>();
  for (const wd of workingDays) {
    workingMap.set(wd.day_of_week, wd.is_working_day);
  }
  if (workingMap.size > 0 && workingMap.get(routine.day_of_week) === false) {
    return 0;
  }

  const holidayDates = new Set<string>();
  for (const h of holidays) {
    if (!h.is_active) continue;
    if (!h.technology_code || h.technology_code === routine.technology_code) {
      holidayDates.add(h.holiday_date);
    }
  }

  let count = 0;
  const cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard < 370) {
    guard += 1;
    if (cursor.getUTCDay() === routine.day_of_week) {
      const iso = formatUtcIsoDate(cursor);
      if (!holidayDates.has(iso)) {
        count += 1;
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return count;
}

export interface DailyAttendanceSummaryRow {
  date: string;
  distinctStudents: number;
  distinctSessions: number;
  metrics: ComputedAttendanceMetrics;
}

export function buildDailyAttendanceSummary(
  records: AttendanceReportInputRecord[],
  policies: AttendancePolicyConfig[],
): DailyAttendanceSummaryRow[] {
  const byDate = new Map<
    string,
    {
      counts: { present: number; absent: number; late: number; excused: number };
      students: Set<string>;
      sessions: Set<string>;
      techCounts: Map<string, number>;
    }
  >();

  for (const rec of records) {
    const key = rec.date;
    let bucket = byDate.get(key);
    if (!bucket) {
      bucket = {
        counts: { present: 0, absent: 0, late: 0, excused: 0 },
        students: new Set(),
        sessions: new Set(),
        techCounts: new Map(),
      };
      byDate.set(key, bucket);
    }
    bucket.counts[normalizeAttendanceStatus(rec.status)] += 1;
    bucket.students.add(rec.student_id);
    bucket.sessions.add(`${rec.date}|${rec.routine_id || 'manual'}|${rec.subject_id}`);
    const tech = rec.technology_code || rec.student?.technology || '';
    if (tech) {
      bucket.techCounts.set(tech, (bucket.techCounts.get(tech) || 0) + 1);
    }
  }

  return Array.from(byDate.entries())
    .map(([date, b]) => {
      const dominantTech = Array.from(b.techCounts.entries()).sort((a, c) => c[1] - a[1])[0]?.[0];
      const policy = resolveAttendancePolicy(policies, dominantTech || null, null);
      return {
        date,
        distinctStudents: b.students.size,
        distinctSessions: b.sessions.size,
        metrics: computeAttendanceMetrics(b.counts, policy),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export interface MonthlyAttendanceSummaryRow {
  month: string;
  distinctDays: number;
  distinctStudents: number;
  distinctSessions: number;
  metrics: ComputedAttendanceMetrics;
}

export function buildMonthlyAttendanceReport(
  records: AttendanceReportInputRecord[],
  policies: AttendancePolicyConfig[],
): MonthlyAttendanceSummaryRow[] {
  const byMonth = new Map<
    string,
    {
      counts: { present: number; absent: number; late: number; excused: number };
      days: Set<string>;
      students: Set<string>;
      sessions: Set<string>;
      techCounts: Map<string, number>;
    }
  >();

  for (const rec of records) {
    const month = (rec.date || '').slice(0, 7);
    if (!month) continue;
    let bucket = byMonth.get(month);
    if (!bucket) {
      bucket = {
        counts: { present: 0, absent: 0, late: 0, excused: 0 },
        days: new Set(),
        students: new Set(),
        sessions: new Set(),
        techCounts: new Map(),
      };
      byMonth.set(month, bucket);
    }
    bucket.counts[normalizeAttendanceStatus(rec.status)] += 1;
    bucket.days.add(rec.date);
    bucket.students.add(rec.student_id);
    bucket.sessions.add(`${rec.date}|${rec.routine_id || 'manual'}|${rec.subject_id}`);
    const tech = rec.technology_code || rec.student?.technology || '';
    if (tech) {
      bucket.techCounts.set(tech, (bucket.techCounts.get(tech) || 0) + 1);
    }
  }

  return Array.from(byMonth.entries())
    .map(([month, b]) => {
      const dominantTech = Array.from(b.techCounts.entries()).sort((a, c) => c[1] - a[1])[0]?.[0];
      const policy = resolveAttendancePolicy(policies, dominantTech || null, null);
      return {
        month,
        distinctDays: b.days.size,
        distinctStudents: b.students.size,
        distinctSessions: b.sessions.size,
        metrics: computeAttendanceMetrics(b.counts, policy),
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month));
}

export function getExpectedStudentIdsForAssignment(
  assignment: Pick<
    ReportAssignmentInput,
    'subject_id' | 'technology_code' | 'semester' | 'session_id' | 'batch_id' | 'section_id'
  >,
  termEnrollments: ReportTermEnrollmentInput[],
  subjectEnrollments: ReportSubjectEnrollmentInput[],
): Set<string> {
  const droppedSet = new Set<string>();
  for (const sse of subjectEnrollments) {
    if (
      sse.subject_id === assignment.subject_id &&
      sse.semester === assignment.semester &&
      (sse.status === 'dropped' || sse.status === 'withdrawn')
    ) {
      droppedSet.add(sse.student_id);
    }
  }

  const expected = new Set<string>();
  for (const ste of termEnrollments) {
    if (ste.status !== 'active') continue;
    if (ste.technology_code !== assignment.technology_code) continue;
    if (ste.semester !== assignment.semester) continue;
    if (assignment.session_id && ste.session_id && ste.session_id !== assignment.session_id) continue;
    if (assignment.batch_id && ste.batch_id && ste.batch_id !== assignment.batch_id) continue;
    if (assignment.section_id && ste.section_id && ste.section_id !== assignment.section_id) continue;
    if (!droppedSet.has(ste.student_id)) {
      expected.add(ste.student_id);
    }
  }
  return expected;
}

export interface AssignmentCompletionReportRow {
  assignmentId: string;
  title: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  technologyCode: string;
  semester: number;
  batchCode: string | null;
  dueAt: string;
  status: string;
  maxMarks: number;
  expectedStudents: number;
  submittedCount: number;
  onTimeCount: number;
  lateCount: number;
  gradedCount: number;
  pendingReviewCount: number;
  resubmissionRequestedCount: number;
  missingCount: number;
  completionRatePct: number | null;
  averageScorePct: number | null;
}

export function buildAssignmentCompletionReport(
  assignments: ReportAssignmentInput[],
  submissions: ReportSubmissionInput[],
  termEnrollments: ReportTermEnrollmentInput[],
  subjectEnrollments: ReportSubjectEnrollmentInput[],
): AssignmentCompletionReportRow[] {
  const subsByAssignment = new Map<string, ReportSubmissionInput[]>();
  for (const s of submissions) {
    const list = subsByAssignment.get(s.assignment_id) || [];
    list.push(s);
    subsByAssignment.set(s.assignment_id, list);
  }

  return assignments
    .filter((a) => a.status === 'published' || a.status === 'closed')
    .map((a) => {
      const expectedSet = getExpectedStudentIdsForAssignment(a, termEnrollments, subjectEnrollments);
      const list = subsByAssignment.get(a.id) || [];

      const uniqueSubmitters = new Set(list.map((s) => s.student_id));
      const expectedStudents = expectedSet.size > 0 ? expectedSet.size : uniqueSubmitters.size;

      let onTimeCount = 0;
      let lateCount = 0;
      let gradedCount = 0;
      let pendingReviewCount = 0;
      let resubmissionRequestedCount = 0;
      let scorePctSum = 0;
      let scorePctDenom = 0;

      for (const s of list) {
        if (s.is_late) lateCount += 1;
        else onTimeCount += 1;

        if (s.status === 'graded') gradedCount += 1;
        else if (s.status === 'submitted' || s.status === 'resubmitted') pendingReviewCount += 1;
        else if (s.status === 'resubmission_requested') resubmissionRequestedCount += 1;

        if (s.status === 'graded' && s.marks_obtained !== null && Number(a.max_marks) > 0) {
          scorePctSum += (Number(s.marks_obtained) / Number(a.max_marks)) * 100;
          scorePctDenom += 1;
        }
      }

      const missingCount = Math.max(0, expectedStudents - uniqueSubmitters.size);
      const completionRatePct =
        expectedStudents > 0 ? round1((uniqueSubmitters.size / expectedStudents) * 100) : null;
      const averageScorePct = scorePctDenom > 0 ? round1(scorePctSum / scorePctDenom) : null;

      return {
        assignmentId: a.id,
        title: a.title,
        subjectId: a.subject_id,
        subjectCode: a.subject?.code || '',
        subjectName: a.subject?.name || 'Subject',
        technologyCode: a.technology_code,
        semester: a.semester,
        batchCode: a.batch_code ?? null,
        dueAt: a.due_at,
        status: a.status,
        maxMarks: Number(a.max_marks || 0),
        expectedStudents,
        submittedCount: uniqueSubmitters.size,
        onTimeCount,
        lateCount,
        gradedCount,
        pendingReviewCount,
        resubmissionRequestedCount,
        missingCount,
        completionRatePct,
        averageScorePct,
      };
    })
    .sort((a, b) => b.dueAt.localeCompare(a.dueAt));
}

function toMarkShape(m: ReportAssessmentMarkInput): MarkValuesShape {
  return {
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
  };
}

export interface StudentAcademicReportRow {
  studentId: string;
  rollNumber: string;
  studentName: string;
  technologyCode: string;
  semester: number;
  batch: string | null;
  attendanceClassesHeld: number;
  attendancePercentage: number | null;
  attendanceStatus: 'eligible' | 'warning' | 'below_minimum';
  minRequiredAttendancePct: number;
  assignmentsExpected: number;
  assignmentsSubmitted: number;
  assignmentsLate: number;
  assignmentsMissing: number;
  assignmentsGraded: number;
  assignmentAvgPct: number | null;
  assessmentSubjectsCount: number;
  assessmentWeightedTotal: number;
  assessmentWeightedMax: number;
  assessmentPct: number | null;
  isStruggling: boolean;
  riskLevel: 'critical' | 'warning' | 'on_track';
  strugglingReasons: string[];
}

export function buildStudentPerformanceAndRiskReport(params: {
  students: ReportStudentInput[];
  attendanceRecords: AttendanceReportInputRecord[];
  policies: AttendancePolicyConfig[];
  assignments: ReportAssignmentInput[];
  submissions: ReportSubmissionInput[];
  termEnrollments: ReportTermEnrollmentInput[];
  subjectEnrollments: ReportSubjectEnrollmentInput[];
  assessmentMarks: ReportAssessmentMarkInput[];
  sheets: ReportAssessmentSheetInput[];
  blueprints: AssessmentBlueprint[];
  marksRiskThresholdPct?: number;
  nowIso?: string;
}): StudentAcademicReportRow[] {
  const threshold = params.marksRiskThresholdPct ?? 40;
  const nowMs = params.nowIso ? new Date(params.nowIso).getTime() : Date.now();
  const sheetById = new Map<string, ReportAssessmentSheetInput>();
  for (const sh of params.sheets) {
    sheetById.set(sh.id, sh);
  }

  const attByStudent = new Map<string, { present: number; absent: number; late: number; excused: number }>();
  for (const r of params.attendanceRecords) {
    const counts = attByStudent.get(r.student_id) || { present: 0, absent: 0, late: 0, excused: 0 };
    counts[normalizeAttendanceStatus(r.status)] += 1;
    attByStudent.set(r.student_id, counts);
  }

  const publishedAssignments = params.assignments.filter(
    (a) => a.status === 'published' || a.status === 'closed',
  );
  const expectedAssignmentsByStudent = new Map<string, ReportAssignmentInput[]>();
  for (const asg of publishedAssignments) {
    const expIds = getExpectedStudentIdsForAssignment(
      asg,
      params.termEnrollments,
      params.subjectEnrollments,
    );
    for (const sid of expIds) {
      const list = expectedAssignmentsByStudent.get(sid) || [];
      list.push(asg);
      expectedAssignmentsByStudent.set(sid, list);
    }
  }

  const subsByStudentAssignment = new Map<string, ReportSubmissionInput>();
  for (const sub of params.submissions) {
    subsByStudentAssignment.set(`${sub.student_id}:${sub.assignment_id}`, sub);
  }

  const marksByStudent = new Map<string, ReportAssessmentMarkInput[]>();
  for (const m of params.assessmentMarks) {
    const list = marksByStudent.get(m.student_id) || [];
    list.push(m);
    marksByStudent.set(m.student_id, list);
  }

  return params.students
    .map((st) => {
      const techCode = st.technology || '';
      const sem = Number(st.semester || 0);
      const policy = resolveAttendancePolicy(params.policies, techCode || null, sem || null);
      const counts = attByStudent.get(st.id) || { present: 0, absent: 0, late: 0, excused: 0 };
      const attMetrics = computeAttendanceMetrics(counts, policy);

      const expectedList = expectedAssignmentsByStudent.get(st.id) || [];
      let submitted = 0;
      let late = 0;
      let missingPastDue = 0;
      let graded = 0;
      let asgPctSum = 0;
      let asgPctCount = 0;

      for (const asg of expectedList) {
        const sub = subsByStudentAssignment.get(`${st.id}:${asg.id}`);
        if (sub) {
          submitted += 1;
          if (sub.is_late) late += 1;
          if (sub.status === 'graded') {
            graded += 1;
            if (sub.marks_obtained !== null && Number(asg.max_marks) > 0) {
              asgPctSum += (Number(sub.marks_obtained) / Number(asg.max_marks)) * 100;
              asgPctCount += 1;
            }
          }
        } else if (new Date(asg.due_at).getTime() <= nowMs || asg.status === 'closed') {
          missingPastDue += 1;
        }
      }

      const studentMarks = marksByStudent.get(st.id) || [];
      let totalWeighted = 0;
      let totalWeightedMax = 0;
      for (const mark of studentMarks) {
        const sh = mark.sheet_id ? sheetById.get(mark.sheet_id) : undefined;
        const bp =
          (sh?.blueprint_id
            ? params.blueprints.find((b) => b.id === sh.blueprint_id) || null
            : null) ||
          resolveApplicableBlueprint(
            params.blueprints,
            mark.subject_id,
            mark.subject?.technology || techCode || null,
            mark.semester,
          );
        const totals = computeAssessmentTotals(toMarkShape(mark), bp?.components || []);
        totalWeighted += totals.weightedGrandTotal;
        totalWeightedMax += totals.weightedGrandMax;
      }

      const assessmentPct =
        totalWeightedMax > 0 ? round1((totalWeighted / totalWeightedMax) * 100) : null;
      const assignmentAvgPct = asgPctCount > 0 ? round1(asgPctSum / asgPctCount) : null;
      const attendancePercentage = attMetrics.effectiveTotal > 0 ? attMetrics.percentage : null;

      const reasons: string[] = [];
      let criticalHits = 0;
      let warningHits = 0;

      if (attMetrics.effectiveTotal > 0) {
        if (attMetrics.status === 'below_minimum') {
          reasons.push(
            `Attendance ${attMetrics.percentage}% (below ${attMetrics.minRequiredPercentage}% policy)`,
          );
          criticalHits += 1;
        } else if (attMetrics.status === 'warning') {
          reasons.push(
            `Attendance ${attMetrics.percentage}% (below ${attMetrics.minRequiredPercentage}% target)`,
          );
          warningHits += 1;
        }
      }

      if (missingPastDue > 0) {
        reasons.push(`${missingPastDue} overdue missing assignment${missingPastDue === 1 ? '' : 's'}`);
        if (missingPastDue >= 2) criticalHits += 1;
        else warningHits += 1;
      }

      if (assessmentPct !== null && assessmentPct < threshold) {
        reasons.push(`Assessment ${assessmentPct}% (< ${threshold}% filter threshold)`);
        criticalHits += 1;
      }

      if (assignmentAvgPct !== null && assignmentAvgPct < threshold) {
        reasons.push(`Assignments avg ${assignmentAvgPct}% (< ${threshold}% filter threshold)`);
        warningHits += 1;
      }

      const riskLevel: 'critical' | 'warning' | 'on_track' =
        criticalHits > 0 ? 'critical' : warningHits > 0 ? 'warning' : 'on_track';

      return {
        studentId: st.id,
        rollNumber: st.roll_number,
        studentName: st.profile?.full_name || 'Student',
        technologyCode: techCode,
        semester: sem,
        batch: st.batch ?? null,
        attendanceClassesHeld: attMetrics.effectiveTotal,
        attendancePercentage,
        attendanceStatus: attMetrics.status,
        minRequiredAttendancePct: attMetrics.minRequiredPercentage,
        assignmentsExpected: expectedList.length,
        assignmentsSubmitted: submitted,
        assignmentsLate: late,
        assignmentsMissing: missingPastDue,
        assignmentsGraded: graded,
        assignmentAvgPct,
        assessmentSubjectsCount: studentMarks.length,
        assessmentWeightedTotal: Math.round(totalWeighted * 100) / 100,
        assessmentWeightedMax: Math.round(totalWeightedMax * 100) / 100,
        assessmentPct,
        isStruggling: reasons.length > 0,
        riskLevel,
        strugglingReasons: reasons,
      };
    })
    .sort((a, b) => {
      const rank = { critical: 0, warning: 1, on_track: 2 };
      const diff = rank[a.riskLevel] - rank[b.riskLevel];
      if (diff !== 0) return diff;
      return a.rollNumber.localeCompare(b.rollNumber);
    });
}

export interface SubjectPerformanceReportRow {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  technologyCode: string;
  semester: number;
  allocationsCount: number;
  attendanceSessionsHeld: number;
  attendanceRatePct: number | null;
  assignmentsPublished: number;
  assignmentCompletionPct: number | null;
  assessmentRecordsCount: number;
  releasedSheetsCount: number;
  assessmentAvgPct: number | null;
}

export function buildSubjectPerformanceReport(params: {
  allocations: ReportAllocationInput[];
  attendanceRecords: AttendanceReportInputRecord[];
  policies: AttendancePolicyConfig[];
  assignmentRows: AssignmentCompletionReportRow[];
  assessmentMarks: ReportAssessmentMarkInput[];
  sheets: ReportAssessmentSheetInput[];
  blueprints: AssessmentBlueprint[];
}): SubjectPerformanceReportRow[] {
  const sheetById = new Map<string, ReportAssessmentSheetInput>();
  for (const sh of params.sheets) sheetById.set(sh.id, sh);

  const subjects = new Map<
    string,
    {
      subjectId: string;
      subjectCode: string;
      subjectName: string;
      technologyCode: string;
      semester: number;
      allocationsCount: number;
    }
  >();

  for (const a of params.allocations) {
    if (!a.is_active) continue;
    const key = `${a.subject_id}|${a.technology_code}|${a.semester}`;
    const existing = subjects.get(key);
    if (existing) {
      existing.allocationsCount += 1;
    } else {
      subjects.set(key, {
        subjectId: a.subject_id,
        subjectCode: a.subject?.code || '',
        subjectName: a.subject?.name || 'Subject',
        technologyCode: a.technology_code,
        semester: a.semester,
        allocationsCount: 1,
      });
    }
  }

  for (const m of params.assessmentMarks) {
    const tech = m.subject?.technology || m.student?.technology || '';
    const key = `${m.subject_id}|${tech}|${m.semester}`;
    if (!subjects.has(key)) {
      subjects.set(key, {
        subjectId: m.subject_id,
        subjectCode: m.subject?.code || '',
        subjectName: m.subject?.name || 'Subject',
        technologyCode: tech,
        semester: m.semester,
        allocationsCount: 0,
      });
    }
  }

  return Array.from(subjects.values())
    .map((subj) => {
      const subAtt = params.attendanceRecords.filter((r) => r.subject_id === subj.subjectId);
      const sessions = new Set(subAtt.map((r) => `${r.date}|${r.routine_id || 'manual'}`));
      const counts = { present: 0, absent: 0, late: 0, excused: 0 };
      for (const r of subAtt) counts[normalizeAttendanceStatus(r.status)] += 1;
      const pol = resolveAttendancePolicy(params.policies, subj.technologyCode || null, subj.semester);
      const attMetrics = computeAttendanceMetrics(counts, pol);

      const subAsg = params.assignmentRows.filter((a) => a.subjectId === subj.subjectId);
      const validCompRates = subAsg.filter((a) => a.completionRatePct !== null);
      const assignmentCompletionPct =
        validCompRates.length > 0
          ? round1(
              validCompRates.reduce((sum, a) => sum + (a.completionRatePct || 0), 0) /
                validCompRates.length,
            )
          : null;

      const subMarks = params.assessmentMarks.filter(
        (m) => m.subject_id === subj.subjectId && m.semester === subj.semester,
      );
      let obtained = 0;
      let max = 0;
      for (const m of subMarks) {
        const sh = m.sheet_id ? sheetById.get(m.sheet_id) : undefined;
        const bp =
          (sh?.blueprint_id
            ? params.blueprints.find((b) => b.id === sh.blueprint_id) || null
            : null) ||
          resolveApplicableBlueprint(
            params.blueprints,
            m.subject_id,
            subj.technologyCode || null,
            m.semester,
          );
        const tot = computeAssessmentTotals(toMarkShape(m), bp?.components || []);
        obtained += tot.weightedGrandTotal;
        max += tot.weightedGrandMax;
      }

      const releasedSheetsCount = params.sheets.filter(
        (sh) => sh.subject_id === subj.subjectId && sh.semester === subj.semester && sh.is_released,
      ).length;

      return {
        subjectId: subj.subjectId,
        subjectCode: subj.subjectCode,
        subjectName: subj.subjectName,
        technologyCode: subj.technologyCode,
        semester: subj.semester,
        allocationsCount: subj.allocationsCount,
        attendanceSessionsHeld: sessions.size,
        attendanceRatePct: attMetrics.effectiveTotal > 0 ? attMetrics.percentage : null,
        assignmentsPublished: subAsg.length,
        assignmentCompletionPct,
        assessmentRecordsCount: subMarks.length,
        releasedSheetsCount,
        assessmentAvgPct: max > 0 ? round1((obtained / max) * 100) : null,
      };
    })
    .sort((a, b) => a.semester - b.semester || a.subjectCode.localeCompare(b.subjectCode));
}

export interface TeacherWorkloadReportRow {
  teacherId: string;
  employeeId: string | null;
  teacherName: string;
  department: string | null;
  activeAllocationsCount: number;
  weeklyPublishedSlots: number;
  weeklyScheduledHours: number;
  cancelledSlots: number;
  scheduledClassesInRange: number;
  checkedOutCompletions: number;
  checkedInOnlyCount: number;
  attendanceLoggedSessions: number;
  completedClassesInRange: number;
  completionRatePct: number | null;
  avgPunctualityMinutes: number | null;
}

export function buildTeachingWorkloadAndCompletionReport(params: {
  allocations: ReportAllocationInput[];
  routines: ReportRoutineInput[];
  teacherAttendanceRecords: ReportTeacherAttendanceInput[];
  studentAttendanceRecords: AttendanceReportInputRecord[];
  workingDays: WorkingDayRule[];
  holidays: HolidayRule[];
  dateFrom: string;
  dateTo: string;
}): TeacherWorkloadReportRow[] {
  const teachersMap = new Map<
    string,
    {
      teacherId: string;
      employeeId: string | null;
      teacherName: string;
      department: string | null;
      allocations: Set<string>;
      routines: ReportRoutineInput[];
    }
  >();

  const ensureTeacher = (
    teacherId: string,
    info?: {
      employee_id?: string | null;
      department?: string | null;
      department_code?: string | null;
      profile?: { full_name: string } | null;
    } | null,
  ) => {
    let entry = teachersMap.get(teacherId);
    if (!entry) {
      entry = {
        teacherId,
        employeeId: info?.employee_id ?? null,
        teacherName: info?.profile?.full_name || 'Instructor',
        department: info?.department_code || info?.department || null,
        allocations: new Set(),
        routines: [],
      };
      teachersMap.set(teacherId, entry);
    }
    return entry;
  };

  for (const a of params.allocations) {
    if (!a.is_active) continue;
    const t = ensureTeacher(a.teacher_id, a.teacher);
    t.allocations.add(a.id);
  }

  for (const r of params.routines) {
    if (!r.teacher_id || r.is_active === false) continue;
    const t = ensureTeacher(r.teacher_id, r.teacher);
    t.routines.push(r);
  }

  // Group routineIds to teachers so attendance sessions with routine_id can also verify session completion
  const routineTeacherMap = new Map<string, string>();
  for (const r of params.routines) {
    if (r.teacher_id) routineTeacherMap.set(r.id, r.teacher_id);
  }

  return Array.from(teachersMap.values())
    .map((entry) => {
      const publishedRoutines = entry.routines.filter((r) => r.status === 'published');
      const cancelledRoutines = entry.routines.filter((r) => r.status === 'cancelled');

      const weeklyPublishedSlots = publishedRoutines.length;
      const weeklyScheduledHours =
        Math.round(
          publishedRoutines.reduce(
            (sum, r) => sum + computeRoutineDurationHours(r.start_time, r.end_time),
            0,
          ) * 100,
        ) / 100;

      const scheduledClassesInRange = publishedRoutines.reduce(
        (sum, r) =>
          sum +
          countScheduledClassOccurrences(
            r,
            params.dateFrom,
            params.dateTo,
            params.workingDays,
            params.holidays,
          ),
        0,
      );

      const taInRange = params.teacherAttendanceRecords.filter(
        (ta) =>
          ta.teacher_id === entry.teacherId &&
          ta.date >= params.dateFrom &&
          ta.date <= params.dateTo,
      );

      const checkedOutRecords = taInRange.filter((ta) => ta.status === 'checked_out');
      const checkedInOnlyCount = taInRange.filter((ta) => ta.status === 'checked_in').length;
      const punctualitySamples = taInRange.filter(
        (ta) =>
          (ta.status === 'checked_in' || ta.status === 'checked_out') &&
          ta.punctuality_score !== null &&
          ta.punctuality_score !== undefined,
      );
      const avgPunctualityMinutes =
        punctualitySamples.length > 0
          ? round1(
              punctualitySamples.reduce((s, r) => s + Number(r.punctuality_score || 0), 0) /
                punctualitySamples.length,
            )
          : null;

      // Also count actual attendance-register sessions for this teacher's routines within range
      const teacherRoutineIds = new Set(publishedRoutines.map((r) => r.id));
      const attendanceSessionKeys = new Set<string>();
      for (const att of params.studentAttendanceRecords) {
        if (att.date < params.dateFrom || att.date > params.dateTo) continue;
        if (att.routine_id && teacherRoutineIds.has(att.routine_id)) {
          attendanceSessionKeys.add(`${att.date}|${att.routine_id}`);
        } else if (
          !att.routine_id &&
          routineTeacherMap.size === 0 &&
          publishedRoutines.some((r) => r.subject_id === att.subject_id)
        ) {
          attendanceSessionKeys.add(`${att.date}|subj:${att.subject_id}`);
        }
      }

      const completedKeys = new Set<string>(attendanceSessionKeys);
      for (const co of checkedOutRecords) {
        completedKeys.add(`${co.date}|${co.routine_id || co.id}`);
      }

      const completedClassesInRange = completedKeys.size;
      const completionRatePct =
        scheduledClassesInRange > 0
          ? round1(Math.min(100, (completedClassesInRange / scheduledClassesInRange) * 100))
          : null;

      return {
        teacherId: entry.teacherId,
        employeeId: entry.employeeId,
        teacherName: entry.teacherName,
        department: entry.department,
        activeAllocationsCount: entry.allocations.size,
        weeklyPublishedSlots,
        weeklyScheduledHours,
        cancelledSlots: cancelledRoutines.length,
        scheduledClassesInRange,
        checkedOutCompletions: checkedOutRecords.length,
        checkedInOnlyCount,
        attendanceLoggedSessions: attendanceSessionKeys.size,
        completedClassesInRange,
        completionRatePct,
        avgPunctualityMinutes,
      };
    })
    .sort((a, b) => a.teacherName.localeCompare(b.teacherName));
}
