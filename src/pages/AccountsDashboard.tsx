import { useEffect, useMemo, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, Plus, Loader2, AlertTriangle, CheckCircle2, Award, Percent, Download, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useFeePolicy, useFinanceOperations, type PaymentRecord } from '@/hooks/useFinancePortal';
import { useStudentDues } from '@/hooks/useStudentDues';
import { useScholarships } from '@/hooks/useScholarships';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { CATEGORY_LABEL_BN, formatBDT, isOverdue, outstandingFor, type StudentFeeRow } from '@/lib/fees/calc';
import { canPerformFinanceAction } from '@/lib/finance-utils';
import { DIET_BANK_INFO, downloadReceipt } from '@/lib/pdf/receipt';
import ReceivePaymentDialog from '@/components/ReceivePaymentDialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

interface StudentLite {
  id: string;
  roll_number: string;
  registration_number: string | null;
  technology: string;
  semester: number | null;
  admission_date: string | null;
  admission_gpa: number | null;
  is_golden_a_plus: boolean;
  profile: { id: string; full_name: string } | null;
}

export default function AccountsDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { role: userRole } = useUserRole(user?.id);
  const { profile } = useProfile();
  const { policy } = useFeePolicy();
  const { calculateWaiver, getScholarshipName } = useScholarships();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<StudentLite[]>([]);
  const [selected, setSelected] = useState<StudentLite | null>(null);
  const { fees, summary, loading, refresh } = useStudentDues(selected?.id);
  const {
    payments: studentPayments,
    applyWaiver,
    requestReversal,
    reversePayment,
    refetch: refetchPayments,
  } = useFinanceOperations({ studentId: selected?.id, enabled: Boolean(selected?.id) });

  const [genSem, setGenSem] = useState<string>('1');
  const [generating, setGenerating] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [payFee, setPayFee] = useState<StudentFeeRow | null>(null);

  const [waiverTarget, setWaiverTarget] = useState<StudentFeeRow | null>(null);
  const [waiverPct, setWaiverPct] = useState('25');
  const [waiverReason, setWaiverReason] = useState('');
  const [waiverBusy, setWaiverBusy] = useState(false);

  const [revTarget, setRevTarget] = useState<PaymentRecord | null>(null);
  const [revReason, setRevReason] = useState('');
  const [revBusy, setRevBusy] = useState(false);

  const canApplyWaiver = canPerformFinanceAction(userRole, 'apply_waiver', policy);
  const canReverseDirect = canPerformFinanceAction(userRole, 'reverse_payment', policy);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!query || query.trim().length < 2) { setResults([]); return; }
      setSearching(true);
      const { data } = await supabase
        .from('students')
        .select('id, roll_number, registration_number, technology, semester, admission_date, admission_gpa, is_golden_a_plus, profile:profiles!students_profile_id_fkey(id, full_name)')
        .or(`roll_number.ilike.%${query.trim()}%,registration_number.ilike.%${query.trim()}%`)
        .not('is_deleted', 'is', true)
        .limit(10);
      setResults((data ?? []) as unknown as StudentLite[]);
      setSearching(false);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const totals = useMemo(() => {
    return summary.reduce(
      (acc, s) => {
        acc.due += Number(s.total_due);
        acc.paid += Number(s.total_paid);
        acc.fine += Number(s.total_fine);
        acc.outstanding += Number(s.outstanding);
        return acc;
      },
      { due: 0, paid: 0, fine: 0, outstanding: 0 },
    );
  }, [summary]);

  const filterFees = (mode: 'outstanding' | 'paid' | 'all' | 'custom'): StudentFeeRow[] => {
    if (mode === 'paid') return fees.filter((f) => f.status === 'paid');
    if (mode === 'outstanding') return fees.filter((f) => f.status !== 'paid');
    if (mode === 'custom') return fees.filter((f) => f.fee_category === 'custom');
    return fees;
  };

  const generateAdmission = async () => {
    if (!selected) return;
    setGenerating(true);
    const { data, error } = await supabase.rpc('generate_admission_fees', { _student_id: selected.id });
    setGenerating(false);
    if (error) return toast.error(error.message);
    if (data === 0) toast.info('Admission fees already generated');
    else toast.success(`${data} admission fee(s) generated successfully`);
    refresh();
  };

  const generateSemester = async () => {
    if (!selected) return;
    setGenerating(true);
    const { data, error } = await supabase.rpc('generate_semester_fees', { _student_id: selected.id, _semester: Number(genSem) });
    setGenerating(false);
    if (error) return toast.error(error.message);
    if (data === 0) toast.info('Fees for this semester already generated');
    else toast.success(`${data} fee(s) generated successfully`);
    refresh();
  };

  const renderFeeTable = (rows: StudentFeeRow[]) => (
    <div className="rounded-md border overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Category</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Due Date</TableHead>
            <TableHead className="text-right">Base Amount</TableHead>
            <TableHead className="text-right">Late Fine</TableHead>
            <TableHead className="text-right">Paid</TableHead>
            <TableHead className="text-right">Outstanding</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-6">No fee records found</TableCell></TableRow>
          )}
          {rows.map((f) => {
            const o = outstandingFor(f);
            const overdue = isOverdue(f);
            return (
              <TableRow key={f.id} className={overdue ? 'bg-destructive/5' : ''}>
                <TableCell>
                  <Badge variant="outline">{f.fee_category || f.fee?.fee_type || 'General'}</Badge>
                </TableCell>
                <TableCell className="text-sm">{f.fee?.description || '-'}</TableCell>
                <TableCell className="text-sm">
                  {f.due_date ? new Date(f.due_date).toLocaleDateString('en-GB') : '-'}
                  {overdue && <AlertTriangle className="inline ml-1 h-3.5 w-3.5 text-destructive" />}
                </TableCell>
                <TableCell className="text-right">{formatBDT(f.amount_due)}</TableCell>
                <TableCell className="text-right text-destructive">{formatBDT(f.late_fine_amount)}</TableCell>
                <TableCell className="text-right">{formatBDT(f.amount_paid)}</TableCell>
                <TableCell className="text-right font-semibold">{formatBDT(o)}</TableCell>
                <TableCell>
                  {f.status === 'paid' ? (
                    <Badge className="bg-emerald-600 hover:bg-emerald-700"><CheckCircle2 className="h-3 w-3 mr-1" />Paid</Badge>
                  ) : f.status === 'partial' ? (
                    <Badge variant="secondary">Partial</Badge>
                  ) : (
                    <Badge variant={overdue ? 'destructive' : 'outline'}>{overdue ? 'Overdue' : 'Unpaid'}</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right space-x-1.5 whitespace-nowrap">
                  {f.status !== 'paid' && f.status !== 'waived' && (
                    <>
                      {canApplyWaiver && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setWaiverTarget(f);
                            setWaiverPct(String(f.waiver_percentage ?? 25));
                            setWaiverReason('');
                          }}
                          data-testid={`waiver-btn-${f.id}`}
                        >
                          <Percent className="h-3.5 w-3.5 mr-1" />
                          Waive
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={() => {
                          setPayFee(f);
                          setPayOpen(true);
                        }}
                        data-testid={`collect-fee-btn-${f.fee_category || 'fee'}`}
                      >
                        Collect Payment
                      </Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Accounts & Billing Console</h1>
            <p className="text-muted-foreground text-sm">Search students, generate merit-adjusted semester dues, and issue DIET bank receipts</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate('/batch-fee-declaration')}>
              Bulk Cohort Billing
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/accounts/custom-invoices')}>
              Custom Invoices
            </Button>
            <div className="text-xs font-mono text-muted-foreground bg-muted/50 border border-border/70 rounded-lg px-3 py-1.5">
              Inst. Code: {DIET_BANK_INFO.instituteCode} • A/C: {DIET_BANK_INFO.accountNumber}
            </div>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Student Lookup</CardTitle>
            <CardDescription>Search by roll number or registration number</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Roll number / Registration number" className="pl-9" />
            </div>
            {searching && <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Searching...</p>}
            {results.length > 0 && (
              <div className="border rounded-md divide-y">
                {results.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => { setSelected(s); setResults([]); setQuery(''); }}
                    className="w-full text-left p-3 hover:bg-accent transition-colors"
                  >
                    <div className="font-medium">{s.profile?.full_name || '—'}</div>
                    <div className="text-xs text-muted-foreground">
                      Roll: {s.roll_number} • {s.technology} • Semester {s.semester ?? '-'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {selected && (
          <>
            <Card>
              <CardHeader className="flex flex-row items-start justify-between flex-wrap gap-3">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <CardTitle>{selected.profile?.full_name}</CardTitle>
                    {selected.admission_gpa && calculateWaiver(selected.admission_gpa, selected.is_golden_a_plus) > 0 && (
                      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20 text-xs">
                        <Award className="w-3 h-3 mr-1" />
                        {getScholarshipName(selected.admission_gpa, selected.is_golden_a_plus)} ({calculateWaiver(selected.admission_gpa, selected.is_golden_a_plus)}% Tuition Waiver)
                      </Badge>
                    )}
                  </div>
                  <CardDescription className="mt-1">
                    Roll: {selected.roll_number} {selected.registration_number ? `• Reg: ${selected.registration_number}` : ''} • Tech: {selected.technology} • Semester {selected.semester ?? '-'}
                    {selected.admission_gpa ? ` • SSC GPA: ${Number(selected.admission_gpa).toFixed(2)}` : ''}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={generateAdmission} disabled={generating}>
                    <Plus className="h-4 w-4 mr-1" />Generate Admission Fee
                  </Button>
                  <Select value={genSem} onValueChange={setGenSem}>
                    <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[1,2,3,4,5,6,7,8].map((n) => <SelectItem key={n} value={String(n)}>Sem {n}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button size="sm" onClick={generateSemester} disabled={generating}>
                    <Plus className="h-4 w-4 mr-1" />Generate Semester Fee
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Total Billed</div><div className="font-bold text-lg">{formatBDT(totals.due)}</div></div>
                  <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Collected</div><div className="font-bold text-lg text-emerald-600">{formatBDT(totals.paid)}</div></div>
                  <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Late Fines</div><div className="font-bold text-lg text-destructive">{formatBDT(totals.fine)}</div></div>
                  <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Outstanding</div><div className="font-bold text-lg text-primary">{formatBDT(totals.outstanding)}</div></div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Fee Invoices & Dues</CardTitle></CardHeader>
              <CardContent>
                {loading ? (
                  <div className="py-6 text-center text-muted-foreground flex items-center justify-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Loading...</div>
                ) : (
                  <Tabs defaultValue="outstanding">
                    <TabsList className="grid w-full grid-cols-5 max-w-2xl">
                      <TabsTrigger value="outstanding">Outstanding</TabsTrigger>
                      <TabsTrigger value="paid">Paid</TabsTrigger>
                      <TabsTrigger value="custom">Custom</TabsTrigger>
                      <TabsTrigger value="all">All</TabsTrigger>
                      <TabsTrigger value="receipts">Receipts ({studentPayments.length})</TabsTrigger>
                    </TabsList>
                    <TabsContent value="outstanding" className="mt-4">{renderFeeTable(filterFees('outstanding'))}</TabsContent>
                    <TabsContent value="paid" className="mt-4">{renderFeeTable(filterFees('paid'))}</TabsContent>
                    <TabsContent value="custom" className="mt-4">{renderFeeTable(filterFees('custom'))}</TabsContent>
                    <TabsContent value="all" className="mt-4">{renderFeeTable(filterFees('all'))}</TabsContent>
                    <TabsContent value="receipts" className="mt-4">
                      <div className="rounded-md border overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Receipt #</TableHead>
                              <TableHead>Date</TableHead>
                              <TableHead>Fee</TableHead>
                              <TableHead>Method / Txn</TableHead>
                              <TableHead className="text-right">Amount</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {studentPayments.length === 0 ? (
                              <TableRow>
                                <TableCell colSpan={7} className="text-center text-muted-foreground py-6">
                                  No payment receipts recorded for this student yet.
                                </TableCell>
                              </TableRow>
                            ) : (
                              studentPayments.map((p) => (
                                <TableRow key={p.id}>
                                  <TableCell className="font-mono text-xs">{p.receipt_number || p.id.slice(0, 8)}</TableCell>
                                  <TableCell className="text-xs">{p.payment_date}</TableCell>
                                  <TableCell className="text-xs">{p.fee_description}</TableCell>
                                  <TableCell className="text-xs">
                                    {p.payment_method}
                                    {p.transaction_id ? ` • ${p.transaction_id}` : ''}
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-xs">{formatBDT(p.amount)}</TableCell>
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
                                            full_name: selected.profile?.full_name ?? '',
                                            roll_number: selected.roll_number,
                                            registration_number: selected.registration_number,
                                            technology: selected.technology,
                                            semester: selected.semester,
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
                                          status: p.status,
                                          reversalReason: p.reversal_reason,
                                        })
                                      }
                                    >
                                      <Download className="h-3.5 w-3.5 mr-1" />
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
                                      >
                                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                        {canReverseDirect ? 'Reverse' : 'Request Reversal'}
                                      </Button>
                                    )}
                                  </TableCell>
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    </TabsContent>
                  </Tabs>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <ReceivePaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        studentFee={payFee}
        student={selected && {
          id: selected.id,
          full_name: selected.profile?.full_name ?? '',
          roll_number: selected.roll_number,
          registration_number: selected.registration_number,
          technology: selected.technology,
          semester: selected.semester,
        }}
        collectedBy={profile?.full_name}
        onPaid={() => {
          void refresh();
          void refetchPayments();
        }}
      />

      <Dialog open={Boolean(waiverTarget)} onOpenChange={(o) => !o && setWaiverTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apply Fee Waiver / Scholarship Adjustment</DialogTitle>
            <DialogDescription>
              {waiverTarget?.fee?.description || waiverTarget?.fee_category || 'Student Invoice'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Waiver Percentage (0 – 100%)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={waiverPct}
                onChange={(e) => setWaiverPct(e.target.value)}
                data-testid="waiver-pct-input"
              />
            </div>
            <div className="space-y-1">
              <Label>Approval Reason</Label>
              <Textarea
                placeholder="e.g., Principal merit waiver approval #44"
                value={waiverReason}
                onChange={(e) => setWaiverReason(e.target.value)}
                data-testid="waiver-reason-input"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWaiverTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={waiverBusy}
              onClick={async () => {
                if (!waiverTarget || !waiverReason.trim()) {
                  toast.error('Enter waiver reason');
                  return;
                }
                setWaiverBusy(true);
                try {
                  await applyWaiver(waiverTarget.id, Number(waiverPct), waiverReason.trim());
                  toast.success('Waiver applied and logged');
                  setWaiverTarget(null);
                  await refresh();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Waiver update failed');
                } finally {
                  setWaiverBusy(false);
                }
              }}
              data-testid="confirm-waiver-btn"
            >
              {waiverBusy && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Apply Waiver
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(revTarget)} onOpenChange={(o) => !o && setRevTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{canReverseDirect ? 'Reverse Payment Receipt' : 'Request Payment Reversal'}</DialogTitle>
            <DialogDescription>
              {revTarget ? `${revTarget.receipt_number || revTarget.id} • ${formatBDT(revTarget.amount)}` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label>Mandatory Reason</Label>
            <Textarea
              placeholder="Explain why this receipt must be reversed..."
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={revBusy}
              onClick={async () => {
                if (!revTarget || !revReason.trim()) {
                  toast.error('Reversal reason required');
                  return;
                }
                setRevBusy(true);
                try {
                  if (canReverseDirect) {
                    await reversePayment(revTarget.id, revReason.trim());
                    toast.success('Payment reversed');
                  } else {
                    await requestReversal(revTarget.id, revReason.trim());
                    toast.success('Reversal request submitted for Admin review');
                  }
                  setRevTarget(null);
                  await Promise.all([refresh(), refetchPayments()]);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Reversal failed');
                } finally {
                  setRevBusy(false);
                }
              }}
            >
              {canReverseDirect ? 'Reverse Payment' : 'Submit Request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
