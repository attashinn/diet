import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CreditCard,
  Download,
  Loader2,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useFeePolicy, useFinanceOperations, type PaymentRecord } from '@/hooks/useFinancePortal';
import { useProfile } from '@/hooks/useProfile';
import { useStudents } from '@/hooks/useStudents';
import { normalizeTechnologyCode } from '@/hooks/useSubjects';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useUserRole } from '@/hooks/useUserRole';
import { supabase } from '@/integrations/supabase/client';
import DashboardLayout from '@/components/DashboardLayout';
import ReceivePaymentDialog from '@/components/ReceivePaymentDialog';
import SemesterSelector from '@/components/SemesterSelector';
import TechnologySelector from '@/components/TechnologySelector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatBDT, outstandingFor, type StudentFeeRow } from '@/lib/fees/calc';
import { canPerformFinanceAction } from '@/lib/finance-utils';
import { downloadReceipt } from '@/lib/pdf/receipt';
import { useLiveSync } from '@/lib/realtime-sync';
import { toast } from 'sonner';

interface StudentFeeWithDetails extends StudentFeeRow {
  student: {
    id: string;
    roll_number: string;
    registration_number: string | null;
    technology: string;
    semester: number | null;
    profile: {
      full_name: string;
    } | null;
  };
}

export default function PaymentEntry() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { role: userRole } = useUserRole(user?.id);
  const { profile, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();
  const { policy } = useFeePolicy();

  const [selectedTechnology, setSelectedTechnology] = useState('85');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingFees, setPendingFees] = useState<StudentFeeWithDetails[]>([]);
  const [loading, setLoading] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [selectedFee, setSelectedFee] = useState<StudentFeeWithDetails | null>(null);

  const [revTarget, setRevTarget] = useState<PaymentRecord | null>(null);
  const [revReason, setRevReason] = useState('');
  const [revBusy, setRevBusy] = useState(false);

  const getTechnologyCode = (techName: string) => {
    if (!techName) return '85';
    const tech = technologies.find(
      (t) => t.code === techName || t.name === techName || t.name_bn === techName,
    );
    return tech?.code || normalizeTechnologyCode(techName) || '85';
  };

  const technologyCode = getTechnologyCode(selectedTechnology);
  const { students } = useStudents(technologyCode, selectedSemester);

  const {
    payments,
    loading: paymentsLoading,
    requestReversal,
    reversePayment,
    refetch: refetchPayments,
  } = useFinanceOperations({ includeAuditAndReversals: false, enabled: Boolean(user) });

  const canReverseDirect = canPerformFinanceAction(userRole, 'reverse_payment', policy);

  const fetchPendingFees = useCallback(async () => {
    if (!technologyCode || students.length === 0) {
      setPendingFees([]);
      return;
    }

    setLoading(true);
    try {
      const studentIds = students.map((s) => s.id);
      const { data, error } = await supabase
        .from('student_fees')
        .select(`
          id, student_id, fee_id, amount_due, original_amount, waiver_percentage, amount_paid, late_fine_amount,
          due_date, paid_date, status, is_restricted, fee_category, semester_number, month_number,
          fee:fees!student_fees_fee_id_fkey(fee_type, description, technology_code),
          student:students(
            id, roll_number, registration_number, technology, semester,
            profile:profiles(full_name)
          )
        `)
        .in('student_id', studentIds)
        .not('status', 'in', '("paid","waived")')
        .order('due_date', { ascending: true, nullsFirst: false });

      if (error) throw error;
      setPendingFees((data || []) as unknown as StudentFeeWithDetails[]);
    } catch {
      toast.error('Failed to load pending dues');
    } finally {
      setLoading(false);
    }
  }, [technologyCode, students]);

  useEffect(() => {
    void fetchPendingFees();
  }, [fetchPendingFees]);

  useLiveSync(['fees'], fetchPendingFees);

  if (!authLoading && !user) {
    navigate('/auth');
    return null;
  }

  if (authLoading || profileLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  const filteredFees = pendingFees.filter((fee) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      fee.student?.roll_number?.toLowerCase().includes(q) ||
      fee.student?.profile?.full_name?.toLowerCase().includes(q) ||
      fee.fee?.description?.toLowerCase().includes(q) ||
      fee.fee?.fee_type?.toLowerCase().includes(q)
    );
  });

  const handleSubmitReversal = async () => {
    if (!revTarget || !revReason.trim()) {
      toast.error('Provide a reason for payment reversal');
      return;
    }
    setRevBusy(true);
    try {
      if (canReverseDirect) {
        await reversePayment(revTarget.id, revReason.trim());
        toast.success(`Payment ${revTarget.receipt_number || ''} reversed atomically`);
      } else {
        await requestReversal(revTarget.id, revReason.trim());
        toast.success('Reversal request submitted to Administrator for approval');
      }
      setRevTarget(null);
      setRevReason('');
      await Promise.all([fetchPendingFees(), refetchPayments()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Reversal action failed');
    } finally {
      setRevBusy(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate('/accounts')}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Payment Collection & Receipts
              </h1>
              <p className="text-muted-foreground text-sm">
                Atomic full/partial fee collection, late fine settlement, duplicate transaction guard, and receipt reversals
              </p>
            </div>
          </div>
        </div>

        <Tabs defaultValue="collect" className="space-y-5">
          <TabsList>
            <TabsTrigger value="collect" data-testid="tab-payment-collect">
              Collect Dues ({filteredFees.length})
            </TabsTrigger>
            <TabsTrigger value="receipts" data-testid="tab-payment-receipts">
              Receipts & Reversals ({payments.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="collect" className="space-y-5">
            <Card className="glass-card">
              <CardContent className="p-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
                  <SemesterSelector value={selectedSemester} onChange={setSelectedSemester} />
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Search Student / Fee</Label>
                    <div className="relative">
                      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        placeholder="Roll, name, or invoice description..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9"
                      />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-primary" />
                  Pending & Partial Dues ({filteredFees.length})
                </CardTitle>
                <CardDescription>
                  Late fines and scholarship waivers are included atomically in the payable balance.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {loading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                  </div>
                ) : filteredFees.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8 text-sm">
                    No unpaid or partial invoices found for this filter.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Roll</TableHead>
                        <TableHead>Invoice</TableHead>
                        <TableHead className="text-right">Net Due</TableHead>
                        <TableHead className="text-right">Late Fine</TableHead>
                        <TableHead className="text-right">Paid</TableHead>
                        <TableHead className="text-right">Remaining</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredFees.map((fee) => {
                        const rem = outstandingFor(fee);
                        return (
                          <TableRow key={fee.id} data-testid={`pending-fee-row-${fee.student?.roll_number}`}>
                            <TableCell className="font-medium">
                              {fee.student?.profile?.full_name || 'Unknown'}
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {fee.student?.roll_number}
                            </TableCell>
                            <TableCell className="text-sm">
                              {fee.fee?.description || fee.fee_category || fee.fee?.fee_type}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs">
                              {formatBDT(fee.amount_due)}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs text-destructive">
                              {formatBDT(fee.late_fine_amount)}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs">
                              {formatBDT(fee.amount_paid)}
                            </TableCell>
                            <TableCell className="text-right font-semibold text-sm">
                              {formatBDT(rem)}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  fee.status === 'partial'
                                    ? 'secondary'
                                    : fee.status === 'overdue'
                                      ? 'destructive'
                                      : 'outline'
                                }
                              >
                                {fee.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                onClick={() => {
                                  setSelectedFee(fee);
                                  setPayOpen(true);
                                }}
                                data-testid={`collect-btn-${fee.student?.roll_number}`}
                              >
                                Collect
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="receipts">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-base">Recent Payment Receipts & Reversals</CardTitle>
                <CardDescription>
                  Accountants can reprint receipts and request reversals; Admin approves or executes reversals with full audit tracking.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {paymentsLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                ) : payments.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8 text-sm">
                    No payment receipts recorded yet.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Receipt #</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Fee</TableHead>
                        <TableHead>Method / Txn</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payments.map((p) => (
                        <TableRow key={p.id} data-testid={`receipt-row-${p.receipt_number}`}>
                          <TableCell className="font-mono text-xs">{p.receipt_number || p.id.slice(0, 8)}</TableCell>
                          <TableCell className="text-xs">{p.payment_date}</TableCell>
                          <TableCell className="text-sm">
                            {p.student_name}{' '}
                            <span className="text-xs font-mono text-muted-foreground">({p.roll_number})</span>
                          </TableCell>
                          <TableCell className="text-xs">{p.fee_description}</TableCell>
                          <TableCell className="text-xs">
                            {p.payment_method}
                            {p.transaction_id ? ` • ${p.transaction_id}` : ''}
                          </TableCell>
                          <TableCell className="text-right font-mono font-medium text-sm">
                            {formatBDT(p.amount)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={p.status === 'reversed' ? 'destructive' : 'default'}>
                              {p.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right space-x-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                downloadReceipt({
                                  receiptNumber: p.receipt_number || p.id.slice(0, 8),
                                  paymentDate: p.payment_date,
                                  student: {
                                    full_name: p.student_name || 'Student',
                                    roll_number: p.roll_number || '—',
                                    registration_number: p.registration_number,
                                    technology: p.technology || '',
                                    semester: p.semester ?? null,
                                  },
                                  items: [
                                    {
                                      description: p.fee_description || 'Fee Payment',
                                      category: p.fee_category,
                                      amount: p.amount,
                                    },
                                  ],
                                  paymentMethod: p.payment_method,
                                  transactionId: p.transaction_id || undefined,
                                  bankName: p.bank_name || undefined,
                                  notes: p.notes || undefined,
                                  status: p.status,
                                  reversalReason: p.reversal_reason,
                                })
                              }
                            >
                              <Download className="w-3.5 h-3.5 mr-1" />
                              PDF
                            </Button>
                            {p.status === 'posted' && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-destructive"
                                onClick={() => {
                                  setRevTarget(p);
                                  setRevReason('');
                                }}
                                data-testid={`reverse-btn-${p.receipt_number}`}
                              >
                                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                {canReverseDirect ? 'Reverse' : 'Request Reversal'}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <ReceivePaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        studentFee={selectedFee}
        student={
          selectedFee?.student
            ? {
                id: selectedFee.student.id,
                full_name: selectedFee.student.profile?.full_name || 'Student',
                roll_number: selectedFee.student.roll_number,
                registration_number: selectedFee.student.registration_number,
                technology: selectedFee.student.technology,
                semester: selectedFee.student.semester,
              }
            : null
        }
        collectedBy={profile?.full_name}
        onPaid={() => {
          void fetchPendingFees();
          void refetchPayments();
        }}
      />

      <Dialog open={Boolean(revTarget)} onOpenChange={(o) => !o && setRevTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {canReverseDirect ? 'Reverse Posted Payment' : 'Request Payment Reversal'}
            </DialogTitle>
            <DialogDescription>
              {revTarget
                ? `Receipt ${revTarget.receipt_number || revTarget.id} • ${formatBDT(revTarget.amount)} (${revTarget.student_name})`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label>Mandatory Audit Reason</Label>
            <Textarea
              placeholder="e.g., Duplicate mobile banking reference entered in error"
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
              data-testid="reversal-reason-input"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={revBusy}
              onClick={handleSubmitReversal}
              data-testid="confirm-reversal-btn"
            >
              {revBusy && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {canReverseDirect ? 'Execute Reversal' : 'Submit Request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
