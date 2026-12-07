import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit3,
  Eye,
  FileText,
  FileUp,
  History,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import DashboardLayout from '@/components/DashboardLayout';
import StudentAssignmentsSection from '@/components/StudentAssignmentsSection';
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
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import {
  useCoursework,
  type AcademicAssignment,
  type AssignmentSubmissionEvent,
} from '@/hooks/useCoursework';
import { useProfile } from '@/hooks/useProfile';
import { useTeacherAssignments } from '@/hooks/useTeacherAssignments';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useUserRole } from '@/hooks/useUserRole';
import {
  computeAssignmentRosterStats,
  formatFileSize,
  toDatetimeLocalValue,
  type AssignmentRosterEntry,
} from '@/lib/coursework-utils';

const rosterStatusBadge: Record<string, { label: string; className: string }> = {
  pending: {
    label: 'Pending',
    className: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
  },
  missing: {
    label: 'Missing',
    className: 'bg-destructive/10 text-destructive border-destructive/25',
  },
  submitted: {
    label: 'Submitted',
    className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  },
  late: {
    label: 'Late',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  },
  resubmission_requested: {
    label: 'Resubmission',
    className: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35',
  },
  graded: {
    label: 'Graded',
    className: 'bg-success/10 text-success border-success/25',
  },
};

