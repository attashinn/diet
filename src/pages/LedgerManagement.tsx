import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { endOfMonth, format, startOfMonth, subMonths } from 'date-fns';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  DollarSign,
  History,
  Loader2,
  Plus,
  Save,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '@/hooks/useAuth';
import { useFeePolicy, useFinanceOperations } from '@/hooks/useFinancePortal';
import { expenseCategories, revenueCategories, useLedger, type LedgerEntry } from '@/hooks/useLedger';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import DashboardLayout from '@/components/DashboardLayout';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatBDT } from '@/lib/fees/calc';
import { canPerformFinanceAction } from '@/lib/finance-utils';
import { toast } from 'sonner';

export default function LedgerManagement() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { role: userRole } = useUserRole(user?.id);
  const { profile, loading: profileLoading } = useProfile();
  const { policy } = useFeePolicy();

  const [periodFilter, setPeriodFilter] = useState('this_month');
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  // Form state
  const [entryType, setEntryType] = useState<'revenue' | 'expense'>('expense');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [vendorOrPayee, setVendorOrPayee] = useState('');
  const [voucherNumber, setVoucherNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [description, setDescription] = useState('');
  const [entryDate, setEntryDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [isSaving, setIsSaving] = useState(false);

  // Void entry state (Admin only)
  const [voidTarget, setVoidTarget] = useState<LedgerEntry | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);

  // Review reversal state (Admin only)
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);

  const getDateRange = () => {
    const now = new Date();
    switch (periodFilter) {
      case 'this_month':
        return { start: format(startOfMonth(now), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd') };
      case 'last_month': {
        const lastMonth = subMonths(now, 1);
        return { start: format(startOfMonth(lastMonth), 'yyyy-MM-dd'), end: format(endOfMonth(lastMonth), 'yyyy-MM-dd') };
      }
      case 'last_3_months':
        return { start: format(startOfMonth(subMonths(now, 2)), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd') };
      case 'this_year':
        return { start: `${now.getFullYear()}-01-01`, end: format(endOfMonth(now), 'yyyy-MM-dd') };
      default:
        return { start: format(startOfMonth(now), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd') };
    }
  };

  const { start, end } = getDateRange();
  const { entries, loading, createEntry, voidEntry, getTotalRevenue, getTotalExpense, getNetProfit, refetch: refetchLedger } =
    useLedger(start, end);
  const { reversalRequests, auditLogs, reviewReversal } = useFinanceOperations({
    includeAuditAndReversals: true,
    enabled: Boolean(user),
  });

  const canVoidLedger = canPerformFinanceAction(userRole, 'void_ledger_entry', policy);
  const canReviewReversal = canPerformFinanceAction(userRole, 'review_reversal', policy);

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

  const resetForm = () => {
    setEntryType('expense');
    setCategory('');
    setAmount('');
    setVendorOrPayee('');
    setVoucherNumber('');
    setPaymentMethod('cash');
    setDescription('');
    setEntryDate(format(new Date(), 'yyyy-MM-dd'));
  };

  const handleSubmit = async () => {
    if (!category || !amount || Number(amount) <= 0) {
      toast.error('Category and valid positive amount are required');
      return;
    }
    setIsSaving(true);
    const result = await createEntry({
      entry_type: entryType,
      category,
      amount: parseFloat(amount),
      description: description || null,
      entry_date: entryDate,
      recorded_by: profile?.id || null,
      reference_id: null,
      reference_type: null,
      voucher_number: voucherNumber || null,
      vendor_or_payee: vendorOrPayee || null,
      payment_method: paymentMethod || 'cash',
    });
    if (result.error) {
      toast.error(result.error.message || 'Failed to record ledger entry');
    } else {
      toast.success(
        entryType === 'expense'
          ? 'Institutional expense recorded with voucher trail'
          : 'Ledger revenue entry recorded',
      );
      setIsDialogOpen(false);
      resetForm();
    }
    setIsSaving(false);
  };

  const handleVoid = async () => {
    if (!voidTarget || !voidReason.trim()) {
      toast.error('Enter mandatory void reason');
      return;
    }
    setVoidBusy(true);
    const result = await voidEntry(voidTarget.id, voidReason.trim());
    setVoidBusy(false);
    if (result.error) {
      toast.error(result.error.message);
    } else {
      toast.success('Ledger entry marked voided (audit preserved)');
      setVoidTarget(null);
      setVoidReason('');
    }
  };

  const getCategoryLabel = (cat: string) => {
    const all = [...revenueCategories, ...expenseCategories];
    return all.find((c) => c.value === cat)?.label || cat;
  };

  const postedEntries = entries.filter((e) => e.status !== 'voided');

  const revenueByCategory = postedEntries
    .filter((e) => e.entry_type === 'revenue')
    .reduce<Record<string, number>>((acc, e) => {
      acc[getCategoryLabel(e.category)] = (acc[getCategoryLabel(e.category)] || 0) + e.amount;
      return acc;
    }, {});

  const expenseByCategory = postedEntries
    .filter((e) => e.entry_type === 'expense')
    .reduce<Record<string, number>>((acc, e) => {
      acc[getCategoryLabel(e.category)] = (acc[getCategoryLabel(e.category)] || 0) + e.amount;
      return acc;
    }, {});

  const chartData = [
    ...Object.entries(revenueByCategory).map(([name, value]) => ({ name, Revenue: value, Expense: 0 })),
    ...Object.entries(expenseByCategory).map(([name, value]) => ({ name, Revenue: 0, Expense: value })),
  ];

  const netProfit = getNetProfit();
  const pendingReversalCount = reversalRequests.filter((r) => r.status === 'pending').length;

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate('/accounts')}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                General Ledger, Expenses & Audit Trail
              </h1>
              <p className="text-muted-foreground text-sm">
                Posted fee revenues, institutional expenses, Admin reversal approvals, and immutable finance audit history
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Select value={periodFilter} onValueChange={setPeriodFilter}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover">
                <SelectItem value="this_month">This Month</SelectItem>
                <SelectItem value="last_month">Last Month</SelectItem>
                <SelectItem value="last_3_months">Last 3 Months</SelectItem>
                <SelectItem value="this_year">This Year</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={() => setIsDialogOpen(true)} data-testid="add-ledger-entry-btn">
              <Plus className="w-4 h-4 mr-2" />
              Record Expense / Entry
            </Button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Posted Revenue</p>
                  <p className="text-2xl font-bold text-emerald-600 font-mono" data-testid="ledger-total-revenue">
                    {formatBDT(getTotalRevenue())}
                  </p>
                </div>
                <div className="h-12 w-12 rounded-full bg-emerald-500/10 flex items-center justify-center">
                  <TrendingUp className="w-6 h-6 text-emerald-600" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Posted Expenses</p>
                  <p className="text-2xl font-bold text-destructive font-mono" data-testid="ledger-total-expense">
                    {formatBDT(getTotalExpense())}
                  </p>
                </div>
                <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center">
                  <TrendingDown className="w-6 h-6 text-destructive" />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Net Operating Balance</p>
                  <p
                    className={`text-2xl font-bold font-mono ${
                      netProfit >= 0 ? 'text-emerald-600' : 'text-destructive'
                    }`}
                  >
                    {netProfit >= 0 ? '+' : ''}
                    {formatBDT(netProfit)}
                  </p>
                </div>
                <div
                  className={`h-12 w-12 rounded-full flex items-center justify-center ${
                    netProfit >= 0 ? 'bg-emerald-500/10' : 'bg-destructive/10'
                  }`}
                >
                  <DollarSign className={`w-6 h-6 ${netProfit >= 0 ? 'text-emerald-600' : 'text-destructive'}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="entries" className="space-y-6">
          <TabsList>
            <TabsTrigger value="entries">Transaction Log ({entries.length})</TabsTrigger>
            <TabsTrigger value="chart">Revenue vs Expense Chart</TabsTrigger>
            <TabsTrigger value="audit" data-testid="tab-ledger-audit">
              Reversals ({pendingReversalCount} pending) & Audit History
            </TabsTrigger>
          </TabsList>

          <TabsContent value="entries">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle>Ledger Entries</CardTitle>
                <CardDescription>
                  Immutable ledger: posted entries cannot be hard-deleted; Admin can void non-payment entries with a reason.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {loading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                ) : entries.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8 text-sm">
                    No ledger entries found for this period.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Voucher #</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Payee / Description</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        {canVoidLedger && <TableHead className="text-right">Action</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {entries.map((entry) => (
                        <TableRow key={entry.id} className={entry.status === 'voided' ? 'opacity-60' : ''}>
                          <TableCell className="text-xs whitespace-nowrap">{entry.entry_date}</TableCell>
                          <TableCell className="font-mono text-xs">{entry.voucher_number || '—'}</TableCell>
                          <TableCell>
                            <Badge
                              variant={entry.entry_type === 'revenue' ? 'default' : 'destructive'}
                              className={entry.entry_type === 'revenue' ? 'bg-emerald-600' : ''}
                            >
                              {entry.entry_type === 'revenue' ? 'Revenue' : 'Expense'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">{getCategoryLabel(entry.category)}</TableCell>
                          <TableCell className="text-xs max-w-[240px]">
                            {entry.vendor_or_payee && (
                              <div className="font-medium">{entry.vendor_or_payee}</div>
                            )}
                            <div className="text-muted-foreground truncate">{entry.description || '—'}</div>
                            {entry.void_reason && (
                              <div className="text-destructive text-[11px]">Voided: {entry.void_reason}</div>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant={entry.status === 'voided' ? 'outline' : 'secondary'}>
                              {entry.status}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className={`text-right font-medium font-mono text-sm ${
                              entry.status === 'voided'
                                ? 'line-through text-muted-foreground'
                                : entry.entry_type === 'revenue'
                                  ? 'text-emerald-600'
                                  : 'text-destructive'
                            }`}
                          >
                            {entry.entry_type === 'revenue' ? '+' : '-'}
                            {formatBDT(entry.amount)}
                          </TableCell>
                          {canVoidLedger && (
                            <TableCell className="text-right">
                              {entry.status !== 'voided' && entry.reference_type !== 'payment' && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive"
                                  onClick={() => {
                                    setVoidTarget(entry);
                                    setVoidReason('');
                                  }}
                                >
                                  <Ban className="w-3.5 h-3.5 mr-1" />
                                  Void
                                </Button>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="chart">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle>Cash Flow Breakdown</CardTitle>
              </CardHeader>
              <CardContent>
                {chartData.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">Insufficient posted data to render chart</p>
                ) : (
                  <ResponsiveContainer width="100%" height={400}>
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip formatter={(value: number) => formatBDT(value)} />
                      <Legend />
                      <Bar dataKey="Revenue" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Expense" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="audit" className="space-y-6">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-base">Payment Reversal Requests</CardTitle>
                <CardDescription>
                  Accountant reversal requests require Administrator review and approval.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {reversalRequests.length === 0 ? (
                  <p className="text-center text-muted-foreground py-6 text-sm">No payment reversal requests.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Requested At</TableHead>
                        <TableHead>Receipt #</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Requested By & Reason</TableHead>
                        <TableHead>Status</TableHead>
                        {canReviewReversal && <TableHead className="text-right">Admin Review</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reversalRequests.map((req) => (
                        <TableRow key={req.id} data-testid={`reversal-req-${req.id}`}>
                          <TableCell className="text-xs whitespace-nowrap">
                            {new Date(req.requested_at).toLocaleString()}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{req.receipt_number || '—'}</TableCell>
                          <TableCell className="text-xs">
                            {req.student_name || 'Student'} ({req.roll_number || '—'})
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {formatBDT(req.requested_amount)}
                          </TableCell>
                          <TableCell className="text-xs max-w-xs">
                            <div className="font-medium">{req.requested_by_name}</div>
                            <div className="text-muted-foreground">{req.reason}</div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                req.status === 'approved'
                                  ? 'default'
                                  : req.status === 'rejected'
                                    ? 'destructive'
                                    : 'secondary'
                              }
                            >
                              {req.status}
                            </Badge>
                          </TableCell>
                          {canReviewReversal && (
                            <TableCell className="text-right space-x-1">
                              {req.status === 'pending' && (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={reviewBusyId !== null}
                                    onClick={async () => {
                                      setReviewBusyId(req.id);
                                      try {
                                        await reviewReversal(req.id, 'approved', 'Approved by Administrator');
                                        await refetchLedger();
                                        toast.success('Payment reversal approved and executed');
                                      } catch (e) {
                                        toast.error(e instanceof Error ? e.message : 'Approval failed');
                                      } finally {
                                        setReviewBusyId(null);
                                      }
                                    }}
                                    data-testid={`approve-reversal-${req.receipt_number || req.id}`}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                    Approve Reversal
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={reviewBusyId !== null}
                                    onClick={async () => {
                                      setReviewBusyId(req.id);
                                      try {
                                        await reviewReversal(req.id, 'rejected', 'Declined by Administrator');
                                        toast.success('Reversal request rejected');
                                      } catch (e) {
                                        toast.error(e instanceof Error ? e.message : 'Rejection failed');
                                      } finally {
                                        setReviewBusyId(null);
                                      }
                                    }}
                                  >
                                    <XCircle className="w-3.5 h-3.5 mr-1" />
                                    Reject
                                  </Button>
                                </>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <History className="w-4 h-4 text-primary" />
                  Immutable Financial Audit Log
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Entity</TableHead>
                      <TableHead>Actor</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Reason / Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {auditLogs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground py-6 text-sm">
                          No financial audit events logged yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      auditLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString()}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{log.action}</TableCell>
                          <TableCell className="text-xs">{log.entity_type}</TableCell>
                          <TableCell className="text-xs">
                            {log.actor_name} ({log.actor_role})
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs">
                            {log.amount !== null ? formatBDT(log.amount) : '—'}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {log.reason || '—'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Expense / Revenue Entry Dialog */}
        <Dialog
          open={isDialogOpen}
          onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (!open) resetForm();
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Institutional Expense / Ledger Entry</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Entry Type</Label>
                  <Select
                    value={entryType}
                    onValueChange={(v) => {
                      setEntryType(v as 'revenue' | 'expense');
                      setCategory('');
                    }}
                  >
                    <SelectTrigger data-testid="ledger-entry-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      <SelectItem value="expense">Operating Expense</SelectItem>
                      <SelectItem value="revenue">Other Revenue / Income</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Category</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger data-testid="ledger-category-select">
                      <SelectValue placeholder="Select Category" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      {(entryType === 'revenue' ? revenueCategories : expenseCategories).map((cat) => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Amount (৳ BDT)</Label>
                  <Input
                    type="number"
                    placeholder="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    data-testid="ledger-amount-input"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Date</Label>
                  <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Payee / Vendor (Optional)</Label>
                  <Input
                    placeholder="e.g., DESCO / Lab Vendor"
                    value={vendorOrPayee}
                    onChange={(e) => setVendorOrPayee(e.target.value)}
                    data-testid="ledger-vendor-input"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Voucher # (Auto if blank)</Label>
                  <Input
                    placeholder="EXP-2026-001"
                    value={voucherNumber}
                    onChange={(e) => setVoucherNumber(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Description / Note</Label>
                <Input
                  placeholder="Transaction details..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  data-testid="ledger-desc-input"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSubmit} disabled={isSaving} data-testid="save-ledger-entry-btn">
                {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                Save Entry
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Admin Void Entry Dialog */}
        <Dialog open={Boolean(voidTarget)} onOpenChange={(o) => !o && setVoidTarget(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Void Ledger Entry</DialogTitle>
              <DialogDescription>
                {voidTarget ? `${voidTarget.voucher_number || voidTarget.category} • ${formatBDT(voidTarget.amount)}` : ''}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-2">
              <Label>Mandatory Void Reason</Label>
              <Textarea
                placeholder="Reason this entry is voided..."
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setVoidTarget(null)}>
                Cancel
              </Button>
              <Button variant="destructive" disabled={voidBusy} onClick={handleVoid}>
                Void Entry
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
