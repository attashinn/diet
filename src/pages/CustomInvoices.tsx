import { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useCustomInvoices } from '@/hooks/useCustomInvoices';
import { formatBDT } from '@/lib/fees/calc';
import { toast } from 'sonner';

const CATEGORIES = [
  { value: 'picnic', label: 'Picnic' },
  { value: 'tour', label: 'Study Tour' },
  { value: 'workshop', label: 'Workshop / Training' },
  { value: 'seminar', label: 'Seminar' },
  { value: 'other', label: 'Other Activities' },
];

interface StudentLite { id: string; roll_number: string; technology: string; semester: number | null; profile: { full_name: string } | null; }

export default function CustomInvoices() {
  const { technologies } = useTechnologies();
  const { invoices, createAndAssign } = useCustomInvoices();

  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<'picnic' | 'tour' | 'workshop' | 'seminar' | 'other'>('picnic');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [tech, setTech] = useState<string>('__all__');
  const [sem, setSem] = useState<string>('__all__');

  const [students, setStudents] = useState<StudentLite[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [loadingS, setLoadingS] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      setLoadingS(true);
      let q = supabase
        .from('students')
        .select('id, roll_number, technology, semester, profile:profiles!students_profile_id_fkey(full_name)')
        .or('is_deleted.eq.false,is_deleted.is.null')
        .limit(500);
      if (tech !== '__all__') q = q.eq('technology', tech);
      if (sem !== '__all__') q = q.eq('semester', Number(sem));
      const { data } = await q;
      setStudents((data ?? []) as unknown as StudentLite[]);
      setPicked(new Set((data ?? []).map((s: { id: string }) => s.id)));
      setLoadingS(false);
    })();
  }, [tech, sem]);

  const submit = async () => {
    if (!title || !amount) return toast.error('Title and amount are required');
    if (picked.size === 0) return toast.error('Please select at least one student');
    setSaving(true);
    const res = await createAndAssign({
      title, description: desc || null, category, amount: Number(amount), due_date: due || null,
      technology_code: tech === '__all__' ? null : tech, semester: sem === '__all__' ? null : Number(sem), batch: null,
    }, Array.from(picked));
    setSaving(false);
    if (!res.ok) return toast.error(res.error || 'Failed to create invoice');
    toast.success(`Custom invoice assigned to ${res.assigned} student(s)`);
    setTitle(''); setDesc(''); setAmount(''); setDue('');
  };

  const toggle = (id: string) => {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id); else n.add(id);
    setPicked(n);
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold">Custom Invoices & On-Demand Charges</h1>
          <p className="text-muted-foreground text-sm">Issue special event bills for study tours, seminars, lab workshops, and extras</p>
        </div>

        <Card>
          <CardHeader><CardTitle>Create New On-Demand Invoice</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid md:grid-cols-3 gap-3">
              <div className="grid gap-1"><Label>Invoice Title</Label><Input placeholder="e.g. Annual Study Tour 2025" value={title} onChange={(e)=>setTitle(e.target.value)} /></div>
              <div className="grid gap-1"><Label>Category</Label>
                <Select value={category} onValueChange={(v)=>setCategory(v as typeof category)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map(c=><SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-1"><Label>Amount (৳ BDT)</Label><Input type="number" placeholder="e.g. 1500" value={amount} onChange={(e)=>setAmount(e.target.value)} /></div>
              <div className="grid gap-1"><Label>Payment Due Date</Label><Input type="date" value={due} onChange={(e)=>setDue(e.target.value)} /></div>
              <div className="grid gap-1"><Label>Filter by Technology</Label>
                <Select value={tech} onValueChange={setTech}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">All Technologies</SelectItem>
                    {technologies.map(t=><SelectItem key={t.code} value={t.code}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1"><Label>Filter by Semester</Label>
                <Select value={sem} onValueChange={setSem}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">All Semesters</SelectItem>
                    {[1,2,3,4,5,6,7,8].map(n=><SelectItem key={n} value={String(n)}>Semester {n}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1"><Label>Description & Details</Label><Textarea placeholder="Details regarding the event or fee breakdown..." value={desc} onChange={(e)=>setDesc(e.target.value)} rows={2} /></div>

            <Card className="mt-3">
              <CardHeader className="py-3"><CardTitle className="text-base">Selected Recipients ({picked.size}/{students.length})</CardTitle></CardHeader>
              <CardContent className="max-h-72 overflow-y-auto">
                {loadingS ? <Loader2 className="animate-spin" /> : (
                  <Table>
                    <TableHeader><TableRow><TableHead className="w-10"></TableHead><TableHead>Student Name</TableHead><TableHead>Roll No</TableHead><TableHead>Technology</TableHead><TableHead>Semester</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {students.map(s=>(
                        <TableRow key={s.id}>
                          <TableCell><Checkbox checked={picked.has(s.id)} onCheckedChange={()=>toggle(s.id)} /></TableCell>
                          <TableCell>{s.profile?.full_name || '-'}</TableCell>
                          <TableCell className="font-mono">{s.roll_number}</TableCell>
                          <TableCell className="text-sm">{s.technology}</TableCell>
                          <TableCell>{s.semester ? `Semester ${s.semester}` : '-'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Button onClick={submit} disabled={saving}><Plus className="h-4 w-4 mr-1" />{saving?'Processing...':'Create & Assign Invoices'}</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Previous Invoices</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader><TableRow><TableHead>Title</TableHead><TableHead>Category</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Due Date</TableHead><TableHead>Created Date</TableHead></TableRow></TableHeader>
              <TableBody>
                {invoices.length===0 ? <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No custom invoices created yet</TableCell></TableRow> :
                  invoices.map(i=>(<TableRow key={i.id}><TableCell className="font-medium">{i.title}</TableCell><TableCell>{CATEGORIES.find(c=>c.value===i.category)?.label}</TableCell><TableCell className="text-right font-mono">{formatBDT(i.amount)}</TableCell><TableCell>{i.due_date ?? '-'}</TableCell><TableCell>{new Date(i.created_at).toLocaleDateString()}</TableCell></TableRow>))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}