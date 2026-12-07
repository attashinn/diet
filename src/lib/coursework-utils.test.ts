import { describe, it, expect } from 'vitest';
import { computeAssignmentRosterStats, deriveStudentEffectiveStatus, formatFileSize } from './coursework-utils';

describe('coursework-utils', () => {
  it('derives pending before deadline and missing after deadline when unsubmitted', () => {
    const due = '2026-12-10T12:00:00Z';
    expect(deriveStudentEffectiveStatus({ dueAt: due, now: new Date('2026-12-09T12:00:00Z') })).toBe('pending');
    expect(deriveStudentEffectiveStatus({ dueAt: due, now: new Date('2026-12-11T12:00:00Z') })).toBe('missing');
    expect(deriveStudentEffectiveStatus({ submissionStatus: 'graded', dueAt: due })).toBe('graded');
    expect(deriveStudentEffectiveStatus({ submissionStatus: 'resubmission_requested', dueAt: due })).toBe(
      'resubmission_requested',
    );
  });

  it('computes accurate roster breakdown across pending, submitted, late, missing, resubmission & graded', () => {
    const stats = computeAssignmentRosterStats([
      { effective_status: 'pending', marks_obtained: null },
      { effective_status: 'missing', marks_obtained: null },
      { effective_status: 'submitted', marks_obtained: null },
      { effective_status: 'late', marks_obtained: null },
      { effective_status: 'resubmission_requested', marks_obtained: null },
      { effective_status: 'graded', marks_obtained: 4.5 },
      { effective_status: 'graded', marks_obtained: 3.5 },
    ]);

    expect(stats.totalEnrolled).toBe(7);
    expect(stats.pendingCount).toBe(1);
    expect(stats.missingCount).toBe(1);
    expect(stats.submittedCount).toBe(1);
    expect(stats.lateCount).toBe(1);
    expect(stats.resubmissionCount).toBe(1);
    expect(stats.gradedCount).toBe(2);
    expect(stats.totalSubmittedOrGraded).toBe(4);
    expect(stats.completionRate).toBe(57.1);
    expect(stats.averageMarks).toBe(4);
    expect(formatFileSize(2048)).toBe('2.0 KB');
  });
});
