import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AssignmentCompletionReportRow,
  MonthlyAttendanceSummaryRow,
  StudentAcademicReportRow,
  SubjectPerformanceReportRow,
  TeacherWorkloadReportRow,
} from './reports-analytics-utils';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportGenericReportPdf(params: {
  title: string;
  subtitle: string;
  head: string[];
  body: Array<Array<string | number>>;
  filename: string;
  landscape?: boolean;
}) {
  const doc = new jsPDF({ orientation: params.landscape ? 'landscape' : 'portrait' });
  doc.setFontSize(14);
  doc.text(params.title, 14, 16);
  doc.setFontSize(9.5);
  doc.text(params.subtitle, 14, 23);

  autoTable(doc, {
    head: [params.head],
    body: params.body,
    startY: 30,
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255 },
  });

  doc.save(params.filename);
}

export async function exportGenericReportExcel(params: {
  sheetName: string;
  title: string;
  subtitle: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(params.sheetName.slice(0, 31));
  ws.addRow([params.title]);
  ws.addRow([params.subtitle]);
  ws.addRow([]);
  const hdr = ws.addRow(params.columns);
  hdr.font = { bold: true };
  params.rows.forEach((r) => ws.addRow(r));
  ws.columns.forEach((col, i) => {
    col.width = i === 1 || i === 2 ? 24 : 15;
  });
  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    params.filename,
  );
}

export function exportStudentAcademicReportPdf(params: {
  title: string;
  subtitle: string;
  rows: StudentAcademicReportRow[];
  filename: string;
}) {
  exportGenericReportPdf({
    title: params.title,
    subtitle: params.subtitle,
    landscape: true,
    head: [
      'Roll',
      'Student Name',
      'Dept / Sem',
      'Attendance',
      'Assignments (Sub/Exp)',
      'Asg Avg %',
      'Assessment %',
      'Risk Status',
      'Flags',
    ],
    body: params.rows.map((r) => [
      r.rollNumber,
      r.studentName,
      `${r.technologyCode} S${r.semester}`,
      r.attendancePercentage !== null ? `${r.attendancePercentage}%` : '—',
      `${r.assignmentsSubmitted}/${r.assignmentsExpected} (Miss ${r.assignmentsMissing})`,
      r.assignmentAvgPct !== null ? `${r.assignmentAvgPct}%` : '—',
      r.assessmentPct !== null ? `${r.assessmentPct}%` : '—',
      r.riskLevel.replace('_', ' ').toUpperCase(),
      r.strugglingReasons.join('; ') || '—',
    ]),
    filename: params.filename,
  });
}

export async function exportStudentAcademicReportExcel(params: {
  title: string;
  subtitle: string;
  rows: StudentAcademicReportRow[];
  filename: string;
}) {
  await exportGenericReportExcel({
    sheetName: 'Student Performance',
    title: params.title,
    subtitle: params.subtitle,
    columns: [
      'Roll Number',
      'Student Name',
      'Technology',
      'Semester',
      'Batch',
      'Classes Held',
      'Attendance %',
      'Assignments Submitted',
      'Assignments Expected',
      'Missing Past Due',
      'Assignment Avg %',
      'Assessment Weighted',
      'Assessment Max',
      'Assessment %',
      'Risk Level',
      'Risk Reasons',
    ],
    rows: params.rows.map((r) => [
      r.rollNumber,
      r.studentName,
      r.technologyCode,
      r.semester,
      r.batch || '—',
      r.attendanceClassesHeld,
      r.attendancePercentage ?? '',
      r.assignmentsSubmitted,
      r.assignmentsExpected,
      r.assignmentsMissing,
      r.assignmentAvgPct ?? '',
      r.assessmentWeightedTotal,
      r.assessmentWeightedMax,
      r.assessmentPct ?? '',
      r.riskLevel.toUpperCase(),
      r.strugglingReasons.join('; '),
    ]),
    filename: params.filename,
  });
}

