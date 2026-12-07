import { describe, expect, it } from 'vitest';
import {
  computeOverallStudentAttendance,
  filterEnrolledSubjects,
  normalizeStudentTab,
  summarizeStudentMarksOverview,
  summarizeStudentRoutinesToday,
} from './student-portal-utils';
import { DEFAULT_ATTENDANCE_POLICY } from './attendance-utils';

describe('student-portal-utils', () => {
  it('normalizes valid student tabs and falls back to overview', () => {
    expect(normalizeStudentTab('marks')).toBe('marks');
    expect(normalizeStudentTab('ATTENDANCE')).toBe('attendance');
    expect(normalizeStudentTab('notices')).toBe('notices');
    expect(normalizeStudentTab('unknown')).toBe('overview');
    expect(normalizeStudentTab(null)).toBe('overview');
  });

  it('computes class-weighted overall attendance and returns null when empty', () => {
    expect(computeOverallStudentAttendance([], DEFAULT_ATTENDANCE_POLICY)).toMatchObject({
      percentage: null,
      status: 'pending',
      totalClasses: 0,
    });

    // Subject A: 9/10 present (90%), Subject B: 1/2 present (50%).
    // Class-weighted overall = (9 + 1) / (10 + 2) = 10/12 = 83% (not unweighted avg 70%)
    const summary = computeOverallStudentAttendance(
      [
        { present: 9, absent: 1, late: 0, excused: 0, effectiveTotal: 10, totalClasses: 10 },
        { present: 1, absent: 1, late: 0, excused: 0, effectiveTotal: 2, totalClasses: 2 },
      ],
      DEFAULT_ATTENDANCE_POLICY,
    );
    expect(summary.percentage).toBe(83);
    expect(summary.status).toBe('eligible');
    expect(summary.effectiveTotal).toBe(12);
  });

  it('filters subjects against active and dropped student_subject_enrollments', () => {
    const subjects = [{ id: 'sub-1' }, { id: 'sub-2' }, { id: 'sub-3' }];

    expect(
      filterEnrolledSubjects(subjects, {
        enrolledSubjectIds: ['sub-1', 'sub-2'],
        excludedSubjectIds: ['sub-3'],
      }),
    ).toEqual([{ id: 'sub-1' }, { id: 'sub-2' }]);

    expect(
      filterEnrolledSubjects(subjects, {
        enrolledSubjectIds: [],
        excludedSubjectIds: ['sub-2'],
      }),
    ).toEqual([{ id: 'sub-1' }, { id: 'sub-3' }]);
  });

  it('separates active and cancelled routines for today sorted by start_time', () => {
    const { activeToday, cancelledToday } = summarizeStudentRoutinesToday(
      [
        { id: 'r2', day_of_week: 0, start_time: '10:30:00', end_time: '11:15:00', status: 'published' },
        { id: 'r1', day_of_week: 0, start_time: '09:00:00', end_time: '09:45:00', status: 'published' },
        { id: 'r3', day_of_week: 0, start_time: '09:45:00', end_time: '10:30:00', status: 'cancelled' },
        { id: 'r4', day_of_week: 1, start_time: '09:00:00', end_time: '09:45:00', status: 'published' },
      ],
      0,
    );

    expect(activeToday.map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(cancelledToday.map((r) => r.id)).toEqual(['r3']);
  });

  it('hides marks summary when restricted and excludes unreleased sheets', () => {
    const marks = [
      { subjectId: 's1', weightedTotal: 40, weightedMax: 50, isReleased: true },
      { subjectId: 's2', weightedTotal: 30, weightedMax: 50, isReleased: false },
    ];

    expect(summarizeStudentMarksOverview(marks, true)).toEqual({
      releasedCount: 0,
      percentage: null,
      totalObtained: 0,
      totalMax: 0,
    });

    expect(summarizeStudentMarksOverview(marks, false)).toEqual({
      releasedCount: 1,
      percentage: 80,
      totalObtained: 40,
      totalMax: 50,
    });
  });
});
