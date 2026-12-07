import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import {
  ArrowRightLeft,
  Building2,
  History,
  Loader2,
  ShieldCheck,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { manageDepartmentHod } from '@/lib/neon-admin';
import { useLiveSync } from '@/lib/realtime-sync';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useTeachers } from '@/hooks/useTeachers';
import { resolveDepartmentCode } from '@/lib/hod-portal-utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface HodHistoryRow {
  id: string;
  technology_code: string;
  teacher_id: string;
  action: string;
  previous_technology_code: string | null;
  reason: string | null;
  acted_at: string;
}

interface HodLeadershipPanelProps {
  onUpdated?: () => void;
}

export const HodLeadershipPanel = ({ onUpdated }: HodLeadershipPanelProps) => {
  const { technologies } = useTechnologies();
  const { teachers, refetch: refetchTeachers } = useTeachers();

  const [history, setHistory] = useState<HodHistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [dialogMode, setDialogMode] = useState<'appoint' | 'reassign' | 'revoke' | null>(null);
  const [targetTechCode, setTargetTechCode] = useState('');
  const [targetTechName, setTargetTechName] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [currentHodTeacherId, setCurrentHodTeacherId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchHistory = useCallback(async () => {
    try {
      const { data } = await supabase
        .from('department_hod_history')
        .select('*')
        .order('acted_at', { ascending: false })
        .limit(15);
      setHistory((data || []) as HodHistoryRow[]);
    } catch (err) {
      console.warn('Could not load HOD leadership history:', err);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  useLiveSync(['teachers', 'roles'], fetchHistory, { intervalMs: 12000 });

  const findDepartmentHod = (techCode: string) =>
    teachers.find(
      (t) =>
        t.system_role === 'hod' &&
        resolveDepartmentCode(t.department_code, t.department, technologies) === techCode,
    ) || null;

  const openManageDialog = (
    mode: 'appoint' | 'reassign' | 'revoke',
    techCode: string,
    techName: string,
    existingHodId: string | null,
  ) => {
    setDialogMode(mode);
    setTargetTechCode(techCode);
    setTargetTechName(techName);
    setCurrentHodTeacherId(existingHodId);
    setSelectedTeacherId('');
    setReason('');
  };

  const handleConfirm = async () => {
    if (!dialogMode || !targetTechCode) return;
    if ((dialogMode === 'appoint' || dialogMode === 'reassign') && !selectedTeacherId) {
      toast.error('Please select an active faculty member');
      return;
    }

    setSubmitting(true);
    try {
      const res = await manageDepartmentHod({
        action: dialogMode,
        technologyCode: targetTechCode,
        teacherId: dialogMode === 'revoke' ? currentHodTeacherId : selectedTeacherId,
        reason,
      });

      const msg =
        dialogMode === 'revoke'
          ? `Revoked HOD privileges for ${targetTechName} (${res.technology_code}).`
          : dialogMode === 'reassign'
            ? `Reassigned ${res.teacher_name} as HOD of ${targetTechName} (${res.technology_code}).`
            : `Appointed ${res.teacher_name} as HOD of ${targetTechName} (${res.technology_code}).`;
      toast.success(msg);
      setDialogMode(null);
      await Promise.all([refetchTeachers(), fetchHistory()]);
      onUpdated?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to update department HOD');
    } finally {
      setSubmitting(false);
    }
  };

  const activeTeachers = teachers.filter((t) => Boolean(t.profile?.user_id));

  return (
    <Card className="glass-card">
      <CardHeader className="pb-4">
        <CardTitle className="text-base flex items-center gap-2">
          <Building2 className="w-5 h-5 text-primary" />
          Department Leadership (Admin HOD Governance)
        </CardTitle>
        <CardDescription>
          Appoint, reassign, or revoke Head of Department (HOD) authority per academic technology with synchronized Neon RLS &amp; audit logging
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Department / Code</TableHead>
                <TableHead>Appointed HOD</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead className="text-right">Governance Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {technologies.map((tech) => {
                const hod = findDepartmentHod(tech.code);
                return (
                  <TableRow key={tech.id || tech.code}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono text-xs">
                          {tech.code}
                        </Badge>
                        <span className="font-medium text-sm">{tech.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {hod ? (
                        <div className="flex items-center gap-2">
                          <Badge className="bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30 text-[10px]">
                            <ShieldCheck className="w-3 h-3 mr-1" />
                            HOD
                          </Badge>
                          <div>
                            <p className="text-sm font-medium">{hod.profile?.full_name || 'Faculty'}</p>
                            {hod.employee_id && (
                              <p className="text-[11px] font-mono text-muted-foreground">{hod.employee_id}</p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <Badge variant="secondary" className="text-xs">
                          Vacant
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {hod?.profile?.email || '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {hod ? (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => openManageDialog('reassign', tech.code, tech.name, hod.id)}
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5 mr-1" />
                              Reassign HOD
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => openManageDialog('revoke', tech.code, tech.name, hod.id)}
                            >
                              <UserMinus className="w-3.5 h-3.5 mr-1" />
                              Revoke
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => openManageDialog('appoint', tech.code, tech.name, null)}
                          >
                            <UserPlus className="w-3.5 h-3.5 mr-1" />
                            Appoint HOD
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* Recent Leadership History */}
        <div className="border-t pt-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            Recent HOD Appointment Audit Log
          </p>
          {loadingHistory ? (
            <p className="text-xs text-muted-foreground">Loading audit history...</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-muted-foreground">No HOD governance events logged yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {history.map((item) => {
                const actor = teachers.find((t) => t.id === item.teacher_id);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between text-xs p-2 rounded-lg bg-muted/35 border border-border/50"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {item.action}
                      </Badge>
                      <span className="font-mono font-medium">Dept {item.technology_code}</span>
                      <span>• {actor?.profile?.full_name || 'Faculty'}</span>
                      {item.reason && (
                        <span className="text-muted-foreground truncate">({item.reason})</span>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {formatDistanceToNow(new Date(item.acted_at), { addSuffix: true })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>

      {/* Appoint / Reassign / Revoke Dialog */}
      <Dialog open={Boolean(dialogMode)} onOpenChange={(open) => !open && setDialogMode(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dialogMode === 'appoint'
                ? `Appoint HOD — ${targetTechName} (${targetTechCode})`
                : dialogMode === 'reassign'
                  ? `Reassign HOD — ${targetTechName} (${targetTechCode})`
                  : `Revoke HOD Access — ${targetTechName} (${targetTechCode})`}
            </DialogTitle>
            <DialogDescription>
              {dialogMode === 'revoke'
                ? 'This immediately reverts department HOD privileges back to regular faculty across database RLS and portal access.'
                : 'Select an active faculty member. Any previous HOD for this department will be cleanly demoted to Faculty.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {dialogMode !== 'revoke' && (
              <div className="space-y-1.5">
                <Label>Select Faculty Member *</Label>
                <Select value={selectedTeacherId} onValueChange={setSelectedTeacherId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose faculty member" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover max-h-64">
                    {activeTeachers
                      .filter((t) => t.id !== currentHodTeacherId)
                      .map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.profile?.full_name || 'Faculty'} ({t.department_code || t.department || 'General'})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Reason / Order Reference (optional)</Label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  dialogMode === 'revoke'
                    ? 'e.g. End of term / Administrative transfer'
                    : 'e.g. Academic term leadership assignment'
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogMode(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              variant={dialogMode === 'revoke' ? 'destructive' : 'default'}
              onClick={handleConfirm}
              disabled={submitting}
            >
              {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {dialogMode === 'revoke'
                ? 'Confirm Revoke'
                : dialogMode === 'reassign'
                  ? 'Confirm Reassignment'
                  : 'Confirm Appointment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default HodLeadershipPanel;
