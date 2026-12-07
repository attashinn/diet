import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useTeachers } from '@/hooks/useTeachers';
import { TeacherAssignment as TeacherAssignmentRecord, useTeacherAssignments } from '@/hooks/useTeacherAssignments';
import { useSubjects, normalizeTechnologyCode } from '@/hooks/useSubjects';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useAcademicStructure } from '@/hooks/useAcademicStructure';
import { useRoutines } from '@/hooks/useRoutines';
import { computeFacultyWorkloadSummary, resolveDepartmentCode } from '@/lib/hod-portal-utils';
import DashboardLayout from '@/components/DashboardLayout';
import TechnologySelector from '@/components/TechnologySelector';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import {
  UserPlus,
  BookOpen,
  Users,
  ArrowLeft,
  GraduationCap,
  Loader2,
  AlertCircle,
  Pencil,
  PowerOff,
  RotateCcw,
  ShieldAlert,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

const TeacherAssignment = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { loading: profileLoading, teacherDetails } = useProfile();
  const { role, isAdmin, loading: roleLoading } = useUserRole(user?.id);
  const isHod = role === 'hod';
  const canManageAllocations = isAdmin || isHod;
  const { technologies } = useTechnologies();
  const hodTechCode = useMemo(
    () =>
      isHod
        ? resolveDepartmentCode(teacherDetails?.department_code, teacherDetails?.department, technologies)
        : '',
    [isHod, teacherDetails?.department_code, teacherDetails?.department, technologies],
  );

  const [selectedTechnology, setSelectedTechnology] = useState('85');

  useEffect(() => {
    if (isHod && hodTechCode) {
      setSelectedTechnology(hodTechCode);
    }
  }, [isHod, hodTechCode]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);

  // Edit dialog state
  const [editingAssignment, setEditingAssignment] = useState<TeacherAssignmentRecord | null>(null);
  const [editTeacherId, setEditTeacherId] = useState('');
  const [editSessionId, setEditSessionId] = useState('');
  const [editSemester, setEditSemester] = useState(1);
  const [editBatchId, setEditBatchId] = useState('');
  const [editSectionId, setEditSectionId] = useState('');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [showResolvedReviews, setShowResolvedReviews] = useState(false);

  const getTechnologyCode = (techName: string) => {
    if (!techName) return '85';
    const tech = technologies.find(
      (t) => t.code === techName || t.name_bn === techName || t.name === techName,
    );
    return tech?.code || normalizeTechnologyCode(techName) || '85';
  };

  const technologyCode = getTechnologyCode(selectedTechnology);

  const {
    sessions,
    semesters: dbSemesters,
    batches,
    sections,
    offerings,
    reviews,
    loading: structureLoading,
    updateReviewStatus,
    refetch: refetchStructure,
  } = useAcademicStructure({ includeReviews: isAdmin });

  const { teachers, loading: teachersLoading } = useTeachers();
  const { subjects, loading: subjectsLoading } = useSubjects(selectedSemester, technologyCode);
  const {
    assignments,
    loading: assignmentsLoading,
    assignTeacher,
    updateAssignment,
    removeAssignment,
    reactivateAssignment,
  } = useTeacherAssignments(technologyCode, selectedSemester, {
    includeInactive: showInactive,
    enabled: canManageAllocations && (!isHod || Boolean(hodTechCode)),
  });

  // Department-wide allocations & routines for live faculty workload overview
  const { assignments: deptWideAssignments } = useTeacherAssignments(technologyCode, undefined, {
    enabled: canManageAllocations && (!isHod || Boolean(hodTechCode)),
  });
  const { routines: deptRoutines } = useRoutines(technologyCode, undefined, undefined, {
    enabled: canManageAllocations && (!isHod || Boolean(hodTechCode)),
  });

  const facultyWorkload = useMemo(
    () =>
      computeFacultyWorkloadSummary(
        teachers,
        deptWideAssignments,
        deptRoutines,
        technologyCode,
        technologies,
      ),
    [teachers, deptWideAssignments, deptRoutines, technologyCode, technologies],
  );

  // Default to current active academic session
  useEffect(() => {
    if (!selectedSessionId && sessions.length > 0) {
      const current = sessions.find((s) => s.is_current) || sessions[0];
      setSelectedSessionId(current.id);
    }
  }, [sessions, selectedSessionId]);

  const validBatches = useMemo(
    () =>
      batches.filter(
        (b) =>
          b.technology_code === technologyCode &&
          (!selectedSessionId || b.session_id === selectedSessionId),
      ),
    [batches, technologyCode, selectedSessionId],
  );

  // Sync batch selection cleanly when technology or session changes
  useEffect(() => {
    if (validBatches.length === 0) {
      if (selectedBatchId) setSelectedBatchId('');
      return;
    }
    if (!validBatches.some((b) => b.id === selectedBatchId)) {
      setSelectedBatchId(validBatches[0].id);
    }
  }, [validBatches, selectedBatchId]);

  const validSections = useMemo(
    () =>
      sections.filter(
        (sec) =>
          sec.batch_id === selectedBatchId &&
          sec.semester === selectedSemester &&
          sec.technology_code === technologyCode,
      ),
    [sections, selectedBatchId, selectedSemester, technologyCode],
  );

  useEffect(() => {
    if (validSections.length === 0) {
      if (selectedSectionId) setSelectedSectionId('');
      return;
    }
    if (!validSections.some((sec) => sec.id === selectedSectionId)) {
      setSelectedSectionId(validSections[0].id);
    }
  }, [validSections, selectedSectionId]);

  // Clear selected subject if no longer in filtered active subjects
  useEffect(() => {
    if (selectedSubjectId && !subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId('');
    }
  }, [subjects, selectedSubjectId]);

  // Edit dialog derived options
  const editTechCode = editingAssignment?.technology_code || technologyCode;
  const { subjects: editSubjects } = useSubjects(editSemester, editTechCode);
  const editBatches = useMemo(
    () =>
      batches.filter(
        (b) => b.technology_code === editTechCode && (!editSessionId || b.session_id === editSessionId),
      ),
    [batches, editTechCode, editSessionId],
  );
  const editSections = useMemo(
    () =>
      sections.filter(
        (sec) =>
          sec.batch_id === editBatchId &&
          sec.semester === editSemester &&
          sec.technology_code === editTechCode,
      ),
    [sections, editBatchId, editSemester, editTechCode],
  );

  useEffect(() => {
    if (!editingAssignment) return;
    if (editBatches.length > 0 && !editBatches.some((b) => b.id === editBatchId)) {
      setEditBatchId(editBatches[0].id);
    } else if (editBatches.length === 0 && editBatchId) {
      setEditBatchId('');
    }
  }, [editingAssignment, editBatches, editBatchId]);

  useEffect(() => {
    if (!editingAssignment) return;
    if (editSections.length > 0 && !editSections.some((s) => s.id === editSectionId)) {
      setEditSectionId(editSections[0].id);
    } else if (editSections.length === 0 && editSectionId) {
      setEditSectionId('');
    }
  }, [editingAssignment, editSections, editSectionId]);

  if (!authLoading && !user) {
    navigate('/auth');
    return null;
  }

  if (authLoading || profileLoading || roleLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!canManageAllocations) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-16">
          <Card className="max-w-md glass-card">
            <CardContent className="pt-6 text-center">
              <ShieldAlert className="w-10 h-10 text-destructive mx-auto mb-3" />
              <h2 className="text-xl font-bold mb-2">Access Denied</h2>
              <p className="text-muted-foreground text-sm mb-4">
                Only administrators and department heads (HODs) can manage faculty allocations and workload.
              </p>
              <Button onClick={() => navigate('/')}>Return to Dashboard</Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  const activeSubjects = subjects.filter((s) => s.is_active !== false);

  const selectedBatch = validBatches.find((b) => b.id === selectedBatchId);
  const matchingOffering = offerings.find(
    (o) =>
      o.subject_id === selectedSubjectId &&
      o.session_id === selectedSessionId &&
      o.technology_code === technologyCode &&
      o.semester === selectedSemester &&
      (o.batch_id ?? null) === (selectedBatchId || null) &&
      (o.section_id ?? null) === (selectedSectionId || null),
  );

  const filteredAssignments = assignments.filter((a) => {
    if (selectedSessionId && a.session_id && a.session_id !== selectedSessionId) return false;
    if (selectedBatchId && a.batch_id && a.batch_id !== selectedBatchId) return false;
    if (selectedSectionId && a.section_id && a.section_id !== selectedSectionId) return false;
    return true;
  });

  const handleAssign = async () => {
    if (!selectedTeacherId || !selectedSubjectId || !technologyCode || !selectedSessionId) {
      toast.error('Please select technology, session, semester, faculty member, and subject');
      return;
    }

    if (!selectedBatchId || !selectedBatch) {
      toast.error('Select a valid student batch before creating an allocation');
      return;
    }

    if (validSections.length > 0 && !selectedSectionId) {
      toast.error('Please select a section for this batch and semester');
      return;
    }

    const duplicate = assignments.find(
      (a) =>
        a.is_active &&
        a.teacher_id === selectedTeacherId &&
        a.subject_id === selectedSubjectId &&
        a.session_id === selectedSessionId &&
        a.technology_code === technologyCode &&
        a.semester === selectedSemester &&
        a.batch_id === selectedBatchId &&
        (a.section_id || null) === (selectedSectionId || null),
    );

    if (duplicate) {
      toast.error('This teacher is already allocated to this subject and student group');
      return;
    }

    setIsAssigning(true);
    const { error } = await assignTeacher({
      teacher_id: selectedTeacherId,
      subject_id: selectedSubjectId,
      technology_code: technologyCode,
      semester: selectedSemester,
      session_id: selectedSessionId,
      batch_id: selectedBatchId,
      batch: selectedBatch.batch_code,
      section_id: selectedSectionId || null,
      subject_offering_id: matchingOffering?.id || null,
      scope_all_batches: false,
      scope_all_sections: validSections.length === 0,
    });

    if (error) {
      toast.error(error.message || 'Failed to create allocation');
    } else {
      toast.success('Teacher allocation saved');
      setSelectedTeacherId('');
      setSelectedSubjectId('');
      await refetchStructure();
    }
    setIsAssigning(false);
  };

  const openEditDialog = (assignment: TeacherAssignmentRecord) => {
    setEditingAssignment(assignment);
    setEditTeacherId(assignment.teacher_id);
    setEditSessionId(
      assignment.session_id || (sessions.find((s) => s.is_current) || sessions[0])?.id || '',
    );
    setEditSemester(assignment.semester);
    setEditBatchId(assignment.batch_id || '');
    setEditSectionId(assignment.section_id || '');
    setEditSubjectId(assignment.subject_id);
  };

  const handleSaveEdit = async () => {
    if (!editingAssignment) return;
    if (!editTeacherId || !editSubjectId || !editSessionId || !editBatchId) {
      toast.error('Teacher, session, batch, and active subject are required');
      return;
    }
    if (editSections.length > 0 && !editSectionId) {
      toast.error('Please select a section for this batch and semester');
      return;
    }

    const batchObj = editBatches.find((b) => b.id === editBatchId);
    setIsSavingEdit(true);
    const { error } = await updateAssignment(editingAssignment.id, {
      teacher_id: editTeacherId,
      subject_id: editSubjectId,
      technology_code: editingAssignment.technology_code,
      semester: editSemester,
      session_id: editSessionId,
      batch_id: editBatchId,
      batch: batchObj?.batch_code || null,
      section_id: editSectionId || null,
      scope_all_batches: false,
      scope_all_sections: editSections.length === 0,
    });

    if (error) {
      toast.error(error.message || 'Failed to update allocation');
    } else {
      toast.success('Allocation updated');
      setEditingAssignment(null);
      await refetchStructure();
    }
    setIsSavingEdit(false);
  };

  const handleDeactivate = async (id: string) => {
    const { error } = await removeAssignment(id);
    if (error) {
      toast.error(error.message || 'Failed to deactivate allocation');
    } else {
      toast.success('Allocation deactivated');
    }
  };

  const handleReactivate = async (id: string) => {
    const { error } = await reactivateAssignment(id);
    if (error) {
      toast.error(error.message || 'Cannot reactivate allocation: ' + error.message);
    } else {
      toast.success('Allocation reactivated');
    }
  };

  const pendingReviewsCount = reviews.filter((r) => r.status === 'pending_review').length;
  const visibleReviews = showResolvedReviews
    ? reviews
    : reviews.filter((r) => r.status === 'pending_review');

  const handleReviewAction = async (
    reviewId: string,
    status: 'resolved' | 'ignored' | 'pending_review',
  ) => {
    const { error } = await updateReviewStatus(reviewId, status);
    if (error) {
      toast.error(error.message || 'Failed to update review status');
    } else {
      toast.success(`Mapping marked as ${status.replace('_', ' ')}`);
    }
  };

  return (
    <DashboardLayout>
      <div>
        {/* Back Button & Title */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(isHod ? '/hod' : '/admin')}
              className="shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">
                {isHod
                  ? `Department Allocations & Workload (${hodTechCode || 'HOD'})`
                  : 'Teacher & Subject Allocation'}
              </h1>
              <p className="text-muted-foreground text-sm">
                Allocate faculty by technology, academic session, semester, batch, section, and review weekly teaching workload
              </p>
            </div>
          </div>
          {isAdmin && (
            <Button
              onClick={() => navigate('/teacher-registration')}
              className="gradient-primary text-primary-foreground"
            >
              <UserPlus className="w-4 h-4 mr-2" />
              Add Faculty Member
            </Button>
          )}
        </div>

        {/* Scope Filters */}
        <Card className="mb-6 glass-card">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-primary" />
              Academic Scope Filter
            </CardTitle>
            <CardDescription>
              Select a valid technology, session, semester, and student cohort
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Technology</Label>
                {isHod && hodTechCode ? (
                  <div className="px-3 py-2 rounded-md border bg-muted text-sm font-medium">
                    {technologies.find((t) => t.code === hodTechCode)?.name || 'Technology'} ({hodTechCode})
                  </div>
                ) : (
                  <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
                )}
              </div>

              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Academic Session</Label>
                <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
                  <SelectTrigger>
                    <SelectValue placeholder={structureLoading ? 'Loading...' : 'Select Session'} />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {sessions.length === 0 ? (
                      <div className="p-2 text-center text-muted-foreground text-xs">No active sessions</div>
                    ) : (
                      sessions.map((sess) => (
                        <SelectItem key={sess.id} value={sess.id}>
                          {sess.name} ({sess.code})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Semester</Label>
                <Select
                  value={String(selectedSemester)}
                  onValueChange={(v) => setSelectedSemester(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Semester" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {(dbSemesters.length > 0
                      ? dbSemesters
                      : Array.from({ length: 8 }, (_, idx) => ({
                          number: idx + 1,
                          name: `Semester ${idx + 1}`,
                        }))
                    ).map((sem) => (
                      <SelectItem key={sem.number} value={String(sem.number)}>
                        {sem.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Batch (Student Group)</Label>
                <Select
                  value={selectedBatchId}
                  onValueChange={setSelectedBatchId}
                  disabled={validBatches.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        validBatches.length === 0 ? 'No batch configured' : 'Select Batch'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {validBatches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        Batch {b.batch_code} (Sem {b.current_semester})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Section</Label>
                <Select
                  value={validSections.length === 0 ? 'whole-batch' : selectedSectionId}
                  onValueChange={(v) => setSelectedSectionId(v === 'whole-batch' ? '' : v)}
                  disabled={validSections.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Whole Batch" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {validSections.length === 0 ? (
                      <SelectItem value="whole-batch">Whole Batch (No sections defined)</SelectItem>
                    ) : (
                      validSections.map((sec) => (
                        <SelectItem key={sec.id} value={sec.id}>
                          Section {sec.section_code} — {sec.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* New Allocation Form */}
        <Card className="mb-6 glass-card animate-fade-in">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-primary" />
              New Subject Allocation
            </CardTitle>
            <CardDescription>
              Assign an active faculty member to an active subject offering for the selected student group
            </CardDescription>
          </CardHeader>
          <CardContent>
            {validBatches.length === 0 && !structureLoading && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  No batch is configured for technology {technologyCode} in the selected session. Enroll students or configure a batch first to prevent unscoped allocations.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Teacher Select */}
              <Select value={selectedTeacherId} onValueChange={setSelectedTeacherId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Faculty Member" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  {teachersLoading ? (
                    <div className="p-2 text-center text-muted-foreground">Loading...</div>
                  ) : teachers.length === 0 ? (
                    <div className="p-2 text-center text-muted-foreground">No active teachers found</div>
                  ) : (
                    teachers.map((teacher) => (
                      <SelectItem key={teacher.id} value={teacher.id}>
                        <div className="flex flex-col">
                          <span>{teacher.profile?.full_name || 'No Name'}</span>
                          <span className="text-xs text-muted-foreground">
                            {teacher.employee_id || 'No ID'} • {teacher.department || 'Faculty'}
                          </span>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              {/* Active Subject Select */}
              <Select value={selectedSubjectId} onValueChange={setSelectedSubjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Active Subject / Offering" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50 max-h-72">
                  {subjectsLoading ? (
                    <div className="p-2 text-center text-muted-foreground">Loading...</div>
                  ) : activeSubjects.length === 0 ? (
                    <div className="p-2 text-center text-muted-foreground">
                      No active subjects found for this technology and semester
                    </div>
                  ) : (
                    activeSubjects.map((subject) => {
                      const hasExistingOffering = offerings.some(
                        (o) =>
                          o.subject_id === subject.id &&
                          o.session_id === selectedSessionId &&
                          o.technology_code === technologyCode &&
                          o.semester === selectedSemester,
                      );
                      return (
                        <SelectItem key={subject.id} value={subject.id}>
                          <div className="flex flex-col">
                            <span>{subject.name}</span>
                            <span className="text-xs text-muted-foreground font-mono">
                              {subject.code} • {subject.subject_type}
                              {hasExistingOffering ? ' • Offering Active' : ''}
                            </span>
                          </div>
                        </SelectItem>
                      );
                    })
                  )}
                </SelectContent>
              </Select>

              {/* Assign Button */}
              <Button
                onClick={handleAssign}
                disabled={
                  isAssigning ||
                  !selectedTeacherId ||
                  !selectedSubjectId ||
                  !selectedSessionId ||
                  !selectedBatchId ||
                  (validSections.length > 0 && !selectedSectionId)
                }
                className="gradient-primary text-primary-foreground"
              >
                {isAssigning ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <UserPlus className="w-4 h-4 mr-2" />
                )}
                Allocate Course
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Allocations Table */}
        <Card className="mb-6 glass-card animate-fade-in">
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Users className="w-5 h-5 text-primary" />
                  Course Allocations
                </CardTitle>
                <CardDescription>
                  Tech {technologyCode} • Semester {selectedSemester}
                  {selectedBatch ? ` • Batch ${selectedBatch.batch_code}` : ''}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="show-inactive-allocations"
                  checked={showInactive}
                  onCheckedChange={setShowInactive}
                />
                <Label htmlFor="show-inactive-allocations" className="text-xs text-muted-foreground cursor-pointer">
                  Show deactivated
                </Label>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {assignmentsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : filteredAssignments.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
                <p className="text-lg font-medium">No allocations found</p>
                <p className="text-sm">
                  No teachers allocated to Tech {technologyCode}, Semester {selectedSemester} for this scope yet.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[50px]">#</TableHead>
                      <TableHead>Faculty Member</TableHead>
                      <TableHead>Subject & Code</TableHead>
                      <TableHead>Academic Scope</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAssignments.map((assignment, index) => {
                      const isUnscopedBatch = !assignment.batch_id && !assignment.batch;
                      return (
                        <TableRow key={assignment.id} className="hover:bg-muted/50">
                          <TableCell className="font-medium">{index + 1}</TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium">
                                {assignment.teacher?.profile?.full_name || 'No Name'}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {assignment.teacher?.employee_id || 'No ID'} • {assignment.teacher?.designation || 'Faculty'}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="font-medium">{assignment.subject?.name || 'Subject'}</span>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <Badge variant="outline" className="font-mono text-xs">
                                  {assignment.subject?.code}
                                </Badge>
                                {assignment.subject_offering_id && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    Offering Linked
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className="text-xs">
                                {assignment.session?.code || 'No Session'}
                              </Badge>
                              {isUnscopedBatch ? (
                                <Badge variant="destructive" className="text-xs">
                                  Unscoped Batch (Review)
                                </Badge>
                              ) : (
                                <Badge variant="secondary" className="text-xs">
                                  Batch {assignment.batch_ref?.batch_code || assignment.batch}
                                </Badge>
                              )}
                              {assignment.section ? (
                                <Badge variant="outline" className="text-xs">
                                  Sec {assignment.section.section_code}
                                </Badge>
                              ) : (
                                <span className="text-xs text-muted-foreground">Whole Batch</span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {assignment.is_active ? (
                              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30">
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="secondary">Deactivated</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Edit Allocation"
                                onClick={() => openEditDialog(assignment)}
                                className="text-primary hover:text-primary hover:bg-primary/10"
                              >
                                <Pencil className="w-4 h-4" />
                              </Button>
                              {assignment.is_active ? (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Deactivate Allocation"
                                  onClick={() => handleDeactivate(assignment.id)}
                                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                >
                                  <PowerOff className="w-4 h-4" />
                                </Button>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Reactivate Allocation"
                                  onClick={() => handleReactivate(assignment.id)}
                                  className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10"
                                >
                                  <RotateCcw className="w-4 h-4" />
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
            )}
          </CardContent>
        </Card>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-xl bg-primary/10">
                  <Users className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{teachers.length}</p>
                  <p className="text-sm text-muted-foreground">Active Faculty</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-xl bg-accent/10">
                  <BookOpen className="w-6 h-6 text-accent" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{activeSubjects.length}</p>
                  <p className="text-sm text-muted-foreground">Active Curriculum Subjects</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-6">
              <div className="flex items-center gap-4">
                <div className="p-3 rounded-xl bg-emerald-500/10">
                  <UserPlus className="w-6 h-6 text-emerald-600" />
                </div>
                <div>
                  <p className="text-2xl font-bold">
                    {filteredAssignments.filter((a) => a.is_active).length}
                  </p>
                  <p className="text-sm text-muted-foreground">Active Allocations</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Faculty Workload Summary */}
        <Card className="glass-card mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              Department Faculty Workload ({technologyCode})
            </CardTitle>
            <CardDescription>
              Real-time subject allocations and weekly scheduled teaching hours across active faculty
            </CardDescription>
          </CardHeader>
          <CardContent>
            {facultyWorkload.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">
                No faculty workload data found for Technology {technologyCode}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Faculty Member</TableHead>
                      <TableHead>Designation</TableHead>
                      <TableHead className="text-center">Allocations</TableHead>
                      <TableHead className="text-center">Subjects</TableHead>
                      <TableHead className="text-center">Weekly Slots</TableHead>
                      <TableHead className="text-right">Weekly Hours</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {facultyWorkload.map((fw) => (
                      <TableRow key={fw.teacherId}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm">{fw.teacherName}</span>
                            {fw.systemRole === 'hod' && (
                              <Badge variant="default" className="text-[10px]">HOD</Badge>
                            )}
                          </div>
                          {fw.email && <p className="text-xs text-muted-foreground">{fw.email}</p>}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{fw.designation}</TableCell>
                        <TableCell className="text-center font-mono">{fw.activeAllocations}</TableCell>
                        <TableCell className="text-center font-mono">{fw.distinctSubjects}</TableCell>
                        <TableCell className="text-center font-mono">{fw.scheduledClassesPerWeek}</TableCell>
                        <TableCell className="text-right font-mono font-medium">
                          {(fw.weeklyMinutes / 60).toFixed(1)}h
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Unresolved Academic Mapping Review Queue (Admin Only) */}
        {isAdmin && (
        <Card className="glass-card animate-fade-in">
          <CardHeader className="pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-600" />
                  Academic Mapping Review Queue
                  {pendingReviewsCount > 0 && (
                    <Badge variant="outline" className="ml-1 font-mono">
                      {pendingReviewsCount} Pending
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  Ambiguous legacy records surfaced from Neon PostgreSQL for administrator verification without inventing missing data
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="show-resolved-reviews"
                  checked={showResolvedReviews}
                  onCheckedChange={setShowResolvedReviews}
                />
                <Label htmlFor="show-resolved-reviews" className="text-xs text-muted-foreground cursor-pointer">
                  Show resolved/ignored
                </Label>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {visibleReviews.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                <CheckCircle2 className="w-10 h-10 mb-2 text-emerald-500 opacity-70" />
                <p className="text-sm font-medium text-foreground">No pending mapping reviews</p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-96">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Category</TableHead>
                      <TableHead>Issue Code</TableHead>
                      <TableHead>Details</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Review Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleReviews.map((review) => (
                      <TableRow key={review.id}>
                        <TableCell className="whitespace-nowrap">
                          <Badge variant="outline" className="text-xs">
                            {review.entity_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {review.issue_code}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-xl">
                          {review.description}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={review.status === 'pending_review' ? 'secondary' : 'outline'}
                            className="text-xs"
                          >
                            {review.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {review.status === 'pending_review' ? (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-emerald-600"
                                onClick={() => handleReviewAction(review.id, 'resolved')}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                Resolve
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-muted-foreground"
                                onClick={() => handleReviewAction(review.id, 'ignored')}
                              >
                                <XCircle className="w-3.5 h-3.5 mr-1" />
                                Ignore
                              </Button>
                            </div>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => handleReviewAction(review.id, 'pending_review')}
                            >
                              Reopen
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
        </Card>
        )}
      </div>

      {/* Edit Allocation Dialog */}
      <Dialog open={Boolean(editingAssignment)} onOpenChange={(open) => !open && setEditingAssignment(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Teacher Allocation</DialogTitle>
            <DialogDescription>
              Update faculty member, term, student group scope, or active subject offering for Tech {editTechCode}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs mb-1.5 block">Faculty Member</Label>
              <Select value={editTeacherId} onValueChange={setEditTeacherId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Faculty" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  {teachers.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.profile?.full_name || 'No Name'} ({t.employee_id || 'No ID'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1.5 block">Academic Session</Label>
                <Select value={editSessionId} onValueChange={setEditSessionId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select Session" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {sessions.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs mb-1.5 block">Semester</Label>
                <Select value={String(editSemester)} onValueChange={(v) => setEditSemester(Number(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {(dbSemesters.length > 0
                      ? dbSemesters
                      : Array.from({ length: 8 }, (_, i) => ({ number: i + 1, name: `Semester ${i + 1}` }))
                    ).map((sem) => (
                      <SelectItem key={sem.number} value={String(sem.number)}>
                        {sem.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs mb-1.5 block">Batch (Student Group)</Label>
                <Select
                  value={editBatchId}
                  onValueChange={setEditBatchId}
                  disabled={editBatches.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={editBatches.length === 0 ? 'No batch configured' : 'Select Batch'} />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {editBatches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        Batch {b.batch_code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs mb-1.5 block">Section</Label>
                <Select
                  value={editSections.length === 0 ? 'whole-batch' : editSectionId}
                  onValueChange={(v) => setEditSectionId(v === 'whole-batch' ? '' : v)}
                  disabled={editSections.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Whole Batch" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {editSections.length === 0 ? (
                      <SelectItem value="whole-batch">Whole Batch (No sections defined)</SelectItem>
                    ) : (
                      editSections.map((sec) => (
                        <SelectItem key={sec.id} value={sec.id}>
                          Section {sec.section_code}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-xs mb-1.5 block">Active Subject</Label>
              <Select value={editSubjectId} onValueChange={setEditSubjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Subject" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50 max-h-64">
                  {editSubjects
                    .filter((s) => s.is_active !== false)
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingAssignment(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleSaveEdit}
              disabled={isSavingEdit || !editBatchId || !editSubjectId || !editTeacherId}
              className="gradient-primary text-primary-foreground"
            >
              {isSavingEdit && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default TeacherAssignment;
