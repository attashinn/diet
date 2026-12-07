import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  FileText,
  Filter,
  Loader2,
  LogIn,
  LogOut,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import PerformanceChart from '@/components/PerformanceChart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useTeacherPerformance } from '@/hooks/useTeacherPerformance';
import { useTeacherAttendance } from '@/hooks/useTeacherAttendance';
import { useRoutines } from '@/hooks/useRoutines';
import { useAcademicReports, type AcademicReportFilters } from '@/hooks/useAcademicReports';
import {
  exportDailyAttendanceExcel,
  exportDailyAttendancePdf,
  exportStudentSummaryReportExcel,
  exportStudentSummaryReportPdf,
  exportSubjectWiseReportExcel,
  exportSubjectWiseReportPdf,
} from '@/lib/attendance-exports';
import {
  exportAssignmentCompletionExcel,
  exportAssignmentCompletionPdf,
  exportMonthlyAttendanceExcel,
  exportMonthlyAttendancePdf,
  exportStudentAcademicReportExcel,
  exportStudentAcademicReportPdf,
  exportSubjectPerformanceExcel,
  exportSubjectPerformancePdf,
  exportWorkloadReportExcel,
  exportWorkloadReportPdf,
} from '@/lib/reports-exports';
import { formatUtcIsoDate } from '@/lib/reports-analytics-utils';
import { toast } from 'sonner';

