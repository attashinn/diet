import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import {
  ArrowLeft, Loader2, Plus, Save, Trash2, TrendingUp, TrendingDown,
  DollarSign
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useLedger, revenueCategories, expenseCategories } from '@/hooks/useLedger';
import Sidebar from '@/components/Sidebar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { toast } from 'sonner';

const LedgerManagement = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();

  const [periodFilter, setPeriodFilter] = useState('this_month');
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  // Form state
  const [entryType, setEntryType] = useState<'revenue' | 'expense'>('revenue');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [entryDate, setEntryDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [isSaving, setIsSaving] = useState(false);

  const getDateRange = () => {
    const now = new Date();
    switch (periodFilter) {
      case 'this_month':
        return { start: format(startOfMonth(now), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd') };
      case 'last_month':
        const lastMonth = subMonths(now, 1);
        return { start: format(startOfMonth(lastMonth), 'yyyy-MM-dd'), end: format(endOfMonth(lastMonth), 'yyyy-MM-dd') };
      case 'last_3_months':
        return { start: format(startOfMonth(subMonths(now, 2)), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd') };
      case 'this_year':
        return { start: `${now.getFullYear()}-01-01`, end: format(endOfMonth(now), 'yyyy-MM-dd') };
      default:
        return { start: format(startOfMonth(now), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd') };
    }
  };

  const { start, end } = getDateRange();
  const { entries, loading, createEntry, deleteEntry, getTotalRevenue, getTotalExpense, getNetProfit } = useLedger(start, end);

  if (!user) { navigate('/auth'); return null; }
  if (profileLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const handleLogout = async () => { await signOut(); navigate('/auth'); };
  const userRole = (profile?.role || 'admin') as 'teacher' | 'student' | 'admin' | 'accountant';

  const resetForm = () => {
    setEntryType('revenue');
    setCategory('');
    setAmount('');
    setDescription('');
    setEntryDate(format(new Date(), 'yyyy-MM-dd'));
  };

  const handleSubmit = async () => {
    if (!category || !amount) {
      toast.error('Category and amount are required');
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
    });
    if (result.error) {
      toast.error('Failed to record ledger entry');
    } else {
      toast.success('Ledger entry recorded successfully');
      setIsDialogOpen(false);
      resetForm();
    }
    setIsSaving(false);
  };

  const handleDelete = async (id: string) => {
    const result = await deleteEntry(id);
    if (result.error) toast.error('Failed to delete entry');
    else toast.success('Ledger entry deleted');
  };

  const getCategoryLabel = (cat: string) => {
    const all = [...revenueCategories, ...expenseCategories];
    return all.find(c => c.value === cat)?.label || cat;
  };

  // Build chart data grouped by category
  const revenueByCategory = entries
    .filter(e => e.entry_type === 'revenue')
    .reduce<Record<string, number>>((acc, e) => {
      acc[getCategoryLabel(e.category)] = (acc[getCategoryLabel(e.category)] || 0) + e.amount;
      return acc;
    }, {});

  const expenseByCategory = entries
    .filter(e => e.entry_type === 'expense')
    .reduce<Record<string, number>>((acc, e) => {
      acc[getCategoryLabel(e.category)] = (acc[getCategoryLabel(e.category)] || 0) + e.amount;
      return acc;
    }, {});

  const chartData = [
    ...Object.entries(revenueByCategory).map(([name, value]) => ({ name, Revenue: value, Expense: 0 })),
    ...Object.entries(expenseByCategory).map(([name, value]) => ({ name, Revenue: 0, Expense: value })),
  ];

  const netProfit = getNetProfit();

  return (
    <div className="min-h-screen bg-background">
      <Sidebar userRole={userRole} userName={profile?.full_name} onLogout={handleLogout} />

      <div className="ml-[260px] transition-all duration-300">
        <main className="container mx-auto px-4 py-8 max-w-7xl">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
                <ArrowLeft className="w-5 h-5" />
              </Button>
              <div>
                <h1 className="text-2xl font-bold text-foreground">General Ledger & Accounts</h1>
                <p className="text-muted-foreground text-sm">Institutional income, operating expenses, and cash flow</p>
              </div>
            </div>
            <div className="flex gap-3">
              <Select value={periodFilter} onValueChange={setPeriodFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="this_month">This Month</SelectItem>
                  <SelectItem value="last_month">Last Month</SelectItem>
                  <SelectItem value="last_3_months">Last 3 Months</SelectItem>
                  <SelectItem value="this_year">This Fiscal Year</SelectItem>
                </SelectContent>
              </Select>
              <Button className="gradient-primary text-primary-foreground" onClick={() => setIsDialogOpen(true)}>
                <Plus className="w-4 h-4 mr-2" />
                New Entry
              </Button>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <Card className="glass-card">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-muted-foreground">Total Revenue</p>
                    <p className="text-2xl font-bold text-emerald-600 font-mono">৳{getTotalRevenue().toLocaleString()}</p>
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
                    <p className="text-sm text-muted-foreground">Operating Expenses</p>
                    <p className="text-2xl font-bold text-destructive font-mono">৳{getTotalExpense().toLocaleString()}</p>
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
                    <p className={`text-2xl font-bold font-mono ${netProfit >= 0 ? 'text-emerald-600' : 'text-destructive'}`}>
                      {netProfit >= 0 ? '+' : ''}৳{netProfit.toLocaleString()}
                    </p>
                  </div>
                  <div className={`h-12 w-12 rounded-full flex items-center justify-center ${netProfit >= 0 ? 'bg-emerald-500/10' : 'bg-destructive/10'}`}>
                    <DollarSign className={`w-6 h-6 ${netProfit >= 0 ? 'text-emerald-600' : 'text-destructive'}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="entries" className="space-y-6">
            <TabsList>
              <TabsTrigger value="entries">Transaction Log</TabsTrigger>
              <TabsTrigger value="chart">Revenue vs Expense Chart</TabsTrigger>
            </TabsList>

            <TabsContent value="entries">
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle>Ledger Entries</CardTitle>
                  <CardDescription>Showing {entries.length} recorded transaction(s)</CardDescription>
                </CardHeader>
                <CardContent>
                  {loading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : entries.length === 0 ? (
                    <p className="text-center text-muted-foreground py-8">No ledger entries found for this period</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Category</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {entries.map(entry => (
                          <TableRow key={entry.id}>
                            <TableCell>{new Date(entry.entry_date).toLocaleDateString()}</TableCell>
                            <TableCell>
                              <Badge variant={entry.entry_type === 'revenue' ? 'default' : 'destructive'}
                                className={entry.entry_type === 'revenue' ? 'bg-emerald-600' : ''}>
                                {entry.entry_type === 'revenue' ? 'Revenue' : 'Expense'}
                              </Badge>
                            </TableCell>
                            <TableCell>{getCategoryLabel(entry.category)}</TableCell>
                            <TableCell className="max-w-[200px] truncate">{entry.description || '-'}</TableCell>
                            <TableCell className={`text-right font-medium font-mono ${entry.entry_type === 'revenue' ? 'text-emerald-600' : 'text-destructive'}`}>
                              {entry.entry_type === 'revenue' ? '+' : '-'}৳{entry.amount.toLocaleString()}
                            </TableCell>
                            <TableCell>
                              <Button variant="ghost" size="icon" onClick={() => handleDelete(entry.id)}>
                                <Trash2 className="w-4 h-4 text-destructive" />
                              </Button>
                            </TableCell>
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
                    <p className="text-center text-muted-foreground py-8">Insufficient data to render chart</p>
                  ) : (
                    <ResponsiveContainer width="100%" height={400}>
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="name" />
                        <YAxis />
                        <Tooltip formatter={(value: number) => `৳${value.toLocaleString()}`} />
                        <Legend />
                        <Bar dataKey="Revenue" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Expense" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          {/* Entry Dialog */}
          <Dialog open={isDialogOpen} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) resetForm(); }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Ledger Entry</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label>Entry Type</Label>
                  <Select value={entryType} onValueChange={(v) => { setEntryType(v as 'revenue' | 'expense'); setCategory(''); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-popover">
                      <SelectItem value="revenue">Revenue / Income</SelectItem>
                      <SelectItem value="expense">Operating Expense</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Category</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger><SelectValue placeholder="Select Category" /></SelectTrigger>
                    <SelectContent className="bg-popover">
                      {(entryType === 'revenue' ? revenueCategories : expenseCategories).map(cat => (
                        <SelectItem key={cat.value} value={cat.value}>{cat.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Amount (৳ BDT)</Label>
                  <Input type="number" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Description / Note</Label>
                  <Input placeholder="Transaction details..." value={description} onChange={(e) => setDescription(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Date</Label>
                  <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button onClick={handleSubmit} disabled={isSaving}>
                  {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                  Save Entry
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </main>
      </div>
    </div>
  );
};

export default LedgerManagement;