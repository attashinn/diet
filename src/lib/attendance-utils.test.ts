import { describe, expect, it } from 'vitest';
import {
  buildStudentAttendanceReport,
  buildSubjectAttendanceReport,
  computeAttendanceMetrics,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
} from './attendance-utils';

const samplePolicies: AttendancePolicyConfig[] = [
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
  {
    technology_code: '85',
    semester: null,
    min_attendance_percentage: 75,
    warning_threshold_percentage: 65,
    count_late_as_present: true,
    late_weight: 0.5,
    count_excused_as_present: false,
    exclude_excused_from_total: true,
    is_active: true,
  },
];

describe('attendance-utils', () => {
  it('resolves most specific policy and computes configurable thresholds & excused/late weighting', () => {
    const cstPolicy = resolveAttendancePolicy(samplePolicies, '85', 1);
    expect(cstPolicy.min_attendance_percentage).toBe(75);
    expect(cstPolicy.late_weight).toBe(0.5);

    // 7 present, 2 late (0.5 each = 1), 1 absent, 2 excused (excluded from total) -> 8 / 10 = 80% >= 75%
    const metrics = computeAttendanceMetrics(
      { present: 7, absent: 1, late: 2, excused: 2 },
      cstPolicy,
    );
    expect(metrics.effectiveTotal).toBe(10);
    expect(metrics.attendedEquivalent).toBe(8);
    expect(metrics.percentage).toBe(80);
    expect(metrics.status).toBe('eligible');

    const globalMetrics = computeAttendanceMetrics(
      { present: 5, absent: 3, late: 0, excused: 0 },
      resolveAttendancePolicy(samplePolicies, '62', 1),
    );
    expect(globalMetrics.percentage).toBe(62.5);
    expect(globalMetrics.status).toBe('below_minimum');
  });

  it('counts multiple class routines on the same day distinctly in student & subject reports', () => {
    const records = [
      {
        id: 'a1',
        student_id: 's1',
        subject_id: 'sub1',
        routine_id: 'r1',
        technology_code: '85',
        semester: 1,
        date: '2026-12-06',
        status: 'present',
        student: { id: 's1', roll_number: '1001', semester: 1, technology: '85', profile: { full_name: 'Student A' } },
        subject: { id: 'sub1', code: '28511', name: 'Office App' },
      },
      {
        id: 'a2',
        student_id: 's1',
        subject_id: 'sub1',
        routine_id: 'r2',
        technology_code: '85',
        semester: 1,
        date: '2026-12-06',
        status: 'absent',
        student: { id: 's1', roll_number: '1001', semester: 1, technology: '85', profile: { full_name: 'Student A' } },
        subject: { id: 'sub1', code: '28511', name: 'Office App' },
      },
    ];

    const stuReport = buildStudentAttendanceReport(records, samplePolicies);
    expect(stuReport).toHaveLength(1);
    expect(stuReport[0].metrics.effectiveTotal).toBe(2);
    expect(stuReport[0].metrics.percentage).toBe(50);
    expect(stuReport[0].metrics.status).toBe('below_minimum');

    const subReport = buildSubjectAttendanceReport(records, samplePolicies);
    expect(subReport).toHaveLength(1);
    expect(subReport[0].distinctSessions).toBe(2);
    expect(subReport[0].metrics.present).toBe(1);
    expect(subReport[0].metrics.absent).toBe(1);
  });
});
