import { describe, expect, it } from 'vitest';
import {
  buildAssignmentCompletionReport,
  buildDailyAttendanceSummary,
  buildMonthlyAttendanceReport,
  buildStudentPerformanceAndRiskReport,
  buildSubjectPerformanceReport,
  buildTeachingWorkloadAndCompletionReport,
  computeRoutineDurationHours,
  countScheduledClassOccurrences,
  type HolidayRule,
  type WorkingDayRule,
} from './reports-analytics-utils';
import type { AssessmentBlueprint } from './assessment-utils';
import type { AttendancePolicyConfig, AttendanceReportInputRecord } from './attendance-utils';

const defaultPolicies: AttendancePolicyConfig[] = [
  {
    technology_code: null,
    semester: null,
    min_attendance_percentage: 80,
    warning_threshold_percentage: 70,
    count_late_as_present: true,
    late_weight: 1,
    count_excused_as_present: false,
    exclude_excused_from_total: true,
    is_active: true,
  },
];

const workingDays: WorkingDayRule[] = [
  { day_of_week: 0, is_working_day: true },
  { day_of_week: 1, is_working_day: true },
  { day_of_week: 2, is_working_day: true },
  { day_of_week: 3, is_working_day: true },
  { day_of_week: 4, is_working_day: true },
  { day_of_week: 5, is_working_day: false }, // Friday off
  { day_of_week: 6, is_working_day: false }, // Saturday off
];

const sampleBlueprints: AssessmentBlueprint[] = [
  {
    id: 'bp-default',
    subject_id: null,
    technology_code: null,
    semester: null,
    regulation_name: 'Sample Test Blueprint',
    is_curriculum_verified: false,
    notes: null,
    is_active: true,
    components: [
      {
        id: 'c1',
        blueprint_id: 'bp-default',
        component_key: 'tc_midterm',
        label: 'Midterm',
        category: 'theory_continuous',
        max_marks: 30,
        weight_percentage: 100,
        source_type: 'manual',
        sort_order: 10,
        is_active: true,
      },
      {
        id: 'c2',
        blueprint_id: 'bp-default',
        component_key: 'tc_class_test',
        label: 'Class Test',
        category: 'theory_continuous',
        max_marks: 20,
        weight_percentage: 100,
        source_type: 'manual',
        sort_order: 20,
        is_active: true,
      },
    ],
  },
];

