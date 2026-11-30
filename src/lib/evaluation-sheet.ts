export type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

export interface EvaluationAttendanceRecord {
  student_id: string;
  status: string;
}

export interface AttendanceSummary {
  classesHeld: number;
  present: number;
  absent: number;
  late: number;
  leave: number;
  attendancePercentage: number;
}

export interface SectionStudent {
  batch: string | null;
}

export function summarizeEvaluationAttendance(
  studentIds: string[],
  records: EvaluationAttendanceRecord[],
): Map<string, AttendanceSummary> {
  const summaries = new Map<string, AttendanceSummary>(
    studentIds.map((studentId) => [studentId, {
      classesHeld: 0,
      present: 0,
      absent: 0,
      late: 0,
      leave: 0,
      attendancePercentage: 0,
    }]),
  );

  for (const record of records) {
    const summary = summaries.get(record.student_id);
    if (!summary) continue;

    summary.classesHeld += 1;
    if (record.status === 'present' || record.status === 'absent' || record.status === 'late' || record.status === 'leave') {
      summary[record.status] += 1;
    }
  }

  for (const summary of summaries.values()) {
    summary.attendancePercentage = summary.classesHeld > 0
      ? Math.round((summary.present / summary.classesHeld) * 1000) / 10
      : 0;
  }

  return summaries;
}

export function filterStudentsBySection<T extends SectionStudent>(students: T[], section: string): T[] {
  if (section === 'all') return students;
  if (section === 'unassigned') return students.filter((student) => !student.batch?.trim());
  if (!section.startsWith('batch:')) return students;

  const selectedBatch = section.slice('batch:'.length).trim();
  return students.filter((student) => student.batch?.trim() === selectedBatch);
}