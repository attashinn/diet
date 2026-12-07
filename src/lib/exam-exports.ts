import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { downloadBlob } from './assessment-exports';
import {
  getResultOriginDisclaimer,
  getResultOriginLabel,
  type ResultOrigin,
} from './examination-utils';

export interface AdmitCardPdfInput {
  admitCardNumber: string;
  eligibilityStatus: string;
  studentName: string;
  rollNumber: string;
  registrationNumber: string;
  technologyName: string;
  semester: number;
  batchCode?: string | null;
  sessionName: string;
  examSessionName: string;
  resultOrigin: ResultOrigin;
  attendancePercentage?: number | null;
  feeCleared: boolean;
  routines: Array<{
    exam_date: string;
    start_time: string;
    end_time: string;
    subject_code: string;
    subject_name: string;
    exam_type: string;
    room_number?: string | null;
  }>;
}

export interface RawSubjectResultRow {
  subject_code: string;
  subject_name: string;
  credits: number;
  tc_obtained: number;
  pc_obtained: number;
  theory_exam_obtained: number;
  practical_exam_obtained: number;
  total_obtained: number;
  total_max: number;
  percentage: number;
  grade_letter: string;
  grade_point: number;
  is_passed: boolean;
}

export function mapSubjectResultsForPdf(rows: RawSubjectResultRow[]): MarksheetPdfInput['subjects'] {
  return rows.map((s) => ({
    subjectCode: s.subject_code,
    subjectName: s.subject_name,
    credits: s.credits,
    tcObtained: s.tc_obtained,
    pcObtained: s.pc_obtained,
    theoryExamObtained: s.theory_exam_obtained,
    practicalExamObtained: s.practical_exam_obtained,
    totalObtained: s.total_obtained,
    totalMax: s.total_max,
    percentage: s.percentage,
    gradeLetter: s.grade_letter,
    gradePoint: s.grade_point,
    isPassed: s.is_passed,
  }));
}

export interface MarksheetPdfInput {
  studentName: string;
  rollNumber: string;
  registrationNumber: string;
  technologyName: string;
  semester: number;
  examSessionName: string;
  resultOrigin: ResultOrigin;
  resultStatus: string;
  gpa: number;
  cumulativeCgpa: number;
  totalCredits: number;
  earnedCredits: number;
  regulationName: string;
  boardGazetteRef?: string | null;
  publishedAt?: string | null;
  subjects: Array<{
    subjectCode: string;
    subjectName: string;
    credits: number;
    tcObtained: number;
    pcObtained: number;
    theoryExamObtained: number;
    practicalExamObtained: number;
    totalObtained: number;
    totalMax: number;
    percentage: number;
    gradeLetter: string;
    gradePoint: number;
    isPassed: boolean;
  }>;
}

export interface ResultBatchExcelRow {
  rollNumber: string;
  registrationNumber: string;
  studentName: string;
  gpa: number;
  cumulativeCgpa: number;
  totalCredits: number;
  earnedCredits: number;
  totalObtained: number;
  totalMax: number;
  overallPercentage: number;
  resultStatus: string;
  referredSubjectsText: string;
}

export function exportAdmitCardPdf(data: AdmitCardPdfInput, filename: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('Daffodil Institute of Engineering & Technology (DIET)', 105, 16, { align: 'center' });

  doc.setFontSize(12);
  doc.text(`EXAMINATION ADMIT CARD (${getResultOriginLabel(data.resultOrigin).toUpperCase()})`, 105, 24, {
    align: 'center',
  });

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(data.examSessionName, 105, 30, { align: 'center' });

  autoTable(doc, {
    startY: 36,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.5 },
    body: [
      ['Admit Card No.', data.admitCardNumber, 'Eligibility Status', data.eligibilityStatus.toUpperCase()],
      ['Student Name', data.studentName, 'Roll Number', data.rollNumber],
      ['Registration No.', data.registrationNumber || 'N/A', 'Department', data.technologyName],
      ['Semester', `Semester ${data.semester}`, 'Batch / Session', `${data.batchCode || '—'} / ${data.sessionName || '—'}`],
      [
        'Attendance Clearance',
        data.attendancePercentage !== null && data.attendancePercentage !== undefined
          ? `${data.attendancePercentage}%`
          : 'Cleared',
        'Fee Clearance',
        data.feeCleared ? 'Cleared' : 'Provisional Override',
      ],
    ],
  });

  const startTableY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 82) + 8;

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Authorized Examination Schedule', 14, startTableY);

  autoTable(doc, {
    startY: startTableY + 3,
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255 },
    head: [['Date', 'Time Window', 'Subject Code', 'Subject Name', 'Type', 'Room']],
    body:
      data.routines.length > 0
        ? data.routines.map((r) => [
            r.exam_date,
            `${r.start_time.slice(0, 5)} - ${r.end_time.slice(0, 5)}`,
            r.subject_code,
            r.subject_name,
            r.exam_type.toUpperCase(),
            r.room_number || 'TBA',
          ])
        : [['—', '—', '—', 'Examination schedule will be announced by Exam Cell', '—', '—']],
  });

  const footY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140) + 18;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('1. Student must carry this Admit Card and valid Institute ID into the examination hall.', 14, footY);
  doc.text('2. Electronic devices, smartwatches, and unauthorized papers are strictly prohibited.', 14, footY + 5);

  doc.line(14, footY + 24, 65, footY + 24);
  doc.text('Head of Department', 14, footY + 29);

  doc.line(140, footY + 24, 195, footY + 24);
  doc.text('Controller of Examinations', 140, footY + 29);

  doc.save(filename);
}

