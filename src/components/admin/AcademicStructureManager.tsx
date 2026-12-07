import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarRange,
  CheckCircle2,
  Edit2,
  Layers,
  Loader2,
  Plus,
  Power,
  UsersRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/lib/neon-admin';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface TechRow {
  id: string;
  code: string;
  name: string;
  name_bn: string;
  category: string | null;
  is_active: boolean | null;
}

interface SessionRow {
  id: string;
  code: string;
  name: string;
  start_year: number;
  end_year: number | null;
  is_current: boolean;
  is_active: boolean;
}

interface BatchRow {
  id: string;
  batch_code: string;
  name: string;
  session_id: string;
  technology_code: string;
  current_semester: number;
  is_active: boolean;
}

interface SectionRow {
  id: string;
  batch_id: string;
  session_id: string;
  technology_code: string;
  semester: number;
  section_code: string;
  name: string;
  is_active: boolean;
}

export const AcademicStructureManager = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [technologies, setTechnologies] = useState<TechRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);

  // Department dialog
  const [deptOpen, setDeptOpen] = useState(false);
  const [editDeptId, setEditDeptId] = useState<string | null>(null);
  const [deptForm, setDeptForm] = useState({
    code: '',
    name: '',
    name_bn: '',
    category: 'general',
  });

  // Session dialog
  const [sessOpen, setSessOpen] = useState(false);
  const [editSessId, setEditSessId] = useState<string | null>(null);
  const [sessForm, setSessForm] = useState({
    code: '',
    name: '',
    start_year: String(new Date().getFullYear()),
    end_year: String(new Date().getFullYear() + 4),
    is_current: false,
  });

  // Batch dialog
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchForm, setBatchForm] = useState({
    batch_code: '',
    name: '',
    session_id: '',
    technology_code: '',
    current_semester: '1',
  });

  // Section dialog
  const [sectionOpen, setSectionOpen] = useState(false);
  const [sectionForm, setSectionForm] = useState({
    batch_id: '',
    semester: '1',
    section_code: 'A',
    name: 'Section A',
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, sRes, bRes, secRes] = await Promise.all([
        supabase.from('technologies').select('*').order('code'),
        supabase.from('academic_sessions').select('*').order('start_year', { ascending: false }),
        supabase.from('academic_batches').select('*').order('batch_code', { ascending: false }),
        supabase.from('academic_sections').select('*').order('section_code'),
      ]);
      if (tRes.error) throw tRes.error;
      if (sRes.error) throw sRes.error;
      if (bRes.error) throw bRes.error;
      if (secRes.error) throw secRes.error;
      setTechnologies((tRes.data || []) as TechRow[]);
      setSessions((sRes.data || []) as SessionRow[]);
      setBatches((bRes.data || []) as BatchRow[]);
      setSections((secRes.data || []) as SectionRow[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load academic structure');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useLiveSync(['subjects', 'assignments', 'students'], () => void fetchAll());

  const handleSaveDepartment = async () => {
    if (!deptForm.code.trim() || !deptForm.name.trim()) {
      toast.error('Department code and name are required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        code: deptForm.code.trim(),
        name: deptForm.name.trim(),
        name_bn: deptForm.name_bn.trim() || deptForm.name.trim(),
        category: deptForm.category || 'general',
        updated_at: new Date().toISOString(),
      };
      if (editDeptId) {
        const { error } = await supabase.from('technologies').update(payload).eq('id', editDeptId);
        if (error) throw error;
        await logActivity('update', 'department', editDeptId, payload);
        toast.success('Department updated');
      } else {
        const { data, error } = await supabase
          .from('technologies')
          .insert({ ...payload, is_active: true })
          .select('id')
          .single();
        if (error) throw error;
        await logActivity('create', 'department', data.id, payload);
        toast.success('Department created');
      }
      setDeptOpen(false);
      setEditDeptId(null);
      emitSync(['subjects', 'assignments', 'students']);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save department');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDepartment = async (tech: TechRow) => {
    const next = !tech.is_active;
    const { error } = await supabase
      .from('technologies')
      .update({ is_active: next, updated_at: new Date().toISOString() })
      .eq('id', tech.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await logActivity('update', 'department', tech.id, { code: tech.code, is_active: next });
    toast.success(`${tech.name} ${next ? 'activated' : 'deactivated'}`);
    emitSync(['subjects', 'assignments']);
    await fetchAll();
  };

  const handleSaveSession = async () => {
    if (!sessForm.code.trim() || !sessForm.name.trim()) {
      toast.error('Session code and name are required');
      return;
    }
    const startYear = Number(sessForm.start_year);
    const endYear = sessForm.end_year.trim() ? Number(sessForm.end_year) : null;
    if (!Number.isFinite(startYear) || startYear < 2000) {
      toast.error('Enter a valid start year');
      return;
    }
    setSaving(true);
    try {
      if (sessForm.is_current) {
        await supabase.from('academic_sessions').update({ is_current: false }).neq('id', editSessId || '');
      }
      const payload = {
        code: sessForm.code.trim(),
        name: sessForm.name.trim(),
        start_year: startYear,
        end_year: endYear,
        is_current: sessForm.is_current,
        updated_at: new Date().toISOString(),
      };
      if (editSessId) {
        const { error } = await supabase.from('academic_sessions').update(payload).eq('id', editSessId);
        if (error) throw error;
        await logActivity('update', 'academic_session', editSessId, payload);
        toast.success('Academic session updated');
      } else {
        const { data, error } = await supabase
          .from('academic_sessions')
          .insert({ ...payload, is_active: true })
          .select('id')
          .single();
        if (error) throw error;
        await logActivity('create', 'academic_session', data.id, payload);
        toast.success('Academic session created');
      }
      setSessOpen(false);
      setEditSessId(null);
      emitSync(['assignments', 'students']);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save session');
    } finally {
      setSaving(false);
    }
  };

  const handleSetCurrentSession = async (session: SessionRow) => {
    await supabase.from('academic_sessions').update({ is_current: false }).neq('id', session.id);
    const { error } = await supabase
      .from('academic_sessions')
      .update({ is_current: true, is_active: true, updated_at: new Date().toISOString() })
      .eq('id', session.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await logActivity('update', 'academic_session', session.id, { code: session.code, is_current: true });
    toast.success(`${session.name} marked as current session`);
    emitSync(['assignments', 'students']);
    await fetchAll();
  };

  const handleCreateBatch = async () => {
    if (!batchForm.batch_code.trim() || !batchForm.session_id || !batchForm.technology_code) {
      toast.error('Batch code, department, and session are required');
      return;
    }
    const sem = Number(batchForm.current_semester);
    if (!Number.isFinite(sem) || sem < 1 || sem > 8) {
      toast.error('Semester must be 1–8');
      return;
    }
    setSaving(true);
    try {
      const techObj = technologies.find((t) => t.code === batchForm.technology_code);
      const batchName =
        batchForm.name.trim() || `Batch ${batchForm.batch_code.trim()} - ${techObj?.name || batchForm.technology_code}`;
      const { data, error } = await supabase
        .from('academic_batches')
        .insert({
          batch_code: batchForm.batch_code.trim(),
          name: batchName,
          session_id: batchForm.session_id,
          technology_code: batchForm.technology_code,
          current_semester: sem,
          is_active: true,
        })
        .select('id')
        .single();
      if (error) throw error;
      await logActivity('create', 'academic_batch', data.id, {
        batch_code: batchForm.batch_code.trim(),
        technology_code: batchForm.technology_code,
        current_semester: sem,
      });
      toast.success('Batch created');
      setBatchOpen(false);
      emitSync(['assignments', 'students']);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create batch');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceBatchSemester = async (batch: BatchRow) => {
    if (batch.current_semester >= 8) {
      toast.error('Batch is already in 8th semester');
      return;
    }
    const nextSem = batch.current_semester + 1;
    const { error } = await supabase
      .from('academic_batches')
      .update({ current_semester: nextSem, updated_at: new Date().toISOString() })
      .eq('id', batch.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await logActivity('update', 'academic_batch', batch.id, {
      batch_code: batch.batch_code,
      previous_semester: batch.current_semester,
      current_semester: nextSem,
    });
    toast.success(`Batch ${batch.batch_code} (${batch.technology_code}) advanced to Semester ${nextSem}`);
    emitSync(['assignments', 'students']);
    await fetchAll();
  };

  const handleCreateSection = async () => {
    const batch = batches.find((b) => b.id === sectionForm.batch_id);
    if (!batch || !sectionForm.section_code.trim()) {
      toast.error('Select a batch and enter section code');
      return;
    }
    const sem = Number(sectionForm.semester) || batch.current_semester;
    setSaving(true);
    try {
      const code = sectionForm.section_code.trim().toUpperCase();
      const name = sectionForm.name.trim() || `Section ${code}`;
      const { data, error } = await supabase
        .from('academic_sections')
        .insert({
          batch_id: batch.id,
          session_id: batch.session_id,
          technology_code: batch.technology_code,
          semester: sem,
          section_code: code,
          name,
          is_active: true,
        })
        .select('id')
        .single();
      if (error) throw error;
      await logActivity('create', 'academic_section', data.id, {
        batch_id: batch.id,
        technology_code: batch.technology_code,
        semester: sem,
        section_code: code,
      });
      toast.success(`Section ${code} created`);
      setSectionOpen(false);
      emitSync(['assignments', 'students']);
      await fetchAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create section');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSection = async (sec: SectionRow) => {
    const next = !sec.is_active;
    const { error } = await supabase
      .from('academic_sections')
      .update({ is_active: next, updated_at: new Date().toISOString() })
      .eq('id', sec.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${sec.name} ${next ? 'activated' : 'deactivated'}`);
    emitSync(['assignments', 'students']);
    await fetchAll();
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="surface-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Departments</p>
              <p className="text-2xl font-semibold tabular-nums">{technologies.length}</p>
            </div>
            <Building2 className="w-5 h-5 text-primary/70" />
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Academic Sessions</p>
              <p className="text-2xl font-semibold tabular-nums">{sessions.length}</p>
            </div>
            <CalendarRange className="w-5 h-5 text-primary/70" />
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Batches</p>
              <p className="text-2xl font-semibold tabular-nums">{batches.length}</p>
            </div>
            <Layers className="w-5 h-5 text-primary/70" />
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Sections</p>
              <p className="text-2xl font-semibold tabular-nums">{sections.length}</p>
            </div>
            <UsersRound className="w-5 h-5 text-primary/70" />
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="departments" className="space-y-4">
        <TabsList>
          <TabsTrigger value="departments" data-testid="structure-tab-departments">Departments</TabsTrigger>
          <TabsTrigger value="sessions" data-testid="structure-tab-sessions">Academic Sessions</TabsTrigger>
          <TabsTrigger value="batches" data-testid="structure-tab-batches">Batches</TabsTrigger>
          <TabsTrigger value="sections" data-testid="structure-tab-sections">Sections</TabsTrigger>
        </TabsList>

        <TabsContent value="departments">
          <Card className="surface-card overflow-hidden">
            <CardHeader className="border-b border-border/60 py-4 px-5 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Department Management</CardTitle>
                <CardDescription className="text-xs">Manage engineering &amp; textile technology departments</CardDescription>
              </div>
              <Button
                size="sm"
                data-testid="add-department-btn"
                onClick={() => {
                  setEditDeptId(null);
                  setDeptForm({ code: '', name: '', name_bn: '', category: 'general' });
                  setDeptOpen(true);
                }}
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Department
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5">Code</TableHead>
                    <TableHead>Department Name</TableHead>
                    <TableHead>Bangla / Display</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right pr-5">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {technologies.map((tech) => (
                    <TableRow key={tech.id}>
                      <TableCell className="pl-5 font-mono font-semibold">{tech.code}</TableCell>
                      <TableCell className="font-medium">{tech.name}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">{tech.name_bn}</TableCell>
                      <TableCell className="text-xs capitalize">{(tech.category || 'general').replace('_', ' ')}</TableCell>
                      <TableCell>
                        <Badge variant={tech.is_active ? 'default' : 'secondary'}>
                          {tech.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right pr-5 space-x-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditDeptId(tech.id);
                            setDeptForm({
                              code: tech.code,
                              name: tech.name,
                              name_bn: tech.name_bn,
                              category: tech.category || 'general',
                            });
                            setDeptOpen(true);
                          }}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => handleToggleDepartment(tech)}>
                          <Power className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions">
          <Card className="surface-card overflow-hidden">
            <CardHeader className="border-b border-border/60 py-4 px-5 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Academic Sessions</CardTitle>
                <CardDescription className="text-xs">Manage intake sessions and current institutional term</CardDescription>
              </div>
              <Button
                size="sm"
                data-testid="add-session-btn"
                onClick={() => {
                  setEditSessId(null);
                  setSessForm({
                    code: String(new Date().getFullYear() + 1),
                    name: `Academic Session ${new Date().getFullYear() + 1}`,
                    start_year: String(new Date().getFullYear() + 1),
                    end_year: String(new Date().getFullYear() + 5),
                    is_current: false,
                  });
                  setSessOpen(true);
                }}
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Session
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5">Code</TableHead>
                    <TableHead>Session Name</TableHead>
                    <TableHead>Years</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right pr-5">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessions.map((sess) => (
                    <TableRow key={sess.id}>
                      <TableCell className="pl-5 font-mono font-semibold">{sess.code}</TableCell>
                      <TableCell className="font-medium">{sess.name}</TableCell>
                      <TableCell className="text-xs tabular-nums">
                        {sess.start_year}{sess.end_year ? ` – ${sess.end_year}` : ''}
                      </TableCell>
                      <TableCell className="space-x-1">
                        {sess.is_current && <Badge className="bg-emerald-600">Current</Badge>}
                        <Badge variant={sess.is_active ? 'outline' : 'secondary'}>
                          {sess.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right pr-5 space-x-1">
                        {!sess.is_current && (
                          <Button size="sm" variant="outline" onClick={() => handleSetCurrentSession(sess)}>
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Set Current
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditSessId(sess.id);
                            setSessForm({
                              code: sess.code,
                              name: sess.name,
                              start_year: String(sess.start_year),
                              end_year: sess.end_year ? String(sess.end_year) : '',
                              is_current: sess.is_current,
                            });
                            setSessOpen(true);
                          }}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="batches">
          <Card className="surface-card overflow-hidden">
            <CardHeader className="border-b border-border/60 py-4 px-5 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Department Batches</CardTitle>
                <CardDescription className="text-xs">Cohort batches linking sessions, technologies, and active semester</CardDescription>
              </div>
              <Button
                size="sm"
                data-testid="add-batch-btn"
                onClick={() => {
                  setBatchForm({
                    batch_code: sessions[0]?.code || '2026',
                    name: '',
                    session_id: sessions.find((s) => s.is_current)?.id || sessions[0]?.id || '',
                    technology_code: technologies[0]?.code || '85',
                    current_semester: '1',
                  });
                  setBatchOpen(true);
                }}
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Batch
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5">Batch Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Tech</TableHead>
                    <TableHead>Current Sem</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right pr-5">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="pl-5 font-mono font-semibold">{b.batch_code}</TableCell>
                      <TableCell className="font-medium">{b.name}</TableCell>
                      <TableCell><Badge variant="outline">{b.technology_code}</Badge></TableCell>
                      <TableCell>Semester {b.current_semester}</TableCell>
                      <TableCell>
                        <Badge variant={b.is_active ? 'default' : 'secondary'}>
                          {b.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right pr-5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={b.current_semester >= 8}
                          onClick={() => handleAdvanceBatchSemester(b)}
                        >
                          Advance Semester
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sections">
          <Card className="surface-card overflow-hidden">
            <CardHeader className="border-b border-border/60 py-4 px-5 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Class Sections</CardTitle>
                <CardDescription className="text-xs">Manage sections within department batches and semesters</CardDescription>
              </div>
              <Button
                size="sm"
                data-testid="add-section-btn"
                disabled={batches.length === 0}
                onClick={() => {
                  const firstBatch = batches[0];
                  setSectionForm({
                    batch_id: firstBatch?.id || '',
                    semester: String(firstBatch?.current_semester || 1),
                    section_code: 'A',
                    name: 'Section A',
                  });
                  setSectionOpen(true);
                }}
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Section
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5">Section</TableHead>
                    <TableHead>Tech</TableHead>
                    <TableHead>Semester</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right pr-5">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sections.map((sec) => {
                    const batch = batches.find((b) => b.id === sec.batch_id);
                    return (
                      <TableRow key={sec.id}>
                        <TableCell className="pl-5 font-medium">{sec.name} ({sec.section_code})</TableCell>
                        <TableCell><Badge variant="outline">{sec.technology_code}</Badge></TableCell>
                        <TableCell>Sem {sec.semester}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{batch?.batch_code || '—'}</TableCell>
                        <TableCell>
                          <Badge variant={sec.is_active ? 'default' : 'secondary'}>
                            {sec.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right pr-5">
                          <Button size="sm" variant="ghost" onClick={() => handleToggleSection(sec)}>
                            <Power className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {sections.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-sm text-muted-foreground">
                        No sections created yet. Add a section for any active batch.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Department Dialog */}
      <Dialog open={deptOpen} onOpenChange={setDeptOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editDeptId ? 'Edit Department' : 'Add Department'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Technology Code *</Label>
              <Input
                data-testid="dept-code-input"
                value={deptForm.code}
                disabled={Boolean(editDeptId)}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                placeholder="e.g. 66"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">English Name *</Label>
              <Input
                data-testid="dept-name-input"
                value={deptForm.name}
                onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                placeholder="e.g. Electronics Technology"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Display / Bangla Name</Label>
              <Input
                value={deptForm.name_bn}
                onChange={(e) => setDeptForm({ ...deptForm, name_bn: e.target.value })}
                placeholder="Optional display name"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Category</Label>
              <Select value={deptForm.category} onValueChange={(v) => setDeptForm({ ...deptForm, category: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="computer_allied">Computer Allied</SelectItem>
                  <SelectItem value="electrical_allied">Electrical Allied</SelectItem>
                  <SelectItem value="mechanical_allied">Mechanical Allied</SelectItem>
                  <SelectItem value="civil_allied">Civil Allied</SelectItem>
                  <SelectItem value="textile">Textile</SelectItem>
                  <SelectItem value="general">General</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeptOpen(false)}>Cancel</Button>
            <Button data-testid="save-dept-btn" disabled={saving} onClick={handleSaveDepartment}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Save Department
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Session Dialog */}
      <Dialog open={sessOpen} onOpenChange={setSessOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editSessId ? 'Edit Academic Session' : 'Add Academic Session'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Session Code *</Label>
              <Input
                data-testid="session-code-input"
                value={sessForm.code}
                onChange={(e) => setSessForm({ ...sessForm, code: e.target.value })}
                placeholder="e.g. 2027"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Session Name *</Label>
              <Input
                data-testid="session-name-input"
                value={sessForm.name}
                onChange={(e) => setSessForm({ ...sessForm, name: e.target.value })}
                placeholder="e.g. Academic Session 2027"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Start Year *</Label>
                <Input
                  type="number"
                  value={sessForm.start_year}
                  onChange={(e) => setSessForm({ ...sessForm, start_year: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End Year</Label>
                <Input
                  type="number"
                  value={sessForm.end_year}
                  onChange={(e) => setSessForm({ ...sessForm, end_year: e.target.value })}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs pt-1">
              <input
                type="checkbox"
                checked={sessForm.is_current}
                onChange={(e) => setSessForm({ ...sessForm, is_current: e.target.checked })}
              />
              Set as current academic session
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSessOpen(false)}>Cancel</Button>
            <Button data-testid="save-session-btn" disabled={saving} onClick={handleSaveSession}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Save Session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Batch Dialog */}
      <Dialog open={batchOpen} onOpenChange={setBatchOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Academic Batch</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Department *</Label>
              <Select
                value={batchForm.technology_code}
                onValueChange={(v) => setBatchForm({ ...batchForm, technology_code: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select department" /></SelectTrigger>
                <SelectContent>
                  {technologies.map((t) => (
                    <SelectItem key={t.id} value={t.code}>{t.code} – {t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Academic Session *</Label>
              <Select
                value={batchForm.session_id}
                onValueChange={(v) => setBatchForm({ ...batchForm, session_id: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select session" /></SelectTrigger>
                <SelectContent>
                  {sessions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name} ({s.code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Batch Code *</Label>
                <Input
                  data-testid="batch-code-input"
                  value={batchForm.batch_code}
                  onChange={(e) => setBatchForm({ ...batchForm, batch_code: e.target.value })}
                  placeholder="e.g. 2027"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Current Semester</Label>
                <Select
                  value={batchForm.current_semester}
                  onValueChange={(v) => setBatchForm({ ...batchForm, current_semester: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <SelectItem key={n} value={String(n)}>Semester {n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Display Name (optional)</Label>
              <Input
                value={batchForm.name}
                onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })}
                placeholder="Auto-generated if empty"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBatchOpen(false)}>Cancel</Button>
            <Button data-testid="save-batch-btn" disabled={saving} onClick={handleCreateBatch}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Create Batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Section Dialog */}
      <Dialog open={sectionOpen} onOpenChange={setSectionOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Create Class Section</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Batch *</Label>
              <Select
                value={sectionForm.batch_id}
                onValueChange={(v) => {
                  const matched = batches.find((b) => b.id === v);
                  setSectionForm({
                    ...sectionForm,
                    batch_id: v,
                    semester: String(matched?.current_semester || 1),
                  });
                }}
              >
                <SelectTrigger><SelectValue placeholder="Select batch" /></SelectTrigger>
                <SelectContent>
                  {batches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name} (Sem {b.current_semester})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Section Code *</Label>
                <Input
                  data-testid="section-code-input"
                  value={sectionForm.section_code}
                  onChange={(e) => setSectionForm({ ...sectionForm, section_code: e.target.value })}
                  placeholder="A"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Semester</Label>
                <Select
                  value={sectionForm.semester}
                  onValueChange={(v) => setSectionForm({ ...sectionForm, semester: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <SelectItem key={n} value={String(n)}>Semester {n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Section Name</Label>
              <Input
                value={sectionForm.name}
                onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
                placeholder="Section A"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSectionOpen(false)}>Cancel</Button>
            <Button data-testid="save-section-btn" disabled={saving} onClick={handleCreateSection}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Create Section
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
