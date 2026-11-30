import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { PAYMENT_METHODS, genReceiptNumber, outstandingFor, CATEGORY_LABEL, type StudentFeeRow } from '@/lib/fees/calc';
import { downloadReceipt } from '@/lib/pdf/receipt';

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

export default function ReceivePaymentDialog({ open, onOpenChange, studentFee, student, collectedBy, onPaid }: Props) {
  const [method, setMethod] = useState<string>('cash');
  const [amount, setAmount] = useState<string>('');
  const [txn, setTxn] = useState('');
  const [bank, setBank] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);

  const outstanding = studentFee ? outstandingFor(studentFee) : 0;
  const numericAmount = Number(amount || outstanding);

  const reset = () => {
    setMethod('cash'); setAmount(''); setTxn(''); setBank(''); setNotes('');
    setDate(new Date().toISOString().slice(0, 10));
  };

  const submit = async () => {
    if (!studentFee || !student) return;
    if (numericAmount <= 0) { toast.error('Payment amount must be greater than 0'); return; }
    if (numericAmount > outstanding) { toast.error('Amount cannot exceed outstanding balance'); return; }

    setSubmitting(true);
    try {
      const receiptNumber = genReceiptNumber();
      const { error: payErr } = await supabase.from('payments').insert({
        student_fee_id: studentFee.id,
        student_id: student.id,
        amount: numericAmount,
        payment_date: date,
        payment_method: method,
        transaction_id: txn || null,
        bank_name: bank || null,
        receipt_number: receiptNumber,
        notes: notes || null,
      });
      if (payErr) throw payErr;

      const newPaid = Number(studentFee.amount_paid) + numericAmount;
      const fullyPaid = newPaid >= Number(studentFee.amount_due) + Number(studentFee.late_fine_amount || 0);
      const { error: updErr } = await supabase
        .from('student_fees')
        .update({
          amount_paid: newPaid,
          status: fullyPaid ? 'paid' : 'partial',
          paid_date: fullyPaid ? date : studentFee.paid_date,
          payment_method: method,
          transaction_id: txn || null,
        })
        .eq('id', studentFee.id);
      if (updErr) throw updErr;

      // Auto-download PDF receipt
      downloadReceipt({
        receiptNumber,
        paymentDate: date,
        student: {
          full_name: student.full_name,
          roll_number: student.roll_number,
          registration_number: student.registration_number,
          technology: student.technology,
          semester: student.semester,
        },
        items: [{
          description: studentFee.fee?.description || CATEGORY_LABEL[studentFee.fee_category || ''] || 'Fee Payment',
          category: studentFee.fee_category,
          amount: numericAmount,
        }],
        paymentMethod: method,
        transactionId: txn,
        bankName: bank,
        notes,
        collectedBy,
      });

      toast.success('Payment recorded successfully and receipt generated');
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
            Outstanding Balance: <span className="font-semibold text-primary">৳{outstanding.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Payment Method</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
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
              />
            </div>
            <div className="grid gap-2">
              <Label>Payment Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          {(method === 'bkash' || method === 'nagad' || method === 'rocket' || method === 'bank_transfer') && (
            <div className="grid gap-2">
              <Label>Transaction / Reference ID</Label>
              <Input value={txn} onChange={(e) => setTxn(e.target.value)} placeholder="e.g. TXN987654321" />
            </div>
          )}
          {method === 'bank_transfer' && (
            <div className="grid gap-2">
              <Label>Bank & Branch Name</Label>
              <Input value={bank} onChange={(e) => setBank(e.target.value)} placeholder="e.g. Dutch-Bangla Bank" />
            </div>
          )}

          <div className="grid gap-2">
            <Label>Remarks / Notes (Optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Add any collection remarks..." />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button onClick={submit} disabled={submitting}>{submitting ? 'Processing...' : 'Confirm & Download Receipt'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
