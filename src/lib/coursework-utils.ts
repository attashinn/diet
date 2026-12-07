export type EffectiveSubmissionStatus =
  | 'pending'
  | 'missing'
  | 'submitted'
  | 'late'
  | 'resubmission_requested'
  | 'graded';

export interface AssignmentRosterEntry {
  student_id: string;
  roll_number: string;
  registration_number: string;
  student_name: string;
  student_email: string;
  technology_code: string;
  semester: number;
  batch_code: string | null;
  section_id: string | null;
  submission_id: string | null;
  effective_status: EffectiveSubmissionStatus;
  is_late: boolean;
  attempt_number: number;
  submitted_at: string | null;
  submission_text: string | null;
  attachment_key: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  marks_obtained: number | null;
  feedback: string | null;
  resubmission_reason: string | null;
  graded_at: string | null;
}

export interface AssignmentSummaryMetrics {
  totalEnrolled: number;
  pendingCount: number;
  missingCount: number;
  submittedCount: number;
  lateCount: number;
  resubmissionCount: number;
  gradedCount: number;
  totalSubmittedOrGraded: number;
  completionRate: number;
  averageMarks: number | null;
}

export function deriveStudentEffectiveStatus(params: {
  submissionStatus?: string | null;
  dueAt: string;
  now?: Date;
}): EffectiveSubmissionStatus {
  const status = params.submissionStatus?.toLowerCase().trim();
  if (
    status === 'submitted' ||
    status === 'late' ||
    status === 'resubmission_requested' ||
    status === 'graded'
  ) {
    return status;
  }
  const nowMs = (params.now ?? new Date()).getTime();
  const dueMs = new Date(params.dueAt).getTime();
  if (Number.isFinite(dueMs) && nowMs > dueMs) {
    return 'missing';
  }
  return 'pending';
}

export function computeAssignmentRosterStats(
  roster: Array<{ effective_status: string; marks_obtained: number | null }>
): AssignmentSummaryMetrics {
  const counts = {
    pendingCount: 0,
    missingCount: 0,
    submittedCount: 0,
    lateCount: 0,
    resubmissionCount: 0,
    gradedCount: 0,
  };
  let marksSum = 0;

  for (const row of roster) {
    switch (row.effective_status) {
      case 'pending':
        counts.pendingCount += 1;
        break;
      case 'missing':
        counts.missingCount += 1;
        break;
      case 'submitted':
        counts.submittedCount += 1;
        break;
      case 'late':
        counts.lateCount += 1;
        break;
      case 'resubmission_requested':
        counts.resubmissionCount += 1;
        break;
      case 'graded':
        counts.gradedCount += 1;
        if (row.marks_obtained !== null && row.marks_obtained !== undefined) {
          marksSum += Number(row.marks_obtained);
        }
        break;
    }
  }

  const totalEnrolled = roster.length;
  const totalSubmittedOrGraded = counts.submittedCount + counts.lateCount + counts.gradedCount;
  const completionRate =
    totalEnrolled > 0 ? Math.round((totalSubmittedOrGraded / totalEnrolled) * 1000) / 10 : 0;
  const averageMarks =
    counts.gradedCount > 0 ? Math.round((marksSum / counts.gradedCount) * 100) / 100 : null;

  return {
    totalEnrolled,
    ...counts,
    totalSubmittedOrGraded,
    completionRate,
    averageMarks,
  };
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toDatetimeLocalValue(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
