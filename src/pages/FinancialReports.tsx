import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, startOfMonth, startOfYear, subDays, subMonths } from 'date-fns';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Loader2,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import DashboardLayout from '@/components/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useTechnologies } from '@/hooks/useTechnologies';
import { supabase } from '@/integrations/supabase/client';
import { CATEGORY_LABEL, formatBDT } from '@/lib/fees/calc';
import { exportFinancialReportExcel, exportFinancialReportPdf } from '@/lib/finance-exports';
import { computeFeeOutstanding, summarizeFinancialPosition } from '@/lib/finance-utils';
import { useLiveSync } from '@/lib/realtime-sync';
import { toast } from 'sonner';

const COLORS = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899'];

interface DefaulterRow {
  studentId: string;
  studentName: string;
  rollNumber: string;
  totalDue: number;
  overdueAmount: number;
}

interface PaymentExportRow {
  receiptNumber: string;
  paymentDate: string;
  rollNumber: string;
  studentName: string;
  paymentMethod: string;
  amount: number;
  status: string;
}

interface ExpenseExportRow {
  entryDate: string;
  voucherNumber: string;
  category: string;
  vendorOrPayee: string;
  amount: number;
  status: string;
}

export default function FinancialReports() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { technologies } = useTechnologies();

  const [selectedTechnology, setSelectedTechnology] = useState('__all__');
  const [reportPeriod, setReportPeriod] = useState('monthly');
  const [loading, setLoading] = useState(true);

  const [collectedRevenue, setCollectedRevenue] = useState(0);
  const [reversedPaymentsTotal, setReversedPaymentsTotal] = useState(0);
  const [otherManualRevenue, setOtherManualRevenue] = useState(0);
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [netBalance, setNetBalance] = useState(0);
  const [totalDue, setTotalDue] = useState(0);
  const [totalStudents, setTotalStudents] = useState(0);
  const [defaulters, setDefaulters] = useState<DefaulterRow[]>([]);
  const [dailyData, setDailyData] = useState<Array<{ date: string; amount: number }>>([]);
  const [monthlyData, setMonthlyData] = useState<Array<{ month: string; amount: number }>>([]);
  const [feeTypeDistribution, setFeeTypeDistribution] = useState<Array<{ name: string; value: number }>>([]);
  const [paymentRows, setPaymentRows] = useState<PaymentExportRow[]>([]);
  const [expenseRows, setExpenseRows] = useState<ExpenseExportRow[]>([]);

  const fetchReportData = useCallback(async () => {
    setLoading(true);
    try {
      const endDate = new Date();
      let startDate: Date;
      switch (reportPeriod) {
        case 'daily':
          startDate = subDays(endDate, 30);
          break;
        case 'yearly':
          startDate = subMonths(endDate, 24);
          break;
        case 'monthly':
        default:
          startDate = startOfYear(endDate);
          break;
      }

      const startIso = format(startDate, 'yyyy-MM-dd');
      const endIso = format(endDate, 'yyyy-MM-dd');

      const [payRes, sfRes, ledgerRes] = await Promise.all([
        supabase
          .from('payments')
          .select(`
            id, amount, payment_date, payment_method, receipt_number, status, student_id,
            fee_invoice:student_fees(fee_category, fee:fees(fee_type, technology_code)),
            student:students(id, roll_number, technology, profile:profiles(full_name))
          `)
          .gte('payment_date', startIso)
          .lte('payment_date', endIso)
          .order('payment_date', { ascending: false }),
        supabase
          .from('student_fees')
          .select(`
            id, student_id, amount_due, amount_paid, late_fine_amount, due_date, status, is_restricted, fee_category,
            fee:fees(fee_type, description, technology_code),
            student:students(id, roll_number, technology, is_deleted, profile:profiles(full_name))
          `),
        supabase
          .from('ledger_entries')
          .select('*')
          .gte('entry_date', startIso)
          .lte('entry_date', endIso)
          .order('entry_date', { ascending: false }),
      ]);

      const rawPayments = (payRes.data || []).filter((p) => {
        if (selectedTechnology === '__all__') return true;
        const st = Array.isArray(p.student) ? p.student[0] : p.student;
        return st?.technology === selectedTechnology;
      });

      const rawStudentFees = (sfRes.data || []).filter((sf) => {
        const st = Array.isArray(sf.student) ? sf.student[0] : sf.student;
        if (st?.is_deleted) return false;
        if (selectedTechnology === '__all__') return true;
        const feeObj = Array.isArray(sf.fee) ? sf.fee[0] : sf.fee;
        return st?.technology === selectedTechnology || feeObj?.technology_code === selectedTechnology;
      });

      const rawLedger = ledgerRes.data || [];

      const summary = summarizeFinancialPosition({
        payments: rawPayments.map((p) => ({ amount: Number(p.amount), status: p.status })),
        ledgerEntries: rawLedger.map((l) => ({
          entry_type: l.entry_type as 'revenue' | 'expense',
          amount: Number(l.amount),
          status: l.status,
        })),
        studentFees: rawStudentFees.map((sf) => ({
          amount_due: Number(sf.amount_due),
          amount_paid: Number(sf.amount_paid),
          late_fine_amount: Number(sf.late_fine_amount || 0),
          status: sf.status,
          due_date: sf.due_date,
          is_restricted: sf.is_restricted,
        })),
      });

      setCollectedRevenue(summary.collectedRevenue);
      setReversedPaymentsTotal(summary.reversedPaymentsTotal);
      setOtherManualRevenue(summary.otherManualRevenue);
      setTotalExpenses(summary.totalExpenses);
      setNetBalance(summary.netBalance);
      setTotalDue(summary.totalReceivableOutstanding);

      const uniqueStudents = new Set(rawStudentFees.map((sf) => sf.student_id));
      setTotalStudents(uniqueStudents.size);

      // Defaulters aggregation from REAL unpaid records
      const todayIso = format(new Date(), 'yyyy-MM-dd');
      const defMap = new Map<string, DefaulterRow>();
      for (const sf of rawStudentFees) {
        const out = computeFeeOutstanding({
          amount_due: Number(sf.amount_due),
          amount_paid: Number(sf.amount_paid),
          late_fine_amount: Number(sf.late_fine_amount || 0),
          status: sf.status,
        });
        if (out <= 0) continue;

        const st = Array.isArray(sf.student) ? sf.student[0] : sf.student;
        const prof = st?.profile ? (Array.isArray(st.profile) ? st.profile[0] : st.profile) : null;
        const existing = defMap.get(sf.student_id) || {
          studentId: sf.student_id,
          studentName: prof?.full_name || 'Student',
          rollNumber: st?.roll_number || '—',
          totalDue: 0,
          overdueAmount: 0,
        };
        existing.totalDue += out;
        if (sf.status === 'overdue' || (sf.due_date && sf.due_date.slice(0, 10) < todayIso)) {
          existing.overdueAmount += out;
        }
        defMap.set(sf.student_id, existing);
      }
      setDefaulters(
        Array.from(defMap.values()).sort((a, b) => b.totalDue - a.totalDue),
      );

      // Daily & monthly trends + Category distribution from REAL posted payments
      const dailyMap = new Map<string, number>();
      const monthlyMap = new Map<string, number>();
      const catMap = new Map<string, number>();

      const mappedPayments: PaymentExportRow[] = rawPayments.map((p) => {
        const st = Array.isArray(p.student) ? p.student[0] : p.student;
        const prof = st?.profile ? (Array.isArray(st.profile) ? st.profile[0] : st.profile) : null;
        const inv = Array.isArray(p.fee_invoice) ? p.fee_invoice[0] : p.fee_invoice;
        const feeObj = inv?.fee ? (Array.isArray(inv.fee) ? inv.fee[0] : inv.fee) : null;
        const cat = inv?.fee_category || feeObj?.fee_type || 'other';
        const amt = Number(p.amount || 0);

        if (p.status !== 'reversed') {
          dailyMap.set(p.payment_date, (dailyMap.get(p.payment_date) || 0) + amt);
          const ym = p.payment_date.slice(0, 7);
          monthlyMap.set(ym, (monthlyMap.get(ym) || 0) + amt);
          const label = CATEGORY_LABEL[cat] || cat;
          catMap.set(label, (catMap.get(label) || 0) + amt);
        }

        return {
          receiptNumber: p.receipt_number || p.id.slice(0, 8),
          paymentDate: p.payment_date,
          rollNumber: st?.roll_number || '—',
          studentName: prof?.full_name || 'Student',
          paymentMethod: p.payment_method,
          amount: amt,
          status: p.status || 'posted',
        };
      });
      setPaymentRows(mappedPayments);

      setDailyData(
        Array.from(dailyMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .slice(-30)
          .map(([date, amount]) => ({ date: format(new Date(date), 'dd MMM'), amount })),
      );
      setMonthlyData(
        Array.from(monthlyMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([ym, amount]) => ({ month: format(new Date(`${ym}-01`), 'MMM yy'), amount })),
      );
      setFeeTypeDistribution(
        Array.from(catMap.entries()).map(([name, value]) => ({ name, value })),
      );

      setExpenseRows(
        rawLedger
          .filter((l) => l.entry_type === 'expense')
          .map((l) => ({
            entryDate: l.entry_date,
            voucherNumber: l.voucher_number || '—',
            category: l.category,
            vendorOrPayee: l.vendor_or_payee || '—',
            amount: Number(l.amount),
            status: l.status || 'posted',
          })),
      );
    } catch {
      toast.error('Failed to load real-time financial reports');
    } finally {
      setLoading(false);
    }
  }, [selectedTechnology, reportPeriod]);

  useEffect(() => {
    void fetchReportData();
  }, [fetchReportData]);

  useLiveSync(['fees'], fetchReportData);

  const selectedTechLabel = useMemo(() => {
    if (selectedTechnology === '__all__') return 'All Technologies';
    return technologies.find((t) => t.code === selectedTechnology)?.name || selectedTechnology;
  }, [selectedTechnology, technologies]);

  if (!authLoading && !user) {
    navigate('/auth');
    return null;
  }

  const exportPayload = {
    technologyLabel: selectedTechLabel,
    periodLabel: reportPeriod,
    collectedRevenue,
    reversedPaymentsTotal,
    otherManualRevenue,
    totalExpenses,
    netBalance,
    totalReceivableOutstanding: totalDue,
    defaulters,
    payments: paymentRows,
    expenses: expenseRows,
  };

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
                Financial Reports & Analytics
              </h1>
              <p className="text-muted-foreground text-sm">
                Verified collections, reversed receipts, operating expenses, and outstanding dues
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={selectedTechnology} onValueChange={setSelectedTechnology}>
              <SelectTrigger className="w-56" data-testid="report-tech-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Technologies</SelectItem>
                {technologies.map((t) => (
                  <SelectItem key={t.code} value={t.code}>
                    {t.code} — {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={reportPeriod} onValueChange={setReportPeriod}>
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Last 30 Days</SelectItem>
                <SelectItem value="monthly">This Year</SelectItem>
                <SelectItem value="yearly">24 Months</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportFinancialReportPdf(
                  exportPayload,
                  `Financial_Report_${selectedTechnology}_${reportPeriod}.pdf`,
                )
              }
              data-testid="export-finance-pdf-btn"
            >
              <Download className="w-4 h-4 mr-1.5" />
              Export PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void exportFinancialReportExcel(
                  exportPayload,
                  `Financial_Report_${selectedTechnology}_${reportPeriod}.xlsx`,
                )
              }
              data-testid="export-finance-excel-btn"
            >
              <FileSpreadsheet className="w-4 h-4 mr-1.5" />
              Export Excel
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {/* Verified KPI Cards (Zero Hardcoded Fallbacks) */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Card className="glass-card">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-muted-foreground">Posted Fee Revenue</p>
                      <p className="text-2xl font-bold text-emerald-600 font-mono" data-testid="report-revenue">
                        {formatBDT(collectedRevenue)}
                      </p>
                      {reversedPaymentsTotal > 0 && (
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Reversed excluded: {formatBDT(reversedPaymentsTotal)}
                        </p>
                      )}
                    </div>
                    <TrendingUp className="w-6 h-6 text-emerald-600" />
                  </div>
                </CardContent>
              </Card>

              <Card className="glass-card">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-muted-foreground">Institutional Expenses</p>
                      <p className="text-2xl font-bold text-destructive font-mono" data-testid="report-expenses">
                        {formatBDT(totalExpenses)}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Net Balance: {formatBDT(netBalance)}
                      </p>
                    </div>
                    <TrendingDown className="w-6 h-6 text-destructive" />
                  </div>
                </CardContent>
              </Card>

              <Card className="glass-card">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-muted-foreground">Total Outstanding Dues</p>
                      <p className="text-2xl font-bold text-amber-600 font-mono" data-testid="report-outstanding">
                        {formatBDT(totalDue)}
                      </p>
                    </div>
                    <AlertTriangle className="w-6 h-6 text-amber-600" />
                  </div>
                </CardContent>
              </Card>

              <Card className="glass-card">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-muted-foreground">Defaulters / Billed Students</p>
                      <p className="text-2xl font-bold font-mono" data-testid="report-defaulters-count">
                        {defaulters.length} / {totalStudents}
                      </p>
                    </div>
                    <Users className="w-6 h-6 text-primary" />
                  </div>
                </CardContent>
              </Card>
            </div>

            <Tabs defaultValue="overview" className="space-y-4">
              <TabsList>
                <TabsTrigger value="overview">Revenue Charts</TabsTrigger>
                <TabsTrigger value="defaulters">Student Defaulters ({defaulters.length})</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-base">
                      {reportPeriod === 'daily' ? 'Daily Collection Trend' : 'Monthly Collection Trend'}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {(reportPeriod === 'daily' ? dailyData : monthlyData).length === 0 ? (
                      <p className="text-sm text-muted-foreground py-12 text-center">
                        No posted collections recorded in this date range.
                      </p>
                    ) : (
                      <ResponsiveContainer width="100%" height={300}>
                        <BarChart data={reportPeriod === 'daily' ? dailyData : monthlyData}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey={reportPeriod === 'daily' ? 'date' : 'month'} />
                          <YAxis />
                          <Tooltip formatter={(value: number) => formatBDT(value)} />
                          <Bar dataKey="amount" name="Collected" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>

                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-base">Collections by Fee Category</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {feeTypeDistribution.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-12 text-center">
                        No categorized collections recorded yet.
                      </p>
                    ) : (
                      <ResponsiveContainer width="100%" height={300}>
                        <PieChart>
                          <Pie
                            data={feeTypeDistribution}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            outerRadius={95}
                            label
                          >
                            {feeTypeDistribution.map((_, index) => (
                              <Cell key={index} fill={COLORS[index % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(value: number) => formatBDT(value)} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="defaulters">
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-base">Unpaid & Overdue Balances</CardTitle>
                    <CardDescription>Computed from real active student fee records only.</CardDescription>
                  </CardHeader>
                  <CardContent className="p-0 overflow-x-auto">
                    {defaulters.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-10 text-center">
                        All students in this scope have zero outstanding dues.
                      </p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Roll Number</TableHead>
                            <TableHead>Student Name</TableHead>
                            <TableHead className="text-right">Overdue Amount</TableHead>
                            <TableHead className="text-right">Total Due</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {defaulters.map((d) => (
                            <TableRow key={d.studentId}>
                              <TableCell className="font-mono text-xs">{d.rollNumber}</TableCell>
                              <TableCell className="text-sm font-medium">{d.studentName}</TableCell>
                              <TableCell className="text-right text-xs font-mono text-destructive">
                                {d.overdueAmount > 0 ? formatBDT(d.overdueAmount) : '—'}
                              </TableCell>
                              <TableCell className="text-right text-sm font-mono font-semibold">
                                <Badge variant="destructive">{formatBDT(d.totalDue)}</Badge>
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
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
