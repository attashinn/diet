export interface FeePolicyConfig {
  id?: string;
  semester_fee_due_day: number;
  monthly_fee_due_day: number;
  special_course_semesters: number[];
  default_board_final_fee: number;
  restrict_marks_on_overdue: boolean;
  require_fee_clearance_for_exams: boolean;
  exam_clearance_max_allowed_due: number;
  auto_apply_scholarship_on_billing: boolean;
  allow_accountant_apply_waiver: boolean;
  allow_accountant_reverse_payment: boolean;
  allow_accountant_edit_fee_catalog: boolean;
  policy_notes?: string | null;
}

export const DEFAULT_FEE_POLICY: FeePolicyConfig = {
  semester_fee_due_day: 7,
  monthly_fee_due_day: 5,
  special_course_semesters: [1, 2, 3, 4],
  default_board_final_fee: 1500,
  restrict_marks_on_overdue: true,
  require_fee_clearance_for_exams: true,
  exam_clearance_max_allowed_due: 0,
  auto_apply_scholarship_on_billing: true,
  allow_accountant_apply_waiver: false,
  allow_accountant_reverse_payment: false,
  allow_accountant_edit_fee_catalog: true,
};

export interface FinanceFeeItem {
  id?: string;
  amount_due: number;
  amount_paid: number;
  late_fine_amount?: number | null;
  status: string;
  due_date?: string | null;
  is_restricted?: boolean | null;
  waiver_percentage?: number | null;
  original_amount?: number | null;
}

export interface LateFineRuleInput {
  fine_type: 'flat' | 'per_day';
  amount: number;
  grace_days: number;
  max_fine?: number | null;
  is_active?: boolean;
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function computeWaivedAmount(
  originalAmount: number,
  waiverPercentage: number,
): { waiverAmount: number; netDue: number; clampedPercentage: number } {
  const safeOriginal = Math.max(0, Number(originalAmount) || 0);
  const clampedPercentage = Math.max(0, Math.min(100, Number(waiverPercentage) || 0));
  const waiverAmount = roundCurrency((safeOriginal * clampedPercentage) / 100);
  const netDue = Math.max(0, roundCurrency(safeOriginal - waiverAmount));
  return { waiverAmount, netDue, clampedPercentage };
}

export function computeLateFine(params: {
  dueDate: string | null;
  referenceDate?: string | Date;
  status: string;
  rule: LateFineRuleInput | null;
}): number {
  if (!params.dueDate || params.status === 'paid' || params.status === 'waived') return 0;
  if (!params.rule || params.rule.is_active === false) return 0;

  const due = new Date(`${params.dueDate.slice(0, 10)}T00:00:00Z`);
  const refDateObj =
    params.referenceDate instanceof Date
      ? new Date(`${params.referenceDate.toISOString().slice(0, 10)}T00:00:00Z`)
      : params.referenceDate
        ? new Date(`${params.referenceDate.slice(0, 10)}T00:00:00Z`)
        : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);