describe('reports-analytics-utils', () => {
  it('counts scheduled occurrences excluding cancelled routines, non-working days, and active holidays', () => {
    const holidays: HolidayRule[] = [
      { holiday_date: '2026-12-16', title: 'Victory Day', technology_code: null, is_active: true }, // Wednesday
      { holiday_date: '2026-12-09', title: 'Civil Only', technology_code: '64', is_active: true },
    ];

    // Dec 1, 2026 (Tue) to Dec 22, 2026 (Tue): Wednesdays are Dec 2, Dec 9, Dec 16 (holiday), Dec 23 (out of range) -> 2
    const wedCount = countScheduledClassOccurrences(
      { day_of_week: 3, technology_code: '85', status: 'published', is_active: true },
      '2026-12-01',
      '2026-12-22',
      workingDays,
      holidays,
    );
    expect(wedCount).toBe(2);

    // Friday is non-working
    const friCount = countScheduledClassOccurrences(
      { day_of_week: 5, technology_code: '85', status: 'published', is_active: true },
      '2026-12-01',
      '2026-12-22',
      workingDays,
      holidays,
    );
    expect(friCount).toBe(0);

    // Cancelled routine yields 0
    const cancelledCount = countScheduledClassOccurrences(
      { day_of_week: 3, technology_code: '85', status: 'cancelled', is_active: true },
      '2026-12-01',
      '2026-12-22',
      workingDays,
      holidays,
    );
    expect(cancelledCount).toBe(0);

    expect(computeRoutineDurationHours('09:00:00', '10:30:00')).toBe(1.5);
  });

  it('aggregates daily and monthly attendance reports using policy weighting', () => {
    const att: AttendanceReportInputRecord[] = [
      { id: '1', student_id: 's1', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-11-10', status: 'present' },
      { id: '2', student_id: 's2', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-11-10', status: 'absent' },
      { id: '3', student_id: 's1', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-01', status: 'late' },
      { id: '4', student_id: 's2', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-01', status: 'excused' },
    ];

    const daily = buildDailyAttendanceSummary(att, defaultPolicies);
    expect(daily.map((d) => d.date)).toEqual(['2026-12-01', '2026-11-10']);
    // On Dec 1: 1 late + 1 excused (excluded from effectiveTotal) => 100%
    expect(daily[0].metrics.percentage).toBe(100);
    // On Nov 10: 1 present + 1 absent => 50%
    expect(daily[1].metrics.percentage).toBe(50);

    const monthly = buildMonthlyAttendanceReport(att, defaultPolicies);
    expect(monthly.map((m) => m.month)).toEqual(['2026-12', '2026-11']);
    expect(monthly[0].distinctDays).toBe(1);
    expect(monthly[1].metrics.percentage).toBe(50);
  });

  it('computes assignment completion, subject performance, and identifies struggling students accurately', () => {
    const termEnrollments = [
      { student_id: 's1', technology_code: '85', semester: 1, status: 'active' },
      { student_id: 's2', technology_code: '85', semester: 1, status: 'active' },
    ];
    const assignments = [
      {
        id: 'a1',
        teacher_assignment_id: 'tsa1',
        teacher_id: 't1',
        subject_id: 'sub1',
        technology_code: '85',
        semester: 1,
        title: 'Lab 1',
        max_marks: 20,
        due_at: '2026-12-01T12:00:00Z',
        status: 'published',
        subject: { id: 'sub1', code: '66611', name: 'Programming' },
      },
    ];
    const submissions = [
      {
        id: 'subm1',
        assignment_id: 'a1',
        student_id: 's1',
        status: 'graded',
        is_late: false,
        marks_obtained: 18,
        submitted_at: '2026-11-30T10:00:00Z',
      },
    ];

    const asgRows = buildAssignmentCompletionReport(assignments, submissions, termEnrollments, []);
    expect(asgRows).toHaveLength(1);
    expect(asgRows[0].expectedStudents).toBe(2);
    expect(asgRows[0].submittedCount).toBe(1);
    expect(asgRows[0].missingCount).toBe(1);
    expect(asgRows[0].completionRatePct).toBe(50);
    expect(asgRows[0].averageScorePct).toBe(90);

    const studentRows = buildStudentPerformanceAndRiskReport({
      students: [
        { id: 's1', roll_number: '1001', semester: 1, technology: '85', batch: '2025-26', profile: { full_name: 'Alice' } },
        { id: 's2', roll_number: '1002', semester: 1, technology: '85', batch: '2025-26', profile: { full_name: 'Bob' } },
      ],
      attendanceRecords: [
        { id: '1', student_id: 's1', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-01', status: 'present' },
        { id: '2', student_id: 's2', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-01', status: 'absent' },
      ],
      policies: defaultPolicies,
      assignments,
      submissions,
      termEnrollments,
      subjectEnrollments: [],
      assessmentMarks: [
        {
          id: 'm1', student_id: 's1', subject_id: 'sub1', semester: 1, teacher_id: 't1',
          tc_attendance: 0, tc_class_test: 18, tc_quiz: 0, tc_midterm: 27, tc_assignment: 0,
          pc_attendance: 0, pc_oral: 0, pc_homework: 0, pc_behavior: 0, pc_job: 0, pc_report: 0,
        },
        {
          id: 'm2', student_id: 's2', subject_id: 'sub1', semester: 1, teacher_id: 't1',
          tc_attendance: 0, tc_class_test: 5, tc_quiz: 0, tc_midterm: 10, tc_assignment: 0,
          pc_attendance: 0, pc_oral: 0, pc_homework: 0, pc_behavior: 0, pc_job: 0, pc_report: 0,
        },
      ],
      sheets: [],
      blueprints: sampleBlueprints,
      marksRiskThresholdPct: 40,
      nowIso: '2026-12-06T00:00:00Z',
    });

    const bob = studentRows.find((r) => r.studentId === 's2')!;
    const alice = studentRows.find((r) => r.studentId === 's1')!;
    expect(alice.isStruggling).toBe(false);
    expect(alice.assessmentPct).toBe(90);
    expect(bob.isStruggling).toBe(true);
    expect(bob.riskLevel).toBe('critical');
    expect(bob.assignmentsMissing).toBe(1);
    expect(bob.assessmentPct).toBe(30);

    const subjRows = buildSubjectPerformanceReport({
      allocations: [
        {
          id: 'tsa1', teacher_id: 't1', subject_id: 'sub1', technology_code: '85', semester: 1,
          is_active: true, subject: { id: 'sub1', code: '66611', name: 'Programming' },
        },
      ],
      attendanceRecords: [
        { id: '1', student_id: 's1', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-01', status: 'present' },
        { id: '2', student_id: 's2', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-01', status: 'absent' },
      ],
      policies: defaultPolicies,
      assignmentRows: asgRows,
      assessmentMarks: [
        {
          id: 'm1', student_id: 's1', subject_id: 'sub1', semester: 1, teacher_id: 't1',
          tc_attendance: 0, tc_class_test: 18, tc_quiz: 0, tc_midterm: 27, tc_assignment: 0,
          pc_attendance: 0, pc_oral: 0, pc_homework: 0, pc_behavior: 0, pc_job: 0, pc_report: 0,
        },
      ],
      sheets: [],
      blueprints: sampleBlueprints,
    });
    expect(subjRows[0].attendanceRatePct).toBe(50);
    expect(subjRows[0].assessmentAvgPct).toBe(90);
  });

  it('builds teaching workload and scheduled vs actual completion metrics cleanly', () => {
    const rows = buildTeachingWorkloadAndCompletionReport({
      allocations: [
        {
          id: 'tsa1',
          teacher_id: 't1',
          subject_id: 'sub1',
          technology_code: '85',
          semester: 1,
          is_active: true,
          teacher: { id: 't1', employee_id: 'T-101', department_code: '85', profile: { full_name: 'Teacher One' } },
        },
      ],
      routines: [
        {
          id: 'r1',
          teacher_id: 't1',
          subject_id: 'sub1',
          technology_code: '85',
          semester: 1,
          day_of_week: 2, // Tuesdays: Dec 1, Dec 8 => 2 in Dec 1..Dec 14
          start_time: '09:00:00',
          end_time: '10:30:00',
          status: 'published',
          is_active: true,
        },
        {
          id: 'r2',
          teacher_id: 't1',
          subject_id: 'sub1',
          technology_code: '85',
          semester: 1,
          day_of_week: 3,
          start_time: '11:00:00',
          end_time: '12:00:00',
          status: 'cancelled',
          is_active: true,
        },
      ],
      teacherAttendanceRecords: [
        { id: 'ta1', teacher_id: 't1', routine_id: 'r1', date: '2026-12-01', punctuality_score: 5, status: 'checked_out' },
      ],
      studentAttendanceRecords: [
        // Dec 1 also logged attendance on r1 (same session should deduplicate cleanly), Dec 8 logged via attendance
        { id: 'att1', student_id: 's1', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-01', status: 'present' },
        { id: 'att2', student_id: 's1', subject_id: 'sub1', routine_id: 'r1', technology_code: '85', semester: 1, date: '2026-12-08', status: 'present' },
      ],
      workingDays,
      holidays: [],
      dateFrom: '2026-12-01',
      dateTo: '2026-12-14',
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].weeklyPublishedSlots).toBe(1);
    expect(rows[0].weeklyScheduledHours).toBe(1.5);
    expect(rows[0].cancelledSlots).toBe(1);
    expect(rows[0].scheduledClassesInRange).toBe(2);
    expect(rows[0].checkedOutCompletions).toBe(1);
    expect(rows[0].attendanceLoggedSessions).toBe(2);
    expect(rows[0].completedClassesInRange).toBe(2);
    expect(rows[0].completionRatePct).toBe(100);
    expect(rows[0].avgPunctualityMinutes).toBe(5);
  });
});