const Coursework = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, teacherDetails, studentDetails, loading: profileLoading } = useProfile();
  const { role, loading: roleLoading } = useUserRole(user?.id);
  const { technologies } = useTechnologies();

  const isAdmin = role === 'admin';
  const isHodOnly = role === 'hod';
  const isTeacher = role === 'teacher';
  const isStudentOnly = role === 'student';
  const canCreateOrGrade = isAdmin || isTeacher;

  const {
    assignments: teacherAllocations,
    loading: allocLoading,
  } = useTeacherAssignments(undefined, undefined, {
    teacherId: isTeacher ? teacherDetails?.id : undefined,
    enabled: !roleLoading && (isAdmin || (isTeacher && Boolean(teacherDetails?.id))),
  });

  const {
    assignments,
    submissions,
    loading: cwLoading,
    createAssignment,
    updateAssignment,
    deleteAssignment,
    fetchAssignmentRoster,
    fetchSubmissionEvents,
    reviewSubmission,
    openAttachment,
  } = useCoursework();

  const hodTechCode = useMemo(() => {
    if (!isHodOnly || !teacherDetails) return '';
    if (teacherDetails.department_code) return teacherDetails.department_code;
    const match = technologies.find(
      (t) =>
        t.code === teacherDetails.department ||
        t.name === teacherDetails.department ||
        t.name_bn === teacherDetails.department,
    );
    return match?.code || '';
  }, [isHodOnly, teacherDetails, technologies]);

  const [filterTech, setFilterTech] = useState<string>('all');
  const [filterSemester, setFilterSemester] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');

  const [roster, setRoster] = useState<AssignmentRosterEntry[]>([]);
  const [events, setEvents] = useState<AssignmentSubmissionEvent[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterStatusFilter, setRosterStatusFilter] = useState<string>('all');

  // Create/Edit Assignment dialog state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<AcademicAssignment | null>(null);
  const [formTsaId, setFormTsaId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formInstructions, setFormInstructions] = useState('');
  const [formMaxMarks, setFormMaxMarks] = useState('5');
  const [formDueAt, setFormDueAt] = useState(toDatetimeLocalValue());
  const [formAllowLate, setFormAllowLate] = useState(true);
  const [formAllowFile, setFormAllowFile] = useState(true);
  const [formAllowText, setFormAllowText] = useState(true);
  const [formSyncMarks, setFormSyncMarks] = useState(true);
  const [formStatus, setFormStatus] = useState<'draft' | 'published'>('published');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Grade / Request Resubmission modal
  const [reviewTarget, setReviewTarget] = useState<AssignmentRosterEntry | null>(null);
  const [reviewAction, setReviewAction] = useState<'grade' | 'request_resubmission'>('grade');
  const [reviewMarks, setReviewMarks] = useState('');
  const [reviewFeedback, setReviewFeedback] = useState('');
  const [reviewReason, setReviewReason] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [authLoading, user, navigate]);

  const effectiveTech = isHodOnly && hodTechCode ? hodTechCode : filterTech === 'all' ? '' : filterTech;

  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (effectiveTech && a.technology_code !== effectiveTech) return false;
      if (filterSemester !== 'all' && a.semester !== Number(filterSemester)) return false;
      if (filterStatus !== 'all' && a.status !== filterStatus) return false;
      return true;
    });
  }, [assignments, effectiveTech, filterSemester, filterStatus]);

  useEffect(() => {
    if (isStudentOnly) return;
    if (filteredAssignments.length === 0) {
      setSelectedAssignmentId('');
      return;
    }
    if (!filteredAssignments.some((a) => a.id === selectedAssignmentId)) {
      setSelectedAssignmentId(filteredAssignments[0].id);
    }
  }, [filteredAssignments, selectedAssignmentId, isStudentOnly]);

  const selectedAssignment = useMemo(
    () => filteredAssignments.find((a) => a.id === selectedAssignmentId) || null,
    [filteredAssignments, selectedAssignmentId],
  );

  const loadSelectedDetails = useCallback(async () => {
    if (!selectedAssignmentId || isStudentOnly) {
      setRoster([]);
      setEvents([]);
      return;
    }
    setRosterLoading(true);
    const [rosterRes, eventRes] = await Promise.all([
      fetchAssignmentRoster(selectedAssignmentId),
      fetchSubmissionEvents(selectedAssignmentId),
    ]);
    if (rosterRes.error) toast.error(rosterRes.error);
    setRoster(rosterRes.roster);
    setEvents(eventRes.events);
    setRosterLoading(false);
  }, [selectedAssignmentId, isStudentOnly, fetchAssignmentRoster, fetchSubmissionEvents]);

  useEffect(() => {
    void loadSelectedDetails();
  }, [loadSelectedDetails, submissions]);

  const rosterMetrics = useMemo(() => computeAssignmentRosterStats(roster), [roster]);

  const visibleRoster = useMemo(() => {
    if (rosterStatusFilter === 'all') return roster;
    return roster.filter((r) => r.effective_status === rosterStatusFilter);
  }, [roster, rosterStatusFilter]);

  const openCreateModal = () => {
    setEditingAssignment(null);
    setFormTsaId(teacherAllocations[0]?.id || '');
    setFormTitle('');
    setFormInstructions('');
    setFormMaxMarks('5');
    setFormDueAt(toDatetimeLocalValue());
    setFormAllowLate(true);
    setFormAllowFile(true);
    setFormAllowText(true);
    setFormSyncMarks(true);
    setFormStatus('published');
    setFormFile(null);
    setEditorOpen(true);
  };

  useEffect(() => {
    if (editorOpen && !editingAssignment && !formTsaId && teacherAllocations.length > 0) {
      setFormTsaId(teacherAllocations[0].id);
    }
  }, [editorOpen, editingAssignment, formTsaId, teacherAllocations]);

  const openEditModal = (assign: AcademicAssignment) => {
    setEditingAssignment(assign);
    setFormTsaId(assign.teacher_assignment_id);
    setFormTitle(assign.title);
    setFormInstructions(assign.instructions || '');
    setFormMaxMarks(String(assign.max_marks));
    setFormDueAt(toDatetimeLocalValue(assign.due_at));
    setFormAllowLate(assign.allow_late_submission);
    setFormAllowFile(assign.allow_file_submission);
    setFormAllowText(assign.allow_text_submission);
    setFormSyncMarks(assign.sync_to_assessment);
    setFormStatus(assign.status === 'draft' ? 'draft' : 'published');
    setFormFile(null);
    setEditorOpen(true);
  };

  const handleSaveAssignment = async () => {
    if (!formTitle.trim() || formTitle.trim().length < 3) {
      toast.error('Please enter an assignment title (at least 3 characters)');
      return;
    }
    const marksNum = Number(formMaxMarks);
    if (!Number.isFinite(marksNum) || marksNum <= 0 || marksNum > 1000) {
      toast.error('Maximum marks must be between 0.5 and 1000');
      return;
    }
    if (!formDueAt) {
      toast.error('Please choose a submission deadline');
      return;
    }
    if (!formAllowFile && !formAllowText) {
      toast.error('Enable at least one submission method (File Upload or Written Answer)');
      return;
    }

    const dueIso = new Date(formDueAt).toISOString();
    setSavingForm(true);

    if (editingAssignment) {
      const { error } = await updateAssignment(editingAssignment.id, {
        title: formTitle.trim(),
        instructions: formInstructions.trim() || null,
        max_marks: marksNum,
        due_at: dueIso,
        allow_late_submission: formAllowLate,
        allow_file_submission: formAllowFile,
        allow_text_submission: formAllowText,
        sync_to_assessment: formSyncMarks,
        status: editingAssignment.status === 'closed' ? 'closed' : formStatus,
        file: formFile,
      });
      setSavingForm(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success('Assignment updated successfully');
      setEditorOpen(false);
      return;
    }

    if (!formTsaId) {
      setSavingForm(false);
      toast.error('Select an active subject & group allocation');
      return;
    }

    const { data, error } = await createAssignment({
      teacher_assignment_id: formTsaId,
      title: formTitle.trim(),
      instructions: formInstructions.trim() || undefined,
      max_marks: marksNum,
      due_at: dueIso,
      allow_late_submission: formAllowLate,
      allow_file_submission: formAllowFile,
      allow_text_submission: formAllowText,
      sync_to_assessment: formSyncMarks,
      status: formStatus,
      file: formFile,
    });
    setSavingForm(false);

    if (error) {
      toast.error(error);
      return;
    }

    if (data?.id) setSelectedAssignmentId(data.id);
    toast.success(
      formStatus === 'published'
        ? 'Assignment published and enrolled students notified'
        : 'Assignment saved as draft',
    );
    setEditorOpen(false);
  };

  const handleTogglePublish = async (assign: AcademicAssignment, nextStatus: 'published' | 'closed' | 'draft') => {
    const { error } = await updateAssignment(assign.id, { status: nextStatus });
    if (error) {
      toast.error(error);
      return;
    }
    toast.success(
      nextStatus === 'published'
        ? 'Assignment published to enrolled students'
        : nextStatus === 'closed'
          ? 'Assignment closed'
          : 'Assignment moved to draft',
    );
  };

  const handleDelete = async (assign: AcademicAssignment) => {
    const { error } = await deleteAssignment(assign.id);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success('Assignment deleted');
  };

  const openReviewModal = (entry: AssignmentRosterEntry, action: 'grade' | 'request_resubmission') => {
    setReviewTarget(entry);
    setReviewAction(action);
    setReviewMarks(
      entry.marks_obtained !== null && entry.marks_obtained !== undefined
        ? String(entry.marks_obtained)
        : String(selectedAssignment?.max_marks ?? 5),
    );
    setReviewFeedback(entry.feedback || '');
    setReviewReason(entry.resubmission_reason || '');
  };

  const handleSubmitReview = async () => {
    if (!reviewTarget?.submission_id || !selectedAssignment) return;

    if (reviewAction === 'grade') {
      const m = Number(reviewMarks);
      if (!Number.isFinite(m) || m < 0 || m > selectedAssignment.max_marks) {
        toast.error(`Marks must be between 0 and ${selectedAssignment.max_marks}`);
        return;
      }
      setReviewSaving(true);
      const { error } = await reviewSubmission({
        submissionId: reviewTarget.submission_id,
        action: 'grade',
        marksObtained: m,
        feedback: reviewFeedback,
      });
      setReviewSaving(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(`Graded ${reviewTarget.student_name} (${m} / ${selectedAssignment.max_marks})`);
    } else {
      if (!reviewReason.trim() && !reviewFeedback.trim()) {
        toast.error('Please enter a reason or feedback for requesting resubmission');
        return;
      }
      setReviewSaving(true);
      const { error } = await reviewSubmission({
        submissionId: reviewTarget.submission_id,
        action: 'request_resubmission',
        feedback: reviewFeedback,
        resubmissionReason: reviewReason || reviewFeedback,
      });
      setReviewSaving(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success(`Resubmission requested from ${reviewTarget.student_name}`);
    }

    setReviewTarget(null);
    await loadSelectedDetails();
  };

  const handleDownloadKey = async (key: string) => {
    try {
      await openAttachment(key);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to download attachment');
    }
  };

  if (authLoading || profileLoading || roleLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  const backPath = isAdmin ? '/admin' : isHodOnly ? '/hod' : isStudentOnly ? '/student' : '/teacher';

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-border/70 pb-5">
          <div>
            <Button variant="ghost" size="sm" onClick={() => navigate(backPath)} className="mb-1.5 -ml-2">
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Back to Portal
            </Button>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2.5">
              <ClipboardList className="w-6 h-6 text-primary" />
              {isStudentOnly ? 'My Coursework & Assignments' : 'Assignment & Submission Management'}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isStudentOnly
                ? `${profile?.full_name || 'Student'} • View published coursework, upload files or written answers, and track grading feedback`
                : isHodOnly
                  ? `Department Oversight (Tech ${hodTechCode}) • Read-only tracking of department assignments, deadlines & compliance`
                  : 'Create allocation-scoped coursework, distribute files securely, and evaluate student submissions'}
            </p>
          </div>

          {canCreateOrGrade && !isStudentOnly && (
            <Button
              onClick={openCreateModal}
              disabled={allocLoading || teacherAllocations.length === 0}
              className="gradient-primary text-primary-foreground"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              New Assignment
            </Button>
          )}
        </div>

        {/* Student Portal View */}
        {isStudentOnly ? (
          <StudentAssignmentsSection studentId={studentDetails?.id} />
        ) : (
          <>
            {/* Missing allocation notice for unassigned teachers */}
            {isTeacher && !allocLoading && teacherAllocations.length === 0 && (
              <Card className="border-amber-500/30 bg-amber-500/10">
                <CardContent className="p-4 flex items-center gap-3 text-xs">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>
                    You do not have any active subject allocations yet. Contact your administrator to allocate your subject and student group before creating assignments.
                  </span>
                </CardContent>
              </Card>
            )}

            {/* Filters */}
            <Card className="glass-card">
              <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {!isHodOnly && (
                  <div>
                    <Label className="text-xs mb-1 block">Technology</Label>
                    <Select value={filterTech} onValueChange={setFilterTech}>
                      <SelectTrigger>
                        <SelectValue placeholder="All Technologies" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border shadow-lg z-50">
                        <SelectItem value="all">All Technologies</SelectItem>
                        {technologies.map((t) => (
                          <SelectItem key={t.code} value={t.code}>
                            {t.name} ({t.code})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div>
                  <Label className="text-xs mb-1 block">Semester</Label>
                  <Select value={filterSemester} onValueChange={setFilterSemester}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Semesters" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="all">All Semesters</SelectItem>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                        <SelectItem key={s} value={String(s)}>
                          Semester {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs mb-1 block">Status</Label>
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger>
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="published">Published</SelectItem>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Split Layout: Assignment Catalog + Live Roster & Grading */}
            {cwLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-7 h-7 animate-spin text-primary" />
              </div>
            ) : filteredAssignments.length === 0 ? (
              <Card className="glass-card">
                <CardContent className="py-14 text-center">
                  <BookOpen className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
                  <p className="font-medium text-sm">No assignments matching these filters</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {canCreateOrGrade
                      ? 'Click "New Assignment" to create and publish coursework for your allocated students.'
                      : 'Coursework published by department faculty will appear here automatically.'}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Left: Assignment List */}
                <div className="xl:col-span-5 space-y-3">
                  {filteredAssignments.map((assign) => {
                    const active = assign.id === selectedAssignment?.id;
                    const subCount = submissions.filter((s) => s.assignment_id === assign.id).length;
                    const gradedCount = submissions.filter(
                      (s) => s.assignment_id === assign.id && s.status === 'graded',
                    ).length;

                    return (
                      <Card
                        key={assign.id}
                        onClick={() => setSelectedAssignmentId(assign.id)}
                        className={`cursor-pointer transition-all ${
                          active
                            ? 'border-primary ring-1 ring-primary/30 bg-primary/[0.03]'
                            : 'glass-card hover:border-primary/40'
                        }`}
                      >
                        <CardContent className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Badge variant="outline" className="font-mono text-[10px]">
                                  {assign.subject?.code}
                                </Badge>
                                <Badge variant="secondary" className="text-[10px]">
                                  Tech {assign.technology_code} • Sem {assign.semester}
                                </Badge>
                                {assign.batch_code && (
                                  <Badge variant="outline" className="text-[10px]">
                                    Batch {assign.batch_code}
                                  </Badge>
                                )}
                              </div>
                              <h3 className="font-semibold text-sm text-foreground mt-1.5">{assign.title}</h3>
                              <p className="text-[11px] text-muted-foreground">
                                {assign.subject?.name} • {assign.teacher?.profile?.full_name || 'Instructor'}
                              </p>
                            </div>
                            <Badge
                              variant={
                                assign.status === 'published'
                                  ? 'default'
                                  : assign.status === 'closed'
                                    ? 'secondary'
                                    : 'outline'
                              }
                              className="capitalize text-[10px] shrink-0"
                            >
                              {assign.status}
                            </Badge>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                            <span className="inline-flex items-center gap-1">
                              <CalendarClock className="w-3.5 h-3.5" />
                              Due {format(new Date(assign.due_at), 'dd MMM, hh:mm a')}
                            </span>
                            <span>
                              Max <strong>{assign.max_marks}</strong> • {subCount} sub ({gradedCount} graded)
                            </span>
                          </div>

                          {canCreateOrGrade && (
                            <div
                              className="flex flex-wrap gap-1.5 pt-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => openEditModal(assign)}>
                                <Edit3 className="w-3 h-3 mr-1" />
                                Edit
                              </Button>
                              {assign.status === 'draft' && (
                                <Button
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handleTogglePublish(assign, 'published')}
                                >
                                  <Send className="w-3 h-3 mr-1" />
                                  Publish
                                </Button>
                              )}
                              {assign.status === 'published' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handleTogglePublish(assign, 'closed')}
                                >
                                  <Lock className="w-3 h-3 mr-1" />
                                  Close
                                </Button>
                              )}
                              {assign.status === 'closed' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs"
                                  onClick={() => handleTogglePublish(assign, 'published')}
                                >
                                  Reopen
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs text-destructive hover:text-destructive"
                                onClick={() => handleDelete(assign)}
                              >
                                <Trash2 className="w-3 h-3 mr-1" />
                                Delete
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>

                {/* Right: Roster, Submissions, Grading & Event History */}
                <div className="xl:col-span-7 space-y-4">
                  {selectedAssignment && (
                    <>
                      <Card className="glass-card">
                        <CardHeader className="pb-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <CardTitle className="text-base">{selectedAssignment.title}</CardTitle>
                              <CardDescription className="text-xs">
                                {selectedAssignment.subject?.code} – {selectedAssignment.subject?.name} • Due{' '}
                                {format(new Date(selectedAssignment.due_at), 'dd MMM yyyy, hh:mm a')} • Max{' '}
                                {selectedAssignment.max_marks} marks
                              </CardDescription>
                            </div>
                            {selectedAssignment.attachment_key && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleDownloadKey(selectedAssignment.attachment_key!)}
                              >
                                <Download className="w-3.5 h-3.5 mr-1.5" />
                                {selectedAssignment.attachment_name || 'Brief Attachment'}
                              </Button>
                            )}
                          </div>
                          {selectedAssignment.instructions && (
                            <p className="text-xs text-muted-foreground mt-2 p-2.5 rounded-lg bg-muted/40 border border-border/60 whitespace-pre-wrap">
                              {selectedAssignment.instructions}
                            </p>
                          )}
                        </CardHeader>

                        <CardContent className="space-y-4">
                          {/* Roster Metrics */}
                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                            <div className="p-2 rounded-lg bg-muted/40 border">
                              <p className="text-lg font-bold">{rosterMetrics.totalEnrolled}</p>
                              <p className="text-[10px] text-muted-foreground">Enrolled</p>
                            </div>
                            <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20">
                              <p className="text-lg font-bold text-sky-600">{rosterMetrics.pendingCount}</p>
                              <p className="text-[10px] text-muted-foreground">Pending</p>
                            </div>
                            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                              <p className="text-lg font-bold text-emerald-600">{rosterMetrics.submittedCount}</p>
                              <p className="text-[10px] text-muted-foreground">Submitted</p>
                            </div>
                            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20">
                              <p className="text-lg font-bold text-amber-600">{rosterMetrics.lateCount}</p>
                              <p className="text-[10px] text-muted-foreground">Late</p>
                            </div>
                            <div className="p-2 rounded-lg bg-destructive/10 border border-destructive/20">
                              <p className="text-lg font-bold text-destructive">{rosterMetrics.missingCount}</p>
                              <p className="text-[10px] text-muted-foreground">Missing</p>
                            </div>
                            <div className="p-2 rounded-lg bg-success/10 border border-success/20">
                              <p className="text-lg font-bold text-success">{rosterMetrics.gradedCount}</p>
                              <p className="text-[10px] text-muted-foreground">Graded</p>
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="text-xs text-muted-foreground flex items-center gap-3">
                              <span>
                                Completion: <strong className="text-foreground">{rosterMetrics.completionRate}%</strong>
                              </span>
                              <span>
                                Avg Score:{' '}
                                <strong className="text-foreground">
                                  {rosterMetrics.averageMarks !== null
                                    ? `${rosterMetrics.averageMarks} / ${selectedAssignment.max_marks}`
                                    : '—'}
                                </strong>
                              </span>
                            </div>

                            <Select value={rosterStatusFilter} onValueChange={setRosterStatusFilter}>
                              <SelectTrigger className="w-48 h-8 text-xs">
                                <SelectValue placeholder="Filter roster" />
                              </SelectTrigger>
                              <SelectContent className="bg-popover border shadow-lg z-50">
                                <SelectItem value="all">All Students</SelectItem>
                                <SelectItem value="pending">Pending</SelectItem>
                                <SelectItem value="submitted">Submitted</SelectItem>
                                <SelectItem value="late">Late</SelectItem>
                                <SelectItem value="missing">Missing</SelectItem>
                                <SelectItem value="resubmission_requested">Resubmission Requested</SelectItem>
                                <SelectItem value="graded">Graded</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          {rosterLoading ? (
                            <div className="flex items-center justify-center py-8">
                              <Loader2 className="w-5 h-5 animate-spin text-primary" />
                            </div>
                          ) : visibleRoster.length === 0 ? (
                            <div className="py-8 text-center text-xs text-muted-foreground">
                              <Users className="w-7 h-7 mx-auto mb-2 opacity-50" />
                              No student roster rows match this filter.
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead>Roll</TableHead>
                                    <TableHead>Student</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead>Submission</TableHead>
                                    <TableHead className="text-right">Marks</TableHead>
                                    {canCreateOrGrade && <TableHead className="text-right">Review</TableHead>}
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {visibleRoster.map((row) => {
                                    const badge = rosterStatusBadge[row.effective_status] || rosterStatusBadge.pending;
                                    return (
                                      <TableRow key={row.student_id}>
                                        <TableCell className="font-mono text-xs">{row.roll_number}</TableCell>
                                        <TableCell>
                                          <p className="text-xs font-medium">{row.student_name}</p>
                                          <p className="text-[10px] text-muted-foreground">{row.student_email}</p>
                                        </TableCell>
                                        <TableCell>
                                          <Badge variant="outline" className={`text-[10px] ${badge.className}`}>
                                            {badge.label}
                                          </Badge>
                                        </TableCell>
                                        <TableCell className="text-xs max-w-[200px]">
                                          {row.submission_id ? (
                                            <div className="space-y-1">
                                              {row.submission_text && (
                                                <p className="text-[11px] text-muted-foreground line-clamp-2">
                                                  {row.submission_text}
                                                </p>
                                              )}
                                              {row.attachment_key && (
                                                <Button
                                                  variant="link"
                                                  size="sm"
                                                  className="h-auto p-0 text-[11px]"
                                                  onClick={() => handleDownloadKey(row.attachment_key!)}
                                                >
                                                  <Download className="w-3 h-3 mr-1" />
                                                  {row.attachment_name || 'Attachment'}
                                                </Button>
                                              )}
                                              {row.submitted_at && (
                                                <p className="text-[10px] text-muted-foreground">
                                                  Attempt #{row.attempt_number} •{' '}
                                                  {format(new Date(row.submitted_at), 'dd MMM, hh:mm a')}
                                                </p>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-[11px] text-muted-foreground">—</span>
                                          )}
                                        </TableCell>
                                        <TableCell className="text-right text-xs font-semibold">
                                          {row.marks_obtained !== null && row.marks_obtained !== undefined
                                            ? `${row.marks_obtained} / ${selectedAssignment.max_marks}`
                                            : '—'}
                                        </TableCell>
                                        {canCreateOrGrade && (
                                          <TableCell className="text-right">
                                            {row.submission_id ? (
                                              <div className="flex justify-end gap-1">
                                                <Button
                                                  size="sm"
                                                  variant="outline"
                                                  className="h-7 text-[11px]"
                                                  onClick={() => openReviewModal(row, 'grade')}
                                                >
                                                  <CheckCircle2 className="w-3 h-3 mr-1" />
                                                  Grade
                                                </Button>
                                                <Button
                                                  size="sm"
                                                  variant="ghost"
                                                  className="h-7 text-[11px]"
                                                  onClick={() => openReviewModal(row, 'request_resubmission')}
                                                >
                                                  <RotateCcw className="w-3 h-3 mr-1" />
                                                  Resubmit
                                                </Button>
                                              </div>
                                            ) : (
                                              <span className="text-[10px] text-muted-foreground">No entry</span>
                                            )}
                                          </TableCell>
                                        )}
                                      </TableRow>
                                    );
                                  })}
                                </TableBody>
                              </Table>
                            </div>
                          )}
                        </CardContent>
                      </Card>

                      {/* Audit Event Timeline */}
                      <Card className="glass-card">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm flex items-center gap-2">
                            <History className="w-4 h-4 text-primary" />
                            Submission & Grading Activity ({events.length})
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          {events.length === 0 ? (
                            <p className="text-xs text-muted-foreground py-3">
                              No submission or grading events recorded for this assignment yet.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                              {events.map((ev) => (
                                <div
                                  key={ev.id}
                                  className="p-2.5 rounded-lg border bg-muted/30 text-xs flex items-start justify-between gap-3"
                                >
                                  <div>
                                    <Badge variant="outline" className="text-[10px] capitalize mr-2">
                                      {ev.event_type.replace('_', ' ')}
                                    </Badge>
                                    <span className="font-medium">{ev.actor_name || 'User'}</span>
                                    {ev.note && (
                                      <p className="text-[11px] text-muted-foreground mt-0.5">{ev.note}</p>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-muted-foreground shrink-0">
                                    {format(new Date(ev.created_at), 'dd MMM, hh:mm a')}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* Create / Edit Assignment Modal */}
        <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
          <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingAssignment ? 'Edit Assignment' : 'Create Assignment'}</DialogTitle>
              <DialogDescription>
                Scoped to your active subject allocation and enrolled student cohort.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {!editingAssignment && (
                <div className="space-y-1.5">
                  <Label>Allocated Subject & Student Group</Label>
                  <Select value={formTsaId} onValueChange={setFormTsaId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select allocation" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      {teacherAllocations.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.subject?.code} – {a.subject?.name} (Tech {a.technology_code} Sem {a.semester}
                          {a.batch_ref?.batch_code || a.batch ? ` • Batch ${a.batch_ref?.batch_code || a.batch}` : ''}
                          {a.section ? ` Sec ${a.section.section_code}` : ''})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="assign-title">Assignment Title</Label>
                <Input
                  id="assign-title"
                  placeholder="e.g. Lab 01: ER Diagram & Normalization"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="assign-instructions">Instructions</Label>
                <Textarea
                  id="assign-instructions"
                  rows={4}
                  placeholder="Provide detailed instructions, deliverables, and rubric expectations..."
                  value={formInstructions}
                  onChange={(e) => setFormInstructions(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="assign-max-marks">Maximum Marks</Label>
                  <Input
                    id="assign-max-marks"
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={formMaxMarks}
                    onChange={(e) => setFormMaxMarks(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="assign-due-at">Submission Deadline</Label>
                  <Input
                    id="assign-due-at"
                    type="datetime-local"
                    value={formDueAt}
                    onChange={(e) => setFormDueAt(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="assign-brief-file" className="flex items-center gap-1.5">
                  <FileUp className="w-4 h-4 text-primary" />
                  Brief / Starter File Attachment (optional)
                </Label>
                <Input
                  id="assign-brief-file"
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.md,.zip,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => setFormFile(e.target.files?.[0] || null)}
                />
                {formFile ? (
                  <p className="text-xs text-muted-foreground">
                    Selected: {formFile.name} ({formatFileSize(formFile.size)})
                  </p>
                ) : editingAssignment?.attachment_name ? (
                  <p className="text-xs text-muted-foreground">
                    Current attachment: {editingAssignment.attachment_name}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="flex items-center justify-between rounded-lg border p-2.5">
                  <Label htmlFor="sw-file" className="text-xs">Allow File Upload</Label>
                  <Switch id="sw-file" checked={formAllowFile} onCheckedChange={setFormAllowFile} />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-2.5">
                  <Label htmlFor="sw-text" className="text-xs">Allow Written Answer</Label>
                  <Switch id="sw-text" checked={formAllowText} onCheckedChange={setFormAllowText} />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-2.5">
                  <Label htmlFor="sw-late" className="text-xs">Allow Late Submissions</Label>
                  <Switch id="sw-late" checked={formAllowLate} onCheckedChange={setFormAllowLate} />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-2.5">
                  <Label htmlFor="sw-sync" className="text-xs">Sync to Continuous Assessment</Label>
                  <Switch id="sw-sync" checked={formSyncMarks} onCheckedChange={setFormSyncMarks} />
                </div>
              </div>

              {(!editingAssignment || editingAssignment.status === 'draft') && (
                <div className="space-y-1.5">
                  <Label>Publication State</Label>
                  <Select value={formStatus} onValueChange={(v) => setFormStatus(v as 'draft' | 'published')}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      <SelectItem value="published">Publish Immediately (Notify Enrolled Students)</SelectItem>
                      <SelectItem value="draft">Save as Draft</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={savingForm}>
                Cancel
              </Button>
              <Button
                onClick={handleSaveAssignment}
                disabled={savingForm}
                className="gradient-primary text-primary-foreground"
              >
                {savingForm && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {editingAssignment ? 'Save Changes' : formStatus === 'published' ? 'Publish Assignment' : 'Save Draft'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Grade / Request Resubmission Modal */}
        <Dialog open={Boolean(reviewTarget)} onOpenChange={(o) => !o && setReviewTarget(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {reviewAction === 'grade' ? 'Evaluate & Award Marks' : 'Request Resubmission'}
              </DialogTitle>
              <DialogDescription>
                {reviewTarget?.student_name} (Roll {reviewTarget?.roll_number}) • Attempt #{reviewTarget?.attempt_number}
              </DialogDescription>
            </DialogHeader>

            {reviewTarget && (
              <div className="space-y-4">
                {reviewTarget.submission_text && (
                  <div className="p-3 rounded-lg bg-muted/40 border text-xs whitespace-pre-wrap max-h-40 overflow-y-auto">
                    <p className="font-semibold text-foreground mb-1 flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" /> Student Answer:
                    </p>
                    {reviewTarget.submission_text}
                  </div>
                )}

                {reviewTarget.attachment_key && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleDownloadKey(reviewTarget.attachment_key!)}
                  >
                    <Eye className="w-3.5 h-3.5 mr-1.5" />
                    Open Attached File ({reviewTarget.attachment_name || 'submission'})
                  </Button>
                )}

                {reviewAction === 'grade' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="review-marks">
                      Marks Obtained (Max {selectedAssignment?.max_marks ?? 5})
                    </Label>
                    <Input
                      id="review-marks"
                      type="number"
                      min="0"
                      max={selectedAssignment?.max_marks ?? 100}
                      step="0.5"
                      value={reviewMarks}
                      onChange={(e) => setReviewMarks(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="review-reason">Resubmission Reason</Label>
                    <Input
                      id="review-reason"
                      placeholder="Explain what needs revision..."
                      value={reviewReason}
                      onChange={(e) => setReviewReason(e.target.value)}
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="review-feedback">Instructor Feedback</Label>
                  <Textarea
                    id="review-feedback"
                    rows={3}
                    placeholder="Constructive evaluation notes for the student..."
                    value={reviewFeedback}
                    onChange={(e) => setReviewFeedback(e.target.value)}
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={() => setReviewTarget(null)} disabled={reviewSaving}>
                Cancel
              </Button>
              <Button
                onClick={handleSubmitReview}
                disabled={reviewSaving}
                className="gradient-primary text-primary-foreground"
              >
                {reviewSaving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {reviewAction === 'grade' ? 'Save Grade' : 'Send Resubmission Request'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};

export default Coursework;
