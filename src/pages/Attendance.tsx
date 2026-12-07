import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BookOpen,
  CalendarIcon,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  History,
  Loader2,
  Save,
  Settings,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import AttendanceIndicator from '@/components/AttendanceIndicator';
import TechnologySelector from '@/components/TechnologySelector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useRoutines, type Routine } from '@/hooks/useRoutines';
import {
  useAttendance,
  type AttendanceStatus,
  type EnrolledRoutineStudent,
} from '@/hooks/useAttendance';
import { useTechnologies } from '@/hooks/useTechnologies';
import { normalizeTechnologyCode } from '@/hooks/useSubjects';
import {
  buildStudentAttendanceReport,
  buildSubjectAttendanceReport,
  computeAttendanceMetrics,
  normalizeAttendanceStatus,
  resolveAttendancePolicy,
  type AttendanceReportInputRecord,
} from '@/lib/attendance-utils';
import {
  exportDailyAttendanceExcel,
  exportDailyAttendancePdf,
  exportStudentSummaryReportExcel,
  exportStudentSummaryReportPdf,
  exportSubjectWiseReportExcel,
  exportSubjectWiseReportPdf,
} from '@/lib/attendance-exports';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface StudentAttendanceRow {
  studentId: string;
  rollNumber: string;
  name: string;
  status: AttendanceStatus;
  remarks: string;
}

