import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  Clock,
  Plus,
  Edit2,
  Trash2,
  Users,
  ArrowLeft,
  Send,
  Ban,
  CheckCircle2,
  Settings,
  AlertCircle,
  Loader2,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useUserRole } from "@/hooks/useUserRole";
import { Routine, RoutineClassType, RoutineStatus, useRoutines } from "@/hooks/useRoutines";
import { normalizeTechnologyCode } from "@/hooks/useSubjects";
import { useTeacherAssignments } from "@/hooks/useTeacherAssignments";
import { useAcademicStructure } from "@/hooks/useAcademicStructure";
import { useTeachers } from "@/hooks/useTeachers";
import TechnologySelector from "@/components/TechnologySelector";
import GenerateRoutineDialog from "@/components/GenerateRoutineDialog";
import { useTechnologies } from "@/hooks/useTechnologies";
import { resolveDepartmentCode } from "@/lib/hod-portal-utils";

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const RoutineManagement = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { teacherDetails, studentDetails, loading: profileLoading } = useProfile();
  const { role, isAdmin, loading: roleLoading } = useUserRole(user?.id);
  const isHod = role === 'hod';
  const canManageDeptRoutine = isAdmin || isHod;
  const { technologies } = useTechnologies();
  const hodTechCode = useMemo(
    () =>
      isHod
        ? resolveDepartmentCode(teacherDetails?.department_code, teacherDetails?.department, technologies)
        : '',
    [isHod, teacherDetails?.department_code, teacherDetails?.department, technologies],
  );

  const [selectedTechnology, setSelectedTechnology] = useState<string>('85');

  useEffect(() => {
    if (isHod && hodTechCode) {
      setSelectedTechnology(hodTechCode);
    }
  }, [isHod, hodTechCode]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<number>(1);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isGenerateDialogOpen, setIsGenerateDialogOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<Routine | null>(null);
  const [cancellingRoutine, setCancellingRoutine] = useState<Routine | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [revisionRoutine, setRevisionRoutine] = useState<Routine | null>(null);
  const [revisionNotes, setRevisionNotes] = useState('');

  // Slot form state
  const [formAssignmentId, setFormAssignmentId] = useState('');
  const [formSectionId, setFormSectionId] = useState('');
  const [formClassType, setFormClassType] = useState<RoutineClassType>('theory');
  const [formPeriodId, setFormPeriodId] = useState('');
  const [formDayOfWeek, setFormDayOfWeek] = useState('0');
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndTime, setFormEndTime] = useState('09:45');
  const [formRoom, setFormRoom] = useState('');
  const [formStatus, setFormStatus] = useState<RoutineStatus>('draft');

  // Schedule settings form state (Admin)
  const [newPeriodNumber, setNewPeriodNumber] = useState('');
  const [newPeriodName, setNewPeriodName] = useState('');
  const [newPeriodStart, setNewPeriodStart] = useState('14:00');
  const [newPeriodEnd, setNewPeriodEnd] = useState('14:45');
  const [newPeriodBreak, setNewPeriodBreak] = useState(false);

  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayTitle, setNewHolidayTitle] = useState('');
  const [newHolidayType, setNewHolidayType] = useState<'public' | 'institute' | 'exam_break' | 'other'>('public');

  const [newRoomCode, setNewRoomCode] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomType, setNewRoomType] = useState<'classroom' | 'laboratory' | 'shared'>('classroom');
  const [newRoomTechCode, setNewRoomTechCode] = useState<string>('all');
  const [newRoomCapacity, setNewRoomCapacity] = useState('');

  const [availTeacherId, setAvailTeacherId] = useState('');
  const [availDay, setAvailDay] = useState('0');
  const [availStart, setAvailStart] = useState('09:00');
  const [availEnd, setAvailEnd] = useState('13:45');
  const [availIsAvailable, setAvailIsAvailable] = useState<'available' | 'blocked'>('available');
  const [availNotes, setAvailNotes] = useState('');

  const { teachers: allTeachers } = useTeachers();

  const getTechnologyCode = (name: string) => {
    if (!name) return '85';
    const tech = technologies.find((t) => t.name === name || t.code === name || t.name_bn === name);
    return tech?.code || normalizeTechnologyCode(name) || '85';
  };

  const technologyCode = getTechnologyCode(selectedTechnology);

  const {
    sessions,
    semesters: dbSemesters,
    batches,
    sections,
    loading: structureLoading,
  } = useAcademicStructure();

  // Default to current session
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
    if (selectedSectionId && !validSections.some((sec) => sec.id === selectedSectionId)) {
      setSelectedSectionId('');
    }
  }, [validSections, selectedSectionId]);

  const selectedBatchObj = validBatches.find((b) => b.id === selectedBatchId);

  // Admin loads scoped department/term routines; teachers & students rely directly on Neon RLS scoping
  const {
    routines,
    workingDays,
    periods,
    holidays,
    classrooms,
    teacherAvailability,
    loading,
    createRoutine,
    updateRoutine,
    publishRoutine,
    publishDraftsInScope,
    reviewRoutineWorkflow,
    cancelRoutine,
    deleteRoutine,
    toggleWorkingDay,
    upsertPeriod,
    deletePeriod,
    createHoliday,
    deleteHoliday,
    createClassroom,
    deleteClassroom,
    createTeacherAvailability,
    deleteTeacherAvailability,
    commitGeneratedTimetable,
    isWorkingDay,
    getHolidayForDate,
    formatTime,
  } = useRoutines(
    canManageDeptRoutine ? technologyCode : undefined,
    canManageDeptRoutine ? selectedSemester : undefined,
    canManageDeptRoutine ? selectedBatchObj?.batch_code : undefined,
    {
      sectionId: canManageDeptRoutine && selectedSectionId ? selectedSectionId : undefined,
      sessionId: canManageDeptRoutine && selectedSessionId ? selectedSessionId : undefined,
      teacherId: !canManageDeptRoutine && role === 'teacher' ? teacherDetails?.id : undefined,
      enabled:
        Boolean(user) &&
        !roleLoading &&
        (isAdmin || (isHod && Boolean(hodTechCode)) || role !== 'teacher' || Boolean(teacherDetails?.id)),
    },
  );

  // Active teacher allocations available for admin/HOD scheduling
  const { assignments: availableAllocations, loading: allocationsLoading } = useTeacherAssignments(
    technologyCode,
    selectedSemester,
    {
      sessionId: selectedSessionId || undefined,
      enabled: canManageDeptRoutine && (!isHod || Boolean(hodTechCode)),
    },
  );

  const matchingAllocations = useMemo(
    () =>
      availableAllocations.filter((a) => {
        if (!a.is_active) return false;
        if (selectedBatchId && a.batch_id && a.batch_id !== selectedBatchId) return false;
        if (selectedSectionId && a.section_id && a.section_id !== selectedSectionId) return false;
        return true;
      }),
    [availableAllocations, selectedBatchId, selectedSectionId],
  );

  const selectedAllocation = matchingAllocations.find((a) => a.id === formAssignmentId);

  // Adjust valid class_type whenever selected allocation changes
  useEffect(() => {
    if (!selectedAllocation?.subject?.subject_type) return;
    const subType = selectedAllocation.subject.subject_type;
    if (subType === 'theory') setFormClassType('theory');
    else if (subType === 'practical') setFormClassType('practical');
  }, [selectedAllocation]);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const resetForm = () => {
    const firstWorking = workingDays.find((d) => d.is_working_day)?.day_of_week ?? 0;
    const firstPeriod = periods.find((p) => !p.is_break);
    setFormAssignmentId('');
    setFormSectionId(selectedSectionId || '');
    setFormClassType('theory');
    setFormPeriodId(firstPeriod?.id || '');
    setFormDayOfWeek(String(firstWorking));
    setFormStartTime(firstPeriod ? firstPeriod.start_time.slice(0, 5) : '09:00');
    setFormEndTime(firstPeriod ? firstPeriod.end_time.slice(0, 5) : '09:45');
    setFormRoom('');
    setFormStatus('draft');
    setEditingRoutine(null);
  };

  const openEditDialog = (routine: Routine) => {
    setEditingRoutine(routine);
    setFormAssignmentId(routine.teacher_assignment_id || '');
    setFormSectionId(routine.section_id || '');
    setFormClassType(routine.class_type || 'theory');
    setFormPeriodId(routine.period_id || '');
    setFormDayOfWeek(routine.day_of_week.toString());
    setFormStartTime(routine.start_time.slice(0, 5));
    setFormEndTime(routine.end_time.slice(0, 5));
    setFormRoom(routine.room_number || '');
    setFormStatus(routine.status || 'draft');
    setIsDialogOpen(true);
  };

  const handlePeriodSelect = (periodId: string) => {
    setFormPeriodId(periodId === 'custom' ? '' : periodId);
    const p = periods.find((item) => item.id === periodId);
    if (p) {
      setFormStartTime(p.start_time.slice(0, 5));
      setFormEndTime(p.end_time.slice(0, 5));
    }
  };

  const handleSubmit = async () => {
    if (!canManageDeptRoutine) return;
    const alloc = matchingAllocations.find((a) => a.id === formAssignmentId);
    if (!alloc || !alloc.subject_id || !alloc.teacher_id || !formStartTime || !formEndTime || !formRoom.trim()) {
      return;
    }

    const batchCode = alloc.batch_ref?.batch_code || alloc.batch || selectedBatchObj?.batch_code || '';
    const batchUuid = alloc.batch_id || selectedBatchId || null;
    if (!batchCode) return;

    const payload = {
      batch_id: batchCode,
      batch_uuid: batchUuid,
      section_id: alloc.section_id || (formSectionId && formSectionId !== 'whole-batch' ? formSectionId : null),
      session_id: alloc.session_id || selectedSessionId || null,
      subject_offering_id: alloc.subject_offering_id || null,
      teacher_assignment_id: alloc.id,
      technology_code: alloc.technology_code,
      semester: alloc.semester,
      subject_id: alloc.subject_id,
      teacher_id: alloc.teacher_id,
      day_of_week: parseInt(formDayOfWeek, 10),
      start_time: formStartTime,
      end_time: formEndTime,
      room_number: formRoom.trim(),
      class_type: formClassType,
      period_id: formPeriodId || null,
      status: formStatus,
    };

    const res = editingRoutine
      ? await updateRoutine(editingRoutine.id, payload)
      : await createRoutine(payload);

    if (res) {
      setIsDialogOpen(false);
      resetForm();
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancellingRoutine) return;
    await cancelRoutine(cancellingRoutine.id, cancelReason);
    setCancellingRoutine(null);
    setCancelReason('');
  };

  const handleConfirmRevision = async () => {
    if (!revisionRoutine || !revisionNotes.trim()) return;
    const ok = await reviewRoutineWorkflow([revisionRoutine.id], 'request_revision', revisionNotes);
    if (ok) {
      setRevisionRoutine(null);
      setRevisionNotes('');
    }
  };

  const handleDelete = async (id: string) => {
    await deleteRoutine(id);
  };

  const handleAddPeriod = async () => {
    const num = parseInt(newPeriodNumber, 10);
    if (!num || !newPeriodName.trim() || !newPeriodStart || !newPeriodEnd) return;
    const ok = await upsertPeriod({
      period_number: num,
      name: newPeriodName.trim(),
      start_time: newPeriodStart,
      end_time: newPeriodEnd,
      is_break: newPeriodBreak,
    });
    if (ok) {
      setNewPeriodNumber('');
      setNewPeriodName('');
      setNewPeriodBreak(false);
    }
  };

  const handleAddHoliday = async () => {
    if (!newHolidayDate || !newHolidayTitle.trim()) return;
    const ok = await createHoliday({
      holiday_date: newHolidayDate,
      title: newHolidayTitle.trim(),
      holiday_type: newHolidayType,
      session_id: selectedSessionId || null,
    });
    if (ok) {
      setNewHolidayDate('');
      setNewHolidayTitle('');
    }
  };

  if (authLoading || profileLoading || roleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const todayIndex = new Date().getDay();
  const todayHoliday = getHolidayForDate(new Date());
  const pendingApprovalIds = routines
    .filter((r) => r.status === 'pending_approval' || r.status === 'draft' || r.status === 'revision_requested')
    .map((r) => r.id);
  const submittableDraftIds = routines.filter((r) => r.status === 'draft').map((r) => r.id);

  const visibleDays = workingDays.length > 0
    ? workingDays.filter((d) => d.is_working_day || routines.some((r) => r.day_of_week === d.day_of_week))
    : DAYS_EN.map((day_name, day_of_week) => ({
        day_of_week,
        day_name,
        is_working_day: day_of_week !== 5 && day_of_week !== 6,
        sort_order: day_of_week,
      })).filter((d) => d.is_working_day || routines.some((r) => r.day_of_week === d.day_of_week));

  const routinesByDay = visibleDays.map((wd) => {
    const dayRoutines = routines.filter((r) => r.day_of_week === wd.day_of_week);
    return {
      day: wd.day_of_week,
      dayName: wd.day_name,
      isWorking: wd.is_working_day,
      routines: dayRoutines,
      activeCount: dayRoutines.filter((r) => r.status !== 'cancelled').length,
    };
  });

  const activeTodayRoutines = routines
    .filter((r) => r.day_of_week === todayIndex && r.status !== 'cancelled')
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  const backPath = isAdmin ? '/admin' : isHod ? '/hod' : role === 'student' ? '/student' : '/teacher';

  const getStatusBadge = (routine: Routine) => {
    if (routine.status === 'published') {
      return <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px]">Published</Badge>;
    }
    if (routine.status === 'pending_approval') {
      return <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]">Pending HOD Approval</Badge>;
    }
    if (routine.status === 'revision_requested') {
      return <Badge variant="destructive" className="text-[10px]">Revision Requested</Badge>;
    }
    if (routine.status === 'cancelled') {
      return <Badge variant="destructive" className="text-[10px]">Cancelled</Badge>;
    }
    return <Badge variant="secondary" className="text-[10px]">Draft</Badge>;
  };

  return (
    <DashboardLayout>
      <div>
        {/* Back Button */}
        <Button
          variant="ghost"
          className="mb-4"
          onClick={() => navigate(backPath)}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        {/* Page Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
              <Calendar className="w-8 h-8 text-primary" />
              Class Routine & Timetable
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {isAdmin
                ? 'Schedule, validate conflicts, publish, and configure working days, periods & holidays'
                : isHod
                  ? `Department schedule oversight, conflict monitoring, and approval workflow (${hodTechCode || 'Department'})`
                  : role === 'teacher'
                    ? 'Your published teaching schedule across assigned subjects and student groups'
                    : `Your published class schedule${studentDetails?.batch ? ` • Batch ${studentDetails.batch}` : ''}`}
            </p>
          </div>
          {canManageDeptRoutine && (
            <div className="flex flex-wrap gap-2">
              {isAdmin && submittableDraftIds.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => reviewRoutineWorkflow(submittableDraftIds, 'submit_for_approval')}
                >
                  <Send className="w-4 h-4 mr-2" />
                  Submit for HOD Approval ({submittableDraftIds.length})
                </Button>
              )}
              {pendingApprovalIds.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => reviewRoutineWorkflow(pendingApprovalIds, 'approve_publish')}
                >
                  <CheckCircle2 className="w-4 h-4 mr-2 text-emerald-600" />
                  Approve & Publish ({pendingApprovalIds.length})
                </Button>
              )}
              {isAdmin && (
                <Button
                  variant="outline"
                  onClick={() => setIsGenerateDialogOpen(true)}
                  disabled={!selectedSessionId}
                >
                  <Sparkles className="w-4 h-4 mr-2 text-primary" />
                  Generate Routine
                </Button>
              )}
              <Button
                onClick={() => {
                  resetForm();
                  setIsDialogOpen(true);
                }}
                disabled={!selectedBatchId}
                className="gradient-primary"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Class Slot
              </Button>
            </div>
          )}
        </div>

        {/* Today Holiday Banner */}
        {todayHoliday && (
          <Card className="mb-6 border-amber-500/30 bg-amber-500/10">
            <CardContent className="py-3 flex items-center gap-2 text-sm text-amber-800 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                <strong>Academic Holiday Today:</strong> {todayHoliday.title} ({todayHoliday.holiday_type.replace('_', ' ')})
              </span>
            </CardContent>
          </Card>
        )}

        {/* Admin / HOD Scope Filters */}
        {canManageDeptRoutine && (
          <Card className="glass-card mb-6">
            <CardContent className="p-5">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Technology</Label>
                  {isHod && hodTechCode ? (
                    <Input value={`Technology ${hodTechCode}`} disabled />
                  ) : (
                    <TechnologySelector value={selectedTechnology} onChange={setSelectedTechnology} />
                  )}
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Session</Label>
                  <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
                    <SelectTrigger>
                      <SelectValue placeholder={structureLoading ? 'Loading...' : 'Select Session'} />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      {sessions.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Semester</Label>
                  <Select value={String(selectedSemester)} onValueChange={(v) => setSelectedSemester(Number(v))}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      {(dbSemesters.length > 0
                        ? dbSemesters
                        : Array.from({ length: 8 }, (_, idx) => ({ number: idx + 1, name: `Semester ${idx + 1}` }))
                      ).map((sem) => (
                        <SelectItem key={sem.number} value={String(sem.number)}>
                          {sem.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Batch</Label>
                  <Select
                    value={selectedBatchId}
                    onValueChange={setSelectedBatchId}
                    disabled={validBatches.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={validBatches.length === 0 ? 'No batch configured' : 'Select Batch'} />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      {validBatches.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          Batch {b.batch_code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Section</Label>
                  <Select
                    value={validSections.length === 0 ? 'whole-batch' : selectedSectionId || 'all'}
                    onValueChange={(v) => setSelectedSectionId(v === 'whole-batch' || v === 'all' ? '' : v)}
                    disabled={validSections.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Whole Batch" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50">
                      {validSections.length === 0 ? (
                        <SelectItem value="whole-batch">Whole Batch</SelectItem>
                      ) : (
                        <>
                          <SelectItem value="all">All Sections</SelectItem>
                          {validSections.map((sec) => (
                            <SelectItem key={sec.id} value={sec.id}>
                              Section {sec.section_code}
                            </SelectItem>
                          ))}
                        </>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Routine Display */}
        <Tabs defaultValue="weekly" className="space-y-6">
          <TabsList>
            <TabsTrigger value="weekly">Weekly View</TabsTrigger>
            <TabsTrigger value="daily">Daily View</TabsTrigger>
            {isAdmin && (
              <TabsTrigger value="settings" className="flex items-center gap-1.5">
                <Settings className="w-3.5 h-3.5" />
                Working Days, Periods & Holidays
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="weekly">
            {loading ? (
              <div className="text-center py-12">
                <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {routinesByDay.map(({ day, dayName, isWorking, routines: dayRoutines, activeCount }) => (
                  <Card key={day} className="glass-card">
                    <CardHeader className="pb-3">
                      <CardTitle className="flex items-center justify-between">
                        <span className="text-lg flex items-center gap-2">
                          {dayName}
                          {!isWorking && (
                            <Badge variant="outline" className="text-[10px]">Off Day</Badge>
                          )}
                        </span>
                        <Badge variant={activeCount > 0 ? "default" : "secondary"}>
                          {activeCount} Class(es)
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {dayRoutines.length === 0 ? (
                        <p className="text-sm text-muted-foreground text-center py-4">No classes scheduled</p>
                      ) : (
                        dayRoutines.map((routine) => (
                          <div
                            key={routine.id}
                            className={`p-3 rounded-lg transition-colors border ${
                              routine.status === 'cancelled'
                                ? 'bg-destructive/5 border-destructive/20 opacity-80'
                                : 'bg-muted/50 hover:bg-muted border-transparent'
                            }`}
                          >
                            <div className="flex justify-between items-start gap-2 mb-2">
                              <div className="min-w-0">
                                <p className="font-medium text-sm truncate">{routine.subject?.name}</p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span className="text-xs text-muted-foreground font-mono">
                                    {routine.subject?.code}
                                  </span>
                                  <Badge variant="outline" className="text-[10px] capitalize">
                                    {routine.class_type}
                                  </Badge>
                                  {getStatusBadge(routine)}
                                </div>
                              </div>
                              {canManageDeptRoutine && (
                                <div className="flex gap-0.5 shrink-0">
                                  {(routine.status === 'draft' || routine.status === 'pending_approval' || routine.status === 'revision_requested') && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Approve & Publish"
                                      onClick={() => reviewRoutineWorkflow([routine.id], 'approve_publish')}
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    </Button>
                                  )}
                                  {(routine.status === 'draft' || routine.status === 'pending_approval' || routine.status === 'published') && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Request Revision"
                                      onClick={() => {
                                        setRevisionRoutine(routine);
                                        setRevisionNotes('');
                                      }}
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                                    </Button>
                                  )}
                                  {routine.status === 'cancelled' ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Restore to Draft"
                                      onClick={() => updateRoutine(routine.id, { status: 'draft' })}
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 text-primary" />
                                    </Button>
                                  ) : (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Cancel Class"
                                      onClick={() => {
                                        setCancellingRoutine(routine);
                                        setCancelReason('');
                                      }}
                                    >
                                      <Ban className="w-3.5 h-3.5 text-amber-600" />
                                    </Button>
                                  )}
                                  <Button variant="ghost" size="sm" title="Edit" onClick={() => openEditDialog(routine)}>
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button variant="ghost" size="sm" title="Remove" onClick={() => handleDelete(routine.id)}>
                                    <Trash2 className="w-3.5 h-3.5 text-destructive" />
                                  </Button>
                                </div>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatTime(routine.start_time)} - {formatTime(routine.end_time)}
                              </span>
                              {routine.room_number && <span>Room: {routine.room_number}</span>}
                              {routine.section && <span>Sec: {routine.section.section_code}</span>}
                            </div>
                            {(routine.teacher?.profile?.full_name || routine.teacher_name) && (
                              <p className="text-xs text-primary mt-1">
                                <Users className="w-3 h-3 inline mr-1" />
                                {routine.teacher?.profile?.full_name || routine.teacher_name}
                              </p>
                            )}
                            {routine.status === 'revision_requested' && routine.revision_notes && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                                Revision note: {routine.revision_notes}
                              </p>
                            )}
                            {routine.status === 'cancelled' && routine.cancellation_reason && (
                              <p className="text-[11px] text-destructive mt-1">
                                Reason: {routine.cancellation_reason}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="daily">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Calendar className="w-5 h-5" />
                    Today's Schedule ({DAYS_EN[todayIndex]})
                  </span>
                  {!isWorkingDay(todayIndex) && (
                    <Badge variant="outline">Non-Working Day</Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {todayHoliday ? (
                  <p className="text-amber-700 dark:text-amber-300 text-center py-8 text-sm">
                    Holiday today: {todayHoliday.title}
                  </p>
                ) : !isWorkingDay(todayIndex) ? (
                  <p className="text-muted-foreground text-center py-8 text-sm">
                    {DAYS_EN[todayIndex]} is configured as a non-working day
                  </p>
                ) : activeTodayRoutines.length === 0 ? (
                  <p className="text-muted-foreground text-center py-8">No classes scheduled for today</p>
                ) : (
                  <div className="space-y-4">
                    {activeTodayRoutines.map((routine) => (
                        <div key={routine.id} className="flex items-center gap-4 p-4 rounded-xl bg-muted/50">
                          <div className="text-center min-w-[85px]">
                            <p className="text-lg font-bold text-primary">{formatTime(routine.start_time)}</p>
                            <p className="text-xs text-muted-foreground">{formatTime(routine.end_time)}</p>
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold">{routine.subject?.name}</p>
                              <Badge variant="outline" className="text-[10px] capitalize">
                                {routine.class_type}
                              </Badge>
                              {getStatusBadge(routine)}
                            </div>
                            <p className="text-sm text-muted-foreground font-mono">{routine.subject?.code}</p>
                            {routine.status === 'cancelled' && routine.cancellation_reason && (
                              <p className="text-xs text-destructive mt-0.5">
                                Cancelled: {routine.cancellation_reason}
                              </p>
                            )}
                          </div>
                          <div className="text-right text-sm">
                            {routine.room_number && <p>Room: {routine.room_number}</p>}
                            {(routine.teacher?.profile?.full_name || routine.teacher_name) && (
                              <p className="text-primary">{routine.teacher?.profile?.full_name || routine.teacher_name}</p>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Admin Schedule Configuration Tab */}
          {isAdmin && (
            <TabsContent value="settings" className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Working Days Config */}
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-lg">Working Days</CardTitle>
                    <CardDescription>
                      Configure weekly instructional days (scheduling is blocked on non-working days)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {workingDays.map((wd) => (
                      <div key={wd.day_of_week} className="flex items-center justify-between py-2 border-b border-border/50 last:border-0">
                        <div>
                          <p className="font-medium text-sm">{wd.day_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {wd.is_working_day ? 'Instructional Day' : 'Weekend / Off Day'}
                          </p>
                        </div>
                        <Switch
                          checked={wd.is_working_day}
                          onCheckedChange={(checked) => toggleWorkingDay(wd.day_of_week, checked)}
                        />
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {/* Holidays Config */}
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-lg">Academic Holidays</CardTitle>
                    <CardDescription>
                      Configure public, institute, and exam holidays
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <Input
                        type="date"
                        value={newHolidayDate}
                        onChange={(e) => setNewHolidayDate(e.target.value)}
                      />
                      <Input
                        placeholder="Holiday title"
                        value={newHolidayTitle}
                        onChange={(e) => setNewHolidayTitle(e.target.value)}
                      />
                      <Select value={newHolidayType} onValueChange={(v) => setNewHolidayType(v as any)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="public">Public</SelectItem>
                          <SelectItem value="institute">Institute</SelectItem>
                          <SelectItem value="exam_break">Exam Break</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      size="sm"
                      onClick={handleAddHoliday}
                      disabled={!newHolidayDate || !newHolidayTitle.trim()}
                    >
                      <Plus className="w-4 h-4 mr-1" /> Add Holiday
                    </Button>

                    <div className="space-y-2 pt-2">
                      {holidays.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No holidays configured</p>
                      ) : (
                        holidays.map((hol) => (
                          <div key={hol.id} className="flex items-center justify-between p-2 rounded-md bg-muted/40 text-sm">
                            <div>
                              <span className="font-medium">{hol.title}</span>
                              <span className="text-xs text-muted-foreground ml-2 font-mono">
                                {hol.holiday_date}
                              </span>
                              <Badge variant="outline" className="ml-2 text-[10px]">
                                {hol.holiday_type}
                              </Badge>
                            </div>
                            <Button variant="ghost" size="sm" onClick={() => deleteHoliday(hol.id)}>
                              <Trash2 className="w-3.5 h-3.5 text-destructive" />
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Class Periods Config */}
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="text-lg">Class Periods</CardTitle>
                  <CardDescription>
                    Manage standardized period time slots available when creating routine entries
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                    <div>
                      <Label className="text-xs">Period #</Label>
                      <Input
                        type="number"
                        min={1}
                        placeholder="7"
                        value={newPeriodNumber}
                        onChange={(e) => setNewPeriodNumber(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs">Name</Label>
                      <Input
                        placeholder="7th Period"
                        value={newPeriodName}
                        onChange={(e) => setNewPeriodName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Start</Label>
                      <Input type="time" value={newPeriodStart} onChange={(e) => setNewPeriodStart(e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs">End</Label>
                      <Input type="time" value={newPeriodEnd} onChange={(e) => setNewPeriodEnd(e.target.value)} />
                    </div>
                    <Button
                      onClick={handleAddPeriod}
                      disabled={!newPeriodNumber || !newPeriodName.trim()}
                    >
                      <Plus className="w-4 h-4 mr-1" /> Add
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                    {periods.map((p) => (
                      <div key={p.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
                        <div>
                          <p className="font-medium text-sm">{p.name}</p>
                          <p className="text-xs text-muted-foreground font-mono">
                            {formatTime(p.start_time)} – {formatTime(p.end_time)}
                          </p>
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => deletePeriod(p.id)}>
                          <Trash2 className="w-3.5 h-3.5 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Classrooms & Laboratories Config */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-lg">Classrooms & Laboratories</CardTitle>
                    <CardDescription>
                      Configure classrooms and laboratories used by the automatic timetable generator
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <Input
                        placeholder="Code (Room-301)"
                        value={newRoomCode}
                        onChange={(e) => setNewRoomCode(e.target.value)}
                      />
                      <Input
                        placeholder="Name"
                        value={newRoomName}
                        onChange={(e) => setNewRoomName(e.target.value)}
                        className="sm:col-span-2"
                      />
                      <Select value={newRoomType} onValueChange={(v) => setNewRoomType(v as any)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="classroom">Classroom</SelectItem>
                          <SelectItem value="laboratory">Laboratory</SelectItem>
                          <SelectItem value="shared">Shared Both</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        min={1}
                        placeholder="Cap."
                        value={newRoomCapacity}
                        onChange={(e) => setNewRoomCapacity(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select value={newRoomTechCode} onValueChange={setNewRoomTechCode}>
                        <SelectTrigger className="w-[220px]">
                          <SelectValue placeholder="All Departments" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Shared Across Departments</SelectItem>
                          {technologies.map((t) => (
                            <SelectItem key={t.code} value={t.code}>
                              {t.code} – {t.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        size="sm"
                        onClick={async () => {
                          if (!newRoomCode.trim() || !newRoomName.trim()) return;
                          const ok = await createClassroom({
                            room_code: newRoomCode,
                            name: newRoomName,
                            room_type: newRoomType,
                            technology_code: newRoomTechCode === 'all' ? null : newRoomTechCode,
                            capacity: newRoomCapacity ? parseInt(newRoomCapacity, 10) : null,
                          });
                          if (ok) {
                            setNewRoomCode('');
                            setNewRoomName('');
                            setNewRoomCapacity('');
                          }
                        }}
                        disabled={!newRoomCode.trim() || !newRoomName.trim()}
                      >
                        <Plus className="w-4 h-4 mr-1" /> Add Room / Lab
                      </Button>
                    </div>

                    <div className="space-y-2 pt-1 max-h-56 overflow-y-auto">
                      {classrooms.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No classrooms or laboratories configured yet</p>
                      ) : (
                        classrooms.map((rm) => (
                          <div key={rm.id} className="flex items-center justify-between p-2 rounded-md bg-muted/40 text-xs">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-semibold">{rm.room_code}</span>
                              <span>{rm.name}</span>
                              <Badge variant="outline" className="text-[10px] capitalize">{rm.room_type}</Badge>
                              {rm.technology_code && (
                                <Badge variant="secondary" className="text-[10px]">Tech {rm.technology_code}</Badge>
                              )}
                              {rm.capacity && <span className="text-muted-foreground">Cap: {rm.capacity}</span>}
                            </div>
                            <Button variant="ghost" size="sm" onClick={() => deleteClassroom(rm.id)}>
                              <Trash2 className="w-3.5 h-3.5 text-destructive" />
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Teacher Availability Config */}
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-lg">Teacher Availability Windows</CardTitle>
                    <CardDescription>
                      Restrict instructors to specific teaching hours or mark unavailable time blocks
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Select value={availTeacherId} onValueChange={setAvailTeacherId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select Instructor" />
                        </SelectTrigger>
                        <SelectContent>
                          {allTeachers.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.profile?.full_name || t.employee_id || t.id}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={availDay} onValueChange={setAvailDay}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {DAYS_EN.map((name, idx) => (
                            <SelectItem key={idx} value={String(idx)}>{name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <Input type="time" value={availStart} onChange={(e) => setAvailStart(e.target.value)} />
                      <Input type="time" value={availEnd} onChange={(e) => setAvailEnd(e.target.value)} />
                      <Select value={availIsAvailable} onValueChange={(v) => setAvailIsAvailable(v as any)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="available">Available Window</SelectItem>
                          <SelectItem value="blocked">Blocked / Unavailable</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        size="sm"
                        disabled={!availTeacherId || !availStart || !availEnd}
                        onClick={async () => {
                          const ok = await createTeacherAvailability({
                            teacher_id: availTeacherId,
                            day_of_week: parseInt(availDay, 10),
                            start_time: availStart,
                            end_time: availEnd,
                            is_available: availIsAvailable === 'available',
                            notes: availNotes,
                          });
                          if (ok) setAvailNotes('');
                        }}
                      >
                        <Plus className="w-4 h-4 mr-1" /> Add
                      </Button>
                    </div>

                    <div className="space-y-2 pt-1 max-h-56 overflow-y-auto">
                      {teacherAvailability.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No custom availability rules (using default working hours)</p>
                      ) : (
                        teacherAvailability.map((av) => {
                          const teacherObj = allTeachers.find((t) => t.id === av.teacher_id);
                          return (
                            <div key={av.id} className="flex items-center justify-between p-2 rounded-md bg-muted/40 text-xs">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium">
                                  {teacherObj?.profile?.full_name || teacherObj?.employee_id || 'Instructor'}
                                </span>
                                <Badge variant="outline" className="text-[10px]">{DAYS_EN[av.day_of_week]}</Badge>
                                <span className="font-mono text-muted-foreground">
                                  {formatTime(av.start_time)}–{formatTime(av.end_time)}
                                </span>
                                <Badge
                                  variant={av.is_available ? 'default' : 'destructive'}
                                  className="text-[10px]"
                                >
                                  {av.is_available ? 'Available' : 'Blocked'}
                                </Badge>
                              </div>
                              <Button variant="ghost" size="sm" onClick={() => deleteTeacherAvailability(av.id)}>
                                <Trash2 className="w-3.5 h-3.5 text-destructive" />
                              </Button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          )}
        </Tabs>

        {/* Admin / HOD Add/Edit Class Slot Dialog */}
        {canManageDeptRoutine && (
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{editingRoutine ? 'Edit Class Slot' : 'Schedule Class Slot'}</DialogTitle>
                <DialogDescription>
                  Schedules must bind to an active teacher allocation and pass teacher, classroom, and group overlap checks
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div>
                  <Label>Active Teacher Allocation *</Label>
                  <Select value={formAssignmentId} onValueChange={setFormAssignmentId}>
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          allocationsLoading
                            ? 'Loading allocations...'
                            : matchingAllocations.length === 0
                              ? 'No active allocations for this scope'
                              : 'Select teacher allocation'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border shadow-lg z-50 max-h-64">
                      {matchingAllocations.length === 0 ? (
                        <div className="p-2 text-xs text-muted-foreground text-center">
                          Allocate a teacher first in /teacher-assignment
                        </div>
                      ) : (
                        matchingAllocations.map((alloc) => (
                          <SelectItem key={alloc.id} value={alloc.id}>
                            {alloc.subject?.code} – {alloc.subject?.name} ({alloc.teacher?.profile?.full_name || 'Faculty'})
                            {alloc.section ? ` • Sec ${alloc.section.section_code}` : alloc.batch ? ` • Batch ${alloc.batch}` : ''}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Class Type *</Label>
                    <Select
                      value={formClassType}
                      onValueChange={(v) => setFormClassType(v as RoutineClassType)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(!selectedAllocation?.subject?.subject_type ||
                          selectedAllocation.subject.subject_type === 'theory' ||
                          selectedAllocation.subject.subject_type === 'both') && (
                          <SelectItem value="theory">Theory</SelectItem>
                        )}
                        {(!selectedAllocation?.subject?.subject_type ||
                          selectedAllocation.subject.subject_type === 'practical' ||
                          selectedAllocation.subject.subject_type === 'both') && (
                          <SelectItem value="practical">Practical / Lab</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label>Section</Label>
                    <Select
                      value={
                        selectedAllocation?.section_id
                          ? selectedAllocation.section_id
                          : validSections.length === 0
                            ? 'whole-batch'
                            : formSectionId || 'whole-batch'
                      }
                      onValueChange={(v) => setFormSectionId(v === 'whole-batch' ? '' : v)}
                      disabled={Boolean(selectedAllocation?.section_id) || validSections.length === 0}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Whole Batch" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="whole-batch">Whole Batch</SelectItem>
                        {validSections.map((sec) => (
                          <SelectItem key={sec.id} value={sec.id}>
                            Section {sec.section_code}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Working Day *</Label>
                    <Select value={formDayOfWeek} onValueChange={setFormDayOfWeek}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(workingDays.length > 0
                          ? workingDays
                          : DAYS_EN.map((day_name, day_of_week) => ({
                              day_of_week,
                              day_name,
                              is_working_day: day_of_week !== 5 && day_of_week !== 6,
                            }))
                        ).map((day) => (
                          <SelectItem
                            key={day.day_of_week}
                            value={String(day.day_of_week)}
                            disabled={!day.is_working_day}
                          >
                            {day.day_name} {!day.is_working_day ? '(Off)' : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label>Period Preset</Label>
                    <Select value={formPeriodId || 'custom'} onValueChange={handlePeriodSelect}>
                      <SelectTrigger>
                        <SelectValue placeholder="Custom time" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="custom">Custom Time</SelectItem>
                        {periods
                          .filter((p) => !p.is_break)
                          .map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name} ({p.start_time.slice(0, 5)}–{p.end_time.slice(0, 5)})
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Start Time *</Label>
                    <Input
                      type="time"
                      value={formStartTime}
                      onChange={(e) => {
                        setFormStartTime(e.target.value);
                        setFormPeriodId('');
                      }}
                    />
                  </div>
                  <div>
                    <Label>End Time *</Label>
                    <Input
                      type="time"
                      value={formEndTime}
                      onChange={(e) => {
                        setFormEndTime(e.target.value);
                        setFormPeriodId('');
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Classroom / Lab Number *</Label>
                    <Input
                      value={formRoom}
                      onChange={(e) => setFormRoom(e.target.value)}
                      placeholder="e.g. Lab-302 / Room-405"
                    />
                  </div>
                  <div>
                    <Label>Schedule Status</Label>
                    <Select value={formStatus} onValueChange={(v) => setFormStatus(v as RoutineStatus)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="draft">Draft</SelectItem>
                        <SelectItem value="pending_approval">Pending Approval</SelectItem>
                        <SelectItem value="published">Published</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={handleSubmit}
                  disabled={!formAssignmentId || !formRoom.trim() || !formStartTime || !formEndTime}
                  className="gradient-primary"
                >
                  {editingRoutine ? 'Update Slot' : 'Save Slot'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {/* Admin Cancel Class Slot Dialog */}
        <Dialog open={Boolean(cancellingRoutine)} onOpenChange={(open) => !open && setCancellingRoutine(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Cancel Scheduled Class</DialogTitle>
              <DialogDescription>
                Cancel {cancellingRoutine?.subject?.name} ({cancellingRoutine ? formatTime(cancellingRoutine.start_time) : ''})
              </DialogDescription>
            </DialogHeader>
            <div className="py-2">
              <Label>Cancellation Reason (optional)</Label>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Lab maintenance / Faculty leave"
                className="mt-1.5"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCancellingRoutine(null)}>
                Keep Class
              </Button>
              <Button variant="destructive" onClick={handleConfirmCancel}>
                Confirm Cancel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* HOD / Admin Request Routine Revision Dialog */}
        <Dialog open={Boolean(revisionRoutine)} onOpenChange={(open) => !open && setRevisionRoutine(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Request Routine Revision</DialogTitle>
              <DialogDescription>
                Return {revisionRoutine?.subject?.name} ({revisionRoutine ? formatTime(revisionRoutine.start_time) : ''}) with feedback for correction.
              </DialogDescription>
            </DialogHeader>
            <div className="py-2">
              <Label>Revision Reason / Notes *</Label>
              <Input
                value={revisionNotes}
                onChange={(e) => setRevisionNotes(e.target.value)}
                placeholder="e.g. Move practical session to Lab-2 or reassign slot"
                className="mt-1.5"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRevisionRoutine(null)}>
                Cancel
              </Button>
              <Button
                variant="default"
                onClick={handleConfirmRevision}
                disabled={!revisionNotes.trim()}
              >
                Send Revision Request
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {isAdmin && (
          <GenerateRoutineDialog
            open={isGenerateDialogOpen}
            onOpenChange={setIsGenerateDialogOpen}
            selectedTechnology={technologyCode}
            selectedTechnologyName={technologies.find((t) => t.code === technologyCode)?.name}
            selectedSessionId={selectedSessionId}
            selectedSemester={selectedSemester}
            selectedBatchId={selectedBatchId}
            selectedBatchCode={selectedBatchObj?.batch_code}
            selectedSectionId={selectedSectionId}
            workingDays={workingDays}
            periods={periods}
            classrooms={classrooms}
            teacherAvailability={teacherAvailability}
            onCommit={commitGeneratedTimetable}
            formatTime={formatTime}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default RoutineManagement;
