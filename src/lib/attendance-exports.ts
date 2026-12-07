import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  StudentAttendanceReportRow,
  SubjectAttendanceReportRow,
} from './attendance-utils';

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

export interface DailyReportExportRow {
  rollNumber: string;
  studentName: string;
  subjectCode: string;
  subjectName: string;
  slotTime?: string;
  status: string;
  remarks?: string;
}

export function exportDailyAttendancePdf(params: {
  title: string;
  subtitle: string;
  rows: DailyReportExportRow[];
  filename: string;
}) {
  const doc = new jsPDF();
  doc.setFontSize(15);
  doc.text(params.title, 14, 18);
  doc.setFontSize(9.5);
  doc.text(params.subtitle, 14, 25);

  const summary = {
    total: params.rows.length,
    present: params.rows.filter((r) => r.status === 'present').length,
    absent: params.rows.filter((r) => r.status === 'absent').length,
    late: params.rows.filter((r) => r.status === 'late').length,
    excused: params.rows.filter((r) => r.status === 'excused' || r.status === 'leave').length,
  };
  doc.text(
    `Total: ${summary.total} | Present: ${summary.present} | Absent: ${summary.absent} | Late: ${summary.late} | Excused: ${summary.excused}`,
    14,
    32,
  );

  autoTable(doc, {
    head: [['#', 'Roll', 'Student Name', 'Subject', 'Slot', 'Status', 'Remarks']],
    body: params.rows.map((r, i) => [
      i + 1,
      r.rollNumber,
      r.studentName,
      r.subjectCode ? `${r.subjectCode} - ${r.subjectName}` : r.subjectName,
      r.slotTime || '—',
      r.status.toUpperCase(),
      r.remarks || '',
    ]),
    startY: 38,
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  doc.save(params.filename);
}

export async function exportDailyAttendanceExcel(params: {
  title: string;
  subtitle: string;
  rows: DailyReportExportRow[];
  filename: string;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Daily Attendance');
  ws.addRow([params.title]);
  ws.addRow([params.subtitle]);
  ws.addRow([]);
  ws.columns = [
    { key: 'idx', width: 6 },
    { key: 'roll', width: 14 },
    { key: 'name', width: 26 },
    { key: 'subject', width: 28 },
    { key: 'slot', width: 16 },
    { key: 'status', width: 12 },
    { key: 'remarks', width: 24 },
  ];
  const headerRow = ws.addRow(['#', 'Roll', 'Student Name', 'Subject', 'Class Slot', 'Status', 'Remarks']);
  headerRow.font = { bold: true };

  params.rows.forEach((r, idx) => {
    ws.addRow([
      idx + 1,
      r.rollNumber,
      r.studentName,
      r.subjectCode ? `${r.subjectCode} - ${r.subjectName}` : r.subjectName,
      r.slotTime || '—',
      r.status.toUpperCase(),
      r.remarks || '',
    ]);
  });

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    params.filename,
  );
}

export function exportStudentSummaryReportPdf(params: {
  title: string;
  subtitle: string;
  rows: StudentAttendanceReportRow[];
  filename: string;
}) {
  const doc = new jsPDF();
  doc.setFontSize(15);
  doc.text(params.title, 14, 18);
  doc.setFontSize(9.5);
  doc.text(params.subtitle, 14, 25);

  autoTable(doc, {
    head: [['Roll', 'Student Name', 'Tech', 'Sem', 'Present', 'Absent', 'Late', 'Excused', 'Total', 'Rate %', 'Status']],
    body: params.rows.map((r) => [
      r.rollNumber,
      r.studentName,
      r.technologyCode,
      r.semester,
      r.metrics.present,
      r.metrics.absent,
      r.metrics.late,
      r.metrics.excused,
      r.metrics.effectiveTotal,
      `${r.metrics.percentage.toFixed(1)}%`,
      r.metrics.status === 'eligible'
        ? 'Eligible'
        : r.metrics.status === 'warning'
          ? 'Warning'
          : `Below ${r.metrics.minRequiredPercentage}%`,
    ]),
    startY: 32,
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  doc.save(params.filename);
}

export async function exportStudentSummaryReportExcel(params: {
  title: string;
  subtitle: string;
  rows: StudentAttendanceReportRow[];
  filename: string;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Student Summary');
  ws.addRow([params.title]);
  ws.addRow([params.subtitle]);
  ws.addRow([]);
  const header = ws.addRow([
    'Roll Number',
    'Student Name',
    'Technology',
    'Semester',
    'Present',
    'Absent',
    'Late',
    'Excused',
    'Effective Total',
    'Attendance %',
    'Min Required %',
    'Compliance Status',
  ]);
  header.font = { bold: true };
  ws.columns = [
    { width: 14 },
    { width: 26 },
    { width: 12 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
  ];

  params.rows.forEach((r) => {
    ws.addRow([
      r.rollNumber,
      r.studentName,
      r.technologyCode,
      r.semester,
      r.metrics.present,
      r.metrics.absent,
      r.metrics.late,
      r.metrics.excused,
      r.metrics.effectiveTotal,
      Number(r.metrics.percentage.toFixed(1)),
      r.metrics.minRequiredPercentage,
      r.metrics.status.toUpperCase(),
    ]);
  });

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    params.filename,
  );
}

export function exportSubjectWiseReportPdf(params: {
  title: string;
  subtitle: string;
  rows: SubjectAttendanceReportRow[];
  filename: string;
}) {
  const doc = new jsPDF();
  doc.setFontSize(15);
  doc.text(params.title, 14, 18);
  doc.setFontSize(9.5);
  doc.text(params.subtitle, 14, 25);

  autoTable(doc, {
    head: [['Code', 'Subject Name', 'Classes Held', 'Present', 'Absent', 'Late', 'Excused', 'Rate %']],
    body: params.rows.map((r) => [
      r.subjectCode,
      r.subjectName,
      r.distinctSessions,
      r.metrics.present,
      r.metrics.absent,
      r.metrics.late,
      r.metrics.excused,
      `${r.metrics.percentage.toFixed(1)}%`,
    ]),
    startY: 32,
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  doc.save(params.filename);
}

export async function exportSubjectWiseReportExcel(params: {
  title: string;
  subtitle: string;
  rows: SubjectAttendanceReportRow[];
  filename: string;
}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Subject Report');
  ws.addRow([params.title]);
  ws.addRow([params.subtitle]);
  ws.addRow([]);
  const header = ws.addRow([
    'Subject Code',
    'Subject Name',
    'Sessions Held',
    'Present',
    'Absent',
    'Late',
    'Excused',
    'Attendance %',
  ]);
  header.font = { bold: true };
  ws.columns = [
    { width: 14 },
    { width: 32 },
    { width: 14 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 14 },
  ];

  params.rows.forEach((r) => {
    ws.addRow([
      r.subjectCode,
      r.subjectName,
      r.distinctSessions,
      r.metrics.present,
      r.metrics.absent,
      r.metrics.late,
      r.metrics.excused,
      Number(r.metrics.percentage.toFixed(1)),
    ]);
  });

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    params.filename,
  );
}
