import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Edit2, Loader2, Save, DollarSign } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useFees, Fee } from '@/hooks/useFees';
import { useTechnologies } from '@/hooks/useTechnologies';
import { normalizeTechnologyCode } from '@/hooks/useSubjects';
import Header from '@/components/Header';
import TechnologySelector from '@/components/TechnologySelector';
import SemesterSelector from '@/components/SemesterSelector';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

const feeTypes = [
  { value: 'tuition', label: 'Tuition Fee' },
  { value: 'semester', label: 'Semester Fee' },
  { value: 'exam', label: 'Exam Fee' },
  { value: 'midterm_exam', label: 'Mid-term Exam Fee' },
  { value: 'final_exam', label: 'Final Exam Fee' },
  { value: 'lab', label: 'Laboratory Fee' },
  { value: 'admission', label: 'Admission Fee' },
  { value: 'other', label: 'Other Fees' },
];

const FeeManagement = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { role: userRole } = useUserRole(user?.id);
  const { technologies } = useTechnologies();

  const [selectedTechnology, setSelectedTechnology] = useState('Computer Science and Technology');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingFee, setEditingFee] = useState<Fee | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form state
  const [feeType, setFeeType] = useState('tuition');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [academicYear, setAcademicYear] = useState('2025-2026');
  const [batch, setBatch] = useState('');
  const [deadline, setDeadline] = useState('');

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
  const { fees, loading, createFee, updateFee } = useFees(technologyCode, selectedSemester);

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

  const resetForm = () => {
    setFeeType('tuition');
    setAmount('');
    setDescription('');
    setAcademicYear('2025-2026');
    setBatch('');
    setDeadline('');
    setEditingFee(null);
  };

  const openEditDialog = (fee: Fee) => {
    setEditingFee(fee);
    setFeeType(fee.fee_type);
    setAmount(fee.amount.toString());
    setDescription(fee.description || '');
    setAcademicYear(fee.academic_year || '2025-2026');
    setBatch(fee.batch || '');
    setDeadline(fee.deadline || '');
    setIsDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!technologyCode || !amount) {
      toast.error('Please fill in required fields');
      return;
    }

    setIsSaving(true);

    const feeData = {
      technology_code: technologyCode,
      semester: selectedSemester,
      fee_type: feeType,
      amount: parseFloat(amount),
      description: description || null,
      academic_year: academicYear || null,
      batch: batch || null,
      deadline: deadline || null,
      is_active: true
    };

    let result;
    if (editingFee) {
      result = await updateFee(editingFee.id, feeData);
    } else {
      result = await createFee(feeData);
    }

    if (result.error) {
      toast.error('Failed to save fee structure');
    } else {
      toast.success(editingFee ? 'Fee structure updated' : 'Fee structure added successfully');
      setIsDialogOpen(false);
      resetForm();
    }

    setIsSaving(false);
  };

  const getFeeTypeLabel = (type: string) => {
    return feeTypes.find(t => t.value === type)?.label || type;
  };

  return (
    <div className="min-h-screen bg-background">
      <Header 
        userName={profile?.full_name} 
        userRole={userRole === 'accountant' ? 'accountant' : 'admin'} 
        onLogout={handleLogout} 
      />

      <main className="container mx-auto px-4 py-6 max-w-7xl">
        <div className="flex items-center gap-4 mb-6">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Fee Structure Management</h1>
            <p className="text-muted-foreground text-sm">Configure standard fees by technology and semester</p>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6 glass-card">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-primary" />
              Filter by Department & Semester
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
              <SemesterSelector value={selectedSemester} onChange={setSelectedSemester} />
              <Dialog open={isDialogOpen} onOpenChange={(open) => {
                setIsDialogOpen(open);
                if (!open) resetForm();
              }}>
                <DialogTrigger asChild>
                  <Button className="gradient-primary text-primary-foreground h-10">
                    <Plus className="w-4 h-4 mr-2" />
                    Add New Fee
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{editingFee ? 'Edit Fee Structure' : 'Add New Fee Structure'}</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label>Fee Category</Label>
                      <Select value={feeType} onValueChange={setFeeType}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-popover">
                          {feeTypes.map(type => (
                            <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>Amount (৳ BDT)</Label>
                      <Input
                        type="number"
                        placeholder="e.g. 5000"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Description</Label>
                      <Input
                        placeholder="Fee description or remarks"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Academic Session</Label>
                        <Input
                          placeholder="2025-2026"
                          value={academicYear}
                          onChange={(e) => setAcademicYear(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Batch (Optional)</Label>
                        <Input
                          placeholder="e.g. 2025"
                          value={batch}
                          onChange={(e) => setBatch(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Payment Due Date (Optional)</Label>
                      <Input
                        type="date"
                        value={deadline}
                        onChange={(e) => setDeadline(e.target.value)}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                      Cancel
                    </Button>
                    <Button onClick={handleSubmit} disabled={isSaving}>
                      {isSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                      Save Fee
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </CardContent>
        </Card>

        {/* Fees Table */}
        <Card className="glass-card">
          <CardHeader>
            <CardTitle>Fee Schedules</CardTitle>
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
            ) : fees.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No fee records found for this selection. Click "Add New Fee" to define one.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Academic Year</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead>Deadline</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {fees.map((fee) => (
                    <TableRow key={fee.id}>
                      <TableCell>
                        <Badge variant="outline">{getFeeTypeLabel(fee.fee_type)}</Badge>
                      </TableCell>
                      <TableCell>{fee.description || '-'}</TableCell>
                      <TableCell className="font-medium font-mono">৳{fee.amount.toLocaleString()}</TableCell>
                      <TableCell>{fee.academic_year || '-'}</TableCell>
                      <TableCell>{fee.batch || 'All'}</TableCell>
                      <TableCell>
                        {fee.deadline ? new Date(fee.deadline).toLocaleDateString() : '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" onClick={() => openEditDialog(fee)}>
                          <Edit2 className="w-4 h-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default FeeManagement;