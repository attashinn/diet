import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileUp,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import { useCoursework, type AcademicAssignment, type AssignmentSubmission } from '@/hooks/useCoursework';
import {
  deriveStudentEffectiveStatus,
  formatFileSize,
  type EffectiveSubmissionStatus,
} from '@/lib/coursework-utils';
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
import { Textarea } from '@/components/ui/textarea';

interface StudentAssignmentsSectionProps {
  studentId?: string | null;
}

const statusMeta: Record<EffectiveSubmissionStatus, { label: string; className: string }> = {
  pending: {
    label: 'Pending',
    className: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  },
  submitted: {
    label: 'Submitted',
    className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  },
  late: {
    label: 'Submitted Late',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  },
  missing: {
    label: 'Missing',
    className: 'bg-destructive/10 text-destructive border-destructive/25',
  },
  resubmission_requested: {
    label: 'Resubmission Requested',
    className: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
  },
  graded: {
    label: 'Graded',
    className: 'bg-success/10 text-success border-success/25',
  },
};

export const StudentAssignmentsSection = ({ studentId }: StudentAssignmentsSectionProps) => {
  const {
    assignments,
    submissions,
    loading,
    submitStudentAnswer,
    openAttachment,
  } = useCoursework();

  const [statusFilter, setStatusFilter] = useState<'all' | EffectiveSubmissionStatus>('all');
  const [selectedAssignment, setSelectedAssignment] = useState<AcademicAssignment | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submissionByAssignment = useMemo(() => {
    const map = new Map<string, AssignmentSubmission>();
    for (const sub of submissions) {
      if (!studentId || sub.student_id === studentId) {
        map.set(sub.assignment_id, sub);
      }
    }
    return map;
  }, [submissions, studentId]);

  const enriched = useMemo(() => {
    return assignments.map((assign) => {
      const sub = submissionByAssignment.get(assign.id) || null;
      const effectiveStatus = deriveStudentEffectiveStatus({
        submissionStatus: sub?.status,
        dueAt: assign.due_at,
      });
      return { assign, sub, effectiveStatus };
    });
  }, [assignments, submissionByAssignment]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return enriched;
    return enriched.filter((item) => item.effectiveStatus === statusFilter);
  }, [enriched, statusFilter]);

  const counts = useMemo(() => {
    let pending = 0;
    let missing = 0;
    let submitted = 0;
    let graded = 0;
    let resub = 0;
    for (const item of enriched) {
      if (item.effectiveStatus === 'pending') pending += 1;
      else if (item.effectiveStatus === 'missing') missing += 1;
      else if (item.effectiveStatus === 'submitted' || item.effectiveStatus === 'late') submitted += 1;
      else if (item.effectiveStatus === 'graded') graded += 1;
      else if (item.effectiveStatus === 'resubmission_requested') resub += 1;
    }
    return { pending, missing, submitted, graded, resub };
  }, [enriched]);

  const openSubmitDialog = (assign: AcademicAssignment, sub: AssignmentSubmission | null) => {
    setSelectedAssignment(assign);
    setAnswerText(sub?.submission_text || '');
    setSelectedFile(null);
  };

  const handleOpenAttachment = async (key: string) => {
    try {
      await openAttachment(key);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to download attachment');
    }
  };

  const handleSubmit = async () => {
    if (!selectedAssignment) return;
    const existing = submissionByAssignment.get(selectedAssignment.id) || null;
    const trimmed = answerText.trim();

    if (!trimmed && !selectedFile && !existing?.attachment_key) {
      toast.error('Please write an answer or attach a submission file');
      return;
    }
    if (selectedFile && !selectedAssignment.allow_file_submission) {
      toast.error('File uploads are disabled for this assignment');
      return;
    }

    setSubmitting(true);
    const { error } = await submitStudentAnswer({
      assignmentId: selectedAssignment.id,
      submissionText: trimmed || null,
      file: selectedFile,
      existingAttachment:
        !selectedFile && existing?.attachment_key
          ? {
              key: existing.attachment_key,
              name: existing.attachment_name,
              mime: existing.attachment_mime,
              size: existing.attachment_size,
            }
          : undefined,
    });
    setSubmitting(false);

    if (error) {
      toast.error(error);
      return;
    }

    toast.success(
      existing ? 'Resubmission uploaded successfully' : 'Assignment submitted successfully',
    );
    setSelectedAssignment(null);
    setAnswerText('');
    setSelectedFile(null);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Status Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Pending</p>
            <p className="text-xl font-bold text-sky-600 dark:text-sky-400">{counts.pending}</p>
          </CardContent>
        </Card>
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Submitted / Late</p>
            <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{counts.submitted}</p>
          </CardContent>
        </Card>
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Resubmission</p>
            <p className="text-xl font-bold text-amber-600 dark:text-amber-400">{counts.resub}</p>
          </CardContent>
        </Card>
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Missing</p>
            <p className="text-xl font-bold text-destructive">{counts.missing}</p>
          </CardContent>
        </Card>
        <Card className="glass-card">
          <CardContent className="p-3.5">
            <p className="text-xs text-muted-foreground">Graded</p>
            <p className="text-xl font-bold text-primary">{counts.graded}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Assigned Coursework ({filtered.length})</h2>
          <p className="text-xs text-muted-foreground">
            Automatically synced with your enrolled subjects and academic group
          </p>
        </div>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder="Filter status" />
          </SelectTrigger>
          <SelectContent className="bg-popover border shadow-lg z-50">
            <SelectItem value="all">All Assignments</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="resubmission_requested">Resubmission Requested</SelectItem>
            <SelectItem value="submitted">Submitted</SelectItem>
            <SelectItem value="late">Submitted Late</SelectItem>
            <SelectItem value="missing">Missing</SelectItem>
            <SelectItem value="graded">Graded</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <Card className="glass-card rounded-2xl">
          <CardContent className="py-12 text-center">
            <BookOpen className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground">No assignments found</p>
            <p className="text-xs text-muted-foreground mt-1">
              Assignments published by your subject instructors will appear here automatically.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map(({ assign, sub, effectiveStatus }) => {
            const meta = statusMeta[effectiveStatus];
            const isPastDue = Date.now() > new Date(assign.due_at).getTime();
            const canSubmit =
              assign.status === 'published' &&
              (!sub || sub.status === 'resubmission_requested') &&
              (!isPastDue || assign.allow_late_submission);

            return (
              <Card key={assign.id} className="glass-card rounded-2xl flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {assign.subject?.code || 'SUBJ'}
                        </Badge>
                        <span className="text-xs text-muted-foreground truncate">
                          {assign.subject?.name || 'Subject'}
                        </span>
                      </div>
                      <CardTitle className="text-base mt-1.5">{assign.title}</CardTitle>
                      <CardDescription className="text-xs mt-0.5">
                        Instructor: {assign.teacher?.profile?.full_name || 'Faculty'} • Max Marks:{' '}
                        <strong>{assign.max_marks}</strong>
                      </CardDescription>
                    </div>
                    <Badge variant="outline" className={meta.className}>
                      {meta.label}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 text-xs">
                  {assign.instructions && (
                    <p className="text-muted-foreground bg-muted/40 p-2.5 rounded-lg border border-border/60 whitespace-pre-wrap">
                      {assign.instructions}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-primary" />
                      Due: <strong className="text-foreground">{format(new Date(assign.due_at), 'dd MMM yyyy, hh:mm a')}</strong>
                    </span>
                    {!assign.allow_late_submission && isPastDue && (
                      <Badge variant="destructive" className="text-[10px]">
                        Late Submissions Closed
                      </Badge>
                    )}
                    {assign.attachment_key && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => handleOpenAttachment(assign.attachment_key!)}
                      >
                        <Download className="w-3.5 h-3.5 mr-1" />
                        {assign.attachment_name || 'Brief Attachment'}
                      </Button>
                    )}
                  </div>

                  {sub && (
                    <div className="p-3 rounded-lg border border-border/70 bg-muted/30 space-y-1.5">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="font-medium text-foreground inline-flex items-center gap-1.5">
                          <FileCheck2 className="w-3.5 h-3.5 text-primary" />
                          Attempt #{sub.attempt_number} • Submitted{' '}
                          {format(new Date(sub.submitted_at), 'dd MMM yyyy, hh:mm a')}
                        </span>
                        {sub.status === 'graded' && sub.marks_obtained !== null && (
                          <Badge className="bg-success text-white font-semibold">
                            Score: {sub.marks_obtained} / {assign.max_marks}
                          </Badge>
                        )}
                      </div>

                      {sub.submission_text && (
                        <p className="text-muted-foreground line-clamp-3">
                          <strong>Answer:</strong> {sub.submission_text}
                        </p>
                      )}

                      {sub.attachment_key && (
                        <Button
                          variant="link"
                          size="sm"
                          className="h-auto p-0 text-xs"
                          onClick={() => handleOpenAttachment(sub.attachment_key!)}
                        >
                          <Download className="w-3 h-3 mr-1" />
                          View Submitted File ({sub.attachment_name || 'attachment'}, {formatFileSize(sub.attachment_size)})
                        </Button>
                      )}

                      {(sub.feedback || sub.resubmission_reason) && (
                        <div className="pt-1.5 border-t border-border/50 text-foreground flex items-start gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                          <span>
                            <strong>{sub.status === 'resubmission_requested' ? 'Resubmission Note:' : 'Instructor Feedback:'}</strong>{' '}
                            {sub.resubmission_reason || sub.feedback}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {canSubmit ? (
                      <Button
                        size="sm"
                        className="gradient-primary text-primary-foreground"
                        onClick={() => openSubmitDialog(assign, sub)}
                      >
                        {sub?.status === 'resubmission_requested' ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                            Resubmit Answer
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5 mr-1.5" />
                            Submit Assignment
                          </>
                        )}
                      </Button>
                    ) : sub?.status === 'graded' ? (
                      <span className="text-xs text-success inline-flex items-center gap-1 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Evaluation Finalized
                      </span>
                    ) : sub ? (
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Awaiting Instructor Review
                      </span>
                    ) : assign.status === 'closed' ? (
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Assignment Closed
                      </span>
                    ) : (
                      <span className="text-xs text-destructive inline-flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Deadline Closed
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Submission / Resubmission Modal */}
      <Dialog
        open={Boolean(selectedAssignment)}
        onOpenChange={(open) => {
          if (!open) setSelectedAssignment(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{selectedAssignment?.title}</DialogTitle>
            <DialogDescription>
              {selectedAssignment?.subject?.code} – {selectedAssignment?.subject?.name} • Due{' '}
              {selectedAssignment ? format(new Date(selectedAssignment.due_at), 'dd MMM yyyy, hh:mm a') : ''}
            </DialogDescription>
          </DialogHeader>

          {selectedAssignment && (
            <div className="space-y-4">
              {selectedAssignment.allow_text_submission && (
                <div className="space-y-1.5">
                  <Label htmlFor="student-answer-text">Written Answer</Label>
                  <Textarea
                    id="student-answer-text"
                    rows={5}
                    placeholder="Type your solution, explanation, or notes here..."
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                  />
                </div>
              )}

              {selectedAssignment.allow_file_submission && (
                <div className="space-y-1.5">
                  <Label htmlFor="student-submission-file" className="flex items-center gap-1.5">
                    <FileUp className="w-4 h-4 text-primary" />
                    Attach File (PDF, DOCX, ZIP, Image — max 15 MB)
                  </Label>
                  <Input
                    id="student-submission-file"
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.md,.zip,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                  {selectedFile && (
                    <p className="text-xs text-muted-foreground">
                      Selected: {selectedFile.name} ({formatFileSize(selectedFile.size)})
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedAssignment(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={submitting}
              className="gradient-primary text-primary-foreground"
            >
              {submitting ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Send className="w-4 h-4 mr-1.5" />}
              Submit Work
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StudentAssignmentsSection;