export function exportSubjectPerformancePdf(params: {
  title: string;
  subtitle: string;
  rows: SubjectPerformanceReportRow[];
  filename: string;
}) {
  exportGenericReportPdf({
    title: params.title,
    subtitle: params.subtitle,
    head: ['Code', 'Subject', 'Dept/Sem', 'Sessions', 'Attendance %', 'Assignments', 'Completion %', 'Assessment Avg %'],
    body: params.rows.map((r) => [
      r.subjectCode,
      r.subjectName,
      `${r.technologyCode} S${r.semester}`,
      r.attendanceSessionsHeld,
      r.attendanceRatePct !== null ? `${r.attendanceRatePct}%` : '—',
      r.assignmentsPublished,
      r.assignmentCompletionPct !== null ? `${r.assignmentCompletionPct}%` : '—',
      r.assessmentAvgPct !== null ? `${r.assessmentAvgPct}%` : '—',
    ]),
    filename: params.filename,
  });
}

export async function exportSubjectPerformanceExcel(params: {
  title: string;
  subtitle: string;
  rows: SubjectPerformanceReportRow[];
  filename: string;
}) {
  await exportGenericReportExcel({
    sheetName: 'Subject Performance',
    title: params.title,
    subtitle: params.subtitle,
    columns: [
      'Subject Code',
      'Subject Name',
      'Technology',
      'Semester',
      'Active Allocations',
      'Sessions Held',
      'Attendance Rate %',
      'Published Assignments',
      'Assignment Completion %',
      'Assessment Records',
      'Released Sheets',
      'Assessment Avg %',
    ],
    rows: params.rows.map((r) => [
      r.subjectCode,
      r.subjectName,
      r.technologyCode,
      r.semester,
      r.allocationsCount,
      r.attendanceSessionsHeld,
      r.attendanceRatePct ?? '',
      r.assignmentsPublished,
      r.assignmentCompletionPct ?? '',
      r.assessmentRecordsCount,
      r.releasedSheetsCount,
      r.assessmentAvgPct ?? '',
    ]),
    filename: params.filename,
  });
}

export function exportMonthlyAttendancePdf(params: {
  title: string;
  subtitle: string;
  rows: MonthlyAttendanceSummaryRow[];
  filename: string;
}) {
  exportGenericReportPdf({
    title: params.title,
    subtitle: params.subtitle,
    head: ['Month', 'Active Days', 'Sessions', 'Students', 'Present', 'Absent', 'Late', 'Excused', 'Rate %'],
    body: params.rows.map((r) => [
      r.month,
      r.distinctDays,
      r.distinctSessions,
      r.distinctStudents,
      r.metrics.present,
      r.metrics.absent,
      r.metrics.late,
      r.metrics.excused,
      `${r.metrics.percentage.toFixed(1)}%`,
    ]),
    filename: params.filename,
  });
}

export async function exportMonthlyAttendanceExcel(params: {
  title: string;
  subtitle: string;
  rows: MonthlyAttendanceSummaryRow[];
  filename: string;
}) {
  await exportGenericReportExcel({
    sheetName: 'Monthly Attendance',
    title: params.title,
    subtitle: params.subtitle,
    columns: ['Month', 'Active Days', 'Sessions', 'Students', 'Present', 'Absent', 'Late', 'Excused', 'Effective Total', 'Rate %'],
    rows: params.rows.map((r) => [
      r.month,
      r.distinctDays,
      r.distinctSessions,
      r.distinctStudents,
      r.metrics.present,
      r.metrics.absent,
      r.metrics.late,
      r.metrics.excused,
      r.metrics.effectiveTotal,
      Number(r.metrics.percentage.toFixed(1)),
    ]),
    filename: params.filename,
  });
}

