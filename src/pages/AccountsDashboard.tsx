import { useEffect, useMemo, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Search, Plus, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useStudentDues } from '@/hooks/useStudentDues';
import { useProfile } from '@/hooks/useProfile';
import { CATEGORY_LABEL_BN, formatBDT, isOverdue, outstandingFor, type StudentFeeRow } from '@/lib/fees/calc';
import ReceivePaymentDialog from '@/components/ReceivePaymentDialog';
import { toast } from 'sonner';

interface StudentLite {
  id: string;
  roll_number: string;
  registration_number: string | null;
  technology: string;
  semester: number | null;
  admission_date: string | null;
  profile: { id: string; full_name: string } | null;
}

export default function AccountsDashboard() {
  const { profile } = useProfile();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<StudentLite[]>([]);
  const [selected, setSelected] = useState<StudentLite | null>(null);
  const { fees, summary, loading, refresh } = useStudentDues(selected?.id);

  const [genSem, setGenSem] = useState<string>('1');
  const [generating, setGenerating] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [payFee, setPayFee] = useState<StudentFeeRow | null>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!query || query.trim().length < 2) { setResults([]); return; }
      setSearching(true);
      const { data } = await supabase
        .from('students')
        .select('id, roll_number, registration_number, technology, semester, admission_date, profile:profiles!students_profile_id_fkey(id, full_name)')
        .or(`roll_number.ilike.%${query}%,registration_number.ilike.%${query}%`)
        .or('is_deleted.eq.false,is_deleted.is.null')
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
                <TableCell className="text-right">
                  {f.status !== 'paid' && (
                    <Button size="sm" onClick={() => { setPayFee(f); setPayOpen(true); }}>Collect Payment</Button>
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
      <div className="p-4 md:p-6 space-y-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-foreground">Accounts & Billing Dashboard</h1>
          <p className="text-muted-foreground text-sm">Search students, inspect semester dues, and record fee collections</p>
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
                  <CardTitle>{selected.profile?.full_name}</CardTitle>
                  <CardDescription>
                    Roll: {selected.roll_number} {selected.registration_number ? `• Reg: ${selected.registration_number}` : ''} • {selected.technology} • Semester {selected.semester ?? '-'}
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
                    <TabsList className="grid w-full grid-cols-4 max-w-md">
                      <TabsTrigger value="outstanding">Outstanding</TabsTrigger>
                      <TabsTrigger value="paid">Paid</TabsTrigger>
                      <TabsTrigger value="custom">Custom</TabsTrigger>
                      <TabsTrigger value="all">All</TabsTrigger>
                    </TabsList>
                    <TabsContent value="outstanding" className="mt-4">{renderFeeTable(filterFees('outstanding'))}</TabsContent>
                    <TabsContent value="paid" className="mt-4">{renderFeeTable(filterFees('paid'))}</TabsContent>
                    <TabsContent value="custom" className="mt-4">{renderFeeTable(filterFees('custom'))}</TabsContent>
                    <TabsContent value="all" className="mt-4">{renderFeeTable(filterFees('all'))}</TabsContent>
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
        onPaid={refresh}
      />
    </DashboardLayout>
  );
}
