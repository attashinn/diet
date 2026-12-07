import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  computeAssessmentTotals,
  formatWorkflowStatusLabel,
  getMarkComponentValue,
  type AssessmentBlueprintComponent,
  type AssessmentRosterRow,
} from './assessment-utils';

export interface AssessmentExportMetadata {
  institutionName?: string;
  subjectCode: string;
  subjectName: string;
  technologyCode: string;
  semester: number;
  batchLabel?: string | null;
  sectionLabel?: string | null;
  teacherName?: string | null;
  regulationName: string;
  isCurriculumVerified: boolean;
  workflowStatus: string;
  isReleased: boolean;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAssessmentSheetPdf(params: {
  meta: AssessmentExportMetadata;
  components: AssessmentBlueprintComponent[];
  rows: AssessmentRosterRow[];
  filename: string;
}) {
  const { meta, components, rows, filename } = params;
  const activeComps = components.filter((c) => c.is_active);
  const doc = new jsPDF({ orientation: activeComps.length > 6 ? 'landscape' : 'portrait' });

  doc.setFontSize(14);
  doc.text(meta.institutionName || 'Assessment & Marks Register', 14, 16);
  doc.setFontSize(9.5);
  doc.text(
    `${meta.subjectCode} - ${meta.subjectName} | Dept: ${meta.technologyCode} | Sem ${meta.semester}${
      meta.batchLabel ? ` | Batch: ${meta.batchLabel}` : ''
    }${meta.sectionLabel ? ` (${meta.sectionLabel})` : ''}`,
    14,
    23,
  );
  doc.text(
    `Instructor: ${meta.teacherName || 'Assigned Teacher'} | Blueprint: ${meta.regulationName} (${
      meta.isCurriculumVerified ? 'Verified' : 'Unverified Template'
    }) | State: ${formatWorkflowStatusLabel(meta.workflowStatus, meta.isReleased)}`,
    14,
    29,
  );

  const head = [
    '#',
    'Roll',
    'Student Name',
    ...activeComps.map((c) => `${c.label}\n(${c.max_marks})`),
    'Total',
    'Weighted %',
    'State',
  ];

  const body = rows.map((row, idx) => {
    const totals = computeAssessmentTotals(row, activeComps);
    return [
      idx + 1,
      row.roll_number,
      row.student_name,
      ...activeComps.map((c) => getMarkComponentValue(row, c.component_key)),
      `${totals.weightedGrandTotal} / ${totals.weightedGrandMax}`,
      totals.percentage !== null ? `${totals.percentage}%` : '—',
      formatWorkflowStatusLabel(row.workflow_status, row.is_released),
    ];
  });

  autoTable(doc, {
    head: [head],
    body,
    startY: 35,
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [30, 64, 175], textColor: 255 },
  });

  doc.save(filename);
}

export async function exportAssessmentSheetExcel(params: {
  meta: AssessmentExportMetadata;
  components: AssessmentBlueprintComponent[];
  rows: AssessmentRosterRow[];
  filename: string;
}) {
  const { meta, components, rows, filename } = params;
  const activeComps = components.filter((c) => c.is_active);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Assessment Sheet');

  ws.addRow([meta.institutionName || 'Assessment & Marks Register']);
  ws.addRow([
    `${meta.subjectCode} - ${meta.subjectName} | Dept: ${meta.technologyCode} | Sem ${meta.semester}${
      meta.batchLabel ? ` | Batch ${meta.batchLabel}` : ''
    }${meta.sectionLabel ? ` (${meta.sectionLabel})` : ''}`,
  ]);
  ws.addRow([
    `Instructor: ${meta.teacherName || 'Assigned Teacher'} | Blueprint: ${meta.regulationName} (${
      meta.isCurriculumVerified ? 'Verified' : 'Unverified Template'
    }) | Status: ${formatWorkflowStatusLabel(meta.workflowStatus, meta.isReleased)}`,
  ]);
  ws.addRow([]);

  const headerRow = ws.addRow([
    '#',
    'Roll Number',
    'Registration No',
    'Student Name',
    'Batch',
    'Attendance %',
    ...activeComps.map((c) => `${c.label} (/${c.max_marks} @${c.weight_percentage}%)`),
    'Theory Continuous',
    'Practical Continuous',
    'Theory Exam',
    'Practical Exam',
    'Weighted Total',
    'Weighted Max',
    'Percentage %',
    'Workflow Status',
    'Remarks',
  ]);
  headerRow.font = { bold: true };

  rows.forEach((row, index) => {
    const totals = computeAssessmentTotals(row, activeComps);
    ws.addRow([
      index + 1,
      row.roll_number,
      row.registration_number,
      row.student_name,
      row.batch_code || '—',
      `${row.attendance_percentage ?? 0}%`,
      ...activeComps.map((c) => getMarkComponentValue(row, c.component_key)),
      totals.byCategory.theory_continuous.weightedObtained,
      totals.byCategory.practical_continuous.weightedObtained,
      totals.byCategory.theory_exam.weightedObtained,
      totals.byCategory.practical_exam.weightedObtained,
      totals.weightedGrandTotal,
      totals.weightedGrandMax,
      totals.percentage ?? '',
      formatWorkflowStatusLabel(row.workflow_status, row.is_released),
      row.remarks || '',
    ]);
  });

  ws.columns.forEach((col, i) => {
    col.width = i === 3 ? 26 : i === 0 ? 6 : 16;
  });

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename,
  );
}