export function exportAssignmentCompletionPdf(params: {
  title: string;
  subtitle: string;
  rows: AssignmentCompletionReportRow[];
  filename: string;
}) {
  exportGenericReportPdf({
    title: params.title,
    subtitle: params.subtitle,
    landscape: true,
    head: ['Subject', 'Title', 'Dept/Sem', 'Expected', 'Submitted', 'Late', 'Missing', 'Graded', 'Completion %', 'Avg Score %'],
    body: params.rows.map((r) => [
      r.subjectCode,
      r.title,
      `${r.technologyCode} S${r.semester}`,
      r.expectedStudents,
      r.submittedCount,
      r.lateCount,
      r.missingCount,
      r.gradedCount,
      r.completionRatePct !== null ? `${r.completionRatePct}%` : '—',
      r.averageScorePct !== null ? `${r.averageScorePct}%` : '—',
    ]),
    filename: params.filename,
  });
}

export async function exportAssignmentCompletionExcel(params: {
  title: string;
  subtitle: string;
  rows: AssignmentCompletionReportRow[];
  filename: string;
}) {
  await exportGenericReportExcel({
    sheetName: 'Assignment Report',
    title: params.title,
    subtitle: params.subtitle,
    columns: [
      'Subject Code',
      'Title',
      'Technology',
      'Semester',
      'Batch',
      'Max Marks',
      'Expected',
      'Submitted',
      'On Time',
      'Late',
      'Missing',
      'Graded',
      'Pending Review',
      'Completion %',
      'Average Score %',
    ],
    rows: params.rows.map((r) => [
      r.subjectCode,
      r.title,
      r.technologyCode,
      r.semester,
      r.batchCode || 'All',
      r.maxMarks,
      r.expectedStudents,
      r.submittedCount,
      r.onTimeCount,
      r.lateCount,
      r.missingCount,
      r.gradedCount,
      r.pendingReviewCount,
      r.completionRatePct ?? '',
      r.averageScorePct ?? '',
    ]),
    filename: params.filename,
  });
}

export function exportWorkloadReportPdf(params: {
  title: string;
  subtitle: string;
  rows: TeacherWorkloadReportRow[];
  filename: string;
}) {
  exportGenericReportPdf({
    title: params.title,
    subtitle: params.subtitle,
    landscape: true,
    head: [
      'Teacher',
      'Dept',
      'Allocations',
      'Weekly Slots',
      'Weekly Hrs',
      'Scheduled',
      'Completed',
      'Check-Outs',
      'Att Sessions',
      'Completion %',
      'Punctuality (min)',
    ],
    body: params.rows.map((r) => [
      r.teacherName,
      r.department || '—',
      r.activeAllocationsCount,
      r.weeklyPublishedSlots,
      r.weeklyScheduledHours,
      r.scheduledClassesInRange,
      r.completedClassesInRange,
      r.checkedOutCompletions,
      r.attendanceLoggedSessions,
      r.completionRatePct !== null ? `${r.completionRatePct}%` : '—',
      r.avgPunctualityMinutes !== null ? r.avgPunctualityMinutes : '—',
    ]),
    filename: params.filename,
  });
}

export async function exportWorkloadReportExcel(params: {
  title: string;
  subtitle: string;
  rows: TeacherWorkloadReportRow[];
  filename: string;
}) {
  await exportGenericReportExcel({
    sheetName: 'Teaching Workload',
    title: params.title,
    subtitle: params.subtitle,
    columns: [
      'Employee ID',
      'Teacher Name',
      'Department',
      'Active Allocations',
      'Weekly Slots',
      'Weekly Hours',
      'Cancelled Slots',
      'Scheduled In Range',
      'Completed In Range',
      'Check-Outs Recorded',
      'Attendance Sessions',
      'Completion Rate %',
      'Avg Punctuality (min)',
    ],
    rows: params.rows.map((r) => [
      r.employeeId || '—',
      r.teacherName,
      r.department || '—',
      r.activeAllocationsCount,
      r.weeklyPublishedSlots,
      r.weeklyScheduledHours,
      r.cancelledSlots,
      r.scheduledClassesInRange,
      r.completedClassesInRange,
      r.checkedOutCompletions,
      r.attendanceLoggedSessions,
      r.completionRatePct ?? '',
      r.avgPunctualityMinutes ?? '',
    ]),
    filename: params.filename,
  });
}
