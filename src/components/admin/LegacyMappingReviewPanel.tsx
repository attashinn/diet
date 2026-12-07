import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  FileWarning,
  Loader2,
  RotateCcw,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAcademicStructure, type AcademicMappingReview } from '@/hooks/useAcademicStructure';
import { reviewAcademicMappingRpc } from '@/lib/neon-admin';
import { getMappingIssueLabel, summarizeMappingReviews } from '@/lib/admin-utils';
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
import { Textarea } from '@/components/ui/textarea';

export const LegacyMappingReviewPanel = () => {
  const { reviews, loading, refetch } = useAcademicStructure({ includeReviews: true });

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_review' | 'resolved' | 'ignored'>('pending_review');
  const [issueFilter, setIssueFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [selectedReview, setSelectedReview] = useState<AcademicMappingReview | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => summarizeMappingReviews(reviews), [reviews]);

  const issueCodes = useMemo(() => Object.keys(summary.byIssueCode).sort(), [summary]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (issueFilter !== 'all' && r.issue_code !== issueFilter) return false;
      if (q) {
        const hay = `${r.issue_code} ${r.entity_type} ${r.description} ${JSON.stringify(r.details)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reviews, statusFilter, issueFilter, search]);

  const handleDecision = async (decision: 'pending_review' | 'resolved' | 'ignored') => {
    if (!selectedReview) return;
    setSaving(true);
    try {
      await reviewAcademicMappingRpc({
        reviewId: selectedReview.id,
        decision,
        notes: reviewNotes || null,
      });
      toast.success(`Mapping review marked as "${decision.replace('_', ' ')}"`);
      setSelectedReview(null);
      setReviewNotes('');
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save mapping review');
    } finally {
      setSaving(false);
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
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
        <div>
          <p className="font-semibold">Manual Administrative Verification Required</p>
          <p className="opacity-90">
            Unresolved legacy academic mappings are never auto-approved. Inspect each flagged collision,
            unmapped subject list, or missing section individually before marking it resolved or ignored.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="surface-card">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Flagged</p>
            <p className="text-2xl font-semibold tabular-nums" data-testid="mapping-total-count">{summary.total}</p>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-4">
            <p className="text-xs text-amber-600 dark:text-amber-400">Pending Review</p>
            <p className="text-2xl font-semibold tabular-nums" data-testid="mapping-pending-count">{summary.pending}</p>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-4">
            <p className="text-xs text-emerald-600 dark:text-emerald-400">Manually Resolved</p>
            <p className="text-2xl font-semibold tabular-nums">{summary.resolved}</p>
          </CardContent>
        </Card>
        <Card className="surface-card">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Ignored</p>
            <p className="text-2xl font-semibold tabular-nums">{summary.ignored}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="surface-card overflow-hidden">
        <CardHeader className="border-b border-border/60 py-4 px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Unresolved Legacy Academic Mappings</CardTitle>
              <CardDescription className="text-xs">
                Showing {filtered.length} of {reviews.length} legacy data review entries
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search code, roll, name…"
                  className="h-8 text-xs pl-8"
                />
              </div>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
              >
                <SelectTrigger className="w-36 h-8 text-xs" data-testid="mapping-status-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending_review">Pending ({summary.pending})</SelectItem>
                  <SelectItem value="resolved">Resolved ({summary.resolved})</SelectItem>
                  <SelectItem value="ignored">Ignored ({summary.ignored})</SelectItem>
                  <SelectItem value="all">All ({summary.total})</SelectItem>
                </SelectContent>
              </Select>
              <Select value={issueFilter} onValueChange={setIssueFilter}>
                <SelectTrigger className="w-56 h-8 text-xs">
                  <SelectValue placeholder="All Issue Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Issue Types</SelectItem>
                  {issueCodes.map((code) => (
                    <SelectItem key={code} value={code}>
                      {getMappingIssueLabel(code)} ({summary.byIssueCode[code]?.total || 0})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="pl-5">Issue Type</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right pr-5">Inspect &amp; Decide</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((rev) => (
                <TableRow key={rev.id}>
                  <TableCell className="pl-5 align-top py-3">
                    <div className="space-y-1">
                      <Badge variant="outline" className="text-[11px] font-medium">
                        {getMappingIssueLabel(rev.issue_code)}
                      </Badge>
                      <p className="text-[10px] text-muted-foreground font-mono">{rev.issue_code}</p>
                    </div>
                  </TableCell>
                  <TableCell className="align-top py-3 text-xs font-mono">
                    <div>{rev.entity_type}</div>
                    {rev.entity_id && (
                      <div className="text-[10px] text-muted-foreground">{rev.entity_id.slice(0, 8)}…</div>
                    )}
                  </TableCell>
                  <TableCell className="align-top py-3 text-xs max-w-md">
                    <p className="text-foreground leading-relaxed">{rev.description}</p>
                  </TableCell>
                  <TableCell className="align-top py-3">
                    <Badge
                      variant={
                        rev.status === 'resolved'
                          ? 'default'
                          : rev.status === 'ignored'
                            ? 'secondary'
                            : 'outline'
                      }
                      className={
                        rev.status === 'pending_review'
                          ? 'border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10'
                          : ''
                      }
                    >
                      {rev.status.replace('_', ' ')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right pr-5 align-top py-3">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      data-testid={`review-mapping-btn-${rev.id}`}
                      onClick={() => {
                        setSelectedReview(rev);
                        setReviewNotes(
                          typeof rev.details?.review_notes === 'string' ? rev.details.review_notes : '',
                        );
                      }}
                    >
                      <FileWarning className="w-3.5 h-3.5 mr-1" /> Review
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-10 text-sm text-muted-foreground">
                    No legacy mapping entries match the selected filters.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={Boolean(selectedReview)} onOpenChange={(o) => !o && setSelectedReview(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-base">
              Inspect Legacy Mapping: {selectedReview ? getMappingIssueLabel(selectedReview.issue_code) : ''}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Verify the underlying academic records before applying a human decision.
            </DialogDescription>
          </DialogHeader>
          {selectedReview && (
            <div className="space-y-3 py-1">
              <div className="rounded-md bg-muted/40 p-3 text-xs space-y-1.5">
                <p className="font-medium text-foreground">{selectedReview.description}</p>
                <p className="text-muted-foreground font-mono">
                  Entity: {selectedReview.entity_type} | ID: {selectedReview.entity_id || '—'}
                </p>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Captured Metadata (Read-Only)</Label>
                <pre className="rounded-md border bg-muted/20 p-2.5 text-[11px] font-mono overflow-x-auto max-h-48">
                  {JSON.stringify(selectedReview.details, null, 2)}
                </pre>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Administrator Verification Note</Label>
                <Textarea
                  data-testid="mapping-review-notes"
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Document how the discrepancy was verified or why it is ignored…"
                  className="text-xs"
                />
              </div>
            </div>
          )}
          <DialogFooter className="flex flex-wrap gap-2 sm:justify-between">
            <div className="flex gap-2">
              {selectedReview?.status !== 'pending_review' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => handleDecision('pending_review')}
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reopen Pending
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                data-testid="mapping-ignore-btn"
                disabled={saving}
                onClick={() => handleDecision('ignored')}
              >
                <EyeOff className="w-3.5 h-3.5 mr-1" /> Ignore
              </Button>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setSelectedReview(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                data-testid="mapping-resolve-btn"
                disabled={saving}
                onClick={() => handleDecision('resolved')}
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1" />}
                Mark Resolved
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
