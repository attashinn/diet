import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logActivity } from '@/lib/neon-admin';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Loader2, Plus, Trash2, Edit2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';

type MatchType = 'exact' | 'prefix' | 'like' | 'regex';
type Severity = 'low' | 'medium' | 'high' | 'critical';

interface Rule {
  id: string;
  name: string;
  description: string | null;
  pattern: string;
  match_type: MatchType;
  severity: Severity;
  alert_admins: boolean;
  is_active: boolean;
  cooldown_minutes: number;
  created_at: string;
}

const emptyForm = {
  name: '',
  description: '',
  pattern: '',
  match_type: 'regex' as MatchType,
  severity: 'medium' as Severity,
  alert_admins: true,
  is_active: true,
  cooldown_minutes: 15,
};

const severityColor: Record<Severity, string> = {
  low: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
  medium: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  high: 'bg-orange-500/10 text-orange-700 dark:text-orange-400',
  critical: 'bg-red-500/10 text-red-700 dark:text-red-400',
};

const AnomalyRuleManager = () => {
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [ruleToDelete, setRuleToDelete] = useState<Rule | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchRules = useCallback(async () => {
    const { data, error } = await supabase
      .from('realtime_anomaly_rules')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) toast.error('Failed to load anomaly detection rules');
    else setRules((data || []) as Rule[]);
    setLoading(false);
  }, []);

  useEffect(() => { fetchRules(); }, [fetchRules]);

  useLiveSync(['realtime-audit'], fetchRules, { intervalMs: 8000 });

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  };

  const openEdit = (r: Rule) => {
    setEditing(r);
    setForm({
      name: r.name,
      description: r.description || '',
      pattern: r.pattern,
      match_type: r.match_type,
      severity: r.severity,
      alert_admins: r.alert_admins,
      is_active: r.is_active,
      cooldown_minutes: r.cooldown_minutes ?? 15,
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() || !form.pattern.trim()) {
      toast.error('Rule name and matching pattern are mandatory');
      return;
    }
    setSaving(true);
    const payload = { ...form, description: form.description || null };
    const { error } = editing
      ? await supabase.from('realtime_anomaly_rules').update(payload).eq('id', editing.id)
      : await supabase.from('realtime_anomaly_rules').insert(payload);
    setSaving(false);
    if (error) {
      toast.error('Failed to save rule: ' + error.message);
      return;
    }
    toast.success(editing ? 'Rule updated successfully' : 'New rule created');
    await logActivity(editing ? 'update' : 'create', 'security_rule', editing?.id ?? form.name, {
      name: form.name,
      pattern: form.pattern,
      severity: form.severity,
    });
    emitSync('realtime-audit');
    setOpen(false);
    fetchRules();
  };

  const toggleActive = async (r: Rule) => {
    const { error } = await supabase
      .from('realtime_anomaly_rules')
      .update({ is_active: !r.is_active })
      .eq('id', r.id);
    if (error) toast.error('Status update failed');
    else {
      await logActivity('update', 'security_rule', r.id, { name: r.name, is_active: !r.is_active });
      emitSync('realtime-audit');
      fetchRules();
    }
  };

  const confirmDeleteRule = async () => {
    if (!ruleToDelete) return;
    setDeleting(true);
    const { error } = await supabase.from('realtime_anomaly_rules').delete().eq('id', ruleToDelete.id);
    setDeleting(false);
    if (error) {
      toast.error('Failed to delete rule');
      return;
    }
    await logActivity('delete', 'security_rule', ruleToDelete.id, { name: ruleToDelete.name });
    emitSync('realtime-audit');
    toast.success('Rule deleted successfully');
    setRuleToDelete(null);
    fetchRules();
  };

  return (
    <Card className="glass-card">
      <CardHeader>
        <div className="flex items-center justify-between flex-wrap gap-3">
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5" />
            Security Anomaly Detection Rules
          </CardTitle>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" onClick={openNew}>
                <Plus className="w-4 h-4 mr-1" /> Add New Rule
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{editing ? 'Edit Rule' : 'Create Security Rule'}</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div>
                  <Label>Rule Name</Label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div>
                  <Label>Description</Label>
                  <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Match Type</Label>
                    <Select value={form.match_type} onValueChange={(v) => setForm({ ...form, match_type: v as MatchType })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="exact">Exact Match</SelectItem>
                        <SelectItem value="prefix">Prefix Match</SelectItem>
                        <SelectItem value="like">SQL LIKE Wildcard</SelectItem>
                        <SelectItem value="regex">Regular Expression (Regex)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Severity</Label>
                    <Select value={form.severity} onValueChange={(v) => setForm({ ...form, severity: v as Severity })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label>Pattern</Label>
                  <Input
                    value={form.pattern}
                    onChange={(e) => setForm({ ...form, pattern: e.target.value })}
                    placeholder="e.g. ^auth:brute_force or admin:delete:*"
                    className="font-mono text-xs"
                  />
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div>
                    <div className="text-sm font-medium">Alert Administrators</div>
                    <div className="text-xs text-muted-foreground">Trigger high-priority alert when pattern matches</div>
                  </div>
                  <Switch checked={form.alert_admins} onCheckedChange={(v) => setForm({ ...form, alert_admins: v })} />
                </div>
                <div>
                  <Label>Cooldown Period (Minutes)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={form.cooldown_minutes}
                    onChange={(e) => setForm({ ...form, cooldown_minutes: Math.max(0, parseInt(e.target.value) || 0) })}
                  />
                  <p className="text-xs text-muted-foreground mt-1">Prevent repeated alerts within this time window</p>
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <div className="text-sm font-medium">Active Status</div>
                  <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={save} disabled={saving}>
                  {saving && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Save Rule
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : rules.length === 0 ? (
          <div className="py-10 text-center text-muted-foreground">No anomaly rules configured</div>
        ) : (
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rule Name</TableHead>
                  <TableHead>Pattern</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Alert Admin</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium">{r.name}</div>
                      {r.description && <div className="text-xs text-muted-foreground">{r.description}</div>}
                    </TableCell>
                    <TableCell className="font-mono text-xs break-all max-w-[220px]">{r.pattern}</TableCell>
                    <TableCell className="text-xs capitalize">{r.match_type}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={severityColor[r.severity]}>{r.severity.toUpperCase()}</Badge>
                    </TableCell>
                    <TableCell>{r.alert_admins ? 'Yes' : 'No'}</TableCell>
                    <TableCell>
                      <Switch checked={r.is_active} onCheckedChange={() => toggleActive(r)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => openEdit(r)}>
                        <Edit2 className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setRuleToDelete(r)}>
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={!!ruleToDelete} onOpenChange={(isOpen) => !isOpen && setRuleToDelete(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-destructive">Delete Anomaly Rule</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Delete security rule <strong className="text-foreground">{ruleToDelete?.name}</strong>? This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRuleToDelete(null)}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDeleteRule} disabled={deleting}>
              {deleting && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Delete Rule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default AnomalyRuleManager;