const TeacherPerformance = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, teacherDetails, loading: profileLoading } = useProfile();
  const { role, loading: roleLoading } = useUserRole(user?.id);
  const { technologies } = useTechnologies();

  const isAdmin = role === 'admin';
  const isHod = role === 'hod';
  const isTeacher = role === 'teacher';
  const teacherId = teacherDetails?.id;

  const hodDeptCode = useMemo(() => {
    if (!isHod) return '';
    if (teacherDetails?.department_code) return teacherDetails.department_code;
    const deptName = teacherDetails?.department || '';
    const match = technologies.find(
      (t) => t.code === deptName || t.name === deptName || t.name_bn === deptName,
    );
    return match?.code || '';
  }, [isHod, teacherDetails?.department_code, teacherDetails?.department, technologies]);

  const now = new Date();
  const defaultDateFrom = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const defaultDateTo = formatUtcIsoDate(now);

  const [filters, setFilters] = useState<AcademicReportFilters>({
    department: 'all',
    semester: 'all',
    batch: 'all',
    subjectId: 'all',
    teacherId: 'all',
    dateFrom: defaultDateFrom,
    dateTo: defaultDateTo,
    marksRiskThresholdPct: 40,
  });

  useEffect(() => {
    if (isHod && hodDeptCode) {
      setFilters((prev) => ({ ...prev, department: hodDeptCode }));
    }
  }, [isHod, hodDeptCode]);

  const [activeTab, setActiveTab] = useState('overview');
  const [studentViewMode, setStudentViewMode] = useState<'all' | 'struggling'>('all');
  const [attendanceViewMode, setAttendanceViewMode] = useState<
    'daily' | 'monthly' | 'student' | 'subject'
  >('daily');

  const activeTeacherForPerf = isTeacher
    ? teacherId
    : filters.teacherId !== 'all'
      ? filters.teacherId
      : undefined;

  const { performance, history, loading: perfLoading, getGrade } =
    useTeacherPerformance(activeTeacherForPerf);
  const { todayRecords: _todayRecords, checkIn, checkOut, isWithinClassTime, getTodayRecord } =
    useTeacherAttendance(teacherId);
  const { routines, getDayName, formatTime, loading: routinesLoading } = useRoutines();

  const reports = useAcademicReports({
    role,
    teacherId,
    hodDepartmentCode: hodDeptCode,
    filters,
  });

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const todayDay = new Date().getDay();
  const todayRoutines = useMemo(
    () =>
      routines
        .filter(
          (r) => r.day_of_week === todayDay && r.teacher_id === teacherId && r.status !== 'cancelled',
        )
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [routines, todayDay, teacherId],
  );

  const overallGrade = performance ? getGrade(performance.overallScore) : null;

  const filterSubtitle = useMemo(() => {
    const deptLabel = isHod
      ? hodDeptCode || 'Department'
      : filters.department === 'all'
        ? 'All Departments'
        : filters.department;
    const semLabel = filters.semester === 'all' ? 'All Semesters' : `Semester ${filters.semester}`;
    const batchLabel = filters.batch === 'all' ? 'All Batches' : `Batch ${filters.batch}`;
    return `${deptLabel} • ${semLabel} • ${batchLabel} • ${filters.dateFrom} to ${filters.dateTo}`;
  }, [isHod, hodDeptCode, filters]);

  const displayedStudents =
    studentViewMode === 'struggling' ? reports.strugglingStudents : reports.studentPerformanceRows;

  // Aggregate top KPI metrics for current role/filter scope
  const aggregateKpis = useMemo(() => {
    const totalStudents = reports.studentPerformanceRows.length;
    const strugglingCount = reports.strugglingStudents.length;
    const totalScheduled = reports.workloadRows.reduce((s, r) => s + r.scheduledClassesInRange, 0);
    const totalCompleted = reports.workloadRows.reduce((s, r) => s + r.completedClassesInRange, 0);
    const completionPct =
      totalScheduled > 0 ? Math.round((totalCompleted / totalScheduled) * 1000) / 10 : null;

    const validAtt = reports.studentPerformanceRows.filter((s) => s.attendancePercentage !== null);
    const avgAttendancePct =
      validAtt.length > 0
        ? Math.round(
            (validAtt.reduce((s, r) => s + (r.attendancePercentage || 0), 0) / validAtt.length) *
              10,
          ) / 10
        : null;

    const validAsg = reports.assignmentCompletionRows.filter((a) => a.completionRatePct !== null);
    const avgAssignmentCompletionPct =
      validAsg.length > 0
        ? Math.round(
            (validAsg.reduce((s, a) => s + (a.completionRatePct || 0), 0) / validAsg.length) * 10,
          ) / 10
        : null;

    return {
      totalStudents,
      strugglingCount,
      totalScheduled,
      totalCompleted,
      completionPct,
      avgAttendancePct,
      avgAssignmentCompletionPct,
    };
  }, [reports]);

  // Tab-aware PDF / Excel Export Handlers
  const handleExportActivePdf = () => {
    try {
      if (activeTab === 'overview') {
        if (reports.subjectPerformanceRows.length === 0) {
          toast.error('No subject performance records match the current filters.');
          return;
        }
        exportSubjectPerformancePdf({
          title: 'Subject Academic Performance Report',
          subtitle: filterSubtitle,
          rows: reports.subjectPerformanceRows,
          filename: `Subject_Performance_${filters.dateTo}.pdf`,
        });
      } else if (activeTab === 'students') {
        if (displayedStudents.length === 0) {
          toast.error('No student performance records match the current filters.');
          return;
        }
        exportStudentAcademicReportPdf({
          title:
            studentViewMode === 'struggling'
              ? 'Struggling & At-Risk Students Report'
              : 'Student Academic Performance Report',
          subtitle: filterSubtitle,
          rows: displayedStudents,
          filename: `Student_Performance_${filters.dateTo}.pdf`,
        });
      } else if (activeTab === 'attendance') {
        if (attendanceViewMode === 'monthly') {
          if (reports.monthlyAttendanceSummary.length === 0) {
            toast.error('No monthly attendance records in range.');
            return;
          }
          exportMonthlyAttendancePdf({
            title: 'Monthly Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.monthlyAttendanceSummary,
            filename: `Monthly_Attendance_${filters.dateTo}.pdf`,
          });
        } else if (attendanceViewMode === 'student') {
          if (reports.studentAttendanceSummary.length === 0) {
            toast.error('No student attendance records in range.');
            return;
          }
          exportStudentSummaryReportPdf({
            title: 'Student-Wise Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.studentAttendanceSummary,
            filename: `Student_Attendance_${filters.dateTo}.pdf`,
          });
        } else if (attendanceViewMode === 'subject') {
          if (reports.subjectAttendanceSummary.length === 0) {
            toast.error('No subject attendance records in range.');
            return;
          }
          exportSubjectWiseReportPdf({
            title: 'Subject-Wise Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.subjectAttendanceSummary,
            filename: `Subject_Attendance_${filters.dateTo}.pdf`,
          });
        } else {
          if (reports.dailyExportRows.length === 0) {
            toast.error('No daily attendance logs in range.');
            return;
          }
          exportDailyAttendancePdf({
            title: 'Daily Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.dailyExportRows,
            filename: `Daily_Attendance_${filters.dateTo}.pdf`,
          });
        }
      } else if (activeTab === 'assignments') {
        if (reports.assignmentCompletionRows.length === 0) {
          toast.error('No published coursework records in range.');
          return;
        }
        exportAssignmentCompletionPdf({
          title: 'Assignment Completion & Submission Report',
          subtitle: filterSubtitle,
          rows: reports.assignmentCompletionRows,
          filename: `Assignment_Report_${filters.dateTo}.pdf`,
        });
      } else if (activeTab === 'workload') {
        if (reports.workloadRows.length === 0) {
          toast.error('No teaching workload records match current filters.');
          return;
        }
        exportWorkloadReportPdf({
          title: 'Teaching Workload & Scheduled vs Completed Classes',
          subtitle: filterSubtitle,
          rows: reports.workloadRows,
          filename: `Teaching_Workload_${filters.dateTo}.pdf`,
        });
      }
      toast.success('PDF report downloaded.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'PDF export failed');
    }
  };

  const handleExportActiveExcel = async () => {
    try {
      if (activeTab === 'overview') {
        if (reports.subjectPerformanceRows.length === 0) {
          toast.error('No subject performance records match the current filters.');
          return;
        }
        await exportSubjectPerformanceExcel({
          title: 'Subject Academic Performance Report',
          subtitle: filterSubtitle,
          rows: reports.subjectPerformanceRows,
          filename: `Subject_Performance_${filters.dateTo}.xlsx`,
        });
      } else if (activeTab === 'students') {
        if (displayedStudents.length === 0) {
          toast.error('No student performance records match the current filters.');
          return;
        }
        await exportStudentAcademicReportExcel({
          title:
            studentViewMode === 'struggling'
              ? 'Struggling & At-Risk Students Report'
              : 'Student Academic Performance Report',
          subtitle: filterSubtitle,
          rows: displayedStudents,
          filename: `Student_Performance_${filters.dateTo}.xlsx`,
        });
      } else if (activeTab === 'attendance') {
        if (attendanceViewMode === 'monthly') {
          if (reports.monthlyAttendanceSummary.length === 0) {
            toast.error('No monthly attendance records in range.');
            return;
          }
          await exportMonthlyAttendanceExcel({
            title: 'Monthly Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.monthlyAttendanceSummary,
            filename: `Monthly_Attendance_${filters.dateTo}.xlsx`,
          });
        } else if (attendanceViewMode === 'student') {
          if (reports.studentAttendanceSummary.length === 0) {
            toast.error('No student attendance records in range.');
            return;
          }
          await exportStudentSummaryReportExcel({
            title: 'Student-Wise Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.studentAttendanceSummary,
            filename: `Student_Attendance_${filters.dateTo}.xlsx`,
          });
        } else if (attendanceViewMode === 'subject') {
          if (reports.subjectAttendanceSummary.length === 0) {
            toast.error('No subject attendance records in range.');
            return;
          }
          await exportSubjectWiseReportExcel({
            title: 'Subject-Wise Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.subjectAttendanceSummary,
            filename: `Subject_Attendance_${filters.dateTo}.xlsx`,
          });
        } else {
          if (reports.dailyExportRows.length === 0) {
            toast.error('No daily attendance logs in range.');
            return;
          }
          await exportDailyAttendanceExcel({
            title: 'Daily Attendance Report',
            subtitle: filterSubtitle,
            rows: reports.dailyExportRows,
            filename: `Daily_Attendance_${filters.dateTo}.xlsx`,
          });
        }
      } else if (activeTab === 'assignments') {
        if (reports.assignmentCompletionRows.length === 0) {
          toast.error('No published coursework records in range.');
          return;
        }
        await exportAssignmentCompletionExcel({
          title: 'Assignment Completion & Submission Report',
          subtitle: filterSubtitle,
          rows: reports.assignmentCompletionRows,
          filename: `Assignment_Report_${filters.dateTo}.xlsx`,
        });
      } else if (activeTab === 'workload') {
        if (reports.workloadRows.length === 0) {
          toast.error('No teaching workload records match current filters.');
          return;
        }
        await exportWorkloadReportExcel({
          title: 'Teaching Workload & Scheduled vs Completed Classes',
          subtitle: filterSubtitle,
          rows: reports.workloadRows,
          filename: `Teaching_Workload_${filters.dateTo}.xlsx`,
        });
      }
      toast.success('Excel (.xlsx) report downloaded.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Excel export failed');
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

  const backRoute = isAdmin ? '/admin' : isHod ? '/hod' : '/teacher';
  const headingTitle = isAdmin
    ? 'Institution Reports & Academic Analytics'
    : isHod
      ? `Department Reports & Analytics (${hodDeptCode || 'HOD'})`
      : 'Teacher Reports & Academic Analytics';
  const headingDesc = isAdmin
    ? 'Institution-wide attendance, coursework completion, assessment performance, at-risk students, and teaching workload'
    : isHod
      ? `Department-scoped (${hodDeptCode || 'Assigned Dept'}) analytics across faculty, students, subjects, and schedules`
      : `Real-time performance analytics scoped strictly to your allocated subjects and cohorts (${profile?.full_name || 'Instructor'})`;

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate(backRoute)} aria-label="Back">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
                <TrendingUp className="w-6 h-6 text-primary" />
                {headingTitle}
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">{headingDesc}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleExportActivePdf}>
              <FileText className="w-4 h-4 mr-1.5" />
              Export PDF
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportActiveExcel}>
              <Download className="w-4 h-4 mr-1.5" />
              Export Excel
            </Button>
          </div>
        </div>

        {/* Filter Bar */}
        <Card className="glass-card">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Filter className="w-4 h-4 text-primary" />
              Analytics Scope & Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              {!isTeacher && (
                <div className="space-y-1">
                  <Label className="text-xs">Department</Label>
                  {isHod ? (
                    <Input value={hodDeptCode || 'Department'} disabled />
                  ) : (
                    <Select
                      value={filters.department}
                      onValueChange={(v) => setFilters((p) => ({ ...p, department: v }))}
                    >
                      <SelectTrigger data-testid="reports-filter-department">
                        <SelectValue placeholder="All Departments" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Departments</SelectItem>
                        {technologies.map((t) => (
                          <SelectItem key={t.id || t.code} value={t.code}>
                            {t.code} — {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Semester</Label>
                <Select
                  value={filters.semester}
                  onValueChange={(v) => setFilters((p) => ({ ...p, semester: v }))}
                >
                  <SelectTrigger data-testid="reports-filter-semester">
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

              <div className="space-y-1">
                <Label className="text-xs">Batch</Label>
                <Select
                  value={filters.batch}
                  onValueChange={(v) => setFilters((p) => ({ ...p, batch: v }))}
                >
                  <SelectTrigger data-testid="reports-filter-batch">
                    <SelectValue placeholder="All Batches" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Batches</SelectItem>
                    {reports.filterOptions.batches.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Subject</Label>
                <Select
                  value={filters.subjectId}
                  onValueChange={(v) => setFilters((p) => ({ ...p, subjectId: v }))}
                >
                  <SelectTrigger data-testid="reports-filter-subject">
                    <SelectValue placeholder="All Subjects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Subjects</SelectItem>
                    {reports.filterOptions.subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!isTeacher && (
                <div className="space-y-1">
                  <Label className="text-xs">Teacher</Label>
                  <Select
                    value={filters.teacherId}
                    onValueChange={(v) => setFilters((p) => ({ ...p, teacherId: v }))}
                  >
                    <SelectTrigger data-testid="reports-filter-teacher">
                      <SelectValue placeholder="All Teachers" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Teachers</SelectItem>
                      {reports.filterOptions.teachers.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Date From</Label>
                <Input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => setFilters((p) => ({ ...p, dateFrom: e.target.value }))}
                  data-testid="reports-filter-date-from"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Date To</Label>
                <Input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => setFilters((p) => ({ ...p, dateTo: e.target.value }))}
                  data-testid="reports-filter-date-to"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {reports.error && (
          <Card className="border-destructive/40">
            <CardContent className="py-4 text-sm text-destructive">{reports.error}</CardContent>
          </Card>
        )}

        {/* Executive KPI Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="glass-card">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Students in Scope</span>
                <Users className="w-4 h-4 text-primary" />
              </div>
              <p className="text-2xl font-bold mt-1 tabular-nums">{aggregateKpis.totalStudents}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {aggregateKpis.strugglingCount} flagged at-risk / struggling
              </p>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Attendance Rate</span>
                <ClipboardCheck className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold mt-1 tabular-nums">
                {aggregateKpis.avgAttendancePct !== null
                  ? `${aggregateKpis.avgAttendancePct}%`
                  : '—'}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {reports.filteredAttendanceCount} logged record(s) in range
              </p>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Assignment Completion</span>
                <ClipboardList className="w-4 h-4 text-sky-600" />
              </div>
              <p className="text-2xl font-bold mt-1 tabular-nums">
                {aggregateKpis.avgAssignmentCompletionPct !== null
                  ? `${aggregateKpis.avgAssignmentCompletionPct}%`
                  : '—'}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {reports.assignmentCompletionRows.length} published coursework item(s)
              </p>
            </CardContent>
          </Card>

          <Card className="glass-card">
            <CardContent className="pt-5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Scheduled vs Completed</span>
                <Calendar className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-bold mt-1 tabular-nums">
                {aggregateKpis.totalCompleted} / {aggregateKpis.totalScheduled}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {aggregateKpis.completionPct !== null
                  ? `${aggregateKpis.completionPct}% actual completion`
                  : 'No active scheduled classes in range'}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Report Workspace Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <TabsList className="flex-wrap h-auto gap-1">
            <TabsTrigger value="overview">Overview & Subjects</TabsTrigger>
            <TabsTrigger value="students">
              Students & At-Risk ({reports.strugglingStudents.length})
            </TabsTrigger>
            <TabsTrigger value="attendance">Attendance Reports</TabsTrigger>
            <TabsTrigger value="assignments">Assignments</TabsTrigger>
            <TabsTrigger value="workload">Workload & Completion</TabsTrigger>
          </TabsList>

          {/* 1. Overview & Subject Performance Tab */}
          <TabsContent value="overview" className="space-y-6">
            {(isTeacher || filters.teacherId !== 'all') && (
              <>
                <Card className="glass-card">
                  <CardContent className="p-6">
                    <div className="flex flex-col md:flex-row items-center justify-between gap-6">
                      <div>
                        <h2 className="text-xl font-bold">Faculty Performance Summary</h2>
                        <p className="text-sm text-muted-foreground mt-1">
                          Calculated from blueprint-weighted assessment scores, policy attendance rate, and
                          recorded class punctuality
                        </p>
                      </div>

                      {perfLoading ? (
                        <Loader2 className="w-8 h-8 animate-spin text-primary" />
                      ) : performance ? (
                        <div className="flex items-center gap-4">
                          <div className="relative w-24 h-24">
                            <svg className="w-24 h-24 transform -rotate-90">
                              <circle
                                cx="48"
                                cy="48"
                                r="40"
                                stroke="currentColor"
                                strokeWidth="7"
                                fill="none"
                                className="text-muted"
                              />
                              <circle
                                cx="48"
                                cy="48"
                                r="40"
                                stroke="currentColor"
                                strokeWidth="7"
                                fill="none"
                                strokeDasharray={`${(performance.overallScore / 100) * 251} 251`}
                                className={overallGrade?.color || 'text-primary'}
                              />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                              <span className="text-xl font-bold">{performance.overallScore}</span>
                              <span className="text-[11px] text-muted-foreground">/ 100</span>
                            </div>
                          </div>
                          <div>
                            <Badge className={overallGrade?.color} variant="outline">
                              {overallGrade?.grade} - {overallGrade?.label}
                            </Badge>
                            <p className="text-xs text-muted-foreground mt-1.5">
                              Classes Taken (MTD): {performance.classesTaken} / {performance.totalClasses}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">No evaluation records yet</p>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card className="glass-card">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Award className="w-4 h-4 text-primary" />
                        Assessment Avg
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-primary mb-2">
                        {performance?.avgStudentMarks || 0}%
                      </div>
                      <Progress value={performance?.studentPerformanceScore || 0} className="h-2" />
                    </CardContent>
                  </Card>

                  <Card className="glass-card">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Users className="w-4 h-4 text-emerald-600" />
                        Conducted Attendance
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-emerald-600 mb-2">
                        {performance?.avgStudentAttendance || 0}%
                      </div>
                      <Progress value={performance?.studentAttendanceScore || 0} className="h-2" />
                    </CardContent>
                  </Card>

                  <Card className="glass-card">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <Clock className="w-4 h-4 text-amber-600" />
                        Punctuality
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-2xl font-bold text-amber-600 mb-2">
                        {(performance?.avgPunctuality ?? 0) >= 0 ? '+' : ''}
                        {performance?.avgPunctuality || 0} mins
                      </div>
                      <Progress value={performance?.punctualityScore || 0} className="h-2" />
                    </CardContent>
                  </Card>
                </div>
              </>
            )}

            {/* Subject-Wise Academic Performance */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-primary" />
                  Subject-Wise Academic Performance
                </CardTitle>
                <CardDescription>
                  Combined attendance, coursework completion, and configured blueprint assessment averages by subject
                </CardDescription>
              </CardHeader>
              <CardContent>
                {reports.loading ? (
                  <div className="py-10 flex justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                ) : reports.subjectPerformanceRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No subject performance records match the current filters.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Subject</TableHead>
                          <TableHead>Dept / Sem</TableHead>
                          <TableHead>Sessions Held</TableHead>
                          <TableHead>Attendance Rate</TableHead>
                          <TableHead>Assignments</TableHead>
                          <TableHead>Asg Completion</TableHead>
                          <TableHead>Assessment Avg</TableHead>
                          <TableHead>Released Sheets</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {reports.subjectPerformanceRows.map((row) => (
                          <TableRow key={`${row.subjectId}-${row.semester}`}>
                            <TableCell>
                              <div className="font-medium text-sm">{row.subjectName}</div>
                              <div className="text-xs font-mono text-muted-foreground">{row.subjectCode}</div>
                            </TableCell>
                            <TableCell className="text-xs">
                              {row.technologyCode} • Sem {row.semester}
                            </TableCell>
                            <TableCell className="tabular-nums">{row.attendanceSessionsHeld}</TableCell>
                            <TableCell className="tabular-nums font-medium">
                              {row.attendanceRatePct !== null ? `${row.attendanceRatePct}%` : '—'}
                            </TableCell>
                            <TableCell className="tabular-nums">{row.assignmentsPublished}</TableCell>
                            <TableCell className="tabular-nums">
                              {row.assignmentCompletionPct !== null
                                ? `${row.assignmentCompletionPct}%`
                                : '—'}
                            </TableCell>
                            <TableCell className="tabular-nums font-semibold text-primary">
                              {row.assessmentAvgPct !== null ? `${row.assessmentAvgPct}%` : '—'}
                            </TableCell>
                            <TableCell className="tabular-nums">{row.releasedSheetsCount}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            {(isTeacher || filters.teacherId !== 'all') && (
              <PerformanceChart history={history} loading={perfLoading} />
            )}
          </TabsContent>

          {/* 2. Student Performance & Struggling Students Tab */}
          <TabsContent value="students" className="space-y-4">
            <Card className="glass-card">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Student Performance & Struggling Student Identification
                  </CardTitle>
                  <CardDescription>
                    Flags students below configured attendance policy ({filters.dateFrom}–{filters.dateTo}), with
                    overdue missing assignments, or below the analytics filter score threshold
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5 text-xs">
                    <Label htmlFor="marks-risk-thresh">Marks Threshold %</Label>
                    <Input
                      id="marks-risk-thresh"
                      type="number"
                      min={0}
                      max={100}
                      value={filters.marksRiskThresholdPct}
                      onChange={(e) =>
                        setFilters((p) => ({
                          ...p,
                          marksRiskThresholdPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        }))
                      }
                      className="h-8 w-16 text-xs"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant={studentViewMode === 'all' ? 'default' : 'outline'}
                    onClick={() => setStudentViewMode('all')}
                  >
                    All Students ({reports.studentPerformanceRows.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={studentViewMode === 'struggling' ? 'destructive' : 'outline'}
                    onClick={() => setStudentViewMode('struggling')}
                  >
                    Struggling Only ({reports.strugglingStudents.length})
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {displayedStudents.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">
                    {studentViewMode === 'struggling'
                      ? 'No struggling students flagged under current criteria.'
                      : 'No student academic records found in this scope.'}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Roll & Student</TableHead>
                          <TableHead>Cohort</TableHead>
                          <TableHead>Attendance</TableHead>
                          <TableHead>Assignments</TableHead>
                          <TableHead>Asg Avg</TableHead>
                          <TableHead>Assessment Avg</TableHead>
                          <TableHead>Risk Status</TableHead>
                          <TableHead>Reasons / Flags</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {displayedStudents.map((st) => (
                          <TableRow key={st.studentId} data-testid={`student-report-row-${st.rollNumber}`}>
                            <TableCell>
                              <div className="font-medium text-sm">{st.studentName}</div>
                              <div className="text-xs font-mono text-muted-foreground">Roll {st.rollNumber}</div>
                            </TableCell>
                            <TableCell className="text-xs">
                              {st.technologyCode} Sem {st.semester}
                              {st.batch ? ` • ${st.batch}` : ''}
                            </TableCell>
                            <TableCell className="tabular-nums text-sm">
                              {st.attendancePercentage !== null ? (
                                <span
                                  className={
                                    st.attendanceStatus === 'below_minimum'
                                      ? 'text-destructive font-semibold'
                                      : st.attendanceStatus === 'warning'
                                        ? 'text-amber-600 font-medium'
                                        : 'text-emerald-600 font-medium'
                                  }
                                >
                                  {st.attendancePercentage}%
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs tabular-nums">
                              {st.assignmentsSubmitted}/{st.assignmentsExpected} sub
                              {st.assignmentsMissing > 0 && (
                                <span className="text-destructive ml-1">({st.assignmentsMissing} missing)</span>
                              )}
                            </TableCell>
                            <TableCell className="tabular-nums text-sm">
                              {st.assignmentAvgPct !== null ? `${st.assignmentAvgPct}%` : '—'}
                            </TableCell>
                            <TableCell className="tabular-nums font-medium text-sm">
                              {st.assessmentPct !== null ? `${st.assessmentPct}%` : '—'}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  st.riskLevel === 'critical'
                                    ? 'destructive'
                                    : st.riskLevel === 'warning'
                                      ? 'secondary'
                                      : 'outline'
                                }
                                className="text-[10px] uppercase"
                              >
                                {st.riskLevel.replace('_', ' ')}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground max-w-[260px]">
                              {st.strugglingReasons.length > 0 ? st.strugglingReasons.join(' • ') : 'On track'}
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

          {/* 3. Attendance Reports Tab */}
          <TabsContent value="attendance" className="space-y-4">
            <Card className="glass-card">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Daily, Monthly & Subject Attendance Reports</CardTitle>
                  <CardDescription>
                    Policy-weighted attendance summaries powered by institutional attendance rules
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'daily', label: 'Daily Breakdown' },
                    { id: 'monthly', label: 'Monthly Summary' },
                    { id: 'student', label: 'Student-Wise' },
                    { id: 'subject', label: 'Subject-Wise' },
                  ].map((m) => (
                    <Button
                      key={m.id}
                      size="sm"
                      variant={attendanceViewMode === m.id ? 'default' : 'outline'}
                      onClick={() =>
                        setAttendanceViewMode(m.id as 'daily' | 'monthly' | 'student' | 'subject')
                      }
                    >
                      {m.label}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                {attendanceViewMode === 'daily' &&
                  (reports.dailyAttendanceSummary.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No daily attendance records within selected date range.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Sessions</TableHead>
                            <TableHead>Students</TableHead>
                            <TableHead>Present</TableHead>
                            <TableHead>Absent</TableHead>
                            <TableHead>Late</TableHead>
                            <TableHead>Excused</TableHead>
                            <TableHead>Rate %</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {reports.dailyAttendanceSummary.map((row) => (
                            <TableRow key={row.date}>
                              <TableCell className="font-mono text-xs">{row.date}</TableCell>
                              <TableCell>{row.distinctSessions}</TableCell>
                              <TableCell>{row.distinctStudents}</TableCell>
                              <TableCell className="text-emerald-600">{row.metrics.present}</TableCell>
                              <TableCell className="text-destructive">{row.metrics.absent}</TableCell>
                              <TableCell className="text-amber-600">{row.metrics.late}</TableCell>
                              <TableCell className="text-sky-600">{row.metrics.excused}</TableCell>
                              <TableCell className="font-semibold">{row.metrics.percentage}%</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ))}

                {attendanceViewMode === 'monthly' &&
                  (reports.monthlyAttendanceSummary.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No monthly attendance records within selected filters.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Month</TableHead>
                            <TableHead>Active Days</TableHead>
                            <TableHead>Sessions</TableHead>
                            <TableHead>Students</TableHead>
                            <TableHead>Present</TableHead>
                            <TableHead>Absent</TableHead>
                            <TableHead>Late</TableHead>
                            <TableHead>Excused</TableHead>
                            <TableHead>Rate %</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {reports.monthlyAttendanceSummary.map((row) => (
                            <TableRow key={row.month}>
                              <TableCell className="font-mono text-xs font-medium">{row.month}</TableCell>
                              <TableCell>{row.distinctDays}</TableCell>
                              <TableCell>{row.distinctSessions}</TableCell>
                              <TableCell>{row.distinctStudents}</TableCell>
                              <TableCell className="text-emerald-600">{row.metrics.present}</TableCell>
                              <TableCell className="text-destructive">{row.metrics.absent}</TableCell>
                              <TableCell className="text-amber-600">{row.metrics.late}</TableCell>
                              <TableCell className="text-sky-600">{row.metrics.excused}</TableCell>
                              <TableCell className="font-semibold">{row.metrics.percentage}%</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ))}

                {attendanceViewMode === 'student' &&
                  (reports.studentAttendanceSummary.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No student attendance records match current filters.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Roll</TableHead>
                            <TableHead>Student</TableHead>
                            <TableHead>Dept/Sem</TableHead>
                            <TableHead>Present</TableHead>
                            <TableHead>Absent</TableHead>
                            <TableHead>Late</TableHead>
                            <TableHead>Excused</TableHead>
                            <TableHead>Rate %</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {reports.studentAttendanceSummary.map((row) => (
                            <TableRow key={row.studentId}>
                              <TableCell className="font-mono text-xs">{row.rollNumber}</TableCell>
                              <TableCell className="font-medium text-sm">{row.studentName}</TableCell>
                              <TableCell className="text-xs">
                                {row.technologyCode} S{row.semester}
                              </TableCell>
                              <TableCell>{row.metrics.present}</TableCell>
                              <TableCell>{row.metrics.absent}</TableCell>
                              <TableCell>{row.metrics.late}</TableCell>
                              <TableCell>{row.metrics.excused}</TableCell>
                              <TableCell className="font-semibold">{row.metrics.percentage}%</TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    row.metrics.status === 'below_minimum'
                                      ? 'destructive'
                                      : row.metrics.status === 'warning'
                                        ? 'secondary'
                                        : 'outline'
                                  }
                                  className="text-[10px] uppercase"
                                >
                                  {row.metrics.status.replace('_', ' ')}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ))}

                {attendanceViewMode === 'subject' &&
                  (reports.subjectAttendanceSummary.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No subject attendance records match current filters.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Subject Code</TableHead>
                            <TableHead>Subject Name</TableHead>
                            <TableHead>Classes Held</TableHead>
                            <TableHead>Present</TableHead>
                            <TableHead>Absent</TableHead>
                            <TableHead>Late</TableHead>
                            <TableHead>Excused</TableHead>
                            <TableHead>Rate %</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {reports.subjectAttendanceSummary.map((row) => (
                            <TableRow key={row.subjectId}>
                              <TableCell className="font-mono text-xs">{row.subjectCode}</TableCell>
                              <TableCell className="font-medium text-sm">{row.subjectName}</TableCell>
                              <TableCell>{row.distinctSessions}</TableCell>
                              <TableCell>{row.metrics.present}</TableCell>
                              <TableCell>{row.metrics.absent}</TableCell>
                              <TableCell>{row.metrics.late}</TableCell>
                              <TableCell>{row.metrics.excused}</TableCell>
                              <TableCell className="font-semibold">{row.metrics.percentage}%</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 4. Assignment Completion & Submission Report Tab */}
          <TabsContent value="assignments" className="space-y-4">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-base">Assignment Completion & Submission Analytics</CardTitle>
                <CardDescription>
                  Cohort-scoped expected students, timely vs late submissions, missing work, grading progress, and average scores
                </CardDescription>
              </CardHeader>
              <CardContent>
                {reports.assignmentCompletionRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">
                    No published assignments match the selected scope.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Assignment</TableHead>
                          <TableHead>Subject & Cohort</TableHead>
                          <TableHead>Expected</TableHead>
                          <TableHead>Submitted</TableHead>
                          <TableHead>Late</TableHead>
                          <TableHead>Missing</TableHead>
                          <TableHead>Graded</TableHead>
                          <TableHead>Completion</TableHead>
                          <TableHead>Avg Score</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {reports.assignmentCompletionRows.map((row) => (
                          <TableRow key={row.assignmentId}>
                            <TableCell>
                              <div className="font-medium text-sm">{row.title}</div>
                              <div className="text-xs text-muted-foreground">
                                Max {row.maxMarks} • Due {row.dueAt.slice(0, 10)}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">
                              <span className="font-mono">{row.subjectCode}</span> • {row.technologyCode} S
                              {row.semester}
                            </TableCell>
                            <TableCell className="tabular-nums">{row.expectedStudents}</TableCell>
                            <TableCell className="tabular-nums font-medium">{row.submittedCount}</TableCell>
                            <TableCell className="tabular-nums text-amber-600">{row.lateCount}</TableCell>
                            <TableCell className="tabular-nums text-destructive">{row.missingCount}</TableCell>
                            <TableCell className="tabular-nums">{row.gradedCount}</TableCell>
                            <TableCell className="tabular-nums font-semibold">
                              {row.completionRatePct !== null ? `${row.completionRatePct}%` : '—'}
                            </TableCell>
                            <TableCell className="tabular-nums">
                              {row.averageScorePct !== null ? `${row.averageScorePct}%` : '—'}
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

          {/* 5. Teaching Workload & Scheduled vs Completed Classes Tab */}
          <TabsContent value="workload" className="space-y-6">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-primary" />
                  Teaching Workload & Scheduled vs Actual Completion
                </CardTitle>
                <CardDescription>
                  Scheduled occurrences in {filters.dateFrom}–{filters.dateTo} computed from published routines,
                  working days, and holidays vs actual check-out and attendance-logged sessions
                </CardDescription>
              </CardHeader>
              <CardContent>
                {reports.workloadRows.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No active teacher workload or routine records match the current filters.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Instructor</TableHead>
                          <TableHead>Dept</TableHead>
                          <TableHead>Allocations</TableHead>
                          <TableHead>Weekly Slots / Hrs</TableHead>
                          <TableHead>Scheduled</TableHead>
                          <TableHead>Completed (Actual)</TableHead>
                          <TableHead>Check-Outs</TableHead>
                          <TableHead>Att Sessions</TableHead>
                          <TableHead>Completion %</TableHead>
                          <TableHead>Punctuality</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {reports.workloadRows.map((row) => (
                          <TableRow key={row.teacherId} data-testid={`workload-row-${row.employeeId || row.teacherId}`}>
                            <TableCell>
                              <div className="font-medium text-sm">{row.teacherName}</div>
                              {row.employeeId && (
                                <div className="text-xs font-mono text-muted-foreground">{row.employeeId}</div>
                              )}
                            </TableCell>
                            <TableCell className="text-xs">{row.department || '—'}</TableCell>
                            <TableCell className="tabular-nums">{row.activeAllocationsCount}</TableCell>
                            <TableCell className="tabular-nums text-xs">
                              {row.weeklyPublishedSlots} slots ({row.weeklyScheduledHours}h/wk)
                            </TableCell>
                            <TableCell className="tabular-nums font-medium">
                              {row.scheduledClassesInRange}
                            </TableCell>
                            <TableCell className="tabular-nums font-semibold text-primary">
                              {row.completedClassesInRange}
                            </TableCell>
                            <TableCell className="tabular-nums">{row.checkedOutCompletions}</TableCell>
                            <TableCell className="tabular-nums">{row.attendanceLoggedSessions}</TableCell>
                            <TableCell className="tabular-nums font-semibold">
                              {row.completionRatePct !== null ? `${row.completionRatePct}%` : '—'}
                            </TableCell>
                            <TableCell className="tabular-nums text-xs">
                              {row.avgPunctualityMinutes !== null
                                ? `${row.avgPunctualityMinutes >= 0 ? '+' : ''}${row.avgPunctualityMinutes}m`
                                : '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Live Teacher Check-In / Check-Out Panel for Teachers */}
            {isTeacher && (
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Clock className="w-4 h-4 text-primary" />
                    Today&apos;s Class Check-In &amp; Completion Log ({getDayName(todayDay)})
                  </CardTitle>
                  <CardDescription>
                    Check-in opens 15 minutes before scheduled start; check-out records verified class completion
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {routinesLoading ? (
                    <div className="py-8 flex justify-center">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : todayRoutines.length === 0 ? (
                    <div className="text-center py-8 text-sm text-muted-foreground">
                      No active classes scheduled for today
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {todayRoutines.map((routine) => {
                        const record = getTodayRecord(routine.id);
                        const canCheckIn = isWithinClassTime(routine.start_time, routine.end_time);
                        const isCheckedIn = record?.status === 'checked_in';
                        const isCheckedOut = record?.status === 'checked_out';

                        return (
                          <div
                            key={routine.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-muted/50"
                          >
                            <div className="flex items-center gap-4">
                              <div className="text-center min-w-[85px]">
                                <p className="text-sm font-bold text-primary">
                                  {formatTime(routine.start_time)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {formatTime(routine.end_time)}
                                </p>
                              </div>
                              <div>
                                <p className="font-semibold text-sm">
                                  {routine.subject?.name || routine.subject?.name_bn}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {routine.subject?.code}
                                  {routine.room_number ? ` • Room ${routine.room_number}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5">
                              {isCheckedOut ? (
                                <Badge variant="default" className="bg-emerald-600 text-white">
                                  <CheckCircle className="w-3.5 h-3.5 mr-1" />
                                  Completed
                                </Badge>
                              ) : isCheckedIn ? (
                                <Button
                                  variant="destructive"
                                  size="sm"
                                  onClick={() => record && void checkOut(record.id)}
                                >
                                  <LogOut className="w-4 h-4 mr-1" />
                                  Check-out
                                </Button>
                              ) : canCheckIn ? (
                                <Button
                                  className="gradient-primary"
                                  size="sm"
                                  onClick={() =>
                                    void checkIn(routine.id, routine.start_time, routine.end_time)
                                  }
                                >
                                  <LogIn className="w-4 h-4 mr-1" />
                                  Check-in
                                </Button>
                              ) : (
                                <Badge variant="secondary">
                                  <XCircle className="w-3.5 h-3.5 mr-1" />
                                  Outside Window
                                </Badge>
                              )}

                              {record?.punctuality_score !== undefined && record.punctuality_score !== 0 && (
                                <Badge variant={record.punctuality_score >= 0 ? 'outline' : 'destructive'}>
                                  {record.punctuality_score >= 0 ? '+' : ''}
                                  {record.punctuality_score} mins
                                </Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default TeacherPerformance;
