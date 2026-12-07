import { describe, expect, it } from 'vitest';
import {
  canPerformFinanceAction,
  computeFeeOutstanding,
  computeLateFine,
  computeWaivedAmount,
  DEFAULT_FEE_POLICY,
  evaluateStudentFinancialStanding,
  summarizeFinancialPosition,
  validatePaymentInput,
} from './finance-utils';

describe('finance-utils', () => {
  it('computes tuition waivers, late fines with grace period & caps, and partial/outstanding balances', () => {
    expect(computeWaivedAmount(2000, 40)).toEqual({
      waiverAmount: 800,
      netDue: 1200,
      clampedPercentage: 40,
    });

    const perDayFine = computeLateFine({
      dueDate: '2026-03-01',
      referenceDate: '2026-03-15',
      status: 'pending',
      rule: { fine_type: 'per_day', amount: 20, grace_days: 4, max_fine: 150, is_active: true },
    });
    // 14 days overdue - 4 grace = 10 days * 20 = 200 -> capped at 150
    expect(perDayFine).toBe(150);

    const flatFine = computeLateFine({
      dueDate: '2026-03-01',
      referenceDate: '2026-03-04',
      status: 'pending',
      rule: { fine_type: 'flat', amount: 200, grace_days: 5, max_fine: 500, is_active: true },
    });
    // Only 3 days overdue <= 5 grace days -> 0 fine
    expect(flatFine).toBe(0);

    const outstanding = computeFeeOutstanding({
      amount_due: 1200,
      late_fine_amount: 150,
      amount_paid: 500,
      status: 'partial',
    });
    expect(outstanding).toBe(850);

    expect(validatePaymentInput(0, 850).valid).toBe(false);
    expect(validatePaymentInput(900, 850).valid).toBe(false);
    expect(validatePaymentInput(850, 850).valid).toBe(true);
  });

  it('evaluates student portal restriction & exam fee clearance against configurable policies', () => {
    const standingRestricted = evaluateStudentFinancialStanding(
      [
        {
          amount_due: 2000,
          amount_paid: 500,
          late_fine_amount: 100,
          status: 'overdue',
          due_date: '2026-02-10',
          is_restricted: false,
        },
      ],
      {
        ...DEFAULT_FEE_POLICY,
        restrict_marks_on_overdue: true,
        require_fee_clearance_for_exams: true,
        exam_clearance_max_allowed_due: 500,
      },
      '2026-03-01',
    );
    expect(standingRestricted.totalOutstanding).toBe(1600);
    expect(standingRestricted.isMarksRestricted).toBe(true);
    expect(standingRestricted.isExamFeeCleared).toBe(false);

    // If Admin configures policy allowing exam clearance up to 2000 and no overdue marks lock:
    const standingRelaxed = evaluateStudentFinancialStanding(
      [
        {
          amount_due: 2000,
          amount_paid: 500,
          late_fine_amount: 100,
          status: 'overdue',
          due_date: '2026-02-10',
          is_restricted: false,
        },
      ],
      {
        ...DEFAULT_FEE_POLICY,
        restrict_marks_on_overdue: false,
        require_fee_clearance_for_exams: true,
        exam_clearance_max_allowed_due: 2000,
      },
      '2026-03-01',
    );
    expect(standingRelaxed.isMarksRestricted).toBe(false);
    expect(standingRelaxed.isExamFeeCleared).toBe(true);
  });

  it('enforces distinct Admin vs Accountant permissions and summarizes posted vs reversed totals without fake data', () => {
    expect(canPerformFinanceAction('accountant', 'collect_payment')).toBe(true);
    expect(canPerformFinanceAction('accountant', 'record_expense')).toBe(true);
    expect(canPerformFinanceAction('accountant', 'request_reversal')).toBe(true);
    expect(canPerformFinanceAction('accountant', 'edit_policy')).toBe(false);
    expect(canPerformFinanceAction('accountant', 'review_reversal')).toBe(false);
    expect(canPerformFinanceAction('accountant', 'reverse_payment')).toBe(false);
    expect(
      canPerformFinanceAction('accountant', 'reverse_payment', {
        ...DEFAULT_FEE_POLICY,
        allow_accountant_reverse_payment: true,
      }),
    ).toBe(true);
    expect(canPerformFinanceAction('admin', 'edit_policy')).toBe(true);
    expect(canPerformFinanceAction('admin', 'review_reversal')).toBe(true);
    expect(canPerformFinanceAction('teacher', 'collect_payment')).toBe(false);

    const summary = summarizeFinancialPosition({
      payments: [
        { amount: 1500, status: 'posted' },
        { amount: 1000, status: 'reversed' },
      ],
      ledgerEntries: [
        { entry_type: 'revenue', amount: 1500, status: 'posted' },
        { entry_type: 'expense', amount: 400, status: 'posted' },
        { entry_type: 'expense', amount: 900, status: 'voided' },
      ],
      studentFees: [
        { amount_due: 2000, amount_paid: 1500, late_fine_amount: 100, status: 'partial' },
      ],
    });
    expect(summary.collectedRevenue).toBe(1500);
    expect(summary.reversedPaymentsTotal).toBe(1000);
    expect(summary.totalExpenses).toBe(400);
    expect(summary.netBalance).toBe(1100);
    expect(summary.totalReceivableOutstanding).toBe(600);
  });
});
