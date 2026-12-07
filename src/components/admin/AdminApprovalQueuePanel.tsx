import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  ShieldAlert,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { reviewDepartmentRoutinesRpc } from '@/lib/neon-admin';
import { useLiveSync } from '@/lib/realtime-sync';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

type RpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

interface ReversalReqItem {
  id: string;
  requested_amount: number;
  reason: string;
  requested_by_name: string | null;
  requested_at: string;
}

interface ResultBatchItem {
  id: string;
  technology_code: string;
  semester: number;
  workflow_status: string;
  result_origin: string;
  total_students: number;
  updated_at: string;
}

interface RoutineApprovalItem {
  id: string;
  technology_code: string;
  semester: number;
  day_of_week: number;
  start_time: string;
  end_time: string;
  teacher_name: string | null;
  room_number: string | null;
}

interface SheetPendingItem {
  id: string;
  technology_code: string;
  semester: number;
  workflow_status: string;
  submitted_at: string | null;
}

interface RegulationPendingItem {
  id: string;
  code: string;
  name: string;
  is_regulation_verified: boolean;
}

export const AdminApprovalQueuePanel = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [reversals, setReversals] = useState<ReversalReqItem[]>([]);
  const [resultBatches, setResultBatches] = useState<ResultBatchItem[]>([]);
  const [pendingRoutines, setPendingRoutines] = useState<RoutineApprovalItem[]>([]);
  const [pendingSheets, setPendingSheets] = useState<SheetPendingItem[]>([]);
  const [unverifiedRegs, setUnverifiedRegs] = useState<RegulationPendingItem[]>([]);
  const [pendingMappingCount, setPendingMappingCount] = useState(0);

  const [noteDialog, setNoteDialog] = useState<{
    kind: 'reversal' | 'result_batch';
    id: string;
    action: 'approved' | 'rejected' | 'admin_approve' | 'request_correction';
    title: string;
  } | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');

  const fetchQueues = useCallback(async () => {
    try {
      const [revRes, batchRes, routineRes, sheetRes, regRes, mapRes] = await Promise.all([
        supabase
          .from('payment_reversal_requests')
          .select('id, requested_amount, reason, requested_by_name, requested_at')
          .eq('status', 'pending')
          .order('requested_at', { ascending: false }),
        supabase
          .from('semester_result_batches')
          .select('id, technology_code, semester, workflow_status, result_origin, total_students, updated_at')
          .in('workflow_status', ['submitted', 'hod_verified', 'correction_requested'])
          .order('updated_at', { ascending: false }),
        supabase
          .from('routines')
          .select('id, technology_code, semester, day_of_week, start_time, end_time, teacher_name, room_number')
          .eq('status', 'pending_approval')
          .eq('is_active', true)
          .order('created_at', { ascending: false }),
        supabase
          .from('assessment_sheets')
          .select('id, technology_code, semester, workflow_status, submitted_at')
          .in('workflow_status', ['submitted', 'reviewed'])
          .order('updated_at', { ascending: false }),
        supabase
          .from('grading_regulations')
          .select('id, code, name, is_regulation_verified')
          .eq('is_active', true)
          .eq('is_regulation_verified', false),
        supabase
          .from('academic_mapping_reviews')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending_review'),
      ]);

      setReversals((revRes.data || []) as ReversalReqItem[]);
      setResultBatches((batchRes.data || []) as ResultBatchItem[]);
      setPendingRoutines((routineRes.data || []) as RoutineApprovalItem[]);
      setPendingSheets((sheetRes.data || []) as SheetPendingItem[]);
      setUnverifiedRegs((regRes.data || []) as RegulationPendingItem[]);
      setPendingMappingCount(mapRes.count ?? 0);
    } catch (err) {
      console.error('Failed loading approval queues:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchQueues();
  }, [fetchQueues]);

  useLiveSync(['fees', 'exams', 'routines', 'marks', 'assignments'], () => void fetchQueues());

  const handleConfirmDecision = async () => {
    if (!noteDialog) return;
    setBusyId(noteDialog.id);
    try {
      const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
      if (noteDialog.kind === 'reversal') {
        const { error } = await rpc('review_payment_reversal', {
          _request_id: noteDialog.id,
          _decision: noteDialog.action,
          _notes: decisionNotes.trim() || null,
        });
        if (error) throw new Error(error.message || 'Failed to process reversal');
        toast.success(`Payment reversal ${noteDialog.action}`);
      } else if (noteDialog.kind === 'result_batch') {
        const { error } = await rpc('transition_semester_result_batch', {
          _batch_id: noteDialog.id,
          _action: noteDialog.action,
          _notes: decisionNotes.trim() || null,
        });
        if (error) throw new Error(error.message || 'Failed to update result batch');
        toast.success(
          noteDialog.action === 'admin_approve'
            ? 'Semester result batch approved'
            : 'Correction requested on result batch',
        );
      }
      setNoteDialog(null);
      setDecisionNotes('');
      await fetchQueues();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Approval action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAllRoutines = async () => {
    if (pendingRoutines.length === 0) return;
    setBusyId('routines-batch');
    try {
      const count = await reviewDepartmentRoutinesRpc({
        routineIds: pendingRoutines.map((r) => r.id),
        decision: 'approve_publish',
        notes: 'Approved via Admin Control Center',
      });
      toast.success(`Approved & published ${count} routine slot(s)`);
      await fetchQueues();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to approve routines');
    } finally {
      setBusyId(null);
    }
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
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card className="surface-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Payment Reversals</p>
            <p className="text-2xl font-semibold tabular-nums" data-testid="approval-reversals-count">{reversals.length}</p>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Result Batches</p>
            <p className="text-2xl font-semibold tabular-nums" data-testid="approval-results-count">{resultBatches.length}</p>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Routine Slots</p>
            <p className="text-2xl font-semibold tabular-nums">{pendingRoutines.length}</p>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Assessment Sheets</p>
            <p className="text-2xl font-semibold tabular-nums">{pendingSheets.length}</p>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Legacy Mappings</p>
            <p className="text-2xl font-semibold tabular-nums">{pendingMappingCount}</p>
          </CardContent>
        </Card>
      </div>

      {/* Payment Reversal Requests */}
      <Card className="surface-card overflow-hidden">
        <CardHeader className="border-b border-border/60 py-3.5 px-5 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-primary" />
            <div>
              <CardTitle className="text-sm font-semibold">Pending Payment Reversal Requests</CardTitle>
              <CardDescription className="text-xs">Requests submitted by Accounts requiring Admin sign-off</CardDescription>
            </div>
          </div>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate('/accounts')}>
            Accounts Console <ExternalLink className="w-3 h-3 ml-1" />
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="pl-5">Amount (BDT)</TableHead>
                <TableHead>Requested By</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-right pr-5">Decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reversals.map((req) => (
                <TableRow key={req.id}>
                  <TableCell className="pl-5 font-semibold tabular-nums">
                    ৳{Number(req.requested_amount).toFixed(2)}
                  </TableCell>
                  <TableCell className="text-xs">{req.requested_by_name || 'Accountant'}</TableCell>
                  <TableCell className="text-xs max-w-md">{req.reason}</TableCell>
                  <TableCell className="text-right pr-5 space-x-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      data-testid={`approve-reversal-${req.id}`}
                      onClick={() => {
                        setDecisionNotes('');
                        setNoteDialog({
                          kind: 'reversal',
                          id: req.id,
                          action: 'approved',
                          title: `Approve ৳${Number(req.requested_amount).toFixed(2)} Payment Reversal`,
                        });
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-destructive"
                      onClick={() => {
                        setDecisionNotes('');
                        setNoteDialog({
                          kind: 'reversal',
                          id: req.id,
                          action: 'rejected',
                          title: 'Reject Payment Reversal Request',
                        });
                      }}
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {reversals.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground">
                    No pending payment reversal requests.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Semester Result Batches */}
      <Card className="surface-card overflow-hidden">
        <CardHeader className="border-b border-border/60 py-3.5 px-5 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-primary" />
            <div>
              <CardTitle className="text-sm font-semibold">Semester Result Approval Queue</CardTitle>
              <CardDescription className="text-xs">Submitted or HOD-verified result batches awaiting Admin approval</CardDescription>
            </div>
          </div>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate('/result-sheet')}>
            Result Sheet Console <ExternalLink className="w-3 h-3 ml-1" />
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="pl-5">Dept &amp; Sem</TableHead>
                <TableHead>Origin</TableHead>
                <TableHead>Students</TableHead>
                <TableHead>Workflow Status</TableHead>
                <TableHead className="text-right pr-5">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resultBatches.map((batch) => (
                <TableRow key={batch.id}>
                  <TableCell className="pl-5 font-medium text-xs">
                    Tech {batch.technology_code} • Sem {batch.semester}
                  </TableCell>
                  <TableCell className="text-xs capitalize">{batch.result_origin}</TableCell>
                  <TableCell className="text-xs tabular-nums">{batch.total_students}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{batch.workflow_status}</Badge>
                  </TableCell>
                  <TableCell className="text-right pr-5 space-x-1">
                    {batch.workflow_status !== 'correction_requested' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setDecisionNotes('');
                          setNoteDialog({
                            kind: 'result_batch',
                            id: batch.id,
                            action: 'admin_approve',
                            title: `Approve Result Batch (Tech ${batch.technology_code} Sem ${batch.semester})`,
                          });
                        }}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Admin Approve
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-amber-600"
                      onClick={() => {
                        setDecisionNotes('');
                        setNoteDialog({
                          kind: 'result_batch',
                          id: batch.id,
                          action: 'request_correction',
                          title: 'Request Result Correction',
                        });
                      }}
                    >
                      Request Correction
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {resultBatches.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                    No result batches pending Admin action.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Class Routines & Assessment Sheets & Unverified Grading */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="surface-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-primary" /> Pending Class Routines ({pendingRoutines.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              {pendingRoutines.length === 0
                ? 'All submitted routine slots are reviewed.'
                : `${pendingRoutines.length} routine slot(s) awaiting final approval/publication.`}
            </p>
            <div className="flex gap-2">
              {pendingRoutines.length > 0 && (
                <Button size="sm" onClick={handleApproveAllRoutines} disabled={busyId === 'routines-batch'}>
                  Approve &amp; Publish All
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => navigate('/routine')}>
                Open Routine Console
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="surface-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-primary" /> Assessment Sheets ({pendingSheets.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              {pendingSheets.length === 0
                ? 'No continuous assessment sheets awaiting review.'
                : `${pendingSheets.length} assessment sheet(s) in submitted/reviewed state.`}
            </p>
            <Button size="sm" variant="outline" onClick={() => navigate('/assessment-marks')}>
              <ClipboardCheck className="w-3.5 h-3.5 mr-1" /> Open Assessment Marks
            </Button>
          </CardContent>
        </Card>

        <Card className="surface-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500" /> BTEB Regulations ({unverifiedRegs.length} Unverified)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-muted-foreground">
              {unverifiedRegs.length === 0
                ? 'All active grading regulations are verified.'
                : `${unverifiedRegs.map((r) => r.code).join(', ')} requires Admin BTEB verification before result publication.`}
            </p>
            <Button size="sm" variant="outline" onClick={() => navigate('/examinations')}>
              Review in Examinations
            </Button>
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(noteDialog)} onOpenChange={(o) => !o && setNoteDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">{noteDialog?.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs">
              Review Notes {noteDialog?.action === 'request_correction' ? '(Required)' : '(Optional)'}
            </Label>
            <Textarea
              rows={3}
              value={decisionNotes}
              onChange={(e) => setDecisionNotes(e.target.value)}
              placeholder="Document authorization decision…"
              className="text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setNoteDialog(null)}>Cancel</Button>
            <Button
              size="sm"
              disabled={busyId !== null}
              onClick={handleConfirmDecision}
              data-testid="confirm-approval-decision-btn"
            >
              {busyId && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              Confirm Decision
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