  const diffDays = Math.floor((refDateObj.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
  const chargeableDays = Math.max(0, diffDays - (params.rule.grace_days || 0));
  if (chargeableDays <= 0) return 0;

  let fine =
    params.rule.fine_type === 'flat'
      ? Number(params.rule.amount || 0)
      : Number(params.rule.amount || 0) * chargeableDays;

  if (params.rule.max_fine !== null && params.rule.max_fine !== undefined) {
    fine = Math.min(fine, Number(params.rule.max_fine));
  }

  return Math.max(0, roundCurrency(fine));
}

export function computeFeeOutstanding(item: FinanceFeeItem): number {
  if (item.status === 'paid' || item.status === 'waived') return 0;
  const due = Number(item.amount_due || 0);
  const fine = Number(item.late_fine_amount || 0);
  const paid = Number(item.amount_paid || 0);
  return Math.max(0, roundCurrency(due + fine - paid));
}

export function validatePaymentInput(amount: number, outstanding: number): {
  valid: boolean;
  reason?: string;
} {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { valid: false, reason: 'Payment amount must be greater than zero' };
  }
  if (roundCurrency(amount) > roundCurrency(outstanding)) {
    return { valid: false, reason: 'Payment amount cannot exceed outstanding balance' };
  }
  return { valid: true };
}

export function evaluateStudentFinancialStanding(
  fees: FinanceFeeItem[],
  policy: FeePolicyConfig = DEFAULT_FEE_POLICY,
  referenceDate?: string | Date,
): {
  totalBilled: number;
  totalLateFine: number;
  totalPaid: number;
  totalOutstanding: number;
  overdueCount: number;
  hasRestrictedFlag: boolean;
  isMarksRestricted: boolean;
  isExamFeeCleared: boolean;
  examClearanceReasons: string[];
} {
  const refIso =
    referenceDate instanceof Date
      ? referenceDate.toISOString().slice(0, 10)
      : referenceDate
        ? referenceDate.slice(0, 10)
        : new Date().toISOString().slice(0, 10);

  let totalBilled = 0;
  let totalLateFine = 0;
  let totalPaid = 0;
  let totalOutstanding = 0;
  let overdueCount = 0;
  let hasRestrictedFlag = false;

  for (const fee of fees) {
    const due = Number(fee.amount_due || 0);
    const fine = Number(fee.late_fine_amount || 0);
    const paid = Number(fee.amount_paid || 0);
    const outstanding = computeFeeOutstanding(fee);

    totalBilled += due;
    totalLateFine += fine;
    totalPaid += paid;
    totalOutstanding += outstanding;

    const isPastDue = Boolean(fee.due_date && fee.due_date.slice(0, 10) < refIso);
    if (outstanding > 0 && (fee.status === 'overdue' || isPastDue)) {
      overdueCount += 1;
    }
    if (outstanding > 0 && fee.is_restricted) {
      hasRestrictedFlag = true;
    }
  }

  totalBilled = roundCurrency(totalBilled);
  totalLateFine = roundCurrency(totalLateFine);
  totalPaid = roundCurrency(totalPaid);
  totalOutstanding = roundCurrency(totalOutstanding);

  const isMarksRestricted =
    policy.restrict_marks_on_overdue && (overdueCount > 0 || hasRestrictedFlag);

  const examReasons: string[] = [];
  if (policy.require_fee_clearance_for_exams) {
    if (hasRestrictedFlag) {
      examReasons.push('Restricted fee item pending');
    }
    if (totalOutstanding > Number(policy.exam_clearance_max_allowed_due || 0)) {
      examReasons.push(
        `Outstanding balance BDT ${totalOutstanding.toFixed(2)} exceeds allowed threshold BDT ${Number(policy.exam_clearance_max_allowed_due || 0).toFixed(2)}`,
      );
    }
  }

  return {
    totalBilled,
    totalLateFine,
    totalPaid,
    totalOutstanding,
    overdueCount,
    hasRestrictedFlag,
    isMarksRestricted,
    isExamFeeCleared: examReasons.length === 0,
    examClearanceReasons: examReasons,
  };
}

export type FinancePermissionAction =
  | 'edit_policy'
  | 'edit_fee_structure'
  | 'edit_scholarships'
  | 'review_reversal'
  | 'reverse_payment'
  | 'request_reversal'
  | 'apply_waiver'
  | 'collect_payment'
  | 'record_expense'
  | 'void_ledger_entry'
  | 'generate_bulk_billing';

export function canPerformFinanceAction(
  role: string | null | undefined,
  action: FinancePermissionAction,
  policy: FeePolicyConfig = DEFAULT_FEE_POLICY,
): boolean {
  if (role === 'admin') return true;
  if (role !== 'accountant') return false;

  switch (action) {
    case 'edit_policy':
    case 'edit_fee_structure':
    case 'edit_scholarships':
    case 'review_reversal':
    case 'void_ledger_entry':
      return false;
    case 'reverse_payment':
      return Boolean(policy.allow_accountant_reverse_payment);
    case 'apply_waiver':
      return Boolean(policy.allow_accountant_apply_waiver);
    case 'request_reversal':
    case 'collect_payment':
    case 'record_expense':
    case 'generate_bulk_billing':
      return true;
  }
}

export interface LedgerAggregateInput {
  entry_type: 'revenue' | 'expense';
  amount: number;
  status?: string | null;
}

export interface PaymentAggregateInput {
  amount: number;
  status?: string | null;
}

export function summarizeFinancialPosition(params: {
  payments: PaymentAggregateInput[];
  ledgerEntries: LedgerAggregateInput[];
  studentFees: FinanceFeeItem[];
}): {
  collectedRevenue: number;
  reversedPaymentsTotal: number;
  otherManualRevenue: number;
  totalExpenses: number;
  netBalance: number;
  totalReceivableOutstanding: number;
  totalLateFinesOutstanding: number;
} {
  let collectedRevenue = 0;
  let reversedPaymentsTotal = 0;

  for (const p of params.payments) {
    const amt = Number(p.amount || 0);
    if (p.status === 'reversed') {
      reversedPaymentsTotal += amt;
    } else {
      collectedRevenue += amt;
    }
  }

  let postedLedgerRevenue = 0;
  let totalExpenses = 0;
  for (const l of params.ledgerEntries) {
    if (l.status === 'voided') continue;
    const amt = Number(l.amount || 0);
    if (l.entry_type === 'revenue') postedLedgerRevenue += amt;
    else if (l.entry_type === 'expense') totalExpenses += amt;
  }

  let totalReceivableOutstanding = 0;
  let totalLateFinesOutstanding = 0;
  for (const sf of params.studentFees) {
    const out = computeFeeOutstanding(sf);
    totalReceivableOutstanding += out;
    if (out > 0) {
      totalLateFinesOutstanding += Number(sf.late_fine_amount || 0);
    }
  }

  const effectiveRevenue = Math.max(collectedRevenue, postedLedgerRevenue);

  return {
    collectedRevenue: roundCurrency(collectedRevenue),
    reversedPaymentsTotal: roundCurrency(reversedPaymentsTotal),
    otherManualRevenue: roundCurrency(Math.max(0, postedLedgerRevenue - collectedRevenue)),
    totalExpenses: roundCurrency(totalExpenses),
    netBalance: roundCurrency(effectiveRevenue - totalExpenses),
    totalReceivableOutstanding: roundCurrency(totalReceivableOutstanding),
    totalLateFinesOutstanding: roundCurrency(totalLateFinesOutstanding),
  };
}