export function exportSemesterMarksheetPdf(data: MarksheetPdfInput, filename: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('Daffodil Institute of Engineering & Technology (DIET)', 105, 15, { align: 'center' });

  doc.setFontSize(11);
  doc.text(
    `ACADEMIC MARKSHEET — ${getResultOriginLabel(data.resultOrigin).toUpperCase()}`,
    105,
    22,
    { align: 'center' },
  );

  doc.setFontSize(8);
  doc.setFont('helvetica', 'italic');
  doc.text(getResultOriginDisclaimer(data.resultOrigin), 105, 28, {
    align: 'center',
    maxWidth: 180,
  });

  autoTable(doc, {
    startY: 36,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    body: [
      ['Student Name', data.studentName, 'Roll Number', data.rollNumber],
      ['Registration No.', data.registrationNumber || 'N/A', 'Department', data.technologyName],
      ['Semester', `Semester ${data.semester}`, 'Exam Session', data.examSessionName],
      ['Grading Regulation', data.regulationName, 'Result Origin', getResultOriginLabel(data.resultOrigin)],
      [
        'Semester GPA / CGPA',
        `${data.gpa.toFixed(2)} / ${data.cumulativeCgpa.toFixed(2)}`,
        'Result Status',
        data.resultStatus.toUpperCase(),
      ],
      [
        'Credits (Earned/Total)',
        `${data.earnedCredits} / ${data.totalCredits}`,
        'Board Ref / Date',
        data.boardGazetteRef
          ? `${data.boardGazetteRef}${data.publishedAt ? ` (${data.publishedAt.slice(0, 10)})` : ''}`
          : data.publishedAt
            ? data.publishedAt.slice(0, 10)
            : 'Internal Record',
      ],
    ],
  });

  const y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 82) + 6;

  autoTable(doc, {
    startY: y,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
    head: [
      ['Code', 'Subject Name', 'Cr', 'TC', 'PC', 'Th Exam', 'Pr Exam', 'Total', '%', 'Grade', 'GP', 'Status'],
    ],
    body: data.subjects.map((s) => [
      s.subjectCode,
      s.subjectName,
      s.credits.toFixed(1),
      s.tcObtained.toFixed(1),
      s.pcObtained.toFixed(1),
      s.theoryExamObtained.toFixed(1),
      s.practicalExamObtained.toFixed(1),
      `${s.totalObtained.toFixed(1)}/${s.totalMax.toFixed(0)}`,
      `${s.percentage.toFixed(1)}%`,
      s.gradeLetter,
      s.gradePoint.toFixed(2),
      s.isPassed ? 'PASS' : 'REFERRED',
    ]),
  });

  const sigY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 170) + 22;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.line(14, sigY, 62, sigY);
  doc.text('Prepared / Verified By (HOD)', 14, sigY + 5);

  doc.line(82, sigY, 128, sigY);
  doc.text('Exam Controller', 88, sigY + 5);

  doc.line(148, sigY, 195, sigY);
  doc.text('Principal / Authorized', 152, sigY + 5);

  doc.save(filename);
}

export async function exportResultBatchExcel(
  meta: {
    examSessionName: string;
    technologyName: string;
    semester: number;
    resultOrigin: ResultOrigin;
    regulationName: string;
    workflowStatus: string;
    boardGazetteRef?: string | null;
  },
  rows: ResultBatchExcelRow[],
  filename: string,
) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Semester Results');

  ws.addRow([
    `${meta.examSessionName} — ${getResultOriginLabel(meta.resultOrigin)}`,
  ]);
  ws.addRow([
    `Department: ${meta.technologyName}`,
    `Semester: ${meta.semester}`,
    `Regulation: ${meta.regulationName}`,
    `Workflow: ${meta.workflowStatus}`,
    meta.boardGazetteRef ? `Ref: ${meta.boardGazetteRef}` : '',
  ]);
  ws.addRow([getResultOriginDisclaimer(meta.resultOrigin)]);
  ws.addRow([]);

  const header = ws.addRow([
    '#',
    'Roll Number',
    'Registration No',
    'Student Name',
    'Obtained Marks',
    'Max Marks',
    'Overall %',
    'Credits (Earned/Total)',
    'Semester GPA',
    'Cumulative CGPA',
    'Result Status',
    'Referred Subjects',
  ]);
  header.font = { bold: true };

  rows.forEach((r, i) => {
    ws.addRow([
      i + 1,
      r.rollNumber,
      r.registrationNumber,
      r.studentName,
      r.totalObtained,
      r.totalMax,
      `${r.overallPercentage.toFixed(2)}%`,
      `${r.earnedCredits}/${r.totalCredits}`,
      r.gpa.toFixed(2),
      r.cumulativeCgpa.toFixed(2),
      r.resultStatus.toUpperCase(),
      r.referredSubjectsText || 'None',
    ]);
  });

  ws.columns.forEach((col, i) => {
    col.width = i === 3 ? 26 : i === 11 ? 34 : i === 0 ? 6 : 16;
  });

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename,
  );
}
