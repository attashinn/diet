import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { downloadBlob } from './assessment-exports';
import { formatBDT } from './fees/calc';

export interface FinancialReportExportInput {
  technologyLabel: string;
  periodLabel: string;
  collectedRevenue: number;
  reversedPaymentsTotal: number;
  otherManualRevenue: number;
  totalExpenses: number;
  netBalance: number;
  totalReceivableOutstanding: number;
  defaulters: Array<{
    rollNumber: string;
    studentName: string;
    totalDue: number;
    overdueAmount: number;
  }>;
  payments: Array<{
    receiptNumber: string;
    paymentDate: string;
    rollNumber: string;
    studentName: string;
    paymentMethod: string;
    amount: number;
    status: string;
  }>;
  expenses: Array<{
    entryDate: string;
    voucherNumber: string;
    category: string;
    vendorOrPayee: string;
    amount: number;
    status: string;
  }>;
}

export function exportFinancialReportPdf(data: FinancialReportExportInput, filename: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('Daffodil Institute of Engineering & Technology (DIET)', 105, 15, { align: 'center' });

  doc.setFontSize(11);
  doc.text('INSTITUTIONAL FINANCIAL & FEE COLLECTION REPORT', 105, 22, { align: 'center' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Scope: ${data.technologyLabel}  |  Period: ${data.periodLabel}  |  Generated: ${new Date().toISOString().slice(0, 10)}`,
    105,
    28,
    { align: 'center' },
  );

  autoTable(doc, {
    startY: 34,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.3 },
    body: [
      ['Posted Fee Collections', formatBDT(data.collectedRevenue), 'Reversed Payments', formatBDT(data.reversedPaymentsTotal)],
      ['Other Posted Revenue', formatBDT(data.otherManualRevenue), 'Operating Expenses', formatBDT(data.totalExpenses)],
      ['Net Cash Balance', formatBDT(data.netBalance), 'Outstanding Student Dues', formatBDT(data.totalReceivableOutstanding)],
    ],
  });

  const defY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 68) + 8;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Student Outstanding & Defaulters (${data.defaulters.length})`, 14, defY);

  autoTable(doc, {
    startY: defY + 3,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
    head: [['Roll No.', 'Student Name', 'Total Outstanding', 'Overdue Amount']],
    body:
      data.defaulters.length > 0
        ? data.defaulters.map((d) => [
            d.rollNumber,
            d.studentName,
            formatBDT(d.totalDue),
            formatBDT(d.overdueAmount),
          ])
        : [['—', 'No unpaid student balances for selected filter', '—', '—']],
  });

  const expY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 8;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Operating Expenses (${data.expenses.length})`, 14, expY);

  autoTable(doc, {
    startY: expY + 3,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [180, 83, 9], textColor: 255 },
    head: [['Date', 'Voucher', 'Category', 'Payee / Vendor', 'Amount', 'Status']],
    body:
      data.expenses.length > 0
        ? data.expenses.map((e) => [
            e.entryDate,
            e.voucherNumber || '—',
            e.category,
            e.vendorOrPayee || '—',
            formatBDT(e.amount),
            e.status.toUpperCase(),
          ])
        : [['—', '—', 'No expenses recorded in period', '—', '—', '—']],
  });

  doc.save(filename);
}

export async function exportFinancialReportExcel(data: FinancialReportExportInput, filename: string) {
  const wb = new ExcelJS.Workbook();

  const summarySheet = wb.addWorksheet('Financial Summary');
  summarySheet.addRow(['DIET Accounts & Finance Summary', data.technologyLabel, data.periodLabel]);
  summarySheet.addRow([]);
  summarySheet.addRow(['Metric', 'Amount (BDT)']);
  summarySheet.addRow(['Posted Student Fee Revenue', data.collectedRevenue]);
  summarySheet.addRow(['Reversed Payments Total', data.reversedPaymentsTotal]);
  summarySheet.addRow(['Other Posted Revenue', data.otherManualRevenue]);
  summarySheet.addRow(['Posted Operating Expenses', data.totalExpenses]);
  summarySheet.addRow(['Net Balance', data.netBalance]);
  summarySheet.addRow(['Outstanding Student Receivables', data.totalReceivableOutstanding]);
  summarySheet.getColumn(1).width = 34;
  summarySheet.getColumn(2).width = 20;

  const paySheet = wb.addWorksheet('Fee Receipts');
  paySheet.addRow(['Receipt #', 'Date', 'Roll No.', 'Student Name', 'Method', 'Amount (BDT)', 'Status']).font = {
    bold: true,
  };
  data.payments.forEach((p) => {
    paySheet.addRow([
      p.receiptNumber,
      p.paymentDate,
      p.rollNumber,
      p.studentName,
      p.paymentMethod,
      p.amount,
      p.status.toUpperCase(),
    ]);
  });

  const expSheet = wb.addWorksheet('Expenses');
  expSheet.addRow(['Date', 'Voucher #', 'Category', 'Payee / Vendor', 'Amount (BDT)', 'Status']).font = {
    bold: true,
  };
  data.expenses.forEach((e) => {
    expSheet.addRow([
      e.entryDate,
      e.voucherNumber,
      e.category,
      e.vendorOrPayee,
      e.amount,
      e.status.toUpperCase(),
    ]);
  });

  const defSheet = wb.addWorksheet('Defaulters');
  defSheet.addRow(['Roll No.', 'Student Name', 'Total Outstanding (BDT)', 'Overdue (BDT)']).font = {
    bold: true,
  };
  data.defaulters.forEach((d) => {
    defSheet.addRow([d.rollNumber, d.studentName, d.totalDue, d.overdueAmount]);
  });

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename,
  );
}
