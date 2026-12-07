import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { CATEGORY_LABEL, PAYMENT_METHODS, outstandingFor, type StudentFeeRow } from '@/lib/fees/calc';
import { validatePaymentInput } from '@/lib/finance-utils';
import { useFinanceOperations } from '@/hooks/useFinancePortal';
import { DIET_BANK_INFO, downloadReceipt } from '@/lib/pdf/receipt';

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  studentFee: StudentFeeRow | null;
  student: {
    id: string;
    full_name: string;
    roll_number: string;
    registration_number?: string | null;
    technology: string;
    semester: number | null;
  } | null;
  collectedBy?: string;
  onPaid?: () => void;
}

export default function ReceivePaymentDialog({
  open,
  onOpenChange,
  studentFee,
  student,
  collectedBy,
  onPaid,
}: Props) {
  const { receivePayment } = useFinanceOperations({ enabled: false });
  const [method, setMethod] = useState<string>('cash');
  const [amount, setAmount] = useState<string>('');
  const [txn, setTxn] = useState('');
  const [bank, setBank] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);

  const outstanding = studentFee ? outstandingFor(studentFee) : 0;
  const numericAmount = Number(amount || outstanding);

  useEffect(() => {
    if (open && studentFee) {
      setAmount(String(outstandingFor(studentFee)));
      setIdempotencyKey(crypto.randomUUID());
    }
  }, [open, studentFee]);

  const reset = () => {
    setMethod('cash');
    setAmount('');
    setTxn('');
    setBank('');
    setNotes('');
    setDate(new Date().toISOString().slice(0, 10));
    setIdempotencyKey(crypto.randomUUID());
  };

  const submit = async () => {
    if (!studentFee || !student) return;
    const validation = validatePaymentInput(numericAmount, outstanding);
    if (!validation.valid) {
      toast.error(validation.reason || 'Invalid payment amount');
      return;
    }

    setSubmitting(true);
    try {
      const posted = await receivePayment({
        studentFeeId: studentFee.id,
        amount: numericAmount,
        paymentMethod: method,
        paymentDate: date,
        transactionId: txn || null,
        bankName: bank || null,
        notes: notes || null,
        idempotencyKey,
      });

      const receiptNumber = posted.receipt_number || `RCP-${posted.id.slice(0, 8).toUpperCase()}`;

      downloadReceipt({
        receiptNumber,
        paymentDate: posted.payment_date || date,
        student: {
          full_name: student.full_name,
          roll_number: student.roll_number,
          registration_number: student.registration_number,
          technology: student.technology,
          semester: student.semester,
        },
        items: [
          {
            description:
              studentFee.fee?.description || CATEGORY_LABEL[studentFee.fee_category || ''] || 'Fee Payment',
            category: studentFee.fee_category,
            amount: Number(posted.amount),
          },
        ],
        paymentMethod: method,
        transactionId: txn || undefined,
        bankName: bank || undefined,
        notes: notes || undefined,
        collectedBy,
        status: posted.status || 'posted',
      });

      toast.success(`Payment posted (${receiptNumber}) and official receipt downloaded`);
      reset();
      onOpenChange(false);
      onPaid?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Receive Student Payment</DialogTitle>
          <DialogDescription>
            Outstanding Balance:{' '}
            <span className="font-semibold text-primary">
              ৳{outstanding.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Payment Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger data-testid="payment-method-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Amount (BDT)</Label>
              <Input
                type="number"
                inputMode="decimal"
                value={amount}
                placeholder={String(outstanding)}
                onChange={(e) => setAmount(e.target.value)}
                data-testid="payment-amount-input"
              />
            </div>
            <div className="grid gap-2">
              <Label>Payment Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          {(method === 'bkash' || method === 'nagad' || method === 'rocket' || method === 'bank_transfer' || method === 'other') && (
            <div className="grid gap-2">
              <Label>Transaction / Reference ID</Label>
              <Input
                value={txn}
                onChange={(e) => setTxn(e.target.value)}
                placeholder="e.g. TXN987654321"
                data-testid="payment-txn-input"
              />
            </div>
          )}
          {method === 'bank_transfer' && (
            <div className="grid gap-2">
              <Label>Bank & Account</Label>
              <Input
                value={bank}
                onChange={(e) => setBank(e.target.value)}
                placeholder={`${DIET_BANK_INFO.accountName} (A/C ${DIET_BANK_INFO.accountNumber})`}
              />
              <p className="text-[11px] text-muted-foreground font-mono">
                Official A/C: {DIET_BANK_INFO.accountNumber} • Inst. Code: {DIET_BANK_INFO.instituteCode}
              </p>
            </div>
          )}

          <div className="grid gap-2">
            <Label>Remarks / Notes (Optional)</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Add any collection remarks..."
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting} data-testid="confirm-payment-btn">
            {submitting ? 'Processing...' : 'Confirm & Download Receipt'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