const Attendance = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, teacherDetails, loading: profileLoading } = useProfile();
  const { role, isAdmin, isHod, loading: roleLoading } = useUserRole(user?.id);
  const { technologies } = useTechnologies();

  const isHodOnly = role === 'hod' || (!isAdmin && teacherDetails?.system_role === 'hod');
  const hodTechCode = useMemo(() => {
    if (!isHodOnly) return '';
    return (
      teacherDetails?.department_code ||
      normalizeTechnologyCode(teacherDetails?.department || '') ||
      ''
    );
  }, [isHodOnly, teacherDetails]);

  const [activeTab, setActiveTab] = useState<'register' | 'reports' | 'audit' | 'policy'>('register');
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const dateString = format(selectedDate, 'yyyy-MM-dd');
  const dayOfWeek = selectedDate.getDay();

  // Admin / HOD scope filters
  const [filterTech, setFilterTech] = useState<string>('');
  const [filterSemester, setFilterSemester] = useState<string>('all');
  const [selectedRoutineId, setSelectedRoutineId] = useState<string>('');

  const effectiveTechCode = useMemo(() => {
    if (isHodOnly && hodTechCode) return hodTechCode;
    if (!filterTech) return '';
    const match = technologies.find((t) => t.code === filterTech || t.name === filterTech || t.name_bn === filterTech);
    return match?.code || normalizeTechnologyCode(filterTech) || filterTech;
  }, [isHodOnly, hodTechCode, filterTech, technologies]);

  const {
    routines,
    loading: routinesLoading,
    isWorkingDay,
    getHolidayForDate,
    formatTime,
    getDayName,
  } = useRoutines(undefined, undefined, undefined, {
    teacherId: !isAdmin && !isHodOnly && role === 'teacher' ? teacherDetails?.id : undefined,
    enabled: Boolean(user) && !roleLoading && (isAdmin || isHodOnly || Boolean(teacherDetails?.id)),
  });

  const scheduledClassesForDate = useMemo(() => {
    return routines
      .filter((r) => r.day_of_week === dayOfWeek)
      .filter((r) => !effectiveTechCode || r.technology_code === effectiveTechCode)
      .filter((r) => filterSemester === 'all' || r.semester === Number(filterSemester))
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [routines, dayOfWeek, effectiveTechCode, filterSemester]);

  useEffect(() => {
    if (scheduledClassesForDate.length === 0) {
      if (selectedRoutineId) setSelectedRoutineId('');
      return;
    }
    if (!scheduledClassesForDate.some((r) => r.id === selectedRoutineId)) {
      const preferred =
        scheduledClassesForDate.find((r) => r.status === 'published') || scheduledClassesForDate[0];
      setSelectedRoutineId(preferred.id);
    }
  }, [scheduledClassesForDate, selectedRoutineId]);

  const selectedRoutine: Routine | null =
    scheduledClassesForDate.find((r) => r.id === selectedRoutineId) || null;

  const {
    attendance,
    policies,
    auditLogs,
    loading: attendanceLoading,
    getEnrolledStudentsForRoutine,
    submitRoutineAttendance,
    fetchAttendanceReportRecords,
    fetchAuditLogs,
    upsertAttendancePolicy,
  } = useAttendance(selectedRoutine?.subject_id || undefined, dateString, selectedRoutine?.id);

  // Enrolled roster & register form state
  const [enrolledStudents, setEnrolledStudents] = useState<EnrolledRoutineStudent[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [studentAttendance, setStudentAttendance] = useState<StudentAttendanceRow[]>([]);
  const [correctionMode, setCorrectionMode] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Reports tab state
  const [reportType, setReportType] = useState<'daily' | 'monthly' | 'subject'>('monthly');
  const [reportStartDate, setReportStartDate] = useState<string>(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [reportEndDate, setReportEndDate] = useState<string>(format(endOfMonth(new Date()), 'yyyy-MM-dd'));
  const [reportRecords, setReportRecords] = useState<AttendanceReportInputRecord[]>([]);
  const [reportLoading, setReportLoading] = useState(false);

  // Policy tab form state
  const [policyScopeTech, setPolicyScopeTech] = useState<string>(hodTechCode || 'global');
  const [policyScopeSemester, setPolicyScopeSemester] = useState<string>('all');
  const [policyMinPct, setPolicyMinPct] = useState<string>('80');
  const [policyWarnPct, setPolicyWarnPct] = useState<string>('70');
  const [policyCountLate, setPolicyCountLate] = useState(true);
  const [policyLateWeight, setPolicyLateWeight] = useState<string>('1');
  const [policyCountExcused, setPolicyCountExcused] = useState(false);
  const [policyExcludeExcused, setPolicyExcludeExcused] = useState(true);
  const [policySaving, setPolicySaving] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (isHodOnly && hodTechCode) {
      setPolicyScopeTech(hodTechCode);
    }
  }, [isHodOnly, hodTechCode]);

  // Load enrolled students whenever selectedRoutine changes
  useEffect(() => {
    let active = true;
    const loadRoster = async () => {
      if (!selectedRoutine) {
        if (active) setEnrolledStudents([]);
        return;
      }
      setRosterLoading(true);
      const { students, error } = await getEnrolledStudentsForRoutine({
        technology_code: selectedRoutine.technology_code,
        semester: selectedRoutine.semester,
        session_id: selectedRoutine.session_id,
        batch_id: selectedRoutine.batch_id,
        batch_uuid: selectedRoutine.batch_uuid,
        section_id: selectedRoutine.section_id,
        subject_id: selectedRoutine.subject_id,
      });
      if (active) {
        if (error) toast.error(error);
        setEnrolledStudents(students);
        setRosterLoading(false);
      }
    };
    void loadRoster();
    return () => {
      active = false;
    };
  }, [selectedRoutine, getEnrolledStudentsForRoutine]);

  const hasExistingSubmission = attendance.length > 0;

  // Reset correction mode only when changing routine slot or date
  useEffect(() => {
    setCorrectionMode(false);
    setCorrectionReason('');
  }, [selectedRoutine?.id, dateString]);

  // Hydrate register rows when roster or saved attendance updates (preserve in-progress correction edits)
  useEffect(() => {
    if (enrolledStudents.length === 0) {
      setStudentAttendance([]);
      return;
    }
    if (correctionMode) return;
    const existingMap = new Map(attendance.map((a) => [a.student_id, a]));
    setStudentAttendance(
      enrolledStudents.map((stu) => {
        const rec = existingMap.get(stu.id);
        return {
          studentId: stu.id,
          rollNumber: stu.roll_number,
          name: stu.name,
          status: rec ? normalizeAttendanceStatus(rec.status) : 'present',
          remarks: rec?.remarks || '',
        };
      }),
    );
  }, [enrolledStudents, attendance, correctionMode]);

  // Load reports whenever Report tab or filters update
  const loadReports = useCallback(async () => {
    setReportLoading(true);
    const { records, error } = await fetchAttendanceReportRecords({
      startDate: reportType === 'daily' ? dateString : reportStartDate,
      endDate: reportType === 'daily' ? dateString : reportEndDate,
      technologyCode: effectiveTechCode || undefined,
      semester: filterSemester !== 'all' ? Number(filterSemester) : undefined,
    });
    if (error) toast.error(error);
    setReportRecords(records);
    setReportLoading(false);
  }, [
    fetchAttendanceReportRecords,
    reportType,
    dateString,
    reportStartDate,
    reportEndDate,
    effectiveTechCode,
    filterSemester,
  ]);

  useEffect(() => {
    if (activeTab === 'reports') {
      void loadReports();
    } else if (activeTab === 'audit') {
      void fetchAuditLogs({
        technologyCode: effectiveTechCode || undefined,
        semester: filterSemester !== 'all' ? Number(filterSemester) : undefined,
      });
    }
  }, [activeTab, loadReports, fetchAuditLogs, effectiveTechCode, filterSemester]);

  // Sync policy editor defaults with matched policy in DB
  useEffect(() => {
    const scopeTech = policyScopeTech === 'global' ? null : policyScopeTech;
    const scopeSem = policyScopeSemester === 'all' ? null : Number(policyScopeSemester);
    const exact = policies.find(
      (p) => (p.technology_code ?? null) === scopeTech && (p.semester ?? null) === scopeSem,
    ) || resolveAttendancePolicy(policies, scopeTech, scopeSem);

    setPolicyMinPct(String(exact.min_attendance_percentage));
    setPolicyWarnPct(String(exact.warning_threshold_percentage));
    setPolicyCountLate(exact.count_late_as_present);
    setPolicyLateWeight(String(exact.late_weight));
    setPolicyCountExcused(exact.count_excused_as_present);
    setPolicyExcludeExcused(exact.exclude_excused_from_total);
  }, [policies, policyScopeTech, policyScopeSemester]);

  const holidayToday = getHolidayForDate(selectedDate);
  const workingDayOk = isWorkingDay(dayOfWeek);
  const isRoutineCancelled = selectedRoutine?.status === 'cancelled';
  const isRoutineDraft = selectedRoutine?.status === 'draft';
  const canTeacherWrite =
    Boolean(selectedRoutine) &&
    (isAdmin ||
      (Boolean(teacherDetails?.id) && selectedRoutine?.teacher_id === teacherDetails?.id));

  const canModifyRegister =
    canTeacherWrite &&
    !holidayToday &&
    workingDayOk &&
    !isRoutineCancelled &&
    !isRoutineDraft &&
    studentAttendance.length > 0 &&
    (!hasExistingSubmission || correctionMode);

  const activePolicy = resolveAttendancePolicy(
    policies,
    selectedRoutine?.technology_code || effectiveTechCode || null,
    selectedRoutine?.semester || (filterSemester !== 'all' ? Number(filterSemester) : null),
  );

  const liveCounts = useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, excused: 0 };
    for (const sa of studentAttendance) c[sa.status] += 1;
    return c;
  }, [studentAttendance]);

  const liveMetrics = useMemo(
    () => computeAttendanceMetrics(liveCounts, activePolicy),
    [liveCounts, activePolicy],
  );

  const studentSummaryRows = useMemo(
    () => buildStudentAttendanceReport(reportRecords, policies),
    [reportRecords, policies],
  );

  const subjectSummaryRows = useMemo(
    () => buildSubjectAttendanceReport(reportRecords, policies),
    [reportRecords, policies],
  );

  if (authLoading || profileLoading || roleLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const handleStatusChange = (studentId: string, status: AttendanceStatus) => {
    setStudentAttendance((prev) =>
      prev.map((sa) => (sa.studentId === studentId ? { ...sa, status } : sa)),
    );
  };

  const handleRemarksChange = (studentId: string, remarks: string) => {
    setStudentAttendance((prev) =>
      prev.map((sa) => (sa.studentId === studentId ? { ...sa, remarks } : sa)),
    );
  };

  const handleMarkAll = (status: AttendanceStatus) => {
    setStudentAttendance((prev) => prev.map((sa) => ({ ...sa, status })));
  };

  const handleSave = async () => {
    if (!selectedRoutine) {
      toast.error('Please select a scheduled class slot');
      return;
    }
    if (holidayToday) {
      toast.error(`Cannot mark attendance on holiday: ${holidayToday.title}`);
      return;
    }
    if (isRoutineCancelled) {
      toast.error('Cannot mark attendance for a cancelled class');
      return;
    }
    if (studentAttendance.length === 0) {
      toast.error('No enrolled students found for this scheduled class');
      return;
    }

    setIsSaving(true);
    const { data, error } = await submitRoutineAttendance({
      routineId: selectedRoutine.id,
      date: dateString,
      entries: studentAttendance.map((sa) => ({
        student_id: sa.studentId,
        status: sa.status,
        remarks: sa.remarks || null,
      })),
      correctionReason: correctionMode ? correctionReason || 'Manual correction' : 'Initial submission',
      allowUpdate: correctionMode,
    });

    if (error) {
      toast.error(error.message || 'Failed to save attendance');
    } else {
      const created = (data as any)?.created_count ?? 0;
      const corrected = (data as any)?.corrected_count ?? 0;
      toast.success(
        correctionMode
          ? `Correction saved (${corrected} updated, ${created} added)`
          : `Attendance submitted atomically (${created} recorded)`,
      );
      setCorrectionMode(false);
      setCorrectionReason('');
    }
    setIsSaving(false);
  };

  const handleSavePolicy = async () => {
    const minNum = Number(policyMinPct);
    const warnNum = Number(policyWarnPct);
    const lateW = Number(policyLateWeight);
    if (!Number.isFinite(minNum) || minNum < 0 || minNum > 100 || !Number.isFinite(warnNum) || warnNum > minNum) {
      toast.error('Warning threshold must be between 0 and minimum attendance % (0–100).');
      return;
    }

    setPolicySaving(true);
    const scopeTech = isHodOnly && hodTechCode ? hodTechCode : policyScopeTech === 'global' ? null : policyScopeTech;
    const scopeSem = policyScopeSemester === 'all' ? null : Number(policyScopeSemester);

    const { error } = await upsertAttendancePolicy({
      technology_code: scopeTech,
      semester: scopeSem,
      min_attendance_percentage: minNum,
      warning_threshold_percentage: warnNum,
      count_late_as_present: policyCountLate,
      late_weight: Number.isFinite(lateW) ? Math.max(0, Math.min(1, lateW)) : 1,
      count_excused_as_present: policyCountExcused,
      exclude_excused_from_total: policyExcludeExcused,
    });

    if (error) {
      toast.error(error.message || 'Failed to save attendance policy');
    } else {
      toast.success('Attendance requirement policy updated across portals');
    }
    setPolicySaving(false);
  };

  const backPath = isAdmin ? '/admin' : isHodOnly ? '/hod' : '/teacher';

  const getStatusBadge = (status: AttendanceStatus) => {
    const styles: Record<AttendanceStatus, { className: string; label: string }> = {
      present: { className: 'bg-success/10 text-success border-success/20', label: 'Present' },
      absent: { className: 'bg-destructive/10 text-destructive border-destructive/20', label: 'Absent' },
      late: { className: 'bg-warning/10 text-warning border-warning/20', label: 'Late' },
      excused: { className: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20', label: 'Excused' },
    };
    const item = styles[status];
    return <Badge variant="outline" className={item.className}>{item.label}</Badge>;
  };

  const exportCurrentDailyPdf = () => {
    if (studentAttendance.length === 0 || !selectedRoutine) {
      toast.error('No attendance rows to export');
      return;
    }
    exportDailyAttendancePdf({
      title: 'Daily Class Attendance Report',
      subtitle: `${dateString} • ${selectedRoutine.subject?.code} ${selectedRoutine.subject?.name} • ${formatTime(selectedRoutine.start_time)}–${formatTime(selectedRoutine.end_time)}`,
      rows: studentAttendance.map((sa) => ({
        rollNumber: sa.rollNumber,
        studentName: sa.name,
        subjectCode: selectedRoutine.subject?.code || '',
        subjectName: selectedRoutine.subject?.name || 'Subject',
        slotTime: `${formatTime(selectedRoutine.start_time)}–${formatTime(selectedRoutine.end_time)}`,
        status: sa.status,
        remarks: sa.remarks,
      })),
      filename: `Daily_Attendance_${selectedRoutine.subject?.code || 'Class'}_${dateString}.pdf`,
    });
  };

  const exportCurrentDailyExcel = async () => {
    if (studentAttendance.length === 0 || !selectedRoutine) {
      toast.error('No attendance rows to export');
      return;
    }
    await exportDailyAttendanceExcel({
      title: 'Daily Class Attendance Report',
      subtitle: `${dateString} • ${selectedRoutine.subject?.code} ${selectedRoutine.subject?.name} • ${formatTime(selectedRoutine.start_time)}–${formatTime(selectedRoutine.end_time)}`,
      rows: studentAttendance.map((sa) => ({
        rollNumber: sa.rollNumber,
        studentName: sa.name,
        subjectCode: selectedRoutine.subject?.code || '',
        subjectName: selectedRoutine.subject?.name || 'Subject',
        slotTime: `${formatTime(selectedRoutine.start_time)}–${formatTime(selectedRoutine.end_time)}`,
        status: sa.status,
        remarks: sa.remarks,
      })),
      filename: `Daily_Attendance_${selectedRoutine.subject?.code || 'Class'}_${dateString}.xlsx`,
    });
  };

  const exportActiveReport = async (fmt: 'pdf' | 'excel') => {
    if (reportRecords.length === 0) {
      toast.error('No attendance records found for the selected report filters');
      return;
    }

    if (reportType === 'daily') {
      const rows = reportRecords.map((r) => ({
        rollNumber: r.student?.roll_number || '—',
        studentName: r.student?.profile?.full_name || 'Student',
        subjectCode: r.subject?.code || '',
        subjectName: r.subject?.name || 'Subject',
        slotTime: r.date,
        status: normalizeAttendanceStatus(r.status),
        remarks: r.remarks || '',
      }));
      if (fmt === 'pdf') {
        exportDailyAttendancePdf({
          title: 'Daily Attendance Report',
          subtitle: `Date: ${dateString}${effectiveTechCode ? ` • Tech ${effectiveTechCode}` : ''}`,
          rows,
          filename: `Daily_Attendance_Report_${dateString}.pdf`,
        });
      } else {
        await exportDailyAttendanceExcel({
          title: 'Daily Attendance Report',
          subtitle: `Date: ${dateString}${effectiveTechCode ? ` • Tech ${effectiveTechCode}` : ''}`,
          rows,
          filename: `Daily_Attendance_Report_${dateString}.xlsx`,
        });
      }
      return;
    }

    if (reportType === 'monthly') {
      const subtitle = `Period: ${reportStartDate} to ${reportEndDate}${effectiveTechCode ? ` • Tech ${effectiveTechCode}` : ''}`;
      if (fmt === 'pdf') {
        exportStudentSummaryReportPdf({
          title: 'Monthly / Student Attendance Report',
          subtitle,
          rows: studentSummaryRows,
          filename: `Monthly_Attendance_${reportStartDate}_${reportEndDate}.pdf`,
        });
      } else {
        await exportStudentSummaryReportExcel({
          title: 'Monthly / Student Attendance Report',
          subtitle,
          rows: studentSummaryRows,
          filename: `Monthly_Attendance_${reportStartDate}_${reportEndDate}.xlsx`,
        });
      }
      return;
    }

    const subtitle = `Period: ${reportStartDate} to ${reportEndDate}${effectiveTechCode ? ` • Tech ${effectiveTechCode}` : ''}`;
    if (fmt === 'pdf') {
      exportSubjectWiseReportPdf({
        title: 'Subject-Wise Attendance Report',
        subtitle,
        rows: subjectSummaryRows,
        filename: `Subject_Attendance_${reportStartDate}_${reportEndDate}.pdf`,
      });
    } else {
      await exportSubjectWiseReportExcel({
        title: 'Subject-Wise Attendance Report',
        subtitle,
        rows: subjectSummaryRows,
        filename: `Subject_Attendance_${reportStartDate}_${reportEndDate}.xlsx`,
      });
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate(backPath)}>
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Attendance Management</h1>
              <p className="text-muted-foreground text-sm">
                {isHodOnly
                  ? `Department Attendance Oversight (${hodTechCode}) • Reports, Audit History & Thresholds`
                  : 'Routine-linked class attendance, multi-slot sessions, corrections, reports & compliance'}
              </p>
            </div>
          </div>
          <Badge variant="outline" className="self-start sm:self-center text-xs">
            Min Requirement: {activePolicy.min_attendance_percentage}%
          </Badge>
        </div>

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-6">
          <TabsList className="flex flex-wrap h-auto gap-1">
            <TabsTrigger value="register">Daily Register</TabsTrigger>
            <TabsTrigger value="reports">Reports & Exports</TabsTrigger>
            <TabsTrigger value="audit" className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              Audit History
            </TabsTrigger>
            {(isAdmin || isHodOnly) && (
              <TabsTrigger value="policy" className="flex items-center gap-1.5">
                <Settings className="w-3.5 h-3.5" />
                Attendance Policy
              </TabsTrigger>
            )}
          </TabsList>

          {/* TAB 1: DAILY REGISTER */}
          <TabsContent value="register" className="space-y-6">
            <Card className="glass-card">
              <CardHeader className="pb-4">
                <CardTitle className="text-lg flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-primary" />
                  Scheduled Class Selection ({getDayName(dayOfWeek)})
                </CardTitle>
                <CardDescription>
                  Select the date and scheduled routine slot; multiple sessions of the same subject on the same day appear separately
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Date Picker */}
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Class Date</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            'w-full justify-start text-left font-normal',
                            !selectedDate && 'text-muted-foreground',
                          )}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {format(selectedDate, 'dd MMM yyyy')}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 bg-popover" align="start">
                        <Calendar
                          mode="single"
                          selected={selectedDate}
                          onSelect={(d) => d && setSelectedDate(d)}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  {/* Department / Semester optional filters for Admin/HOD */}
                  {(isAdmin || isHodOnly) && (
                    <div>
                      <Label className="text-xs text-muted-foreground mb-1.5 block">Technology Filter</Label>
                      {isHodOnly && hodTechCode ? (
                        <Input value={`Technology ${hodTechCode}`} disabled />
                      ) : (
                        <div className="flex gap-1">
                          <TechnologySelector value={filterTech} onChange={setFilterTech} />
                          {filterTech && (
                            <Button variant="ghost" size="sm" onClick={() => setFilterTech('')}>
                              All
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Semester Filter</Label>
                    <Select value={filterSemester} onValueChange={setFilterSemester}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Semesters</SelectItem>
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                          <SelectItem key={s} value={String(s)}>Semester {s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Scheduled Class Routine Slot */}
                  <div className={isAdmin || isHodOnly ? '' : 'lg:col-span-2'}>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">
                      Scheduled Class Slot *
                    </Label>
                    <Select value={selectedRoutineId} onValueChange={setSelectedRoutineId}>
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            routinesLoading
                              ? 'Loading classes...'
                              : scheduledClassesForDate.length === 0
                                ? `No scheduled classes on ${getDayName(dayOfWeek)}`
                                : 'Select scheduled class'
                          }
                        />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border shadow-lg z-50">
                        {scheduledClassesForDate.length === 0 ? (
                          <div className="p-2 text-xs text-muted-foreground text-center">
                            No published routines scheduled on {getDayName(dayOfWeek)}
                          </div>
                        ) : (
                          scheduledClassesForDate.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.subject?.code} – {r.subject?.name} ({formatTime(r.start_time)}–{formatTime(r.end_time)}
                              {r.room_number ? ` • ${r.room_number}` : ''}
                              {r.section ? ` • Sec ${r.section.section_code}` : ` • Batch ${r.batch_id}`}
                              {r.status === 'cancelled' ? ' • CANCELLED' : ''})
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Holiday / Non-Working Day / Cancelled Class Guards */}
                {holidayToday && (
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Academic Holiday ({holidayToday.title}):</strong> Attendance cannot be marked on scheduled holidays.
                    </span>
                  </div>
                )}

                {!holidayToday && !workingDayOk && (
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Non-Working Day:</strong> {getDayName(dayOfWeek)} is configured as an off day; attendance marking is blocked.
                    </span>
                  </div>
                )}

                {selectedRoutine && isRoutineCancelled && (
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <Ban className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Class Cancelled:</strong>{' '}
                      {selectedRoutine.cancellation_reason || 'This class slot was cancelled.'} Attendance cannot be marked for cancelled classes.
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Live Attendance Metrics */}
            {selectedRoutine && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                <Card className="glass-card">
                  <CardContent className="p-3.5 text-center">
                    <p className="text-2xl font-bold">{liveMetrics.totalRecorded}</p>
                    <p className="text-xs text-muted-foreground">Enrolled</p>
                  </CardContent>
                </Card>
                <Card className="glass-card">
                  <CardContent className="p-3.5 text-center">
                    <p className="text-2xl font-bold text-success">{liveCounts.present}</p>
                    <p className="text-xs text-muted-foreground">Present</p>
                  </CardContent>
                </Card>
                <Card className="glass-card">
                  <CardContent className="p-3.5 text-center">
                    <p className="text-2xl font-bold text-destructive">{liveCounts.absent}</p>
                    <p className="text-xs text-muted-foreground">Absent</p>
                  </CardContent>
                </Card>
                <Card className="glass-card">
                  <CardContent className="p-3.5 text-center">
                    <p className="text-2xl font-bold text-warning">{liveCounts.late}</p>
                    <p className="text-xs text-muted-foreground">Late</p>
                  </CardContent>
                </Card>
                <Card className="glass-card">
                  <CardContent className="p-3.5 text-center">
                    <p className="text-2xl font-bold text-sky-600 dark:text-sky-400">{liveCounts.excused}</p>
                    <p className="text-xs text-muted-foreground">Excused</p>
                  </CardContent>
                </Card>
                <Card className="glass-card">
                  <CardContent className="p-3.5 text-center">
                    <p className="text-2xl font-bold text-primary">{liveMetrics.percentage.toFixed(1)}%</p>
                    <p className="text-xs text-muted-foreground">Class Rate</p>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Attendance Sheet Table */}
            {selectedRoutine ? (
              <Card className="glass-card">
                <CardHeader className="pb-4">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div>
                      <CardTitle className="text-lg flex items-center gap-2 flex-wrap">
                        <Users className="w-5 h-5 text-primary" />
                        <span>{selectedRoutine.subject?.code} – {selectedRoutine.subject?.name}</span>
                        <Badge variant="outline" className="text-xs capitalize">
                          {selectedRoutine.class_type}
                        </Badge>
                        {hasExistingSubmission && (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs">
                            Submitted ({attendance.length})
                          </Badge>
                        )}
                      </CardTitle>
                      <CardDescription>
                        {format(selectedDate, 'dd MMMM yyyy')} • {formatTime(selectedRoutine.start_time)}–{formatTime(selectedRoutine.end_time)}
                        {selectedRoutine.room_number ? ` • Room ${selectedRoutine.room_number}` : ''}
                        {selectedRoutine.section ? ` • Sec ${selectedRoutine.section.section_code}` : ` • Batch ${selectedRoutine.batch_id}`}
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canModifyRegister && (
                        <>
                          <Button variant="outline" size="sm" onClick={() => handleMarkAll('present')}>
                            All Present
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => handleMarkAll('absent')}>
                            All Absent
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => handleMarkAll('late')}>
                            All Late
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => handleMarkAll('excused')}>
                            All Excused
                          </Button>
                        </>
                      )}

                      {hasExistingSubmission && !isSaving && canTeacherWrite && !holidayToday && workingDayOk && !isRoutineCancelled && !correctionMode && (
                        <Button variant="outline" size="sm" onClick={() => setCorrectionMode(true)}>
                          <Edit3 className="w-4 h-4 mr-1.5" />
                          Enable Corrections
                        </Button>
                      )}

                      {canModifyRegister && (
                        <Button
                          size="sm"
                          onClick={handleSave}
                          disabled={isSaving}
                          className="gradient-primary text-primary-foreground"
                        >
                          {isSaving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
                          {correctionMode ? 'Save Corrections' : 'Save Attendance'}
                        </Button>
                      )}

                      <Button variant="outline" size="sm" onClick={exportCurrentDailyPdf} disabled={studentAttendance.length === 0}>
                        <Download className="w-4 h-4 mr-1" />
                        PDF
                      </Button>
                      <Button variant="outline" size="sm" onClick={exportCurrentDailyExcel} disabled={studentAttendance.length === 0}>
                        <FileSpreadsheet className="w-4 h-4 mr-1" />
                        Excel
                      </Button>
                    </div>
                  </div>

                  {hasExistingSubmission && !correctionMode && (
                    <div className="mt-3 p-2.5 rounded-lg border border-border bg-muted/40 text-xs text-muted-foreground">
                      Attendance is already submitted for this session (duplicate submission locked). Click <strong>Enable Corrections</strong> to amend records with audit logging.
                    </div>
                  )}

                  {correctionMode && (
                    <div className="mt-3 flex flex-col sm:flex-row gap-2 items-center p-3 rounded-lg border border-amber-500/30 bg-amber-500/10">
                      <Input
                        placeholder="Correction reason (e.g. Medical note verified / Typo fix)"
                        value={correctionReason}
                        onChange={(e) => setCorrectionReason(e.target.value)}
                        className="bg-background text-xs h-8"
                      />
                      <Button variant="ghost" size="sm" onClick={() => setCorrectionMode(false)}>
                        Cancel Edit
                      </Button>
                    </div>
                  )}
                </CardHeader>

                <CardContent>
                  {rosterLoading || attendanceLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : studentAttendance.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                      <AlertCircle className="w-10 h-10 mb-3 opacity-50" />
                      <p className="font-medium">No actively enrolled students</p>
                      <p className="text-xs">
                        Verify active term enrollments exist for Tech {selectedRoutine.technology_code}, Sem {selectedRoutine.semester}, Batch {selectedRoutine.batch_id}.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12">#</TableHead>
                            <TableHead className="w-28">Roll</TableHead>
                            <TableHead>Student Name</TableHead>
                            <TableHead className="text-center">Status</TableHead>
                            <TableHead className="text-center">Mark Status</TableHead>
                            <TableHead>Remarks</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {studentAttendance.map((sa, idx) => (
                            <TableRow key={sa.studentId} className="hover:bg-muted/40">
                              <TableCell className="text-xs font-medium">{idx + 1}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className="font-mono text-xs">{sa.rollNumber}</Badge>
                              </TableCell>
                              <TableCell className="font-medium text-sm">{sa.name}</TableCell>
                              <TableCell className="text-center">{getStatusBadge(sa.status)}</TableCell>
                              <TableCell>
                                <div className="flex items-center justify-center gap-1">
                                  {(
                                    [
                                      { key: 'present', label: 'Present', icon: CheckCircle2, activeCls: 'bg-success hover:bg-success/90 text-white' },
                                      { key: 'absent', label: 'Absent', icon: XCircle, activeCls: 'bg-destructive hover:bg-destructive/90 text-white' },
                                      { key: 'late', label: 'Late', icon: Clock, activeCls: 'bg-warning hover:bg-warning/90 text-white' },
                                      { key: 'excused', label: 'Excused', icon: FileCheck2, activeCls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                                    ] as const
                                  ).map((opt) => {
                                    const Icon = opt.icon;
                                    const active = sa.status === opt.key;
                                    return (
                                      <Button
                                        key={opt.key}
                                        type="button"
                                        size="sm"
                                        title={opt.label}
                                        disabled={!canModifyRegister}
                                        variant={active ? 'default' : 'outline'}
                                        onClick={() => handleStatusChange(sa.studentId, opt.key)}
                                        className={cn('h-8 px-2 text-xs gap-1', active && opt.activeCls)}
                                      >
                                        <Icon className="w-3.5 h-3.5" />
                                        <span className="hidden xl:inline">{opt.label}</span>
                                      </Button>
                                    );
                                  })}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Input
                                  value={sa.remarks}
                                  disabled={!canModifyRegister}
                                  onChange={(e) => handleRemarksChange(sa.studentId, e.target.value)}
                                  placeholder="Optional note"
                                  className="h-8 text-xs min-w-[130px]"
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : (
              <Card className="glass-card">
                <CardContent className="py-12 text-center text-muted-foreground">
                  <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No Scheduled Class Selected</p>
                  <p className="text-xs mt-1">
                    Choose a date with published classes in the timetable to load enrolled students.
                  </p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* TAB 2: REPORTS & EXPORTS (DAILY / MONTHLY / SUBJECT-WISE) */}
          <TabsContent value="reports" className="space-y-6">
            <Card className="glass-card">
              <CardHeader>
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <CardTitle className="text-lg">Attendance Reports & Exports</CardTitle>
                    <CardDescription>
                      Generate Daily, Monthly Student Summary, and Subject-wise compliance reports as PDF or Excel
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => exportActiveReport('pdf')} disabled={reportRecords.length === 0}>
                      <Download className="w-4 h-4 mr-1.5" />
                      Export PDF
                    </Button>
                    <Button size="sm" className="gradient-primary" onClick={() => exportActiveReport('excel')} disabled={reportRecords.length === 0}>
                      <FileSpreadsheet className="w-4 h-4 mr-1.5" />
                      Export Excel
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1 block">Report Type</Label>
                    <Select value={reportType} onValueChange={(v) => setReportType(v as any)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="daily">Daily Log ({dateString})</SelectItem>
                        <SelectItem value="monthly">Monthly / Date Range</SelectItem>
                        <SelectItem value="subject">Subject-Wise Summary</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {reportType !== 'daily' && (
                    <>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">From Date</Label>
                        <Input type="date" value={reportStartDate} onChange={(e) => setReportStartDate(e.target.value)} />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">To Date</Label>
                        <Input type="date" value={reportEndDate} onChange={(e) => setReportEndDate(e.target.value)} />
                      </div>
                    </>
                  )}

                  {(isAdmin || isHodOnly) && (
                    <div>
                      <Label className="text-xs text-muted-foreground mb-1 block">Technology</Label>
                      {isHodOnly && hodTechCode ? (
                        <Input value={`Technology ${hodTechCode}`} disabled />
                      ) : (
                        <TechnologySelector value={filterTech} onChange={setFilterTech} />
                      )}
                    </div>
                  )}

                  <div className="flex items-end">
                    <Button variant="outline" className="w-full" onClick={loadReports} disabled={reportLoading}>
                      {reportLoading ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                      Refresh Report
                    </Button>
                  </div>
                </div>

                {reportLoading ? (
                  <div className="flex justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                ) : reportRecords.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No attendance records found matching these filters.
                  </p>
                ) : reportType === 'daily' ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Roll</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Subject</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Remarks</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {reportRecords.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono text-xs">{r.student?.roll_number || '—'}</TableCell>
                          <TableCell className="text-xs font-medium">{r.student?.profile?.full_name || 'Student'}</TableCell>
                          <TableCell className="text-xs">{r.subject?.code} – {r.subject?.name}</TableCell>
                          <TableCell>{getStatusBadge(normalizeAttendanceStatus(r.status))}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{r.remarks || '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : reportType === 'monthly' ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Roll</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Present</TableHead>
                        <TableHead>Absent</TableHead>
                        <TableHead>Late</TableHead>
                        <TableHead>Excused</TableHead>
                        <TableHead>Effective Total</TableHead>
                        <TableHead className="text-right">Compliance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {studentSummaryRows.map((row) => (
                        <TableRow key={row.studentId}>
                          <TableCell className="font-mono text-xs">{row.rollNumber}</TableCell>
                          <TableCell className="text-xs font-medium">{row.studentName}</TableCell>
                          <TableCell className="text-xs">{row.metrics.present}</TableCell>
                          <TableCell className="text-xs">{row.metrics.absent}</TableCell>
                          <TableCell className="text-xs">{row.metrics.late}</TableCell>
                          <TableCell className="text-xs">{row.metrics.excused}</TableCell>
                          <TableCell className="text-xs">{row.metrics.effectiveTotal}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex">
                              <AttendanceIndicator
                                percentage={row.metrics.percentage}
                                minThreshold={row.metrics.minRequiredPercentage}
                                warningThreshold={row.metrics.warningThresholdPercentage}
                                size="sm"
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Subject Name</TableHead>
                        <TableHead>Sessions Held</TableHead>
                        <TableHead>Present</TableHead>
                        <TableHead>Absent</TableHead>
                        <TableHead>Late</TableHead>
                        <TableHead>Excused</TableHead>
                        <TableHead className="text-right">Overall Rate</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {subjectSummaryRows.map((sub) => (
                        <TableRow key={sub.subjectId}>
                          <TableCell className="font-mono text-xs">{sub.subjectCode}</TableCell>
                          <TableCell className="text-xs font-medium">{sub.subjectName}</TableCell>
                          <TableCell className="text-xs">{sub.distinctSessions}</TableCell>
                          <TableCell className="text-xs">{sub.metrics.present}</TableCell>
                          <TableCell className="text-xs">{sub.metrics.absent}</TableCell>
                          <TableCell className="text-xs">{sub.metrics.late}</TableCell>
                          <TableCell className="text-xs">{sub.metrics.excused}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex">
                              <AttendanceIndicator
                                percentage={sub.metrics.percentage}
                                minThreshold={sub.metrics.minRequiredPercentage}
                                warningThreshold={sub.metrics.warningThresholdPercentage}
                                size="sm"
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: AUDIT HISTORY */}
          <TabsContent value="audit" className="space-y-6">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <History className="w-5 h-5 text-primary" />
                  Attendance Audit Trail
                </CardTitle>
                <CardDescription>
                  Immutable PostgreSQL log of initial attendance submissions and subsequent corrections
                </CardDescription>
              </CardHeader>
              <CardContent>
                {auditLogs.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No attendance audit entries recorded yet.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Action</TableHead>
                        <TableHead>Student</TableHead>
                        <TableHead>Subject</TableHead>
                        <TableHead>Change</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead>Actor</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="font-mono text-xs">{log.attendance_date}</TableCell>
                          <TableCell>
                            <Badge variant={log.action === 'corrected' ? 'secondary' : 'outline'} className="text-[10px] capitalize">
                              {log.action}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">
                            <span className="font-mono mr-1">{log.student?.roll_number}</span>
                            {log.student?.profile?.full_name}
                          </TableCell>
                          <TableCell className="text-xs">{log.subject?.code} – {log.subject?.name}</TableCell>
                          <TableCell className="text-xs capitalize">
                            {log.previous_status ? `${normalizeAttendanceStatus(log.previous_status)} → ` : ''}
                            <strong>{log.new_status ? normalizeAttendanceStatus(log.new_status) : 'deleted'}</strong>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{log.reason || '—'}</TableCell>
                          <TableCell className="text-xs">{log.changed_by_name || 'System'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: CONFIGURABLE MINIMUM ATTENDANCE POLICIES */}
          {(isAdmin || isHodOnly) && (
            <TabsContent value="policy" className="space-y-6">
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="text-lg">Minimum Attendance Requirements</CardTitle>
                  <CardDescription>
                    Configure institution-wide or department/semester eligibility thresholds synced across portals
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <Label className="text-xs text-muted-foreground mb-1.5 block">Technology Scope</Label>
                      {isHodOnly && hodTechCode ? (
                        <Input value={`Technology ${hodTechCode}`} disabled />
                      ) : (
                        <Select value={policyScopeTech} onValueChange={setPolicyScopeTech}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="global">Institution Default (All)</SelectItem>
                            {technologies.map((t) => (
                              <SelectItem key={t.code} value={t.code}>{t.code} – {t.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground mb-1.5 block">Semester Scope</Label>
                      <Select value={policyScopeSemester} onValueChange={setPolicyScopeSemester}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Semesters</SelectItem>
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                            <SelectItem key={s} value={String(s)}>Semester {s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground mb-1.5 block">Minimum Attendance (%)</Label>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={policyMinPct}
                        onChange={(e) => setPolicyMinPct(e.target.value)}
                      />
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground mb-1.5 block">Warning Threshold (%)</Label>
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        value={policyWarnPct}
                        onChange={(e) => setPolicyWarnPct(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-lg border bg-muted/30">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium">Count Late as Present</p>
                        <p className="text-[11px] text-muted-foreground">Weight late marks in attendance %</p>
                      </div>
                      <Switch checked={policyCountLate} onCheckedChange={setPolicyCountLate} />
                    </div>

                    <div>
                      <Label className="text-xs text-muted-foreground mb-1 block">Late Credit Weight (0–1)</Label>
                      <Select value={policyLateWeight} onValueChange={setPolicyLateWeight} disabled={!policyCountLate}>
                        <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1">1.0 (Full Present)</SelectItem>
                          <SelectItem value="0.5">0.5 (Half Present)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium">Exclude Excused from Total</p>
                        <p className="text-[11px] text-muted-foreground">Excused absences don't penalize rate</p>
                      </div>
                      <Switch checked={policyExcludeExcused} onCheckedChange={setPolicyExcludeExcused} />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button onClick={handleSavePolicy} disabled={policySaving} className="gradient-primary">
                      {policySaving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Save className="w-4 h-4 mr-1.5" />}
                      Save Policy
                    </Button>
                  </div>

                  <div className="space-y-2 pt-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Policies</h4>
                    {policies.map((p, i) => (
                      <div key={p.id || i} className="flex items-center justify-between p-2.5 rounded-lg border bg-muted/30 text-xs">
                        <span>
                          {p.technology_code ? `Tech ${p.technology_code}` : 'Institution Default'}
                          {p.semester ? ` • Sem ${p.semester}` : ''}
                        </span>
                        <span className="font-mono">
                          Min: <strong>{p.min_attendance_percentage}%</strong> • Warn: {p.warning_threshold_percentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default Attendance;
