import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatBDT, takaInWords, CATEGORY_LABEL_BN, PAYMENT_METHODS } from '@/lib/fees/calc';

export const DIET_BANK_INFO = {
  instituteName: 'Daffodil Institute of Engineering & Technology (DIET)',
  instituteCode: '50243',
  accountName: 'Daffodil Institute of Engineering & Technology',
  accountNumber: '62836000053',
  website: 'www.diet.ac',
};

export interface ReceiptInput {
  receiptNumber: string;
  paymentDate: string; // ISO
  student: {
    full_name: string;
    roll_number: string;
    registration_number?: string | null;
    technology: string;
    semester: number | null;
  };
  items: Array<{
    description: string;
    category?: string | null;
    amount: number;
  }>;
  paymentMethod: string;
  transactionId?: string;
  bankName?: string;
  notes?: string;
  collectedBy?: string;
  instituteName?: string;
  status?: 'posted' | 'reversed';
  reversalReason?: string | null;
}

export function generateReceiptPdf(input: ReceiptInput): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a5' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 28;

  // Header
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(input.instituteName || DIET_BANK_INFO.instituteName, pageWidth / 2, margin + 4, { align: 'center' });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Institute Code: ${DIET_BANK_INFO.instituteCode}  |  Bank A/C: ${DIET_BANK_INFO.accountNumber}  |  ${DIET_BANK_INFO.website}`,
    pageWidth / 2,
    margin + 18,
    { align: 'center' }
  );
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(
    input.status === 'reversed' ? 'REVERSED / VOIDED FEE RECEIPT' : 'Official Fee Collection Receipt',
    pageWidth / 2,
    margin + 32,
    { align: 'center' }
  );

  doc.setLineWidth(0.5);
  doc.line(margin, margin + 39, pageWidth - margin, margin + 39);

  // Meta
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const metaY = margin + 54;
  doc.text(`Receipt #: ${input.receiptNumber}`, margin, metaY);
  doc.text(`Date: ${new Date(input.paymentDate).toLocaleDateString('en-GB')}`, pageWidth - margin, metaY, { align: 'right' });

  // Student
  let y = metaY + 16;
  doc.setFont('helvetica', 'bold');
  doc.text('Student:', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.text(input.student.full_name, margin + 56, y);

  y += 14;
  doc.text(`Roll: ${input.student.roll_number}`, margin, y);
  if (input.student.registration_number) {
    doc.text(`Reg: ${input.student.registration_number}`, margin + 130, y);
  }
  y += 14;
  doc.text(`Technology: ${input.student.technology}`, margin, y);
  doc.text(`Semester: ${input.student.semester ?? '-'}`, pageWidth - margin, y, { align: 'right' });

  // Items table
  const total = input.items.reduce((s, i) => s + Number(i.amount || 0), 0);
  autoTable(doc, {
    startY: y + 10,
    head: [['#', 'Description', 'Category', 'Amount (BDT)']],
    body: input.items.map((it, i) => [
      String(i + 1),
      it.description,
      it.category ? (CATEGORY_LABEL_BN[it.category] || it.category) : '-',
      formatBDT(it.amount),
    ]),
    foot: [['', '', 'Total', formatBDT(total)]],
    styles: { fontSize: 9, cellPadding: 4 },
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
    footStyles: { fillColor: [240, 240, 245], textColor: 0, fontStyle: 'bold' },
    margin: { left: margin, right: margin },
    theme: 'grid',
  });

  let afterY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;

  doc.setFontSize(9);
  doc.text(`In words: ${takaInWords(total)} (BDT ${total.toLocaleString('en-US', { minimumFractionDigits: 2 })})`, margin, afterY);
  afterY += 14;

  const methodLabel = PAYMENT_METHODS.find((m) => m.value === input.paymentMethod)?.label || input.paymentMethod;
  doc.text(`Payment method: ${methodLabel}`, margin, afterY);
  if (input.transactionId) doc.text(`Txn ID: ${input.transactionId}`, pageWidth - margin, afterY, { align: 'right' });
  afterY += 14;
  if (input.bankName) {
    doc.text(`Bank: ${input.bankName}`, margin, afterY);
    afterY += 14;
  } else {
    doc.text(`Deposit A/C: ${DIET_BANK_INFO.accountName} (${DIET_BANK_INFO.accountNumber})`, margin, afterY);
    afterY += 14;
  }
  if (input.notes) { doc.text(`Note: ${input.notes}`, margin, afterY); afterY += 14; }
  if (input.status === 'reversed') {
    doc.setFont('helvetica', 'bold');
    doc.text(`STATUS: REVERSED (${input.reversalReason || 'Administrative reversal'})`, margin, afterY);
    doc.setFont('helvetica', 'normal');
    afterY += 14;
  }

  // Signature
  afterY += 28;
  doc.line(margin, afterY, margin + 120, afterY);
  doc.line(pageWidth - margin - 120, afterY, pageWidth - margin, afterY);
  doc.text(input.collectedBy || 'Accounts Officer', margin, afterY + 12);
  doc.text('Authorized Signature', pageWidth - margin, afterY + 12, { align: 'right' });

  return doc;
}

export function downloadReceipt(input: ReceiptInput) {
  const doc = generateReceiptPdf(input);
  doc.save(`${input.receiptNumber}.pdf`);
}
