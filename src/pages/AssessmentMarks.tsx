import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useTeacherAssignments, type TeacherAssignment } from '@/hooks/useTeacherAssignments';
import { useTechnologies } from '@/hooks/useTechnologies';
import {
  useAssessmentBlueprints,
  useAssessmentSheetWorkspace,
} from '@/hooks/useAssessmentMarks';
import {
  ASSESSMENT_CATEGORY_LABELS,
  computeAssessmentTotals,
  detectAssignmentOverride,
  formatWorkflowStatusLabel,
  getMarkComponentValue,
  validateMarksRow,
  withMarkComponentValue,
  type AssessmentBlueprintComponent,
  type AssessmentCategory,
  type AssessmentRosterRow,
  type AssessmentSourceType,
} from '@/lib/assessment-utils';
import {
  exportAssessmentSheetExcel,
  exportAssessmentSheetPdf,
} from '@/lib/assessment-exports';
import { toast } from 'sonner';

type DraftBlueprintComponent = Omit<AssessmentBlueprintComponent, 'id' | 'blueprint_id'> & {
  id?: string;
};

const AssessmentMarks = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { loading: profileLoading, teacherDetails } = useProfile();
  const { role, loading: roleLoading } = useUserRole(user?.id);
  const { technologies } = useTechnologies();

  const isAdmin = role === 'admin';
  const isHod = role === 'hod';
  const isTeacher = role === 'teacher';

  const hodDeptCode = useMemo(() => {
    if (!isHod) return '';
    if (teacherDetails?.department_code) return teacherDetails.department_code;
    const deptName = teacherDetails?.department || '';
    const match = technologies.find(
      (t) => t.code === deptName || t.name === deptName || t.name_bn === deptName,
    );
    return match?.code || '';
  }, [isHod, teacherDetails?.department_code, teacherDetails?.department, technologies]);

  const [selectedTechnology, setSelectedTechnology] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<string>('all');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('marks');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  useEffect(() => {
    if (isHod && hodDeptCode) {
      setSelectedTechnology(hodDeptCode);
    }
  }, [isHod, hodDeptCode]);

  const effectiveTechFilter = isHod
    ? hodDeptCode || undefined
    : selectedTechnology && selectedTechnology !== 'all'
      ? selectedTechnology
      : undefined;
  const effectiveSemesterFilter =
    selectedSemester !== 'all' ? Number(selectedSemester) : undefined;

  const assignmentsEnabled = Boolean(
    !roleLoading &&
      !profileLoading &&
      (isAdmin || (isHod && hodDeptCode) || (isTeacher && teacherDetails?.id)),
  );

  const {
    assignments,
    loading: assignmentsLoading,
  } = useTeacherAssignments(effectiveTechFilter, effectiveSemesterFilter, {
    teacherId: isTeacher ? teacherDetails?.id : undefined,
    enabled: assignmentsEnabled,
  });

  const activeAllocations = useMemo(
    () => assignments.filter((a) => a.is_active && a.subject),
    [assignments],
  );

  useEffect(() => {
    if (activeAllocations.length === 0) {
      setSelectedAssignmentId('');
      return;
    }
    const stillValid = activeAllocations.some((a) => a.id === selectedAssignmentId);
    if (!stillValid) {
      setSelectedAssignmentId(activeAllocations[0].id);
    }
  }, [activeAllocations, selectedAssignmentId]);

  const selectedAssignment: TeacherAssignment | null = useMemo(
    () => activeAllocations.find((a) => a.id === selectedAssignmentId) || null,
    [activeAllocations, selectedAssignmentId],
  );

  const {
    sheet,
    roster,
    auditLogs,
    loading: sheetLoading,
    error: sheetError,
    saveSheetMarks,
    transitionStatus,
    syncAssignments,
  } = useAssessmentSheetWorkspace(selectedAssignment?.id || null);

  const {
    loading: blueprintsLoading,
    resolveForSubject,
    upsertBlueprint,
  } = useAssessmentBlueprints();

  const resolvedBlueprint = useMemo(() => {
    if (!selectedAssignment) return null;
    return resolveForSubject(
      selectedAssignment.subject_id,
      selectedAssignment.technology_code,
      selectedAssignment.semester,
    );
  }, [selectedAssignment, resolveForSubject]);

  const activeComponents = useMemo(
    () => (resolvedBlueprint?.components || []).filter((c) => c.is_active),
    [resolvedBlueprint],
  );

  const filteredComponents = useMemo(() => {
    if (categoryFilter === 'all') return activeComponents;
    if (categoryFilter === 'exams') {
      return activeComponents.filter(
        (c) => c.category === 'theory_exam' || c.category === 'practical_exam',
      );
    }
    return activeComponents.filter((c) => c.category === categoryFilter);
  }, [activeComponents, categoryFilter]);

  const [editableRoster, setEditableRoster] = useState<AssessmentRosterRow[]>([]);
  const [hasChanges, setHasChanges] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [workflowNotes, setWorkflowNotes] = useState('');
  const [overwriteManualSync, setOverwriteManualSync] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingAssignments, setSyncingAssignments] = useState(false);
  const [transitioning, setTransitioning] = useState<string | null>(null);

  useEffect(() => {
    setEditableRoster(roster);
    setHasChanges(false);
  }, [roster]);

  // Blueprint Editor local state
  const [bpRegulationName, setBpRegulationName] = useState('');
  const [bpVerified, setBpVerified] = useState(false);
  const [bpNotes, setBpNotes] = useState('');
  const [bpScopeMode, setBpScopeMode] = useState<'subject' | 'dept_sem' | 'global'>('subject');
  const [bpComponents, setBpComponents] = useState<DraftBlueprintComponent[]>([]);
  const [newCompKey, setNewCompKey] = useState('');
  const [newCompLabel, setNewCompLabel] = useState('');
  const [newCompCategory, setNewCompCategory] = useState<AssessmentCategory>('theory_continuous');
  const [newCompMax, setNewCompMax] = useState('10');
  const [newCompWeight, setNewCompWeight] = useState('100');
  const [savingBlueprint, setSavingBlueprint] = useState(false);

  useEffect(() => {
    if (!resolvedBlueprint) {
      setBpRegulationName('');
      setBpVerified(false);
      setBpNotes('');
      setBpComponents([]);
      return;
    }
    setBpRegulationName(resolvedBlueprint.regulation_name);
    setBpVerified(resolvedBlueprint.is_curriculum_verified);
    setBpNotes(resolvedBlueprint.notes || '');
    setBpComponents(
      resolvedBlueprint.components.map((c) => ({
        id: c.id,
        component_key: c.component_key,
        label: c.label,
        category: c.category,
        max_marks: c.max_marks,
        weight_percentage: c.weight_percentage,
        source_type: c.source_type,
        sort_order: c.sort_order,
        is_active: c.is_active,
      })),
    );
    if (resolvedBlueprint.subject_id) {
      setBpScopeMode('subject');
    } else if (resolvedBlueprint.technology_code) {
      setBpScopeMode('dept_sem');
    } else {
      setBpScopeMode('subject');
    }
  }, [resolvedBlueprint]);

  const canConfigureBlueprint = isAdmin || (isHod && Boolean(hodDeptCode));
  const isLocked = sheet?.workflow_status === 'locked';
  const requiresCorrectionReason =
    sheet?.workflow_status === 'submitted' || sheet?.workflow_status === 'reviewed';
  const canEditMarks =
    Boolean(sheet) &&
    !isLocked &&
    (isAdmin || isHod || (isTeacher && teacherDetails?.id === sheet?.teacher_id));

  const rowValidationErrors = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of editableRoster) {
      const { valid, errors } = validateMarksRow(row, activeComponents);
      if (!valid) {
        map.set(
          row.student_id,
          errors.map((e) => e.message),
        );
      }
    }
    return map;
  }, [editableRoster, activeComponents]);

  const handleMarkChange = (studentId: string, componentKey: string, rawValue: string) => {
    const parsed = rawValue === '' ? 0 : parseFloat(rawValue);
    const safeVal = Number.isFinite(parsed) ? parsed : 0;
    setEditableRoster((prev) =>
      prev.map((row) => {
        if (row.student_id !== studentId) return row;
        const updated = withMarkComponentValue(row, componentKey, safeVal);
        const subjectType = selectedAssignment?.subject?.subject_type;
        if (componentKey === 'tc_assignment' || componentKey === 'pc_homework') {
          updated.assignment_manual_override = detectAssignmentOverride(updated, subjectType);
        }
        return updated;
      }),
    );
    setHasChanges(true);
  };

  const handleRemarksChange = (studentId: string, value: string) => {
    setEditableRoster((prev) =>
      prev.map((row) => (row.student_id === studentId ? { ...row, remarks: value } : row)),
    );
    setHasChanges(true);
  };

  const handleApplyAttendanceScores = () => {
    const attComps = activeComponents.filter((c) => c.source_type === 'attendance_sync');
    if (attComps.length === 0) {
      toast.info('No active attendance-linked component in this blueprint.');
      return;
    }
    setEditableRoster((prev) =>
      prev.map((row) => {
        let next = { ...row };
        for (const comp of attComps) {
          const pct = Math.max(0, Math.min(100, Number(row.attendance_percentage || 0)));
          const computed = Math.round(((pct / 100) * comp.max_marks) * 100) / 100;
          next = withMarkComponentValue(next, comp.component_key, computed);
        }
        return next;
      }),
    );
    setHasChanges(true);
    toast.success('Attendance scores calculated from logged attendance. Click Save Marks to persist.');
  };

  const handleSyncAssignmentScores = async () => {
    if (!sheet) return;
    setSyncingAssignments(true);
    try {
      const { data, error } = await syncAssignments(overwriteManualSync);
      if (error) {
        toast.error(error.message || 'Failed to sync assignment marks');
        return;
      }
      const res = data as { synced_count?: number; skipped_manual_overrides?: number } | null;
      const syncedCount = res?.synced_count ?? 0;
      const skippedCount = res?.skipped_manual_overrides ?? 0;
      toast.success(
        `Synced ${syncedCount} student(s) from graded assignments${
          skippedCount > 0 ? ` (${skippedCount} manual override(s) preserved)` : ''
        }.`,
      );
      setHasChanges(false);
    } finally {
      setSyncingAssignments(false);
    }
  };

  const handleSaveMarks = async () => {
    if (!sheet) return;
    if (editableRoster.length === 0) {
      toast.error('No enrolled students in this cohort to save.');
      return;
    }
    if (rowValidationErrors.size > 0) {
      const firstErr = Array.from(rowValidationErrors.values())[0]?.[0];
      toast.error(firstErr || 'One or more marks exceed configured maximum limits.');
      return;
    }
    if (requiresCorrectionReason && !correctionReason.trim()) {
      toast.error('Enter a correction reason before saving edits to submitted or reviewed marks.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await saveSheetMarks(editableRoster, correctionReason.trim() || undefined);
      if (error) {
        toast.error(error.message || 'Failed to save assessment marks');
        return;
      }
      toast.success('Assessment marks saved.');
      setHasChanges(false);
      setCorrectionReason('');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusTransition = async (
    action:
      | 'submit'
      | 'return_to_draft'
      | 'review'
      | 'lock'
      | 'unlock'
      | 'release'
      | 'unrelease',
  ) => {
    if (!sheet) return;
    if (hasChanges) {
      toast.error('Please save or discard unsaved mark edits before changing workflow state.');
      return;
    }
    setTransitioning(action);
    try {
      const { error } = await transitionStatus(action, workflowNotes.trim() || undefined);
      if (error) {
        toast.error(error.message || `Failed to execute ${action}`);
        return;
      }
      const messages: Record<typeof action, string> = {
        submit: 'Assessment sheet submitted for HOD/Admin review.',
        return_to_draft: 'Assessment sheet returned to Draft status.',
        review: 'Assessment sheet marked as Reviewed.',
        lock: 'Assessment sheet is now Locked.',
        unlock: 'Assessment sheet unlocked for authorized corrections.',
        release: 'Assessment marks released to enrolled students.',
        unrelease: 'Assessment marks hidden from student view.',
      };
      toast.success(messages[action]);
      setWorkflowNotes('');
    } finally {
      setTransitioning(null);
    }
  };

  const handleAddBlueprintComponent = () => {
    const normalizedKey = newCompKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!/^[a-z][a-z0-9_]{1,48}$/.test(normalizedKey)) {
      toast.error('Component key must start with a letter and use lowercase letters, numbers, or underscores.');
      return;
    }
    if (!newCompLabel.trim()) {
      toast.error('Component label is required.');
      return;
    }
    if (bpComponents.some((c) => c.component_key === normalizedKey)) {
      toast.error(`Component key "${normalizedKey}" already exists in this blueprint.`);
      return;
    }
    const maxNum = Number(newCompMax);
    const weightNum = Number(newCompWeight);
    if (!Number.isFinite(maxNum) || maxNum < 0 || maxNum > 1000) {
      toast.error('Max marks must be between 0 and 1000.');
      return;
    }
    if (!Number.isFinite(weightNum) || weightNum < 0 || weightNum > 100) {
      toast.error('Weight percentage must be between 0 and 100.');
      return;
    }

    setBpComponents((prev) => [
      ...prev,
      {
        component_key: normalizedKey,
        label: newCompLabel.trim(),
        category: newCompCategory,
        max_marks: maxNum,
        weight_percentage: weightNum,
        source_type: 'manual',
        sort_order: (prev.length + 1) * 10,
        is_active: true,
      },
    ]);
    setNewCompKey('');
    setNewCompLabel('');
  };

  const handleSaveBlueprint = async () => {
    if (!selectedAssignment) return;
    if (!bpRegulationName.trim()) {
      toast.error('Blueprint / curriculum name is required.');
      return;
    }
    if (bpComponents.length === 0) {
      toast.error('At least one component must exist in the blueprint.');
      return;
    }
    for (const comp of bpComponents) {
      if (!comp.label.trim() || comp.max_marks < 0 || comp.weight_percentage < 0 || comp.weight_percentage > 100) {
        toast.error(`Check values for component "${comp.component_key}".`);
        return;
      }
    }

    setSavingBlueprint(true);
    try {
      const scopeSubjectId = bpScopeMode === 'subject' ? selectedAssignment.subject_id : null;
      const scopeTechCode =
        bpScopeMode === 'global'
          ? null
          : isHod
            ? hodDeptCode
            : selectedAssignment.technology_code;
      const scopeSemester =
        bpScopeMode === 'global' ? null : selectedAssignment.semester;

      const existingMatchesScope =
        resolvedBlueprint &&
        resolvedBlueprint.subject_id === scopeSubjectId &&
        resolvedBlueprint.technology_code === scopeTechCode &&
        resolvedBlueprint.semester === scopeSemester;

      const { error } = await upsertBlueprint({
        id: existingMatchesScope ? resolvedBlueprint?.id : undefined,
        subject_id: scopeSubjectId,
        technology_code: scopeTechCode,
        semester: scopeSemester,
        regulation_name: bpRegulationName.trim(),
        is_curriculum_verified: bpVerified,
        notes: bpNotes.trim() || null,
        components: bpComponents,
      });

      if (error) {
        toast.error(error.message || 'Failed to save assessment blueprint');
        return;
      }
      toast.success('Curriculum assessment blueprint saved.');
    } finally {
      setSavingBlueprint(false);
    }
  };

  const handleExportPdf = () => {
    if (!selectedAssignment || !sheet || editableRoster.length === 0) {
      toast.error('Select an active sheet with enrolled students first.');
      return;
    }
    const code = selectedAssignment.subject?.code || 'SUBJECT';
    exportAssessmentSheetPdf({
      meta: {
        subjectCode: code,
        subjectName: selectedAssignment.subject?.name || 'Subject',
        technologyCode: selectedAssignment.technology_code,
        semester: selectedAssignment.semester,
        batchLabel: selectedAssignment.batch_ref?.batch_code || selectedAssignment.batch,
        sectionLabel: selectedAssignment.section?.name || selectedAssignment.section?.section_code,
        teacherName: selectedAssignment.teacher?.profile?.full_name || 'Assigned Teacher',
        regulationName: resolvedBlueprint?.regulation_name || 'Configured Blueprint',
        isCurriculumVerified: Boolean(resolvedBlueprint?.is_curriculum_verified),
        workflowStatus: sheet.workflow_status,
        isReleased: sheet.is_released,
      },
      components: activeComponents,
      rows: editableRoster,
      filename: `Assessment_${code}_Sem${selectedAssignment.semester}.pdf`,
    });
    toast.success('PDF assessment sheet downloaded.');
  };

  const handleExportExcel = async () => {
    if (!selectedAssignment || !sheet || editableRoster.length === 0) {
      toast.error('Select an active sheet with enrolled students first.');
      return;
    }
    const code = selectedAssignment.subject?.code || 'SUBJECT';
    await exportAssessmentSheetExcel({
      meta: {
        subjectCode: code,
        subjectName: selectedAssignment.subject?.name || 'Subject',
        technologyCode: selectedAssignment.technology_code,
        semester: selectedAssignment.semester,
        batchLabel: selectedAssignment.batch_ref?.batch_code || selectedAssignment.batch,
        sectionLabel: selectedAssignment.section?.name || selectedAssignment.section?.section_code,
        teacherName: selectedAssignment.teacher?.profile?.full_name || 'Assigned Teacher',
        regulationName: resolvedBlueprint?.regulation_name || 'Configured Blueprint',
        isCurriculumVerified: Boolean(resolvedBlueprint?.is_curriculum_verified),
        workflowStatus: sheet.workflow_status,
        isReleased: sheet.is_released,
      },
      components: activeComponents,
      rows: editableRoster,
      filename: `Assessment_${code}_Sem${selectedAssignment.semester}.xlsx`,
    });
    toast.success('Excel (.xlsx) assessment sheet downloaded.');
  };

  const backRoute = isAdmin
    ? '/admin'
    : isHod
      ? '/hod-dashboard'
      : '/teacher-dashboard';

  if (profileLoading || roleLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate(backRoute)} aria-label="Back">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                <Calculator className="w-6 h-6 text-primary" />
                Marks & Academic Assessment
              </h1>
              <p className="text-sm text-muted-foreground">
                Allocation-scoped continuous & exam marks, assignment sync, curriculum configuration, and review workflow
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPdf}
              disabled={!sheet || editableRoster.length === 0}
            >
              <FileText className="w-4 h-4 mr-1.5" />
              Export PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={!sheet || editableRoster.length === 0}
            >
              <Download className="w-4 h-4 mr-1.5" />
              Export Excel
            </Button>
          </div>
        </div>

        {/* Allocation Filter & Selection Card */}
        <Card className="glass-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-primary" />
              Select Teaching Allocation & Enrolled Cohort
            </CardTitle>
            <CardDescription>
              {isTeacher
                ? 'Showing only your active subject allocations and actively enrolled students.'
                : isHod
                  ? `Showing ${hodDeptCode || 'department'} active allocations for review, locking, release, and blueprint configuration.`
                  : 'Filter by technology and semester to review or configure any active assessment register.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              {!isTeacher && (
                <div className="md:col-span-3 space-y-1.5">
                  <Label className="text-xs">Technology / Department</Label>
                  {isHod ? (
                    <Input value={hodDeptCode || 'Department Not Assigned'} disabled />
                  ) : (
                    <Select
                      value={selectedTechnology || 'all'}
                      onValueChange={(val) => setSelectedTechnology(val === 'all' ? '' : val)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All Technologies" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Technologies</SelectItem>
                        {technologies.map((tech) => (
                          <SelectItem key={tech.id || tech.code} value={tech.code}>
                            {tech.code} — {tech.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}

              <div className={isTeacher ? 'md:col-span-3 space-y-1.5' : 'md:col-span-2 space-y-1.5'}>
                <Label className="text-xs">Semester</Label>
                <Select value={selectedSemester} onValueChange={setSelectedSemester}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Semesters" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Semesters</SelectItem>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                      <SelectItem key={sem} value={String(sem)}>
                        Semester {sem}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={isTeacher ? 'md:col-span-9 space-y-1.5' : 'md:col-span-7 space-y-1.5'}>
                <Label className="text-xs">Subject Allocation & Cohort</Label>
                <Select
                  value={selectedAssignmentId}
                  onValueChange={setSelectedAssignmentId}
                  disabled={assignmentsLoading || activeAllocations.length === 0}
                >
                  <SelectTrigger data-testid="assessment-allocation-select">
                    <SelectValue
                      placeholder={
                        assignmentsLoading
                          ? 'Loading allocations...'
                          : 'No active allocations found for selection'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {activeAllocations.map((alloc) => (
                      <SelectItem key={alloc.id} value={alloc.id}>
                        {alloc.subject?.code} — {alloc.subject?.name} • {alloc.technology_code} Sem{' '}
                        {alloc.semester}
                        {alloc.batch_ref?.batch_code || alloc.batch
                          ? ` • Batch ${alloc.batch_ref?.batch_code || alloc.batch}`
                          : ''}
                        {alloc.section?.name ? ` (${alloc.section.name})` : ''}
                        {alloc.teacher?.profile?.full_name
                          ? ` • ${alloc.teacher.profile.full_name}`
                          : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {selectedAssignment && (
              <div className="mt-4 pt-4 border-t border-border/50 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="outline" className="gap-1">
                    <BookOpen className="w-3.5 h-3.5" />
                    {selectedAssignment.subject?.code} ({selectedAssignment.subject?.subject_type || 'theory'})
                  </Badge>
                  <Badge variant="outline" className="gap-1">
                    <Users className="w-3.5 h-3.5" />
                    {editableRoster.length} Enrolled Student{editableRoster.length === 1 ? '' : 's'}
                  </Badge>
                  {resolvedBlueprint && (
                    <Badge
                      variant={resolvedBlueprint.is_curriculum_verified ? 'default' : 'secondary'}
                      className="gap-1"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      {resolvedBlueprint.regulation_name}
                      {!resolvedBlueprint.is_curriculum_verified && ' (Unverified Template)'}
                    </Badge>
                  )}
                </div>

                {sheet && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      data-testid="assessment-sheet-status-badge"
                      variant={
                        sheet.workflow_status === 'locked'
                          ? 'default'
                          : sheet.workflow_status === 'reviewed'
                            ? 'secondary'
                            : 'outline'
                      }
                    >
                      {formatWorkflowStatusLabel(sheet.workflow_status, sheet.is_released)}
                    </Badge>
                    {sheet.is_released && (
                      <Badge variant="default" className="bg-emerald-600 text-white">
                        Visible to Students
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Empty / Error states */}
        {!assignmentsLoading && activeAllocations.length === 0 ? (
          <Card className="glass-card">
            <CardContent className="py-12 text-center space-y-2">
              <AlertCircle className="w-10 h-10 text-muted-foreground mx-auto" />
              <p className="font-medium text-foreground">No active teaching allocations available</p>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                {isTeacher
                  ? 'You do not have an active allocated subject matching the selected filters yet.'
                  : 'Create or activate a teacher subject allocation before entering assessment marks.'}
              </p>
            </CardContent>
          </Card>
        ) : sheetError ? (
          <Card className="glass-card border-destructive/40">
            <CardContent className="py-8 text-center text-destructive text-sm">
              {sheetError}
            </CardContent>
          </Card>
        ) : sheetLoading || blueprintsLoading ? (
          <Card className="glass-card">
            <CardContent className="py-16 flex items-center justify-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              Loading cohort roster and curriculum blueprint...
            </CardContent>
          </Card>
        ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <TabsList>
              <TabsTrigger value="marks" className="gap-1.5">
                <FileSpreadsheet className="w-4 h-4" />
                Marks Entry & Review
              </TabsTrigger>
              <TabsTrigger value="blueprint" className="gap-1.5">
                <Settings2 className="w-4 h-4" />
                Curriculum Blueprint ({activeComponents.length})
              </TabsTrigger>
              <TabsTrigger value="audit" className="gap-1.5">
                <History className="w-4 h-4" />
                Audit History ({auditLogs.length})
              </TabsTrigger>
            </TabsList>

            {/* Marks Entry & Review Tab */}
            <TabsContent value="marks" className="space-y-4">
              {resolvedBlueprint && !resolvedBlueprint.is_curriculum_verified && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Unverified Curriculum Template Active:</span> Max marks and
                    weights come from an editable template. Admin or HOD should verify them against the
                    applicable BTEB curriculum in the <span className="underline">Curriculum Blueprint</span> tab.
                  </div>
                </div>
              )}

              {/* Actions & Workflow Controls */}
              <Card className="glass-card">
                <CardContent className="pt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {/* Sub-category filter */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: 'all', label: 'All Components' },
                        { id: 'theory_continuous', label: 'Theory Continuous' },
                        { id: 'practical_continuous', label: 'Practical Continuous' },
                        { id: 'exams', label: 'Examinations' },
                      ].map((tab) => (
                        <Button
                          key={tab.id}
                          size="sm"
                          variant={categoryFilter === tab.id ? 'default' : 'outline'}
                          onClick={() => setCategoryFilter(tab.id)}
                        >
                          {tab.label}
                        </Button>
                      ))}
                    </div>

                    {/* Sync & Save Controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      {canEditMarks && (
                        <>
                          <label className="flex items-center gap-1.5 text-xs text-muted-foreground mr-1 cursor-pointer">
                            <Checkbox
                              checked={overwriteManualSync}
                              onCheckedChange={(v) => setOverwriteManualSync(Boolean(v))}
                            />
                            Overwrite manual assignment edits
                          </label>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleSyncAssignmentScores}
                            disabled={syncingAssignments}
                          >
                            {syncingAssignments ? (
                              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-4 h-4 mr-1.5" />
                            )}
                            Sync Assignment Marks
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleApplyAttendanceScores}
                            disabled={editableRoster.length === 0}
                          >
                            Apply Attendance Score
                          </Button>
                          <Button
                            size="sm"
                            onClick={handleSaveMarks}
                            disabled={saving || editableRoster.length === 0}
                          >
                            {saving ? (
                              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                            ) : (
                              <Save className="w-4 h-4 mr-1.5" />
                            )}
                            Save Marks
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Correction reason & Workflow actions */}
                  <div className="pt-3 border-t border-border/50 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                    {requiresCorrectionReason && canEditMarks && (
                      <div className="lg:col-span-4 space-y-1">
                        <Label className="text-xs text-amber-600 dark:text-amber-400">
                          Correction Reason (Required on {sheet?.workflow_status} marks)
                        </Label>
                        <Input
                          placeholder="e.g., Rechecked Lab Job script #12"
                          value={correctionReason}
                          onChange={(e) => setCorrectionReason(e.target.value)}
                          data-testid="assessment-correction-reason"
                        />
                      </div>
                    )}

                    {(isAdmin || isHod || isTeacher) && (
                      <div
                        className={
                          requiresCorrectionReason && canEditMarks ? 'lg:col-span-4 space-y-1' : 'lg:col-span-5 space-y-1'
                        }
                      >
                        <Label className="text-xs">Workflow Review / Audit Note (Optional)</Label>
                        <Input
                          placeholder="Notes recorded in workflow audit log"
                          value={workflowNotes}
                          onChange={(e) => setWorkflowNotes(e.target.value)}
                        />
                      </div>
                    )}

                    <div
                      className={
                        requiresCorrectionReason && canEditMarks
                          ? 'lg:col-span-4 flex flex-wrap justify-end gap-2'
                          : 'lg:col-span-7 flex flex-wrap justify-end gap-2'
                      }
                    >
                      {sheet?.workflow_status === 'draft' && (isTeacher || isAdmin) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={transitioning !== null || editableRoster.length === 0}
                          onClick={() => handleStatusTransition('submit')}
                        >
                          {transitioning === 'submit' ? (
                            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4 mr-1.5" />
                          )}
                          Submit for Review
                        </Button>
                      )}

                      {(isHod || isAdmin) && sheet?.workflow_status === 'submitted' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={transitioning !== null}
                          onClick={() => handleStatusTransition('review')}
                        >
                          {transitioning === 'review' ? (
                            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 mr-1.5" />
                          )}
                          Mark Reviewed
                        </Button>
                      )}

                      {(isHod || isAdmin) &&
                        (sheet?.workflow_status === 'submitted' || sheet?.workflow_status === 'reviewed') && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={transitioning !== null}
                            onClick={() => handleStatusTransition('return_to_draft')}
                          >
                            Return to Draft
                          </Button>
                        )}

                      {(isHod || isAdmin) && !isLocked && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={transitioning !== null}
                          onClick={() => handleStatusTransition('lock')}
                        >
                          <Lock className="w-4 h-4 mr-1.5" />
                          Lock Sheet
                        </Button>
                      )}

                      {(isHod || isAdmin) && isLocked && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={transitioning !== null}
                          onClick={() => handleStatusTransition('unlock')}
                        >
                          <Unlock className="w-4 h-4 mr-1.5" />
                          Unlock Sheet
                        </Button>
                      )}

                      {(isHod || isAdmin) &&
                        (sheet?.workflow_status === 'reviewed' || sheet?.workflow_status === 'locked') &&
                        !sheet?.is_released && (
                          <Button
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            disabled={transitioning !== null}
                            onClick={() => handleStatusTransition('release')}
                          >
                            <ShieldCheck className="w-4 h-4 mr-1.5" />
                            Release to Students
                          </Button>
                        )}

                      {(isHod || isAdmin) && sheet?.is_released && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={transitioning !== null}
                          onClick={() => handleStatusTransition('unrelease')}
                        >
                          Hide from Students
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Marks Grid */}
              <Card className="glass-card overflow-hidden">
                <CardContent className="p-0">
                  {editableRoster.length === 0 ? (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                      No actively enrolled students found for this allocation cohort.
                    </div>
                  ) : filteredComponents.length === 0 ? (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                      No active assessment components configured under this filter.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12">#</TableHead>
                            <TableHead className="min-w-[180px]">Student & Roll</TableHead>
                            <TableHead className="min-w-[110px]">Attendance</TableHead>
                            {filteredComponents.map((comp) => (
                              <TableHead key={comp.component_key} className="min-w-[115px] text-xs">
                                <div>{comp.label}</div>
                                <div className="text-[10px] font-normal text-muted-foreground">
                                  Max {comp.max_marks}
                                  {comp.weight_percentage !== 100 ? ` (@${comp.weight_percentage}%)` : ''}
                                </div>
                              </TableHead>
                            ))}
                            <TableHead className="min-w-[125px]">Weighted Total</TableHead>
                            <TableHead className="min-w-[150px]">Remarks</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {editableRoster.map((row, index) => {
                            const totals = computeAssessmentTotals(row, activeComponents);
                            const errs = rowValidationErrors.get(row.student_id) || [];
                            const isSubjectPractical =
                              selectedAssignment?.subject?.subject_type === 'practical';
                            return (
                              <TableRow key={row.student_id} data-testid={`assessment-row-${row.roll_number}`}>
                                <TableCell className="text-xs text-muted-foreground">{index + 1}</TableCell>
                                <TableCell>
                                  <div className="font-medium text-sm">{row.student_name}</div>
                                  <div className="text-xs font-mono text-muted-foreground">
                                    Roll {row.roll_number}
                                    {row.batch_code ? ` • ${row.batch_code}` : ''}
                                  </div>
                                  {errs.length > 0 && (
                                    <div className="text-[11px] text-destructive mt-0.5">{errs[0]}</div>
                                  )}
                                </TableCell>
                                <TableCell className="text-xs tabular-nums">
                                  {row.attendance_classes_held > 0 ? (
                                    <div>
                                      <span className="font-medium">{row.attendance_percentage}%</span>
                                      <div className="text-[10px] text-muted-foreground">
                                        {row.attendance_present}/{row.attendance_classes_held} classes
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground">No logs</span>
                                  )}
                                </TableCell>
                                {filteredComponents.map((comp) => {
                                  const val = getMarkComponentValue(row, comp.component_key);
                                  const invalid = val < 0 || val > comp.max_marks;
                                  const isAssignmentField =
                                    comp.source_type === 'assignment_sync' ||
                                    (isSubjectPractical
                                      ? comp.component_key === 'pc_homework'
                                      : comp.component_key === 'tc_assignment');

                                  return (
                                    <TableCell key={comp.component_key}>
                                      <Input
                                        type="number"
                                        min={0}
                                        max={comp.max_marks}
                                        step="0.5"
                                        value={val}
                                        disabled={!canEditMarks}
                                        onChange={(e) =>
                                          handleMarkChange(row.student_id, comp.component_key, e.target.value)
                                        }
                                        className={`h-8 w-24 text-sm tabular-nums ${
                                          invalid ? 'border-destructive focus-visible:ring-destructive' : ''
                                        }`}
                                        aria-label={`${row.roll_number}-${comp.component_key}`}
                                      />
                                      {isAssignmentField && row.assignment_synced_score !== null && (
                                        <div className="mt-1 flex flex-wrap items-center gap-1">
                                          <Badge
                                            variant={row.assignment_manual_override ? 'outline' : 'secondary'}
                                            className="text-[9px] px-1 py-0"
                                          >
                                            {row.assignment_manual_override
                                              ? `Manual (Sync: ${row.assignment_synced_score})`
                                              : `Synced: ${row.assignment_synced_score}`}
                                          </Badge>
                                        </div>
                                      )}
                                      {isAssignmentField &&
                                        row.assignment_synced_score === null &&
                                        row.assignment_avg_scaled !== null && (
                                          <div className="text-[10px] text-muted-foreground mt-0.5">
                                            Pending sync: {row.assignment_avg_scaled}
                                          </div>
                                        )}
                                    </TableCell>
                                  );
                                })}
                                <TableCell className="tabular-nums">
                                  <div className="font-semibold text-sm text-primary">
                                    {totals.weightedGrandTotal} / {totals.weightedGrandMax}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    {totals.percentage !== null ? `${totals.percentage}%` : '—'}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Input
                                    placeholder="Optional remarks"
                                    value={row.remarks || ''}
                                    disabled={!canEditMarks}
                                    onChange={(e) => handleRemarksChange(row.student_id, e.target.value)}
                                    className="h-8 text-xs min-w-[130px]"
                                  />
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Curriculum Blueprint Tab */}
            <TabsContent value="blueprint" className="space-y-4">
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="text-base">Curriculum Assessment Blueprint</CardTitle>
                  <CardDescription>
                    Configure component caps, weightings, and source types per applicable BTEB curriculum.
                    Default template numbers are unverified placeholders until marked verified by Admin or HOD.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                    <div className="md:col-span-5 space-y-1.5">
                      <Label className="text-xs">Regulation / Curriculum Label</Label>
                      <Input
                        value={bpRegulationName}
                        disabled={!canConfigureBlueprint}
                        onChange={(e) => setBpRegulationName(e.target.value)}
                        placeholder="e.g., BTEB 2022 Probidhan — Theory 60 / Practical 40"
                      />
                    </div>
                    <div className="md:col-span-3 space-y-1.5">
                      <Label className="text-xs">Blueprint Scope</Label>
                      <Select
                        value={bpScopeMode}
                        onValueChange={(v) => setBpScopeMode(v as 'subject' | 'dept_sem' | 'global')}
                        disabled={!canConfigureBlueprint || isHod}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="subject">
                            Subject Specific ({selectedAssignment?.subject?.code})
                          </SelectItem>
                          <SelectItem value="dept_sem">
                            Department & Semester ({selectedAssignment?.technology_code} Sem{' '}
                            {selectedAssignment?.semester})
                          </SelectItem>
                          {isAdmin && <SelectItem value="global">Global Default Template</SelectItem>}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="md:col-span-4 flex items-center gap-2 pb-2">
                      <Switch
                        id="bp-verified"
                        checked={bpVerified}
                        disabled={!canConfigureBlueprint}
                        onCheckedChange={setBpVerified}
                      />
                      <Label htmlFor="bp-verified" className="text-xs cursor-pointer">
                        Curriculum Verified against official BTEB rules
                      </Label>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Curriculum Notes</Label>
                    <Input
                      value={bpNotes}
                      disabled={!canConfigureBlueprint}
                      onChange={(e) => setBpNotes(e.target.value)}
                      placeholder="Optional BTEB curriculum reference notes"
                    />
                  </div>

                  <div className="overflow-x-auto border rounded-xl">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Active</TableHead>
                          <TableHead>Key</TableHead>
                          <TableHead>Component Label</TableHead>
                          <TableHead>Category</TableHead>
                          <TableHead>Max Marks</TableHead>
                          <TableHead>Weight %</TableHead>
                          <TableHead>Source</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {bpComponents.map((comp, idx) => (
                          <TableRow key={comp.component_key}>
                            <TableCell>
                              <Switch
                                checked={comp.is_active}
                                disabled={!canConfigureBlueprint}
                                onCheckedChange={(checked) =>
                                  setBpComponents((prev) =>
                                    prev.map((c, i) => (i === idx ? { ...c, is_active: checked } : c)),
                                  )
                                }
                              />
                            </TableCell>
                            <TableCell className="font-mono text-xs">{comp.component_key}</TableCell>
                            <TableCell>
                              <Input
                                value={comp.label}
                                disabled={!canConfigureBlueprint}
                                className="h-8 text-xs min-w-[150px]"
                                onChange={(e) =>
                                  setBpComponents((prev) =>
                                    prev.map((c, i) => (i === idx ? { ...c, label: e.target.value } : c)),
                                  )
                                }
                              />
                            </TableCell>
                            <TableCell>
                              <Select
                                value={comp.category}
                                disabled={!canConfigureBlueprint}
                                onValueChange={(val) =>
                                  setBpComponents((prev) =>
                                    prev.map((c, i) =>
                                      i === idx ? { ...c, category: val as AssessmentCategory } : c,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger className="h-8 text-xs min-w-[160px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {Object.entries(ASSESSMENT_CATEGORY_LABELS).map(([k, lbl]) => (
                                    <SelectItem key={k} value={k}>
                                      {lbl}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                max={1000}
                                value={comp.max_marks}
                                disabled={!canConfigureBlueprint}
                                className="h-8 w-20 text-xs"
                                onChange={(e) =>
                                  setBpComponents((prev) =>
                                    prev.map((c, i) =>
                                      i === idx ? { ...c, max_marks: Number(e.target.value) } : c,
                                    ),
                                  )
                                }
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                value={comp.weight_percentage}
                                disabled={!canConfigureBlueprint}
                                className="h-8 w-20 text-xs"
                                onChange={(e) =>
                                  setBpComponents((prev) =>
                                    prev.map((c, i) =>
                                      i === idx
                                        ? { ...c, weight_percentage: Number(e.target.value) }
                                        : c,
                                    ),
                                  )
                                }
                              />
                            </TableCell>
                            <TableCell>
                              <Select
                                value={comp.source_type}
                                disabled={!canConfigureBlueprint}
                                onValueChange={(val) =>
                                  setBpComponents((prev) =>
                                    prev.map((c, i) =>
                                      i === idx ? { ...c, source_type: val as AssessmentSourceType } : c,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger className="h-8 text-xs min-w-[130px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="manual">Manual Entry</SelectItem>
                                  <SelectItem value="assignment_sync">Assignment Sync</SelectItem>
                                  <SelectItem value="attendance_sync">Attendance Sync</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {canConfigureBlueprint && (
                    <div className="p-4 rounded-xl bg-muted/40 border border-border/50 space-y-3">
                      <p className="text-xs font-semibold">Add Custom Curriculum Component</p>
                      <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
                        <div className="space-y-1">
                          <Label className="text-[11px]">Key</Label>
                          <Input
                            placeholder="custom_viva"
                            value={newCompKey}
                            onChange={(e) => setNewCompKey(e.target.value)}
                            className="h-8 text-xs font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Label</Label>
                          <Input
                            placeholder="Board Viva"
                            value={newCompLabel}
                            onChange={(e) => setNewCompLabel(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Category</Label>
                          <Select
                            value={newCompCategory}
                            onValueChange={(v) => setNewCompCategory(v as AssessmentCategory)}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {Object.entries(ASSESSMENT_CATEGORY_LABELS).map(([k, lbl]) => (
                                <SelectItem key={k} value={k}>
                                  {lbl}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Max</Label>
                          <Input
                            type="number"
                            value={newCompMax}
                            onChange={(e) => setNewCompMax(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Weight %</Label>
                          <Input
                            type="number"
                            value={newCompWeight}
                            onChange={(e) => setNewCompWeight(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                        <Button size="sm" variant="outline" onClick={handleAddBlueprintComponent}>
                          <Plus className="w-4 h-4 mr-1" />
                          Add
                        </Button>
                      </div>

                      <div className="flex justify-end pt-2">
                        <Button onClick={handleSaveBlueprint} disabled={savingBlueprint}>
                          {savingBlueprint ? (
                            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                          ) : (
                            <Save className="w-4 h-4 mr-1.5" />
                          )}
                          Save Blueprint
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Audit History Tab */}
            <TabsContent value="audit">
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="text-base">Immutable Assessment Audit History</CardTitle>
                  <CardDescription>
                    Complete audit trail of mark creations, edits, corrections, assignment syncs, and status transitions.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {auditLogs.length === 0 ? (
                    <div className="py-10 text-center text-sm text-muted-foreground">
                      No assessment audit logs recorded for this sheet yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Timestamp</TableHead>
                            <TableHead>Actor</TableHead>
                            <TableHead>Action</TableHead>
                            <TableHead>Status Transition</TableHead>
                            <TableHead>Reason / Notes</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {auditLogs.map((log) => (
                            <TableRow key={log.id}>
                              <TableCell className="text-xs whitespace-nowrap font-mono">
                                {new Date(log.changed_at).toLocaleString()}
                              </TableCell>
                              <TableCell className="text-xs">
                                <span className="font-medium">{log.actor_name || 'System'}</span>
                                {log.actor_role && (
                                  <Badge variant="outline" className="ml-1.5 text-[10px]">
                                    {log.actor_role}
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge variant="secondary" className="text-[10px] uppercase">
                                  {log.action.replace(/_/g, ' ')}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-xs">
                                {log.previous_status || log.new_status
                                  ? `${log.previous_status || '—'} → ${log.new_status || '—'}`
                                  : 'Marks values updated'}
                              </TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {log.reason || '—'}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AssessmentMarks;
