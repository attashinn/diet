import { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Pencil, Plus, Trash2, Loader2 } from 'lucide-react';
import { useFeeStructure, type FeeStructureRow } from '@/hooks/useFeeStructure';
import { useLateFineRules, type LateFineRule } from '@/hooks/useLateFineRules';
import { useTechnologies } from '@/hooks/useTechnologies';
import { formatBDT } from '@/lib/fees/calc';
import { toast } from 'sonner';

const FEE_TYPES = [
  { value: 'semester', label: 'Semester Fee' },
  { value: 'monthly', label: 'Monthly Tuition' },
  { value: 'admission', label: 'Admission Fee' },
  { value: 'midterm', label: 'Mid-term Exam' },
  { value: 'board_final', label: 'Board Final Exam' },
  { value: 'special_course', label: 'Special Course' },
  { value: 'custom', label: 'Custom Invoice' },
];

function FeeStructureEditor() {
  const { rows, loading, update } = useFeeStructure();
  const { technologies } = useTechnologies();
  const [editing, setEditing] = useState<FeeStructureRow | null>(null);
  const [saving, setSaving] = useState(false);

  const techName = (code: string) => technologies.find((t) => t.code === code)?.name || code;

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    const err = await update(editing.id, {
      admission_fee: Number(editing.admission_fee),
      lab_dev_fee: Number(editing.lab_dev_fee),
      board_registration_fee: Number(editing.board_registration_fee),
      semester_fee: Number(editing.semester_fee),
      monthly_fee: Number(editing.monthly_fee),
      midterm_fee: Number(editing.midterm_fee),
      special_course_total: Number(editing.special_course_total),
      special_course_installments: Number(editing.special_course_installments),
    });
    setSaving(false);
    if (err) return toast.error(err.message);
    toast.success('Fee structure updated successfully');
    setEditing(null);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Technology-Based Fee Schedules</CardTitle>
        <CardDescription>Configure standardized package components by diploma engineering technology</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-6 text-center"><Loader2 className="animate-spin h-5 w-5 inline" /></div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Technology</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead className="text-right">Admission</TableHead>
                  <TableHead className="text-right">Lab/Dev</TableHead>
                  <TableHead className="text-right">Board Reg</TableHead>
                  <TableHead className="text-right">Semester</TableHead>
                  <TableHead className="text-right">Monthly</TableHead>
                  <TableHead className="text-right">Mid-Term</TableHead>
                  <TableHead className="text-right">Special Course</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-sm font-medium">{r.technology_code} — {techName(r.technology_code)}</TableCell>
                    <TableCell>{r.fee_group}</TableCell>
                    <TableCell className="text-right font-mono">{formatBDT(r.admission_fee)}</TableCell>
                    <TableCell className="text-right font-mono">{formatBDT(r.lab_dev_fee)}</TableCell>
                    <TableCell className="text-right font-mono">{formatBDT(r.board_registration_fee)}</TableCell>
                    <TableCell className="text-right font-mono">{formatBDT(r.semester_fee)}</TableCell>
                    <TableCell className="text-right font-mono">{formatBDT(r.monthly_fee)}</TableCell>
                    <TableCell className="text-right font-mono">{formatBDT(r.midterm_fee)}</TableCell>
                    <TableCell className="text-right font-mono">{formatBDT(r.special_course_total)} ({r.special_course_installments} inst.)</TableCell>
                    <TableCell><Button variant="ghost" size="icon" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Edit Fee Structure</DialogTitle></DialogHeader>
          {editing && (
            <div className="grid grid-cols-2 gap-3">
              {([
                ['admission_fee', 'Admission Fee'],
                ['lab_dev_fee', 'Lab / Development'],
                ['board_registration_fee', 'Board Registration'],
                ['semester_fee', 'Semester Fee'],
                ['monthly_fee', 'Monthly Tuition'],
                ['midterm_fee', 'Mid-Term Exam'],
                ['special_course_total', 'Special Course Total'],
                ['special_course_installments', 'Installments Count'],
              ] as const).map(([k, label]) => (
                <div key={k} className="grid gap-1">
                  <Label>{label}</Label>
                  <Input type="number" value={editing[k] as number}
                    onChange={(e) => setEditing({ ...editing, [k]: Number(e.target.value) })} />
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function LateFineEditor() {
  const { rules, loading, upsert, remove } = useLateFineRules();
  const { technologies } = useTechnologies();
  const [editing, setEditing] = useState<Partial<LateFineRule> | null>(null);
  const [saving, setSaving] = useState(false);

  const techLabel = (c: string | null) => c ? `${c} — ${technologies.find(t=>t.code===c)?.name || ''}` : 'All Technologies (Default)';
  const ftLabel = (v: string) => FEE_TYPES.find(f=>f.value===v)?.label || v;

  const save = async () => {
    if (!editing?.fee_type || !editing?.fine_type) { toast.error('Please fill in required fields'); return; }
    setSaving(true);
    const err = await upsert(editing as LateFineRule);
    setSaving(false);
    if (err) return toast.error(err.message);
    toast.success('Late fine rule saved');
    setEditing(null);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Late Fine & Grace Period Rules</CardTitle>
          <CardDescription>Configure late fee penalty rates and grace period days</CardDescription>
        </div>
        <Button onClick={() => setEditing({ fine_type: 'flat', amount: 0, grace_days: 0, is_active: true, fee_type: 'monthly' })}>
          <Plus className="h-4 w-4 mr-1" />New Rule
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? <Loader2 className="animate-spin" /> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Technology</TableHead>
                <TableHead>Fee Head</TableHead>
                <TableHead>Fine Model</TableHead>
                <TableHead className="text-right">Penalty Rate</TableHead>
                <TableHead className="text-right">Grace Days</TableHead>
                <TableHead className="text-right">Max Cap</TableHead>
                <TableHead>Active</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-sm font-medium">{techLabel(r.technology_code)}</TableCell>
                  <TableCell>{ftLabel(r.fee_type)}</TableCell>
                  <TableCell>{r.fine_type === 'flat' ? 'Flat Fee' : 'Per Day'}</TableCell>
                  <TableCell className="text-right font-mono">{formatBDT(r.amount)}</TableCell>
                  <TableCell className="text-right font-mono">{r.grace_days}</TableCell>
                  <TableCell className="text-right font-mono">{r.max_fine ? formatBDT(r.max_fine) : '-'}</TableCell>
                  <TableCell>{r.is_active ? 'Yes' : 'No'}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => remove(r.id).then(()=>toast.success('Rule removed'))}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Late Fine Policy</DialogTitle></DialogHeader>
          {editing && (
            <div className="grid gap-3">
              <div className="grid gap-1">
                <Label>Technology</Label>
                <Select value={editing.technology_code ?? '__all__'} onValueChange={(v) => setEditing({ ...editing, technology_code: v === '__all__' ? null : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">All Technologies (Default)</SelectItem>
                    {technologies.map(t => <SelectItem key={t.code} value={t.code}>{t.code} — {t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1">
                  <Label>Fee Category</Label>
                  <Select value={editing.fee_type} onValueChange={(v) => setEditing({ ...editing, fee_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{FEE_TYPES.map(f=><SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1">
                  <Label>Fine Calculation</Label>
                  <Select value={editing.fine_type} onValueChange={(v) => setEditing({ ...editing, fine_type: v as 'flat' | 'per_day' })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="flat">Flat Amount</SelectItem>
                      <SelectItem value="per_day">Daily Rate</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-1"><Label>Amount (৳)</Label><Input type="number" value={editing.amount ?? 0} onChange={(e)=>setEditing({...editing, amount:Number(e.target.value)})} /></div>
                <div className="grid gap-1"><Label>Grace Days</Label><Input type="number" value={editing.grace_days ?? 0} onChange={(e)=>setEditing({...editing, grace_days:Number(e.target.value)})} /></div>
                <div className="grid gap-1"><Label>Max Fine Cap</Label><Input type="number" value={editing.max_fine ?? ''} onChange={(e)=>setEditing({...editing, max_fine: e.target.value===''? null : Number(e.target.value)})} /></div>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={!!editing.is_active} onCheckedChange={(v)=>setEditing({...editing, is_active:v})} />
                <Label>Active Rule</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Policy'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function BoardFinalEditor() {
  const { technologies } = useTechnologies();
  const [rows, setRows] = useState<Array<{ id?: string; technology_code: string; semester: number; academic_year: string; amount: number; due_date: string | null }>>([]);
  const [tech, setTech] = useState(''); const [sem, setSem] = useState('1'); const [year, setYear] = useState(String(new Date().getFullYear())); const [amount, setAmount] = useState(''); const [due, setDue] = useState('');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    const { supabase } = await import('@/integrations/supabase/client');
    const { data } = await supabase.from('board_final_exam_fees').select('*').order('semester');
    setRows((data ?? []) as typeof rows);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const add = async () => {
    if (!tech || !amount) return toast.error('Technology and amount are required');
    const { supabase } = await import('@/integrations/supabase/client');
    const { error } = await supabase.from('board_final_exam_fees').upsert({
      technology_code: tech, semester: Number(sem), academic_year: year, amount: Number(amount), due_date: due || null, is_active: true,
    }, { onConflict: 'technology_code,semester,academic_year' });
    if (error) return toast.error(error.message);
    toast.success('Board exam fee saved');
    setAmount(''); setDue('');
    load();
  };

  return (
    <Card>
      <CardHeader><CardTitle>BTEB Board Final Examination Fees</CardTitle><CardDescription>Set government board exam registration fees per semester</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid md:grid-cols-6 gap-2">
          <Select value={tech} onValueChange={setTech}><SelectTrigger><SelectValue placeholder="Technology" /></SelectTrigger><SelectContent>{technologies.map(t=><SelectItem key={t.code} value={t.code}>{t.code} — {t.name}</SelectItem>)}</SelectContent></Select>
          <Select value={sem} onValueChange={setSem}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[1,2,3,4,5,6,7,8].map(n=><SelectItem key={n} value={String(n)}>Semester {n}</SelectItem>)}</SelectContent></Select>
          <Input placeholder="Session Year" value={year} onChange={(e)=>setYear(e.target.value)} />
          <Input type="number" placeholder="Amount (৳)" value={amount} onChange={(e)=>setAmount(e.target.value)} />
          <Input type="date" value={due} onChange={(e)=>setDue(e.target.value)} />
          <Button onClick={add}><Plus className="h-4 w-4 mr-1" />Add Fee</Button>
        </div>
        {loading ? <Loader2 className="animate-spin" /> : (
          <Table>
            <TableHeader><TableRow><TableHead>Technology</TableHead><TableHead>Semester</TableHead><TableHead>Session</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Due Date</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.length===0 ? <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No records defined</TableCell></TableRow> :
                rows.map((r,i)=>(<TableRow key={i}><TableCell>{r.technology_code}</TableCell><TableCell>Semester {r.semester}</TableCell><TableCell>{r.academic_year}</TableCell><TableCell className="text-right font-mono">{formatBDT(r.amount)}</TableCell><TableCell>{r.due_date ?? '-'}</TableCell></TableRow>))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

export default function FeeStructureAdmin() {
  return (
    <DashboardLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">Fee Structures & Policies</h1>
          <p className="text-muted-foreground text-sm">Configure department fee tables, late fine policies, and BTEB board exam fees</p>
        </div>
        <Tabs defaultValue="structure">
          <TabsList>
            <TabsTrigger value="structure">Fee Schedule</TabsTrigger>
            <TabsTrigger value="fines">Late Fine Rules</TabsTrigger>
            <TabsTrigger value="board">Board Final Exam</TabsTrigger>
          </TabsList>
          <TabsContent value="structure" className="mt-4"><FeeStructureEditor /></TabsContent>
          <TabsContent value="fines" className="mt-4"><LateFineEditor /></TabsContent>
          <TabsContent value="board" className="mt-4"><BoardFinalEditor /></TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}