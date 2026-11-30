import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Save, Search, Receipt, CreditCard } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useStudents } from '@/hooks/useStudents';
import { useTechnologies } from '@/hooks/useTechnologies';
import { normalizeTechnologyCode } from '@/hooks/useSubjects';
import { supabase } from '@/integrations/supabase/client';
import Header from '@/components/Header';
import TechnologySelector from '@/components/TechnologySelector';
import SemesterSelector from '@/components/SemesterSelector';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';

interface StudentFeeWithDetails {
  id: string;
  student_id: string;
  fee_id: string;
  amount_due: number;
  amount_paid: number;
  status: string;
  due_date: string | null;
  fee: {
    fee_type: string;
    description: string | null;
  };
  student: {
    roll_number: string;
    registration_number: string | null;
    profile: {
      full_name: string;
    } | null;
  };
}

const paymentMethods = [
  { value: 'cash', label: 'Cash Payment' },
  { value: 'bank', label: 'Bank Transfer' },
  { value: 'mobile_banking', label: 'Mobile Banking (bKash/Nagad/Rocket)' },
  { value: 'online', label: 'Online Gateway' },
];

const PaymentEntry = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();

  const [selectedTechnology, setSelectedTechnology] = useState('Computer Science and Technology');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingFees, setPendingFees] = useState<StudentFeeWithDetails[]>([]);
  const [loading, setLoading] = useState(false);
  
  // Payment dialog state
  const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false);
  const [selectedFee, setSelectedFee] = useState<StudentFeeWithDetails | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [transactionId, setTransactionId] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const getTechnologyCode = (techName: string) => {
    if (!techName) return '85';
    const tech = technologies.find(t => 
      t.code === techName || 
      t.name === techName || 
      t.name_bn === techName
    );
    return tech?.code || normalizeTechnologyCode(techName) || '85';
  };

  const technologyCode = getTechnologyCode(selectedTechnology);
  const { students } = useStudents(technologyCode, selectedSemester);

  // Fetch pending fees for students
  useEffect(() => {
    const fetchPendingFees = async () => {
      if (!technologyCode || students.length === 0) {
        setPendingFees([]);
        return;
      }

      setLoading(true);
      try {
        const studentIds = students.map(s => s.id);
        
        const { data, error } = await supabase
          .from('student_fees')
          .select(`
            *,
            fee:fees(fee_type, description),
            student:students(
              roll_number, 
              registration_number,
              profile:profiles(full_name)
            )
          `)
          .in('student_id', studentIds)
          .neq('status', 'paid')
          .order('created_at', { ascending: false });

        if (error) throw error;
        setPendingFees((data || []) as StudentFeeWithDetails[]);
      } catch (err: any) {
        toast.error('Failed to load pending dues');
      } finally {
        setLoading(false);
      }
    };

    fetchPendingFees();
  }, [technologyCode, students]);

  if (!user) {
    navigate('/auth');
    return null;
  }

  if (profileLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const openPaymentDialog = (fee: StudentFeeWithDetails) => {
    setSelectedFee(fee);
    setPaymentAmount((fee.amount_due - fee.amount_paid).toString());
    setPaymentMethod('cash');
    setTransactionId('');
    setIsPaymentDialogOpen(true);
  };

  const handlePayment = async () => {
    if (!selectedFee || !paymentAmount) {
      toast.error('Please enter payment amount');
      return;
    }

    const amount = parseFloat(paymentAmount);
    if (amount <= 0) {
      toast.error('Please enter a valid payment amount');
      return;
    }

    setIsSaving(true);

    try {
      const receiptNumber = `RCP-${Date.now().toString(36).toUpperCase()}`;

      // Insert payment record
      const { error: paymentError } = await supabase
        .from('payments')
        .insert([{
          student_fee_id: selectedFee.id,
          student_id: selectedFee.student_id,
          amount: amount,
          payment_date: new Date().toISOString().split('T')[0],
          payment_method: paymentMethod,
          transaction_id: transactionId || null,
          receipt_number: receiptNumber,
          recorded_by: profile?.id
        }]);

      if (paymentError) throw paymentError;

      // Update student_fee record
      const newAmountPaid = selectedFee.amount_paid + amount;
      const newStatus = newAmountPaid >= selectedFee.amount_due ? 'paid' : 'partial';

      const { error: updateError } = await supabase
        .from('student_fees')
        .update({
          amount_paid: newAmountPaid,
          status: newStatus,
          paid_date: newStatus === 'paid' ? new Date().toISOString().split('T')[0] : null,
          payment_method: paymentMethod
        })
        .eq('id', selectedFee.id);

      if (updateError) throw updateError;

      toast.success(`Payment recorded successfully! Receipt: ${receiptNumber}`);
      setIsPaymentDialogOpen(false);
      
      // Refresh pending fees
      setPendingFees(prev => prev.map(f => {
        if (f.id === selectedFee.id) {
          return { ...f, amount_paid: newAmountPaid, status: newStatus };
        }
        return f;
      }).filter(f => f.status !== 'paid'));

    } catch (err: any) {
      toast.error('Failed to process payment');
    } finally {
      setIsSaving(false);
    }
  };

  const filteredFees = pendingFees.filter(fee => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      fee.student?.roll_number?.toLowerCase().includes(query) ||
      fee.student?.registration_number?.toLowerCase().includes(query) ||
      fee.student?.profile?.full_name?.toLowerCase().includes(query)
    );
  });

  const getFeeTypeLabel = (type: string) => {
    const types: Record<string, string> = {
      tuition: 'Tuition Fee',
      semester: 'Semester Fee',
      exam: 'Exam Fee',
      lab: 'Laboratory Fee',
      admission: 'Admission Fee',
      other: 'Other'
    };
    return types[type] || type;
  };

  return (
    <div className="min-h-screen bg-background">
      <Header userName={profile?.full_name} userRole="accountant" onLogout={handleLogout} />

      <main className="container mx-auto px-4 py-6 max-w-7xl">
        <div className="flex items-center gap-4 mb-6">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Receive Student Payment</h1>
            <p className="text-muted-foreground text-sm">Collect dues, issue receipts and reconcile balances</p>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6 glass-card">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Receipt className="w-5 h-5 text-primary" />
              Filter Records
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
              <SemesterSelector value={selectedSemester} onChange={setSelectedSemester} />
              <div className="md:col-span-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by student roll, reg, or name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Pending Fees Table */}
        <Card className="glass-card">
          <CardHeader>
            <CardTitle>Pending Dues & Invoices</CardTitle>
            <CardDescription>{filteredFees.length} outstanding invoice(s) found</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : !selectedTechnology ? (
              <div className="text-center py-8 text-muted-foreground">
                Please select a technology
              </div>
            ) : filteredFees.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No outstanding dues found for this batch
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Roll No</TableHead>
                    <TableHead>Fee Type</TableHead>
                    <TableHead>Total Due</TableHead>
                    <TableHead>Paid</TableHead>
                    <TableHead>Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredFees.map((fee) => {
                    const remaining = fee.amount_due - fee.amount_paid;
                    return (
                      <TableRow key={fee.id}>
                        <TableCell className="font-medium">
                          {fee.student?.profile?.full_name || 'N/A'}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-mono">{fee.student?.roll_number}</Badge>
                        </TableCell>
                        <TableCell>{getFeeTypeLabel(fee.fee?.fee_type)}</TableCell>
                        <TableCell className="font-mono">৳{fee.amount_due.toLocaleString()}</TableCell>
                        <TableCell className="text-emerald-600 font-mono">৳{fee.amount_paid.toLocaleString()}</TableCell>
                        <TableCell className="text-destructive font-medium font-mono">৳{remaining.toLocaleString()}</TableCell>
                        <TableCell>
                          <Badge variant={fee.status === 'partial' ? 'secondary' : 'destructive'}>
                            {fee.status === 'partial' ? 'Partial' : 'Unpaid'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button 
                            size="sm" 
                            onClick={() => openPaymentDialog(fee)}
                            className="gradient-primary text-primary-foreground"
                          >
                            <CreditCard className="w-4 h-4 mr-1" />
                            Collect Payment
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

        {/* Payment Dialog */}
        <Dialog open={isPaymentDialogOpen} onOpenChange={setIsPaymentDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Receive Payment Entry</DialogTitle>
            </DialogHeader>
            {selectedFee && (
              <div className="space-y-4 py-4">
                <div className="p-4 rounded-lg bg-muted">
                  <p className="font-medium">{selectedFee.student?.profile?.full_name}</p>
                  <p className="text-sm text-muted-foreground">Roll: {selectedFee.student?.roll_number}</p>
                  <p className="text-sm text-muted-foreground">{getFeeTypeLabel(selectedFee.fee?.fee_type)}</p>
                  <div className="mt-2 flex justify-between">
                    <span>Remaining Balance:</span>
                    <span className="font-bold text-destructive font-mono">
                      ৳{(selectedFee.amount_due - selectedFee.amount_paid).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Payment Amount (৳ BDT)</Label>
                  <Input
                    type="number"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    max={selectedFee.amount_due - selectedFee.amount_paid}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Payment Method</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      {paymentMethods.map(method => (
                        <SelectItem key={method.value} value={method.value}>
                          {method.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {paymentMethod !== 'cash' && (
                  <div className="space-y-2">
                    <Label>Transaction / Reference ID</Label>
                    <Input
                      placeholder="e.g. TrxID / Bank Deposit Slip No"
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsPaymentDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handlePayment} disabled={isSaving}>
                {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                Confirm Payment
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
};

export default PaymentEntry;