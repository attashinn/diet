import { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Award, Building2, Loader2, Pencil, Plus, ReceiptText, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useFeePolicy } from '@/hooks/useFinancePortal';
import { useFeeStructure, type FeeStructureRow } from '@/hooks/useFeeStructure';
import { useLateFineRules, type LateFineRule } from '@/hooks/useLateFineRules';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useUserRole } from '@/hooks/useUserRole';
import { supabase } from '@/integrations/supabase/client';
import { formatBDT } from '@/lib/fees/calc';
import { canPerformFinanceAction, type FeePolicyConfig } from '@/lib/finance-utils';
import { DIET_BANK_INFO } from '@/lib/pdf/receipt';
import { toast } from 'sonner';

const FEE_TYPES = [
  { value: 'semester', label: 'Semester Fee' },
  { value: 'monthly', label: 'Monthly Tuition' },
  { value: 'admission', label: 'Admission Fee' },
  { value: 'midterm', label: 'Mid-term Exam' },
  { value: 'board_final', label: 'Board Final Exam' },
  { value: 'special_course', label: 'Skill Practice' },
  { value: 'custom', label: 'Custom Invoice' },
];

function FeeStructureEditor({ canEdit }: { canEdit: boolean }) {
  const { rows, loading, update } = useFeeStructure();
  const { technologies } = useTechnologies();
  const [editing, setEditing] = useState<FeeStructureRow | null>(null);
  const [saving, setSaving] = useState(false);

  const techName = (code: string) => technologies.find((t) => t.code === code)?.name || code;

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    const adm = Number(editing.admission_fee);
    const lab = Number(editing.lab_dev_fee);
    const board = Number(editing.board_registration_fee);
    const sem = Number(editing.semester_fee);
    const mon = Number(editing.monthly_fee);
    const sc = Number(editing.special_course_total);
    const computedPackage = adm + lab + board + sem * 8 + mon * 48 + sc;

    const err = await update(editing.id, {
      admission_fee: adm,
      lab_dev_fee: lab,
      board_registration_fee: board,
      semester_fee: sem,
      monthly_fee: mon,
      midterm_fee: Number(editing.midterm_fee),
      special_course_total: sc,
      special_course_installments: Number(editing.special_course_installments),
      total_package: computedPackage,
    });
    setSaving(false);
    if (err) return toast.error(err.message);
    toast.success('Fee structure updated successfully');
    setEditing(null);
  };

  return (
    <Card className="surface-card">
      <CardHeader>
        <CardTitle className="text-base font-semibold">Technology-Based Fee Schedules</CardTitle>
        <CardDescription className="text-xs">
          DIET 4-year (8 semester) diploma package structure by engineering technology
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-6 text-center"><Loader2 className="animate-spin h-5 w-5 inline text-primary" /></div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="text-xs">Technology</TableHead>
                  <TableHead className="text-xs">Group</TableHead>
                  <TableHead className="text-right text-xs">Admission</TableHead>
                  <TableHead className="text-right text-xs">Lab/Lib/Dev</TableHead>
                  <TableHead className="text-right text-xs">Board Reg</TableHead>
                  <TableHead className="text-right text-xs">Semester (×8)</TableHead>
                  <TableHead className="text-right text-xs">Monthly (×48)</TableHead>
                  <TableHead className="text-right text-xs">Skill Practice</TableHead>
                  <TableHead className="text-right text-xs">Total Package</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-sm font-medium">{r.technology_code} — {techName(r.technology_code)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-xs">Group {r.fee_group}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">{formatBDT(r.admission_fee)}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{formatBDT(r.lab_dev_fee)}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{formatBDT(r.board_registration_fee)}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{formatBDT(r.semester_fee)}</TableCell>
                    <TableCell className="text-right font-mono text-xs">{formatBDT(r.monthly_fee)}</TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {formatBDT(r.special_course_total)} ({r.special_course_installments} inst.)
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold text-primary">
                      {formatBDT(r.total_package)}
                    </TableCell>
                    <TableCell>
                      {canEdit && (
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(r)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>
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
                ['lab_dev_fee', 'Lab / Library / Dev'],
                ['board_registration_fee', 'Board Registration'],
                ['semester_fee', 'Semester Fee (per sem)'],
                ['monthly_fee', 'Monthly Tuition (per mo)'],
                ['midterm_fee', 'Mid-Term Exam'],
                ['special_course_total', 'Skill Practice Total'],
                ['special_course_installments', 'Installments Count'],
              ] as const).map(([k, label]) => (
                <div key={k} className="grid gap-1">
                  <Label className="text-xs">{label}</Label>
                  <Input
                    type="number"
                    value={editing[k] as number}
                    onChange={(e) => setEditing({ ...editing, [k]: Number(e.target.value) })}
                  />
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

interface ScholarshipRow {
  id?: string;
  name: string;
  name_bn: string;
  min_gpa: number;
  max_gpa: number;
  waiver_percentage: number;
  description: string | null;
  is_active: boolean;
}

function MeritScholarshipEditor({ canEdit }: { canEdit: boolean }) {
  const [rows, setRows] = useState<ScholarshipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<ScholarshipRow | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('scholarships')
      .select('*')
      .order('waiver_percentage');
    if (error) toast.error(error.message);
    setRows((data ?? []) as ScholarshipRow[]);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    if (!editing?.name?.trim()) {
      toast.error('Tier name is required');
      return;
    }
    setSaving(true);
    const payload = {
      name: editing.name.trim(),
      name_bn: editing.name_bn.trim() || editing.name.trim(),
      min_gpa: Number(editing.min_gpa),
      max_gpa: Number(editing.max_gpa),
      waiver_percentage: Number(editing.waiver_percentage),
      description: editing.description?.trim() || null,
      is_active: Boolean(editing.is_active),
    };
    const { error } = editing.id
      ? await supabase.from('scholarships').update(payload).eq('id', editing.id)
      : await supabase.from('scholarships').insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success('Scholarship tier saved');
    setEditing(null);
    load();
  };

  const remove = async (id?: string) => {
    if (!id) return;
    const { error } = await supabase.from('scholarships').delete().eq('id', id);
    if (error) return toast.error(error.message);
    toast.success('Scholarship tier removed');
    load();
  };

  return (
    <Card className="surface-card">
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Award className="w-4 h-4 text-primary" />
            DIET Merit Scholarship Tiers (SSC GPA)
          </CardTitle>
          <CardDescription className="text-xs mt-0.5">
            Automatically applied to student monthly tuition fees when enrolled with SSC GPA / Golden A+
          </CardDescription>
        </div>
        {canEdit && (
          <Button
            size="sm"
            className="h-8 text-xs"
            onClick={() =>
              setEditing({
                name: '',
                name_bn: '',
                min_gpa: 3.5,
                max_gpa: 3.99,
                waiver_percentage: 15,
                description: '',
                is_active: true,
              })
            }
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            New Tier
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="py-6 text-center"><Loader2 className="animate-spin h-5 w-5 inline text-primary" /></div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="text-xs">Tier Name</TableHead>
                <TableHead className="text-xs">Bangla Label</TableHead>
                <TableHead className="text-xs">GPA Range</TableHead>
                <TableHead className="text-right text-xs">Tuition Waiver</TableHead>
                <TableHead className="text-xs">Status</TableHead>
                <TableHead className="text-right text-xs">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="text-sm font-medium">{r.name}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.name_bn}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {Number(r.min_gpa).toFixed(2)} – {Number(r.max_gpa).toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge
                      variant="outline"
                      className={
                        r.waiver_percentage >= 50
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20 font-mono'
                          : 'bg-primary/10 text-primary border-primary/20 font-mono'
                      }
                    >
                      {r.waiver_percentage}%
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">{r.is_active ? 'Active' : 'Inactive'}</TableCell>
                  <TableCell className="text-right">
                    {canEdit && (
                      <>
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(r)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => remove(r.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-6 text-xs">
                    No scholarship tiers defined
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editing?.id ? 'Edit Scholarship Tier' : 'New Scholarship Tier'}</DialogTitle></DialogHeader>
          {editing && (
            <div className="grid gap-3 py-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1">
                  <Label className="text-xs">Tier Name (English) *</Label>
                  <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Golden A+" />
                </div>
                <div className="grid gap-1">
                  <Label className="text-xs">Bangla Label</Label>
                  <Input value={editing.name_bn} onChange={(e) => setEditing({ ...editing, name_bn: e.target.value })} placeholder="গোল্ডেন এ+" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-1">
                  <Label className="text-xs">Min GPA</Label>
                  <Input type="number" step="0.01" min="0" max="5" value={editing.min_gpa} onChange={(e) => setEditing({ ...editing, min_gpa: Number(e.target.value) })} />
                </div>
                <div className="grid gap-1">
                  <Label className="text-xs">Max GPA</Label>
                  <Input type="number" step="0.01" min="0" max="5" value={editing.max_gpa} onChange={(e) => setEditing({ ...editing, max_gpa: Number(e.target.value) })} />
                </div>
                <div className="grid gap-1">
                  <Label className="text-xs">Waiver %</Label>
                  <Input type="number" min="0" max="100" value={editing.waiver_percentage} onChange={(e) => setEditing({ ...editing, waiver_percentage: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Description</Label>
                <Input value={editing.description ?? ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Switch checked={!!editing.is_active} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} />
                <Label className="text-xs">Active</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Tier'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

interface FeeHeadRow {
  id?: string;
  name: string;
  name_bn: string;
  category: 'admission' | 'recurring' | 'exam' | 'miscellaneous';
  display_order: number;
  is_active: boolean;
}

function BankSlipFeeHeadsEditor() {
  const [rows, setRows] = useState<FeeHeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<FeeHeadRow | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('fee_heads')
      .select('*')
      .order('display_order');
    if (error) toast.error(error.message);
    setRows((data ?? []) as FeeHeadRow[]);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const save = async () => {
    if (!editing?.name?.trim()) return toast.error('Fee head name is required');
    setSaving(true);
    const payload = {
      name: editing.name.trim(),
      name_bn: editing.name_bn.trim() || editing.name.trim(),
      category: editing.category,
      display_order: Number(editing.display_order) || rows.length + 1,
      is_active: Boolean(editing.is_active),
    };
    const { error } = editing.id
      ? await supabase.from('fee_heads').update(payload).eq('id', editing.id)
      : await supabase.from('fee_heads').insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success('Fee head saved');
    setEditing(null);
    load();
  };

  return (
    <div className="space-y-4">
      <Card className="surface-card">
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-primary/[0.08] border border-primary/20 flex items-center justify-center">
              <Building2 className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">{DIET_BANK_INFO.instituteName}</p>
              <p className="text-xs text-muted-foreground font-mono">
                Institute Code: {DIET_BANK_INFO.instituteCode} • Bank A/C: {DIET_BANK_INFO.accountNumber} • {DIET_BANK_INFO.website}
              </p>
            </div>
          </div>
          <Badge variant="outline" className="text-xs font-mono">Bank & Office Deposit Slip Heads</Badge>
        </CardContent>
      </Card>

      <Card className="surface-card">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <ReceiptText className="w-4 h-4 text-primary" />
              Official Bank Deposit Slip Fee Heads ({rows.length})
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              18 official DIET payment categories matching the Bank / Office / Student deposit slip
            </CardDescription>
          </div>
          <Button
            size="sm"
            className="h-8 text-xs"
            onClick={() =>
              setEditing({
                name: '',
                name_bn: '',
                category: 'miscellaneous',
                display_order: rows.length + 1,
                is_active: true,
              })
            }
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Add Fee Head
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-6 text-center"><Loader2 className="animate-spin h-5 w-5 inline text-primary" /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="w-14 text-xs">SL</TableHead>
                  <TableHead className="text-xs">Description</TableHead>
                  <TableHead className="text-xs">Bangla Label</TableHead>
                  <TableHead className="text-xs">Category</TableHead>
                  <TableHead className="text-xs">Status</TableHead>
                  <TableHead className="text-right text-xs">Edit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">{r.display_order}</TableCell>
                    <TableCell className="text-sm font-medium">{r.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.name_bn}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs capitalize">{r.category}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{r.is_active ? 'Active' : 'Inactive'}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(r)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editing?.id ? 'Edit Fee Head' : 'New Fee Head'}</DialogTitle></DialogHeader>
          {editing && (
            <div className="grid gap-3 py-2">
              <div className="grid gap-1">
                <Label className="text-xs">Description (English) *</Label>
                <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Bangla Label</Label>
                <Input value={editing.name_bn} onChange={(e) => setEditing({ ...editing, name_bn: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1">
                  <Label className="text-xs">Category</Label>
                  <Select value={editing.category} onValueChange={(v) => setEditing({ ...editing, category: v as FeeHeadRow['category'] })}>
                    <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admission">Admission</SelectItem>
                      <SelectItem value="recurring">Recurring</SelectItem>
                      <SelectItem value="exam">Exam</SelectItem>
                      <SelectItem value="miscellaneous">Miscellaneous</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1">
                  <Label className="text-xs">Slip SL Order</Label>
                  <Input type="number" value={editing.display_order} onChange={(e) => setEditing({ ...editing, display_order: Number(e.target.value) })} />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Switch checked={!!editing.is_active} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} />
                <Label className="text-xs">Active</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save Fee Head'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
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
    <Card className="surface-card">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base font-semibold">Late Fine & Grace Period Rules</CardTitle>
          <CardDescription className="text-xs">Configure late fee penalty rates and grace period days</CardDescription>
        </div>
        <Button size="sm" className="h-8 text-xs" onClick={() => setEditing({ fine_type: 'flat', amount: 0, grace_days: 0, is_active: true, fee_type: 'monthly' })}>
          <Plus className="h-3.5 w-3.5 mr-1.5" />New Rule
        </Button>
      </CardHeader>
      <CardContent>
        {loading ? <Loader2 className="animate-spin" /> : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="text-xs">Technology</TableHead>
                <TableHead className="text-xs">Fee Head</TableHead>
                <TableHead className="text-xs">Fine Model</TableHead>
                <TableHead className="text-right text-xs">Penalty Rate</TableHead>
                <TableHead className="text-right text-xs">Grace Days</TableHead>
                <TableHead className="text-right text-xs">Max Cap</TableHead>
                <TableHead className="text-xs">Active</TableHead>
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
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => remove(r.id).then(()=>toast.success('Rule removed'))}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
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
    const { data } = await supabase.from('board_final_exam_fees').select('*').order('semester');
    setRows((data ?? []) as typeof rows);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const add = async () => {
    if (!tech || !amount) return toast.error('Technology and amount are required');
    const { error } = await supabase.from('board_final_exam_fees').upsert({
      technology_code: tech, semester: Number(sem), academic_year: year, amount: Number(amount), due_date: due || null, is_active: true,
    }, { onConflict: 'technology_code,semester,academic_year' });
    if (error) return toast.error(error.message);
    toast.success('Board exam fee saved');
    setAmount(''); setDue('');
    load();
  };

  return (
    <Card className="surface-card">
      <CardHeader><CardTitle className="text-base font-semibold">BTEB Board Final Examination Fees</CardTitle><CardDescription className="text-xs">Set government board exam registration fees per semester</CardDescription></CardHeader>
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
            <TableHeader><TableRow className="bg-muted/30"><TableHead className="text-xs">Technology</TableHead><TableHead className="text-xs">Semester</TableHead><TableHead className="text-xs">Session</TableHead><TableHead className="text-right text-xs">Amount</TableHead><TableHead className="text-xs">Due Date</TableHead></TableRow></TableHeader>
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

function InstitutionalPolicyEditor({ canEdit }: { canEdit: boolean }) {
  const { policy, loading, updatePolicy } = useFeePolicy();
  const [form, setForm] = useState<FeePolicyConfig>(policy);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(policy);
  }, [policy]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updatePolicy(form);
      toast.success('Institutional fee policy saved');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save fee policy');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="surface-card">
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-primary" />
            Institutional Fee, Portal & Examination Policies
          </CardTitle>
          <CardDescription className="text-xs mt-0.5">
            Configure billing due dates, examination fee clearance thresholds, student marks locks, and Accountant delegation rules.
          </CardDescription>
        </div>
        <Badge variant={canEdit ? 'default' : 'secondary'}>
          {canEdit ? 'Admin Configurable' : 'Read Only (Admin Managed)'}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-5">
        {loading ? (
          <div className="py-6 text-center"><Loader2 className="animate-spin h-5 w-5 inline text-primary" /></div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="grid gap-1">
                <Label className="text-xs">Semester Fee Due Day (1–28)</Label>
                <Input
                  type="number"
                  min={1}
                  max={28}
                  disabled={!canEdit}
                  value={form.semester_fee_due_day}
                  onChange={(e) => setForm((p) => ({ ...p, semester_fee_due_day: Number(e.target.value) }))}
                />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Monthly Tuition Due Day (1–28)</Label>
                <Input
                  type="number"
                  min={1}
                  max={28}
                  disabled={!canEdit}
                  value={form.monthly_fee_due_day}
                  onChange={(e) => setForm((p) => ({ ...p, monthly_fee_due_day: Number(e.target.value) }))}
                />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Default Board Final Fee (৳)</Label>
                <Input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={form.default_board_final_fee}
                  onChange={(e) => setForm((p) => ({ ...p, default_board_final_fee: Number(e.target.value) }))}
                />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Max Allowed Due for Exams (৳)</Label>
                <Input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={form.exam_clearance_max_allowed_due}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, exam_clearance_max_allowed_due: Number(e.target.value) }))
                  }
                  data-testid="policy-exam-max-due"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
              <label className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
                <div>
                  <div className="text-sm font-medium">Restrict Marks on Overdue Fees</div>
                  <div className="text-xs text-muted-foreground">Lock Student Portal detailed marksheets when overdue or restricted invoices exist.</div>
                </div>
                <Switch
                  checked={form.restrict_marks_on_overdue}
                  disabled={!canEdit}
                  onCheckedChange={(v) => setForm((p) => ({ ...p, restrict_marks_on_overdue: v }))}
                  data-testid="policy-restrict-marks-switch"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
                <div>
                  <div className="text-sm font-medium">Require Fee Clearance for Exams</div>
                  <div className="text-xs text-muted-foreground">Enforce fee clearance threshold during exam eligibility & Admit Card issuance.</div>
                </div>
                <Switch
                  checked={form.require_fee_clearance_for_exams}
                  disabled={!canEdit}
                  onCheckedChange={(v) => setForm((p) => ({ ...p, require_fee_clearance_for_exams: v }))}
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
                <div>
                  <div className="text-sm font-medium">Auto-Apply Approved Scholarships on Billing</div>
                  <div className="text-xs text-muted-foreground">Apply student GPA waivers to monthly tuition during semester fee generation.</div>
                </div>
                <Switch
                  checked={form.auto_apply_scholarship_on_billing}
                  disabled={!canEdit}
                  onCheckedChange={(v) => setForm((p) => ({ ...p, auto_apply_scholarship_on_billing: v }))}
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
                <div>
                  <div className="text-sm font-medium">Allow Accountant Invoice Waivers</div>
                  <div className="text-xs text-muted-foreground">When disabled (default), only Administrators can apply manual fee waivers.</div>
                </div>
                <Switch
                  checked={form.allow_accountant_apply_waiver}
                  disabled={!canEdit}
                  onCheckedChange={(v) => setForm((p) => ({ ...p, allow_accountant_apply_waiver: v }))}
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
                <div>
                  <div className="text-sm font-medium">Allow Accountant Direct Reversals</div>
                  <div className="text-xs text-muted-foreground">When disabled (default), Accountants submit reversal requests for Admin approval.</div>
                </div>
                <Switch
                  checked={form.allow_accountant_reverse_payment}
                  disabled={!canEdit}
                  onCheckedChange={(v) => setForm((p) => ({ ...p, allow_accountant_reverse_payment: v }))}
                />
              </label>
            </div>

            {canEdit && (
              <div className="flex justify-end">
                <Button onClick={handleSave} disabled={saving} data-testid="save-fee-policy-btn">
                  {saving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <ShieldCheck className="h-4 w-4 mr-1.5" />}
                  Save Institutional Fee Policy
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function FeeStructureAdmin() {
  const { user } = useAuth();
  const { role: userRole } = useUserRole(user?.id);
  const { policy } = useFeePolicy();
  const canEditPolicy = canPerformFinanceAction(userRole, 'edit_policy', policy);
  const canEditStructure = canPerformFinanceAction(userRole, 'edit_fee_structure', policy);

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Financial Configuration
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground mt-1">
            Fee Structures, Scholarships & Institutional Policies
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            DIET course packages, merit waivers, late fine rules, bank deposit slip heads, and Admin portal/exam policies
          </p>
        </div>

        <Tabs defaultValue="structure" className="space-y-4">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="structure">Course Fee Schedule</TabsTrigger>
            <TabsTrigger value="policy" data-testid="tab-fee-policy">Institutional Fee Policies</TabsTrigger>
            <TabsTrigger value="scholarships">Merit Scholarships</TabsTrigger>
            <TabsTrigger value="fee-heads">Bank Slip & Fee Heads</TabsTrigger>
            <TabsTrigger value="fines">Late Fine Rules</TabsTrigger>
            <TabsTrigger value="board">Board Final Exam</TabsTrigger>
          </TabsList>
          <TabsContent value="structure"><FeeStructureEditor canEdit={canEditStructure} /></TabsContent>
          <TabsContent value="policy">
            <InstitutionalPolicyEditor canEdit={canEditPolicy} />
          </TabsContent>
          <TabsContent value="scholarships">
            {!canEditStructure && (
              <div className="mb-3 p-3 rounded-lg bg-muted/40 border text-xs text-muted-foreground">
                Merit scholarship tiers are Admin-managed (read-only view for Accountant).
              </div>
            )}
            <MeritScholarshipEditor canEdit={canEditStructure} />
          </TabsContent>
          <TabsContent value="fee-heads"><BankSlipFeeHeadsEditor /></TabsContent>
          <TabsContent value="fines"><LateFineEditor /></TabsContent>
          <TabsContent value="board"><BoardFinalEditor /></TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
