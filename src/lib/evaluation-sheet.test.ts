import { describe, expect, it } from 'vitest';
import { filterStudentsBySection, summarizeEvaluationAttendance } from './evaluation-sheet';

describe('evaluation sheet attendance summaries', () => {
  it('counts each attendance status and calculates present divided by classes held', () => {
    const summaries = summarizeEvaluationAttendance(
      ['student-1'],
      [
        { student_id: 'student-1', status: 'present' },
        { student_id: 'student-1', status: 'absent' },
        { student_id: 'student-1', status: 'late' },
        { student_id: 'student-1', status: 'leave' },
        { student_id: 'student-1', status: 'present' },
      ],
    );

    expect(summaries.get('student-1')).toEqual({
      classesHeld: 5,
      present: 2,
      absent: 1,
      late: 1,
      leave: 1,
      attendancePercentage: 40,
    });
  });

  it('returns zero attendance when no class has been recorded', () => {
    const summaries = summarizeEvaluationAttendance(['student-1'], []);

    expect(summaries.get('student-1')).toEqual({
      classesHeld: 0,
      present: 0,
      absent: 0,
      late: 0,
      leave: 0,
      attendancePercentage: 0,
    });
  });
});

describe('evaluation sheet section filtering', () => {
  const students = [
    { id: 'student-1', batch: '2024-A' },
    { id: 'student-2', batch: '2024-B' },
    { id: 'student-3', batch: null },
  ];

  it('keeps only the selected section', () => {
    expect(filterStudentsBySection(students, 'batch:2024-A').map((student) => student.id))
      .toEqual(['student-1']);
  });

  it('supports all sections and students without a section', () => {
    expect(filterStudentsBySection(students, 'all')).toHaveLength(3);
    expect(filterStudentsBySection(students, 'unassigned').map((student) => student.id))
      .toEqual(['student-3']);
  });
});