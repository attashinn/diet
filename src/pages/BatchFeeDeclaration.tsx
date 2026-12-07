import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, Save, Users, CalendarDays, Percent } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useFinanceOperations } from '@/hooks/useFinancePortal';
import { useProfile } from '@/hooks/useProfile';
import { useFees } from '@/hooks/useFees';
import { useStudents } from '@/hooks/useStudents';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useScholarships } from '@/hooks/useScholarships';
import { emitSync } from '@/lib/realtime-sync';
import { normalizeTechnologyCode } from '@/hooks/useSubjects';
import { supabase } from '@/integrations/supabase/client';
import DashboardLayout from '@/components/DashboardLayout';
import TechnologySelector from '@/components/TechnologySelector';
import SemesterSelector from '@/components/SemesterSelector';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';

const BatchFeeDeclaration = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();
  const { calculateWaiver } = useScholarships();
  const { bulkGenerateSemesterFees } = useFinanceOperations({ enabled: false });

  const [selectedTechnology, setSelectedTechnology] = useState('Computer Science and Technology');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [batch, setBatch] = useState('');
  const [deadline, setDeadline] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [selectedFeeIds, setSelectedFeeIds] = useState<string[]>([]);
  const [studentWaivers, setStudentWaivers] = useState<Record<string, number>>({});
  const [autoWaiverApplied, setAutoWaiverApplied] = useState(false);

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
  const { fees, loading: feesLoading } = useFees(technologyCode, selectedSemester);
  const { students } = useStudents(technologyCode, selectedSemester);

  const filteredStudents = batch
    ? students.filter(s => s.batch === batch)
    : students;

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

  const userRole = (profile?.role || 'admin') as 'teacher' | 'student' | 'admin' | 'accountant';

  const toggleFee = (feeId: string) => {
    setSelectedFeeIds(prev =>
      prev.includes(feeId) ? prev.filter(id => id !== feeId) : [...prev, feeId]
    );
  };

  const handleWaiverChange = (studentId: string, waiver: string) => {
    const val = parseFloat(waiver);
    if (!isNaN(val) && val >= 0 && val <= 100) {
      setStudentWaivers(prev => ({ ...prev, [studentId]: val }));
    }
  };

  const handleDeclare = async () => {
    if (selectedFeeIds.length === 0) {
      toast.error('Please select at least one fee head');
      return;
    }
    if (filteredStudents.length === 0) {
      toast.error('No enrolled students found for this selection');
      return;
    }

    setIsSaving(true);
    try {
      const selectedFees = fees.filter(f => selectedFeeIds.includes(f.id));
      const studentFeeRecords: any[] = [];

      for (const student of filteredStudents) {
        const waiver = studentWaivers[student.id] || 0;

        for (const fee of selectedFees) {
          const originalAmount = fee.amount;
          const waiverAmount = fee.fee_type === 'tuition'
            ? (originalAmount * waiver) / 100
            : 0;
          const netAmount = originalAmount - waiverAmount;

          studentFeeRecords.push({
            student_id: student.id,
            fee_id: fee.id,
            amount_due: netAmount,
            original_amount: originalAmount,
            waiver_percentage: fee.fee_type === 'tuition' ? waiver : 0,
            due_date: deadline || null,
            status: 'pending',
            amount_paid: 0,
          });
        }
      }

      // Deduplicate against already billed (student_id, fee_id) entries
      const stuIds = filteredStudents.map((s) => s.id);
      const { data: existingRows } = await supabase
        .from('student_fees')
        .select('student_id, fee_id')
        .in('student_id', stuIds)
        .in('fee_id', selectedFeeIds);

      const existingKeys = new Set(
        (existingRows || []).map((r) => `${r.student_id}:${r.fee_id}`),
      );
      const newRecords = studentFeeRecords.filter(
        (rec) => !existingKeys.has(`${rec.student_id}:${rec.fee_id}`),
      );

      if (newRecords.length === 0) {
        toast.info('All selected fees are already billed to these students');
        setIsSaving(false);
        return;
      }

      // Insert in batches of 100
      for (let i = 0; i < newRecords.length; i += 100) {
        const chunk = newRecords.slice(i, i + 100);
        const { error } = await supabase.from('student_fees').insert(chunk);
        if (error) throw error;
      }

      emitSync('fees');
      toast.success(
        `Declared ${newRecords.length} new invoice item(s) across ${filteredStudents.length} student(s)`,
      );

      setSelectedFeeIds([]);
      setStudentWaivers({});
      setAutoWaiverApplied(false);
    } catch (err: any) {
      console.error(err);
      toast.error('Failed to declare batch fees');
    } finally {
      setIsSaving(false);
    }
  };

  const getFeeTypeLabel = (type: string) => {
    const types: Record<string, string> = {
      tuition: 'Tuition Fee', 
      semester: 'Semester Fee', 
      exam: 'Exam Fee',
      midterm_exam: 'Mid-term Exam Fee', 
      final_exam: 'Final Exam Fee',
      lab: 'Laboratory Fee', 
      admission: 'Admission Fee', 
      other: 'Other Fees',
    };
    return types[type] || type;
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate(-1)}>
                <ArrowLeft className="w-4 h-4" />
              </Button>
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">Batch Fee Declaration</h1>
                <p className="text-muted-foreground text-sm">Issue collective invoices, structured semester packages, and merit waivers across batches</p>
              </div>
            </div>
            <Button
              variant="outline"
              disabled={isSaving}
              onClick={async () => {
                setIsSaving(true);
                try {
                  const res = await bulkGenerateSemesterFees(
                    technologyCode,
                    selectedSemester,
                    batch || null,
                  );
                  toast.success(
                    `Processed ${res.processed_students} student(s), created ${res.fees_created} new semester fee invoice(s)`,
                  );
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : 'Bulk generation failed');
                } finally {
                  setIsSaving(false);
                }
              }}
              data-testid="bulk-generate-semester-btn"
            >
              {isSaving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
              Bulk Generate Semester Package (Sem {selectedSemester})
            </Button>
          </div>

          {/* Filters */}
          <Card className="mb-6 glass-card">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg flex items-center gap-2">
                <Users className="w-5 h-5 text-primary" />
                Select Batch & Target Semester
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
                <SemesterSelector value={selectedSemester} onChange={setSelectedSemester} />
                <div className="space-y-1">
                  <Label className="text-xs">Batch (Optional)</Label>
                  <Input placeholder="e.g. 2025" value={batch} onChange={(e) => setBatch(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs flex items-center gap-1">
                    <CalendarDays className="w-3 h-3" /> Due Date
                  </Label>
                  <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Fee Selection */}
          <Card className="mb-6 glass-card">
            <CardHeader>
              <CardTitle className="text-lg">Select Applicable Fee Heads</CardTitle>
              <CardDescription>Select the fee components to invoice to this batch</CardDescription>
            </CardHeader>
            <CardContent>
              {feesLoading ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                </div>
              ) : !selectedTechnology ? (
                <p className="text-center text-muted-foreground py-4">Please select a department</p>
              ) : fees.length === 0 ? (
                <p className="text-center text-muted-foreground py-4">No fee structures defined for this department & semester</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {fees.map(fee => (
                    <div
                      key={fee.id}
                      className={`p-4 rounded-lg border cursor-pointer transition-all ${
                        selectedFeeIds.includes(fee.id)
                          ? 'border-primary bg-primary/5 ring-1 ring-primary'
                          : 'border-border hover:border-primary/50'
                      }`}
                      onClick={() => toggleFee(fee.id)}
                    >
                      <div className="flex items-center gap-3">
                        <Checkbox checked={selectedFeeIds.includes(fee.id)} />
                        <div>
                          <p className="font-medium">{getFeeTypeLabel(fee.fee_type)}</p>
                          <p className="text-sm text-muted-foreground">{fee.description || ''}</p>
                          <p className="text-lg font-bold text-primary mt-1 font-mono">৳{fee.amount.toLocaleString()}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Student Waiver Configuration */}
          {filteredStudents.length > 0 && selectedFeeIds.length > 0 && (
            <Card className="mb-6 glass-card">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Percent className="w-5 h-5 text-primary" />
                      Individual Student Waivers
                    </CardTitle>
                    <CardDescription>
                      Apply custom scholarship discounts (percentage applies to tuition fee)
                    </CardDescription>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const waivers: Record<string, number> = {};
                      filteredStudents.forEach(student => {
                        if (student.admission_gpa && student.admission_gpa > 0) {
                          const waiver = calculateWaiver(student.admission_gpa, Boolean(student.is_golden_a_plus));
                          if (waiver > 0) waivers[student.id] = waiver;
                        }
                      });
                      setStudentWaivers(prev => ({ ...prev, ...waivers }));
                      setAutoWaiverApplied(true);
                      const count = Object.keys(waivers).length;
                      if (count > 0) {
                        toast.success(`Automatically applied GPA waivers for ${count} students`);
                      } else {
                        toast.info('No students with admission GPA records found');
                      }
                    }}
                    disabled={autoWaiverApplied}
                  >
                    {autoWaiverApplied ? '✓ Auto-Waivers Applied' : 'Auto Apply from SSC GPA'}
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Roll No</TableHead>
                      <TableHead>SSC GPA</TableHead>
                      <TableHead>Waiver %</TableHead>
                      <TableHead className="text-right">Net Tuition Due</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStudents.map(student => {
                      const waiver = studentWaivers[student.id] || 0;
                      const tuitionFee = fees.find(f => selectedFeeIds.includes(f.id) && f.fee_type === 'tuition');
                      const netTuition = tuitionFee ? tuitionFee.amount - (tuitionFee.amount * waiver / 100) : 0;

                      return (
                        <TableRow key={student.id}>
                          <TableCell className="font-medium">
                            {student.profile?.full_name || 'N/A'}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-mono">{student.roll_number}</Badge>
                          </TableCell>
                          <TableCell>
                            {student.admission_gpa ? (
                              <Badge variant="secondary" className="font-mono">{student.admission_gpa.toFixed(2)}</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">N/A</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              className="w-24"
                              min="0"
                              max="100"
                              placeholder="0"
                              value={studentWaivers[student.id] || ''}
                              onChange={(e) => handleWaiverChange(student.id, e.target.value)}
                            />
                          </TableCell>
                          <TableCell className="text-right font-medium font-mono">
                            {tuitionFee ? (
                              <span className={waiver > 0 ? 'text-emerald-600' : ''}>
                                ৳{netTuition.toLocaleString()}
                                {waiver > 0 && (
                                  <span className="text-xs text-muted-foreground ml-1">
                                    (-{waiver}%)
                                  </span>
                                )}
                              </span>
                            ) : '-'}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* Summary & Declare Button */}
          {selectedFeeIds.length > 0 && filteredStudents.length > 0 && (
            <Card className="glass-card border-primary/20">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{filteredStudents.length}</span> student(s) ×{' '}
                      <span className="font-medium text-foreground">{selectedFeeIds.length}</span> fee head(s)
                    </p>
                    {deadline && (
                      <p className="text-xs text-muted-foreground">
                        Payment Due Date: {new Date(deadline).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                  <Button
                    size="lg"
                    className="gradient-primary text-primary-foreground"
                    onClick={handleDeclare}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-5 h-5 mr-2" />
                    )}
                    Declare & Issue Invoices
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
      </div>
    </DashboardLayout>
  );
};

export default BatchFeeDeclaration;