import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  History,
  Layers,
  Loader2,
  Users,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import StatCard from '@/components/StatCard';
import AttendanceIndicator from '@/components/AttendanceIndicator';
import TeacherNotificationDialog from '@/components/TeacherNotificationDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useLiveSync } from '@/lib/realtime-sync';
import { supabase } from '@/integrations/supabase/client';
import {
  buildStudentAttendanceReport,
  computeAttendanceMetrics,
  normalizeAttendanceStatus,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
  type AttendanceReportInputRecord,
  type StudentAttendanceReportRow,
} from '@/lib/attendance-utils';
import {
  filterDepartmentTeachers,
  resolveDepartmentCode,
  summarizeAssessmentSheetsStatus,
  summarizeRoutineWorkflowStatus,
  type AssessmentWorkflowCounts,
  type FacultyLike,
  type RoutineStatusCounts,
} from '@/lib/hod-portal-utils';
import type { AttendanceAuditLogRecord } from '@/hooks/useAttendance';

const HodDashboard = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, teacherDetails, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();

  const [loading, setLoading] = useState(true);
  const [deptStudentCount, setDeptStudentCount] = useState(0);
  const [deptFacultyCount, setDeptFacultyCount] = useState(0);
  const [deptBatchesCount, setDeptBatchesCount] = useState(0);
  const [deptSubjectsCount, setDeptSubjectsCount] = useState(0);
  const [deptAllocationsCount, setDeptAllocationsCount] = useState(0);
  const [todayClassesCount, setTodayClassesCount] = useState(0);
  const [deptAttendanceRate, setDeptAttendanceRate] = useState<string>('—');
  const [studentSummaries, setStudentSummaries] = useState<StudentAttendanceReportRow[]>([]);
  const [recentAudits, setRecentAudits] = useState<AttendanceAuditLogRecord[]>([]);
  const [minRequiredPct, setMinRequiredPct] = useState(80);
  const [deptAssignmentsCount, setDeptAssignmentsCount] = useState(0);
  const [deptSubmissionsCount, setDeptSubmissionsCount] = useState(0);
  const [deptMaterialsCount, setDeptMaterialsCount] = useState(0);
  const [assessmentSummary, setAssessmentSummary] = useState<AssessmentWorkflowCounts>({
    draft: 0,
    submitted: 0,
    reviewed: 0,
    locked: 0,
    released: 0,
    total: 0,
  });
  const [routineSummary, setRoutineSummary] = useState<RoutineStatusCounts>({
    draft: 0,
    pending_approval: 0,
    revision_requested: 0,
    published: 0,
    cancelled: 0,
    total: 0,
  });

  const deptCode = resolveDepartmentCode(
    teacherDetails?.department_code,
    teacherDetails?.department,
    technologies,
  );

  const deptName =
    technologies.find((t) => t.code === deptCode)?.name ||
    teacherDetails?.department ||
    'Department';

  const fetchHodData = useCallback(async () => {
    if (!user) return;
    setLoading((prev) => (studentSummaries.length === 0 ? true : prev));
    try {
      const todayDow = new Date().getDay();

      let studQ = supabase
        .from('students')
        .select('id')
        .or('is_deleted.eq.false,is_deleted.is.null');

      const teachersQ = supabase
        .from('teachers')
        .select('id, department, department_code, system_role, is_deleted')
        .or('is_deleted.eq.false,is_deleted.is.null');

      let allocQ = supabase
        .from('teacher_subject_assignments')
        .select('id, teacher_id, subject_id, technology_code, semester, batch_id, section_id, is_active')
        .eq('is_active', true);

      let batchQ = supabase
        .from('academic_batches')
        .select('id')
        .eq('is_active', true);

      let subjQ = supabase
        .from('subjects')
        .select('id')
        .eq('is_active', true);

      let attQ = supabase
        .from('attendance')
        .select(`
          id,
          student_id,
          subject_id,
          routine_id,
          technology_code,
          semester,
          date,
          status,
          remarks,
          student:students(
            id,
            roll_number,
            semester,
            technology,
            profile:profiles!students_profile_id_fkey(full_name)
          ),
          subject:subjects(id, code, name)
        `)
        .order('date', { ascending: false });

      let rtnQ = supabase
        .from('routines')
        .select('id, day_of_week, status, is_active')
        .eq('is_active', true);

      let auditQ = supabase
        .from('attendance_audit_logs')
        .select(`
          *,
          student:students(roll_number, profile:profiles!students_profile_id_fkey(full_name)),
          subject:subjects(code, name)
        `)
        .order('changed_at', { ascending: false })
        .limit(10);

      let cwQ = supabase
        .from('academic_assignments')
        .select('id, status')
        .in('status', ['published', 'closed']);

      let matQ = supabase
        .from('course_materials')
        .select('id, status')
        .eq('status', 'published');

      let sheetsQ = supabase
        .from('assessment_sheets')
        .select('id, workflow_status, is_released');

      if (deptCode) {
        studQ = studQ.eq('technology', deptCode);
        allocQ = allocQ.eq('technology_code', deptCode);
        batchQ = batchQ.eq('technology_code', deptCode);
        subjQ = subjQ.eq('technology', deptCode);
        attQ = attQ.eq('technology_code', deptCode);
        rtnQ = rtnQ.eq('technology_code', deptCode);
        auditQ = auditQ.eq('technology_code', deptCode);
        cwQ = cwQ.eq('technology_code', deptCode);
        matQ = matQ.eq('technology_code', deptCode);
        sheetsQ = sheetsQ.eq('technology_code', deptCode);
      }

      const [
        studRes,
        teacherRes,
        allocRes,
        batchRes,
        subjRes,
        attRes,
        polRes,
        rtnRes,
        auditRes,
        cwRes,
        matRes,
        sheetsRes,
      ] = await Promise.all([
        studQ,
        teachersQ,
        allocQ,
        batchQ,
        subjQ,
        attQ,
        supabase.from('attendance_policies').select('*').eq('is_active', true),
        rtnQ,
        auditQ,
        cwQ,
        matQ,
        sheetsQ,
      ]);

      const cwIds = (cwRes.data || []).map((row) => row.id);
      let scopedSubsCount = 0;
      if (cwIds.length > 0) {
        const subRes = await supabase
          .from('assignment_submissions')
          .select('id', { count: 'exact', head: true })
          .in('assignment_id', cwIds);
        scopedSubsCount = subRes.count ?? 0;
      }

      const deptFaculty = filterDepartmentTeachers(
        (teacherRes.data || []) as unknown as FacultyLike[],
        deptCode,
        allocRes.data || [],
        technologies,
      );

      setDeptStudentCount(studRes.data?.length ?? 0);
      setDeptFacultyCount(deptFaculty.length);
      setDeptAllocationsCount(allocRes.data?.length ?? 0);
      setDeptBatchesCount(batchRes.data?.length ?? 0);
      setDeptSubjectsCount(subjRes.data?.length ?? 0);
      setDeptAssignmentsCount(cwIds.length);
      setDeptSubmissionsCount(scopedSubsCount);
      setDeptMaterialsCount(matRes.data?.length ?? 0);
      setAssessmentSummary(summarizeAssessmentSheetsStatus(sheetsRes.data || []));

      const allRoutines = rtnRes.data || [];
      setRoutineSummary(summarizeRoutineWorkflowStatus(allRoutines));
      setTodayClassesCount(
        allRoutines.filter((r) => r.day_of_week === todayDow && r.status === 'published').length,
      );

      const policies = (polRes.data || []) as unknown as AttendancePolicyConfig[];
      const deptPolicy = resolveAttendancePolicy(policies, deptCode || null, null);
      setMinRequiredPct(Number(deptPolicy.min_attendance_percentage ?? 80));

      const records = (attRes.data || []) as unknown as AttendanceReportInputRecord[];
      if (records.length === 0) {
        setDeptAttendanceRate('—');
        setStudentSummaries([]);
      } else {
        const counts = { present: 0, absent: 0, late: 0, excused: 0 };
        for (const r of records) counts[normalizeAttendanceStatus(r.status)] += 1;
        const overall = computeAttendanceMetrics(counts, deptPolicy);
        setDeptAttendanceRate(`${overall.percentage.toFixed(1)}%`);
        setStudentSummaries(buildStudentAttendanceReport(records, policies));
      }

      setRecentAudits((auditRes.data || []) as unknown as AttendanceAuditLogRecord[]);
    } catch (err) {
      console.warn('Error loading HOD dashboard data:', err);
    } finally {
      setLoading(false);
    }
  }, [user, deptCode, technologies, studentSummaries.length]);

  useEffect(() => {
    if (!authLoading && !user) navigate('/auth');
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (!profileLoading && user) void fetchHodData();
  }, [profileLoading, user, fetchHodData]);

  useLiveSync(
    ['attendance', 'routines', 'assignments', 'coursework', 'materials', 'marks', 'teachers', 'students', 'notifications'],
    fetchHodData,
  );

  if (authLoading || profileLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  const belowMinimumStudents = studentSummaries.filter(
    (s) => s.metrics.status !== 'eligible',
  );
  const pendingRoutineApprovals =
    routineSummary.pending_approval + routineSummary.draft + routineSummary.revision_requested;

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/70 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-primary">
                <Building2 className="w-3.5 h-3.5" />
                Head of Department Portal
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-foreground tracking-tight mt-1">
              {deptName}{deptCode ? ` (${deptCode})` : ''}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {profile?.full_name || 'Department Head'} • Live oversight across faculty, allocations, routines, attendance &amp; assessments (Min Attendance: {minRequiredPct}%)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <TeacherNotificationDialog
              mode="hod"
              departmentCode={deptCode}
              departmentName={deptName}
              compactTrigger
            />
            <Button variant="outline" size="sm" onClick={() => navigate('/teacher-performance')}>
              <BarChart3 className="w-4 h-4 mr-1.5" />
              Reports &amp; Analytics
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/teacher-assignment')}>
              <Layers className="w-4 h-4 mr-1.5" />
              Allocations ({deptAllocationsCount})
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/assessment-marks')}>
              <FileSpreadsheet className="w-4 h-4 mr-1.5" />
              Assessments ({assessmentSummary.submitted} review)
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/routine')}>
              <Calendar className="w-4 h-4 mr-1.5" />
              Routine ({pendingRoutineApprovals} pending)
            </Button>
            <Button size="sm" className="gradient-primary" onClick={() => navigate('/attendance')}>
              <ClipboardCheck className="w-4 h-4 mr-1.5" />
              Attendance Reports
            </Button>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Dept. Attendance Rate"
            value={loading ? '...' : deptAttendanceRate}
            icon={ClipboardCheck}
            color="primary"
          />
          <StatCard
            title="Enrolled Students"
            value={loading ? '...' : String(deptStudentCount)}
            icon={GraduationCap}
            color="secondary"
          />
          <StatCard
            title="Department Faculty"
            value={loading ? '...' : String(deptFacultyCount)}
            icon={Users}
            color="primary"
          />
          <StatCard
            title="At-Risk / Below Min"
            value={loading ? '...' : String(belowMinimumStudents.length)}
            icon={AlertTriangle}
            color={belowMinimumStudents.length > 0 ? 'warning' : 'success'}
          />
        </div>

        {/* Department Structure & Workflow Oversight Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Faculty, Batches, Subjects & Today's Schedule */}
          <Card className="glass-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-primary" />
                Department Academic Scope
              </CardTitle>
              <CardDescription className="text-xs">
                Real counts scoped to {deptName}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate('/teacher-list')}
                  className="p-2.5 rounded-lg border bg-muted/40 hover:bg-muted text-left transition-colors"
                >
                  <p className="text-muted-foreground text-[11px]">Faculty Members</p>
                  <p className="text-lg font-bold text-foreground">{deptFacultyCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/student-list')}
                  className="p-2.5 rounded-lg border bg-muted/40 hover:bg-muted text-left transition-colors"
                >
                  <p className="text-muted-foreground text-[11px]">Active Batches</p>
                  <p className="text-lg font-bold text-foreground">{deptBatchesCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/subjects')}
                  className="p-2.5 rounded-lg border bg-muted/40 hover:bg-muted text-left transition-colors"
                >
                  <p className="text-muted-foreground text-[11px]">Curriculum Subjects</p>
                  <p className="text-lg font-bold text-foreground">{deptSubjectsCount}</p>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/teacher-assignment')}
                  className="p-2.5 rounded-lg border bg-muted/40 hover:bg-muted text-left transition-colors"
                >
                  <p className="text-muted-foreground text-[11px]">Active Allocations</p>
                  <p className="text-lg font-bold text-primary">{deptAllocationsCount}</p>
                </button>
              </div>
              <div className="flex items-center justify-between pt-1 text-muted-foreground">
                <span>Today&apos;s Active Published Classes</span>
                <Badge variant="outline" className="font-mono">{todayClassesCount}</Badge>
              </div>
            </CardContent>
          </Card>

          {/* Routine Approvals & Coursework Oversight */}
          <Card className="glass-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Calendar className="w-4 h-4 text-primary" />
                Routine &amp; Coursework Oversight
              </CardTitle>
              <CardDescription className="text-xs">
                Approval queue, assignments, and published study resources
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center justify-between p-2 rounded-lg bg-muted/35">
                <span>Routine Pending / Draft / Revision</span>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs font-mono" onClick={() => navigate('/routine')}>
                  {pendingRoutineApprovals} review
                </Button>
              </div>
              <div className="flex items-center justify-between p-2 rounded-lg bg-muted/35">
                <span>Published Routine Slots</span>
                <Badge variant="outline" className="font-mono">{routineSummary.published}</Badge>
              </div>
              <div className="flex items-center justify-between p-2 rounded-lg bg-muted/35">
                <span>Assignments &amp; Submissions</span>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs font-mono" onClick={() => navigate('/coursework')}>
                  {deptAssignmentsCount} ({deptSubmissionsCount} sub)
                </Button>
              </div>
              <div className="flex items-center justify-between p-2 rounded-lg bg-muted/35">
                <span>Published Course Materials</span>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs font-mono" onClick={() => navigate('/materials')}>
                  {deptMaterialsCount} resources
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Assessment Workflow Review Summary */}
          <Card className="glass-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
                Assessment Review &amp; Release
              </CardTitle>
              <CardDescription className="text-xs">
                Subject register workflow state across {assessmentSummary.total} sheet(s)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2 rounded-lg border bg-amber-500/10 border-amber-500/20">
                  <p className="text-[11px] text-muted-foreground">Awaiting HOD Review</p>
                  <p className="text-lg font-bold text-amber-600 dark:text-amber-400">
                    {assessmentSummary.submitted}
                  </p>
                </div>
                <div className="p-2 rounded-lg border bg-emerald-500/10 border-emerald-500/20">
                  <p className="text-[11px] text-muted-foreground">Released to Students</p>
                  <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {assessmentSummary.released}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between text-muted-foreground pt-1">
                <span>Draft: {assessmentSummary.draft} • Reviewed: {assessmentSummary.reviewed} • Locked: {assessmentSummary.locked}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-1"
                onClick={() => navigate('/assessment-marks')}
              >
                <ClipboardList className="w-3.5 h-3.5 mr-1.5" />
                Open Assessment Review Console
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Students below minimum attendance */}
          <Card className="glass-card">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    Attendance Threshold Alerts
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Students below {minRequiredPct}% minimum attendance requirement
                  </CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate('/attendance')}>
                  Full Reports
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {belowMinimumStudents.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  All tracked department students meet the {minRequiredPct}% attendance policy.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Roll</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Sem</TableHead>
                      <TableHead className="text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {belowMinimumStudents.slice(0, 10).map((stu) => (
                      <TableRow key={stu.studentId}>
                        <TableCell className="font-mono text-xs">{stu.rollNumber}</TableCell>
                        <TableCell className="text-xs font-medium">{stu.studentName}</TableCell>
                        <TableCell className="text-xs">{stu.semester}</TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex">
                            <AttendanceIndicator
                              percentage={stu.metrics.percentage}
                              minThreshold={stu.metrics.minRequiredPercentage}
                              warningThreshold={stu.metrics.warningThresholdPercentage}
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

          {/* Recent Attendance Audit History */}
          <Card className="glass-card">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <History className="w-4 h-4 text-primary" />
                    Recent Attendance Activity &amp; Corrections
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Live database audit trail for submissions and corrections
                  </CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate('/attendance')}>
                  <FileText className="w-3.5 h-3.5 mr-1" />
                  Audit Log
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {recentAudits.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No attendance activity logged for your department yet.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {recentAudits.map((log) => (
                    <div key={log.id} className="p-2.5 rounded-lg border bg-muted/30 text-xs flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant={log.action === 'corrected' ? 'secondary' : 'outline'} className="text-[10px] capitalize">
                            {log.action}
                          </Badge>
                          <span className="font-mono font-semibold">{log.student?.roll_number || '—'}</span>
                          <span className="truncate">{log.student?.profile?.full_name || 'Student'}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {log.subject?.code} • {log.attendance_date}: {log.previous_status ? `${log.previous_status} → ` : ''}
                          <strong className="text-foreground capitalize">{log.new_status || 'removed'}</strong>
                          {log.reason ? ` (${log.reason})` : ''}
                        </p>
                      </div>
                      <span className="text-[10px] text-muted-foreground shrink-0">
                        {log.changed_by_name || 'System'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default HodDashboard;
