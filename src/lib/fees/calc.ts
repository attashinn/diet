// Money + Localization helpers for the Accounting Module.

export const FEE_CATEGORIES = [
  'admission',
  'lab_dev',
  'board_registration',
  'semester',
  'monthly',
  'midterm',
  'board_final',
  'special_course',
  'custom',
] as const;
export type FeeCategory = (typeof FEE_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<string, string> = {
  admission: 'Admission Fee',
  lab_dev: 'Lab / Library / Development',
  board_registration: 'Board Registration',
  semester: 'Semester Fee',
  monthly: 'Monthly Tuition',
  midterm: 'Midterm Exam Fee',
  board_final: 'Board Final Exam Fee',
  special_course: 'Special Course',
  custom: 'Custom Invoice / Fee',
  tuition: 'Tuition',
  unknown: 'Other Fees',
};

export const CATEGORY_LABEL_BN = CATEGORY_LABEL; // Alias for backward compatibility

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'bkash', label: 'bKash' },
  { value: 'nagad', label: 'Nagad' },
  { value: 'rocket', label: 'Rocket' },
  { value: 'other', label: 'Other' },
] as const;

export function formatBDT(n: number | string | null | undefined): string {
  const v = typeof n === 'string' ? Number(n) : n ?? 0;
  if (!isFinite(v)) return '৳0.00';
  return '৳' + new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

export function toBengaliNumber(n: number | string): string {
  return String(n);
}

export function takaInWords(amount: number): string {
  const n = Math.floor(Math.abs(amount));
  if (n === 0) return 'Zero Taka Only';
  
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  
  function inWords(num: number): string {
    if (num === 0) return '';
    if (num < 20) return a[num];
    if (num < 100) return b[Math.floor(num / 10)] + (num % 10 !== 0 ? ' ' + a[num % 10] : ' ');
    if (num < 1000) return inWords(Math.floor(num / 100)) + 'Hundred ' + inWords(num % 100);
    if (num < 100000) return inWords(Math.floor(num / 1000)) + 'Thousand ' + inWords(num % 1000);
    if (num < 10000000) return inWords(Math.floor(num / 100000)) + 'Lakh ' + inWords(num % 100000);
    return inWords(Math.floor(num / 10000000)) + 'Crore ' + inWords(num % 10000000);
  }
  
  return inWords(n).trim() + ' Taka Only';
}

export interface StudentFeeRow {
  id: string;
  student_id: string;
  fee_id: string;
  amount_due: number;
  original_amount?: number | null;
  waiver_percentage?: number | null;
  amount_paid: number;
  late_fine_amount: number;
  due_date: string | null;
  paid_date: string | null;
  status: string;
  is_restricted?: boolean | null;
  fee_category: string | null;
  semester_number: number | null;
  month_number: number | null;
  fee?: { fee_type: string; description: string | null; technology_code: string };
}

export function outstandingFor(f: StudentFeeRow): number {
  return Math.max(0, Number(f.amount_due) + Number(f.late_fine_amount || 0) - Number(f.amount_paid));
}

export function isOverdue(f: StudentFeeRow): boolean {
  if (!f.due_date) return false;
  if (f.status === 'paid') return false;
  return new Date(f.due_date) < new Date();
}

export function genReceiptNumber(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const r = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `RCPT-${y}${m}${day}-${r}`;
}
