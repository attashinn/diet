import { useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  FileText,
  GraduationCap,
  Lock,
  ShieldAlert,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import StatCard from '@/components/StatCard';
import SubjectCard from '@/components/SubjectCard';
import AttendanceIndicator from '@/components/AttendanceIndicator';
import MarksTable from '@/components/MarksTable';
import StudentRoutineView from '@/components/StudentRoutineView';
import StudentAssignmentsSection from '@/components/StudentAssignmentsSection';
import StudentMaterialsSection from '@/components/StudentMaterialsSection';
import PaymentProgressBar from '@/components/PaymentProgressBar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useSubjects } from '@/hooks/useSubjects';
import { useStudentMarks } from '@/hooks/useStudentMarks';
import { useStudentAttendanceStats } from '@/hooks/useStudentAttendanceStats';
import { useStudentFees } from '@/hooks/useFees';
import { useFeePolicy, useFinanceOperations } from '@/hooks/useFinancePortal';
import { evaluateStudentFinancialStanding } from '@/lib/finance-utils';
import { formatBDT } from '@/lib/fees/calc';
import { downloadReceipt } from '@/lib/pdf/receipt';
import { useRoutines } from '@/hooks/useRoutines';
import { useCoursework } from '@/hooks/useCoursework';
import { useCourseMaterials } from '@/hooks/useCourseMaterials';
import { useNotifications } from '@/hooks/useNotifications';
import { deriveStudentEffectiveStatus } from '@/lib/coursework-utils';
import {
  filterEnrolledSubjects,
  normalizeStudentTab,
  summarizeStudentMarksOverview,
  summarizeStudentRoutinesToday,
  type StudentDashboardTab,
} from '@/lib/student-portal-utils';
import { cn } from '@/lib/utils';

const StudentDashboard = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { profile, studentDetails, studentEnrollment, loading: profileLoading } = useProfile();

  const activeTab = normalizeStudentTab(searchParams.get('tab'));

  const studentId = studentDetails?.id || null;
  const studentTechnologyCode = studentEnrollment?.technologyCode || studentDetails?.technology || '';
  const studentSemester = studentEnrollment?.semester ?? studentDetails?.semester;
  const studentBatchCode = studentEnrollment?.batchCode || studentDetails?.batch || undefined;
  const studentSectionId = studentEnrollment?.sectionId || undefined;
  const studentSessionId = studentEnrollment?.sessionId || undefined;

  const hasEnrollmentScope = Boolean(studentId && studentTechnologyCode && studentSemester);

  const { subjects: termSubjects, loading: subjectsLoading } = useSubjects(
    studentSemester,
    studentTechnologyCode || undefined,
    { enabled: hasEnrollmentScope },
  );

  const enrolledSubjects = useMemo(
    () => filterEnrolledSubjects(termSubjects, studentEnrollment),
    [termSubjects, studentEnrollment],
  );

  const { marks, loading: marksLoading } = useStudentMarks(studentId || undefined, studentSemester);
  const {
    stats: attendanceStats,
    activePolicy,
    loading: attendanceLoading,
    getOverallSummary,
    refetch: refetchAttendance,
  } = useStudentAttendanceStats(studentId || undefined, studentTechnologyCode || null, studentSemester ?? null);

  const {
    studentFees,
    loading: feesLoading,
    getTotalDue,
    getTotalPaid,
  } = useStudentFees(studentId || undefined);
  const { policy: feePolicy } = useFeePolicy();
  const { payments: studentPayments } = useFinanceOperations({
    studentId,
    enabled: Boolean(studentId),
  });

  const { routines, formatTime, getDayName } = useRoutines(
    studentTechnologyCode || undefined,
    studentSemester,
    studentBatchCode,
    {
      sectionId: studentSectionId,
      sessionId: studentSessionId,
      enabled: hasEnrollmentScope,
    },
  );

  const { assignments, submissions } = useCoursework();
  const { materials } = useCourseMaterials();
  const {
    notifications,
    unreadCount,
    loading: notificationsLoading,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const handleTabChange = (nextTab: string) => {
    const normalized = normalizeStudentTab(nextTab);
    if (normalized === 'overview') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: normalized }, { replace: true });
    }
    if (normalized === 'attendance') {
      void refetchAttendance();
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const financialStanding = useMemo(
    () =>
      evaluateStudentFinancialStanding(
        studentFees.map((f) => ({
          amount_due: f.amount_due,
          amount_paid: f.amount_paid,
          late_fine_amount: f.late_fine_amount ?? 0,
          status: f.status,
          due_date: f.due_date,
          is_restricted: f.is_restricted,
        })),
        feePolicy,
      ),
    [studentFees, feePolicy],
  );
  const totalDue = getTotalDue();
  const totalPaid = getTotalPaid();
  const totalAmount = totalPaid + totalDue;
  const hasDue = totalDue > 0;
  const hasOverdueFees = financialStanding.overdueCount > 0;
  const isRestricted = financialStanding.isMarksRestricted;

  const overallAttendanceSummary = getOverallSummary();
  const overallAttendance = overallAttendanceSummary.percentage;
  const marksOverview = useMemo(
    () => summarizeStudentMarksOverview(marks, isRestricted),
    [marks, isRestricted],
  );

  const todayIndex = new Date().getDay();
  const { activeToday: todayClasses, cancelledToday: cancelledClassesToday } = useMemo(
    () => summarizeStudentRoutinesToday(routines, todayIndex),
    [routines, todayIndex],
  );

  const courseworkSummary = useMemo(() => {
    const submissionMap = new Map(
      submissions
        .filter((sub) => !studentId || sub.student_id === studentId)
        .map((sub) => [sub.assignment_id, sub]),
    );
    let actionRequired = 0;
    let graded = 0;
    let submitted = 0;
    for (const assignment of assignments) {
      const sub = submissionMap.get(assignment.id);
      const eff = deriveStudentEffectiveStatus({
        submissionStatus: sub?.status,
        dueAt: assignment.due_at,
      });
      if (eff === 'pending' || eff === 'missing' || eff === 'resubmission_requested') {
        actionRequired += 1;
      } else if (eff === 'graded') {
        graded += 1;
      } else {
        submitted += 1;
      }
    }
    return {
      total: assignments.length,
      actionRequired,
      submitted,
      graded,
    };
  }, [assignments, submissions, studentId]);

  if (authLoading || profileLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      </DashboardLayout>
    );
  }

  if (!studentDetails) {
    return (
      <DashboardLayout>
        <Card className="glass-card max-w-xl mx-auto mt-10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              Student Academic Record Not Linked
            </CardTitle>
            <CardDescription>
              Your account ({profile?.email || user?.email}) does not currently have an active student academic enrollment record.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => navigate('/profile')}>
              <UserCheck className="w-4 h-4 mr-2" />
              View Profile
            </Button>
            <Button variant="outline" onClick={() => navigate('/notifications')}>
              <Bell className="w-4 h-4 mr-2" />
              Notices & Alerts
            </Button>
          </CardContent>
        </Card>
      </DashboardLayout>
    );
  }

  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'Student';
  const displayTechnology = studentEnrollment?.technologyName
    ? `${studentEnrollment.technologyName} (${studentEnrollment.technologyCode})`
    : studentTechnologyCode || 'Department Pending';

  const getSubjectAttendanceStat = (subjectId: string) =>
    attendanceStats.find((s) => s.subjectId === subjectId);

  const tabTriggers: { value: StudentDashboardTab; label: string; badge?: number }[] = [
    { value: 'overview', label: 'Overview' },
    { value: 'routine', label: 'Routine' },
    { value: 'attendance', label: 'Attendance' },
    { value: 'assignments', label: 'Assignments', badge: courseworkSummary.actionRequired || undefined },
    { value: 'materials', label: 'Materials' },
    { value: 'marks', label: 'Marks' },
    { value: 'notices', label: 'Notices', badge: unreadCount || undefined },
    { value: 'fees', label: 'Fees' },
  ];

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Student Academic Banner */}
        <div className="surface-card p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary/[0.08] border border-primary/20 flex items-center justify-center shrink-0">
                <GraduationCap className="w-6 h-6 text-primary" strokeWidth={1.75} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-semibold text-foreground tracking-tight">
                    {displayName}
                  </h1>
                  {studentEnrollment?.enrollmentStatus && (
                    <Badge variant="outline" className="text-[11px] capitalize">
                      {studentEnrollment.enrollmentStatus}
                    </Badge>
                  )}
                </div>
                <p className="text-muted-foreground font-medium text-sm">{displayTechnology}</p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-xs text-muted-foreground font-mono">
                  <span>Roll: {studentDetails.roll_number}</span>
                  {studentDetails.registration_number && (
                    <>
                      <span>•</span>
                      <span>Reg: {studentDetails.registration_number}</span>
                    </>
                  )}
                  {studentSemester && (
                    <>
                      <span>•</span>
                      <span>Semester: {studentSemester}</span>
                    </>
                  )}
                  {studentEnrollment?.sessionName && (
                    <>
                      <span>•</span>
                      <span>Session: {studentEnrollment.sessionName}</span>
                    </>
                  )}
                  {studentBatchCode && (
                    <>
                      <span>•</span>
                      <span>Batch: {studentBatchCode}</span>
                    </>
                  )}
                  {studentEnrollment?.sectionName && (
                    <>
                      <span>•</span>
                      <span>Section: {studentEnrollment.sectionName}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-between lg:justify-end">
              <Button variant="outline" size="sm" onClick={() => navigate('/profile')}>
                <UserCheck className="w-4 h-4 mr-1.5" />
                Academic Profile
              </Button>
              <div className="flex items-center gap-4 bg-muted/40 px-4 py-2.5 rounded-xl border border-border/70">
                <div>
                  <p className="text-[11px] uppercase tracking-wider font-medium text-muted-foreground mb-0.5">
                    Released Assessment
                  </p>
                  <p className="text-xl font-bold text-primary tabular-nums">
                    {isRestricted
                      ? 'Restricted'
                      : marksOverview.percentage !== null
                        ? `${marksOverview.percentage}%`
                        : 'Pending'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {isRestricted
                      ? 'Clear overdue fees'
                      : marksOverview.releasedCount > 0
                        ? `${marksOverview.releasedCount} subject${marksOverview.releasedCount === 1 ? '' : 's'} released`
                        : 'No released marks yet'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Red Mark Alert - Overdue Fees */}
        {hasOverdueFees && (
          <div className="p-4 rounded-xl bg-destructive/[0.06] border border-destructive/30 flex items-center justify-between gap-4 animate-fade-in">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-destructive/10 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-destructive" strokeWidth={1.75} />
              </div>
              <div>
                <p className="font-semibold text-destructive text-sm">Overdue Semester Fees — Results Restricted</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Results and assessment marks viewing is restricted due to overdue fees. Total Due:{' '}
                  <span className="font-mono font-medium text-foreground">৳{totalDue.toLocaleString()}</span>
                </p>
              </div>
            </div>
            <Button
              variant="destructive"
              size="sm"
              className="h-8 text-xs shrink-0"
              onClick={() => handleTabChange('fees')}
            >
              View Dues
            </Button>
          </div>
        )}

        {/* Due Alert (non-overdue) */}
        {hasDue && !hasOverdueFees && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              <div>
                <p className="font-medium text-amber-600 dark:text-amber-400 text-sm">Outstanding Fees Pending</p>
                <p className="text-xs text-muted-foreground">Total Due: ৳{totalDue.toLocaleString()}</p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => handleTabChange('fees')}>
              View Breakdown
            </Button>
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Attendance Rate"
            value={overallAttendance !== null ? `${overallAttendance}%` : 'Pending'}
            icon={Calendar}
            color={
              overallAttendanceSummary.status === 'eligible'
                ? 'success'
                : overallAttendanceSummary.status === 'warning'
                  ? 'warning'
                  : overallAttendanceSummary.status === 'below_minimum'
                    ? 'destructive'
                    : 'primary'
            }
          />
          <StatCard
            title="Enrolled Subjects"
            value={enrolledSubjects.length.toString()}
            icon={BookOpen}
            color="primary"
          />
          <StatCard
            title="Released Marks Avg"
            value={
              isRestricted
                ? 'Restricted'
                : marksOverview.percentage !== null
                  ? `${marksOverview.percentage}%`
                  : 'Pending'
            }
            icon={TrendingUp}
            color={
              isRestricted
                ? 'destructive'
                : marksOverview.percentage === null
                  ? 'primary'
                  : marksOverview.percentage >= 60
                    ? 'success'
                    : marksOverview.percentage >= 40
                      ? 'warning'
                      : 'destructive'
            }
          />
          <StatCard
            title="Fee Status"
            value={hasDue ? `৳${totalDue.toLocaleString()} Due` : 'Clear'}
            icon={CreditCard}
            color={hasDue ? 'warning' : 'success'}
          />
        </div>

        {/* Main Portal Tabs */}
        <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
          <TabsList className="flex flex-wrap h-auto gap-1 w-full lg:w-auto justify-start p-1">
            {tabTriggers.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="gap-1.5">
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px] leading-none">
                    {tab.badge}
                  </Badge>
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-6">
            {/* Academic Pulse Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Today's Classes Card */}
              <Card className="glass-card rounded-2xl">
                <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-primary" />
                      Today&apos;s Classes ({getDayName(todayIndex)})
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      {todayClasses.length} active class{todayClasses.length === 1 ? '' : 'es'}
                      {cancelledClassesToday.length > 0
                        ? ` • ${cancelledClassesToday.length} cancelled`
                        : ''}
                    </CardDescription>
                  </div>
                  <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => handleTabChange('routine')}>
                    Full Routine <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {todayClasses.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-3">
                      {cancelledClassesToday.length > 0
                        ? 'All scheduled classes for today have been cancelled.'
                        : 'No active classes scheduled for today.'}
                    </p>
                  ) : (
                    todayClasses.slice(0, 3).map((cls) => (
                      <div
                        key={cls.id}
                        className="p-2.5 rounded-xl bg-muted/45 border border-border/50 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-foreground truncate">
                            {cls.subject?.name || cls.subject?.code}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {cls.teacher_name || 'Faculty'} • Room {cls.room_number}
                          </p>
                        </div>
                        <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                          {formatTime(cls.start_time)}
                        </Badge>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Assignments & Course Materials Pulse */}
              <Card className="glass-card rounded-2xl">
                <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <ClipboardList className="w-4 h-4 text-primary" />
                      Coursework & Resources
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Live tasks and published study materials
                    </CardDescription>
                  </div>
                  <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => navigate('/coursework')}>
                    Open <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() => handleTabChange('assignments')}
                      className="p-3 rounded-xl bg-muted/45 hover:bg-muted text-left transition-colors border border-border/50"
                    >
                      <p className="text-muted-foreground text-[11px]">Pending / Action Due</p>
                      <p className="text-lg font-bold text-primary mt-0.5">
                        {courseworkSummary.actionRequired}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        of {courseworkSummary.total} assignment{courseworkSummary.total === 1 ? '' : 's'}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTabChange('materials')}
                      className="p-3 rounded-xl bg-muted/45 hover:bg-muted text-left transition-colors border border-border/50"
                    >
                      <p className="text-muted-foreground text-[11px]">Study Materials</p>
                      <p className="text-lg font-bold text-foreground mt-0.5">{materials.length}</p>
                      <p className="text-[11px] text-muted-foreground">Published notes & links</p>
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 text-muted-foreground">
                    <span>Graded Submissions: {courseworkSummary.graded}</span>
                    <span>In Review: {courseworkSummary.submitted}</span>
                  </div>
                </CardContent>
              </Card>

              {/* Recent Notices Pulse */}
              <Card className="glass-card rounded-2xl">
                <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <Bell className="w-4 h-4 text-primary" />
                      Notices & Alerts
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      {unreadCount > 0 ? `${unreadCount} unread alert(s)` : 'All notices caught up'}
                    </CardDescription>
                  </div>
                  <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => handleTabChange('notices')}>
                    View All <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-3">No notices or alerts received yet.</p>
                  ) : (
                    notifications.slice(0, 3).map((notice) => (
                      <div
                        key={notice.id}
                        className={cn(
                          'p-2.5 rounded-xl border text-xs transition-colors',
                          notice.is_read
                            ? 'bg-muted/35 border-border/50'
                            : 'bg-primary/[0.06] border-primary/25',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium text-foreground truncate">{notice.title}</p>
                          {!notice.is_read && (
                            <span className="h-2 w-2 rounded-full bg-primary shrink-0 mt-1" />
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                          {notice.message}
                        </p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Enrolled Subjects */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="text-base font-semibold text-foreground">
                  Enrolled Subjects ({enrolledSubjects.length})
                </h2>
                <Button variant="outline" size="sm" onClick={() => handleTabChange('marks')}>
                  <Award className="w-4 h-4 mr-1.5" /> View Released Marks
                </Button>
              </div>
              {subjectsLoading ? (
                <div className="text-center py-8">
                  <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mx-auto" />
                </div>
              ) : enrolledSubjects.length === 0 ? (
                <Card className="glass-card rounded-2xl">
                  <CardContent className="py-8 text-center text-sm text-muted-foreground">
                    No active subjects found for Semester {studentSemester}.
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {enrolledSubjects.map((subject) => {
                    const attendanceStat = getSubjectAttendanceStat(subject.id);
                    const subjectMark = marks.find((m) => m.subjectId === subject.id);
                    return (
                      <SubjectCard
                        key={subject.id}
                        subject={{
                          code: subject.code,
                          nameEn: subject.name,
                          nameBn: subject.name_bn || subject.name,
                          credit: subject.credit_total.toString(),
                          type: subject.subject_type,
                        }}
                        attendancePercentage={attendanceStat?.percentage}
                        minAttendancePercentage={
                          attendanceStat?.minRequiredPercentage ?? activePolicy.min_attendance_percentage
                        }
                        totalMarks={!isRestricted && subjectMark ? subjectMark.weightedTotal : undefined}
                        maxMarks={!isRestricted && subjectMark ? subjectMark.weightedMax : undefined}
                        onClick={() => handleTabChange('marks')}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </TabsContent>

          {/* Routine Tab */}
          <TabsContent value="routine" className="space-y-6">
            {studentTechnologyCode && studentSemester ? (
              <StudentRoutineView
                technology={studentTechnologyCode}
                semester={studentSemester}
                batch={studentBatchCode}
                sectionId={studentSectionId}
                sessionId={studentSessionId}
              />
            ) : (
              <Card className="glass-card rounded-2xl">
                <CardContent className="py-8 text-center text-sm text-muted-foreground">
                  Class routine will appear once your department and semester enrollment are configured.
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Assignments Tab */}
          <TabsContent value="assignments" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Assignments & Submissions</h2>
              <Button variant="outline" size="sm" onClick={() => navigate('/coursework')}>
                Full Coursework Workspace
              </Button>
            </div>
            <StudentAssignmentsSection studentId={studentId} />
          </TabsContent>

          {/* Course Materials Tab */}
          <TabsContent value="materials" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Course Materials & Study Resources</h2>
              <Button variant="outline" size="sm" onClick={() => navigate('/materials')}>
                Full Materials Library
              </Button>
            </div>
            <StudentMaterialsSection />
          </TabsContent>

          {/* Marks Tab */}
          <TabsContent value="marks" className="space-y-6">
            {isRestricted ? (
              <Card className="glass-card border-destructive/20 rounded-2xl">
                <CardContent className="py-12 text-center">
                  <Lock className="w-16 h-16 text-destructive/50 mx-auto mb-4" />
                  <h3 className="text-xl font-bold text-destructive mb-2">Access Restricted</h3>
                  <p className="text-muted-foreground max-w-md mx-auto text-sm">
                    Marks access is temporarily locked due to unpaid dues. Please clear your outstanding balance to unlock full grade sheets.
                  </p>
                  <Button variant="destructive" className="mt-4" onClick={() => handleTabChange('fees')}>
                    Pay Outstanding Fees
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">Released Assessment Marks</h2>
                    {marks.length > 0 && marksOverview.percentage !== null && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Weighted Released Average: <strong className="text-foreground">{marksOverview.percentage}%</strong>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => navigate('/examinations?tab=eligibility')}>
                      <FileText className="w-4 h-4 mr-1.5" />
                      Exam Schedule & Admit Card
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => navigate('/result-sheet')}>
                      <FileText className="w-4 h-4 mr-1.5" />
                      Published Results & Transcript
                    </Button>
                  </div>
                </div>
                {marksLoading ? (
                  <div className="text-center py-8">
                    <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
                  </div>
                ) : marks.length === 0 ? (
                  <div className="text-center py-8 glass-card rounded-2xl">
                    <p className="text-muted-foreground text-sm">
                      No released assessment marks are available yet for Semester {studentSemester}.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {marks.map((mark) => (
                      <MarksTable
                        key={mark.subjectId}
                        subjectName={`${mark.subjectName} (${mark.subjectCode})`}
                        components={mark.components}
                        markValues={mark.markValues}
                        regulationName={mark.regulationName}
                        isCurriculumVerified={mark.isCurriculumVerified}
                        workflowStatus={mark.workflowStatus}
                        isReleased={mark.isReleased}
                        remarks={mark.remarks}
                        tcMarks={{
                          midterm: mark.tcMidterm,
                          classTest: mark.tcClassTest,
                          quiz: mark.tcQuiz,
                          assignment: mark.tcAssignment,
                          attendance: mark.tcAttendance,
                        }}
                        pcMarks={{
                          job: mark.pcJob,
                          report: mark.pcReport,
                          oral: mark.pcOral,
                          homework: mark.pcHomework,
                          attendance: mark.pcAttendance,
                          behavior: mark.pcBehavior,
                        }}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </TabsContent>

          {/* Attendance Tab */}
          <TabsContent value="attendance" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-foreground">Subject-wise Class Attendance</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Required Minimum: {activePolicy.min_attendance_percentage}%
                  {overallAttendance !== null && (
                    <> • Overall Recorded: <strong className="text-foreground">{overallAttendance}%</strong> ({overallAttendanceSummary.effectiveTotal} classes)</>
                  )}
                </p>
              </div>
            </div>
            {attendanceLoading ? (
              <div className="text-center py-8">
                <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
              </div>
            ) : attendanceStats.length === 0 ? (
              <div className="text-center py-8 glass-card rounded-2xl">
                <p className="text-muted-foreground text-sm">No attendance records logged yet.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {attendanceStats.map((stat) => (
                  <Card key={stat.subjectId} className="glass-card rounded-2xl">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium">{stat.subjectName}</CardTitle>
                      <CardDescription className="text-xs font-mono">{stat.subjectCode}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <AttendanceIndicator
                        percentage={stat.percentage}
                        minThreshold={stat.minRequiredPercentage}
                        warningThreshold={stat.warningThresholdPercentage}
                        size="lg"
                        showLabel
                      />
                      <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Total Classes:</span>
                          <span className="font-medium">{stat.totalClasses}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Min Req:</span>
                          <span className="font-medium">{stat.minRequiredPercentage}%</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-emerald-500 font-medium">Present:</span>
                          <span className="font-medium">{stat.present}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-destructive font-medium">Absent:</span>
                          <span className="font-medium">{stat.absent}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-amber-500 font-medium">Late:</span>
                          <span className="font-medium">{stat.late}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-sky-600 dark:text-sky-400 font-medium">Excused:</span>
                          <span className="font-medium">{stat.excused}</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Notices & Notifications Tab */}
          <TabsContent value="notices" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">Notices & Academic Alerts</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {unreadCount > 0 ? `${unreadCount} unread notification(s)` : 'All notifications read'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {unreadCount > 0 && (
                  <Button variant="outline" size="sm" onClick={() => void markAllAsRead()}>
                    <CheckCheck className="w-4 h-4 mr-1.5" />
                    Mark All Read
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => navigate('/notifications')}>
                  <Bell className="w-4 h-4 mr-1.5" />
                  Full Alert Center
                </Button>
              </div>
            </div>

            {notificationsLoading ? (
              <div className="text-center py-8">
                <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
              </div>
            ) : notifications.length === 0 ? (
              <Card className="glass-card rounded-2xl">
                <CardContent className="py-10 text-center">
                  <Bell className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                  <p className="text-sm text-muted-foreground">No notices or notifications yet.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {notifications.map((notice) => (
                  <Card
                    key={notice.id}
                    className={cn(
                      'glass-card rounded-2xl transition-colors',
                      !notice.is_read && 'border-primary/40 bg-primary/[0.04]',
                    )}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h3 className="font-semibold text-sm text-foreground">{notice.title}</h3>
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {notice.type.replace(/_/g, ' ')}
                            </Badge>
                            {!notice.is_read && (
                              <Badge variant="default" className="text-[10px]">New</Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">{notice.message}</p>
                          <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDistanceToNow(new Date(notice.created_at), { addSuffix: true })}
                          </p>
                        </div>
                        {!notice.is_read && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void markAsRead(notice.id)}
                            title="Mark as read"
                          >
                            <Check className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* Fees Tab */}
          <TabsContent value="fees" className="space-y-6">
            {totalAmount > 0 && (
              <Card className="glass-card border-primary/20 rounded-2xl">
                <CardContent className="pt-6">
                  <PaymentProgressBar
                    totalDue={totalAmount}
                    totalPaid={totalPaid}
                    deadline={studentFees.find((sf) => sf.due_date && sf.status !== 'paid')?.due_date}
                  />
                </CardContent>
              </Card>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">Tuition & Semester Invoices</h2>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <Badge variant={financialStanding.isExamFeeCleared ? 'default' : 'destructive'} data-testid="student-exam-clearance-badge">
                    {financialStanding.isExamFeeCleared ? 'Exam Fee Clearance: Cleared' : 'Exam Fee Clearance: Action Required'}
                  </Badge>
                  {financialStanding.totalLateFine > 0 && (
                    <Badge variant="outline" className="text-destructive border-destructive/30">
                      Late Fines: {formatBDT(financialStanding.totalLateFine)}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex gap-4">
                <div className="text-center px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <p className="text-xs text-muted-foreground">Total Paid</p>
                  <p className="font-bold text-emerald-600 dark:text-emerald-400">৳{totalPaid.toLocaleString()}</p>
                </div>
                <div className="text-center px-4 py-2 rounded-xl bg-destructive/10 border border-destructive/20">
                  <p className="text-xs text-muted-foreground">Balance Due</p>
                  <p className="font-bold text-destructive">৳{totalDue.toLocaleString()}</p>
                </div>
              </div>
            </div>

            {feesLoading ? (
              <div className="text-center py-8">
                <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto" />
              </div>
            ) : studentFees.length === 0 ? (
              <div className="text-center py-8 glass-card rounded-2xl">
                <p className="text-muted-foreground text-sm">No fee invoices recorded for this academic period.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {studentFees.map((sf) => {
                  const lateFine = Number(sf.late_fine_amount ?? 0);
                  const remaining = Math.max(0, sf.amount_due + lateFine - sf.amount_paid);
                  return (
                    <Card key={sf.id} className="glass-card rounded-2xl">
                      <CardContent className="p-5">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-semibold text-sm">{sf.fee?.description || sf.fee?.fee_type}</h3>
                            <p className="text-xs text-muted-foreground capitalize mt-0.5">
                              {sf.fee_category || sf.fee?.fee_type || 'Tuition'} Fee
                              {sf.waiver_percentage ? ` • ${sf.waiver_percentage}% Waiver Applied` : ''}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-bold text-base">৳{sf.amount_due.toLocaleString()}</p>
                            {lateFine > 0 && (
                              <p className="text-xs text-destructive">+ ৳{lateFine.toLocaleString()} late fine</p>
                            )}
                            <Badge
                              variant={
                                sf.status === 'paid' || sf.status === 'waived'
                                  ? 'default'
                                  : sf.status === 'partial'
                                    ? 'secondary'
                                    : 'destructive'
                              }
                              className={cn(
                                'text-xs mt-1',
                                (sf.status === 'paid' || sf.status === 'waived') && 'bg-emerald-600 hover:bg-emerald-700',
                                sf.status === 'partial' && 'bg-amber-500 hover:bg-amber-600',
                                sf.status === 'overdue' && 'bg-destructive hover:bg-destructive/90',
                              )}
                            >
                              {sf.status === 'paid'
                                ? 'Paid'
                                : sf.status === 'waived'
                                  ? 'Waived'
                                  : sf.status === 'partial'
                                    ? 'Partial'
                                    : sf.status === 'overdue'
                                      ? 'Overdue'
                                      : 'Pending'}
                            </Badge>
                          </div>
                        </div>
                        {sf.status !== 'paid' && sf.status !== 'waived' && (
                          <div className="mt-3 pt-3 border-t border-border/60 flex justify-between items-center text-xs">
                            <span className="text-muted-foreground">
                              Paid: ৳{sf.amount_paid.toLocaleString()} / Remaining: ৳{remaining.toLocaleString()}
                            </span>
                            {sf.due_date && (
                              <span className="text-destructive font-medium">
                                Deadline:{' '}
                                {new Date(sf.due_date).toLocaleDateString('en-US', {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </span>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Official Student Payment Receipts History */}
            <Card className="glass-card rounded-2xl">
              <CardHeader>
                <CardTitle className="text-base">Payment Receipts History</CardTitle>
                <CardDescription>Download official DIET PDF receipts for your recorded fee payments.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {studentPayments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No fee payment receipts recorded yet.</p>
                ) : (
                  studentPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border bg-muted/25"
                    >
                      <div>
                        <div className="font-mono text-xs font-semibold">
                          {pay.receipt_number || pay.id.slice(0, 8)} • {pay.payment_date}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {pay.fee_description} ({pay.payment_method})
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge variant={pay.status === 'reversed' ? 'destructive' : 'default'}>
                          {pay.status}
                        </Badge>
                        <span className="font-mono font-semibold text-sm">{formatBDT(pay.amount)}</span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            downloadReceipt({
                              receiptNumber: pay.receipt_number || pay.id.slice(0, 8),
                              paymentDate: pay.payment_date,
                              student: {
                                full_name: profile?.full_name || 'Student',
                                roll_number: studentDetails?.roll_number || '—',
                                registration_number: studentDetails?.registration_number,
                                technology: studentTechnologyCode || '',
                                semester: studentSemester ?? null,
                              },
                              items: [
                                {
                                  description: pay.fee_description || 'Fee Payment',
                                  category: pay.fee_category,
                                  amount: pay.amount,
                                },
                              ],
                              paymentMethod: pay.payment_method,
                              transactionId: pay.transaction_id || undefined,
                              bankName: pay.bank_name || undefined,
                              status: pay.status,
                              reversalReason: pay.reversal_reason,
                            })
                          }
                          data-testid={`student-download-receipt-${pay.receipt_number || pay.id}`}
                        >
                          <Download className="w-3.5 h-3.5 mr-1" />
                          Receipt PDF
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default StudentDashboard;
