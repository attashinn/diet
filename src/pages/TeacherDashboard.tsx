import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  FileText,
  ChevronRight,
  Building2,
  Award,
  Calendar,
  TrendingUp,
  Bell,
  AlertCircle,
} from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import StatCard from "@/components/StatCard";
import SubjectCard from "@/components/SubjectCard";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useTeacherAssignments } from "@/hooks/useTeacherAssignments";
import { useRoutines } from "@/hooks/useRoutines";
import { useTechnologies } from "@/hooks/useTechnologies";
import { supabase } from "@/integrations/supabase/client";
import { useLiveSync } from "@/lib/realtime-sync";
import {
  computeAttendanceMetrics,
  normalizeAttendanceStatus,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
} from "@/lib/attendance-utils";
import TeacherNotificationDialog from "@/components/TeacherNotificationDialog";

const TeacherDashboard = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { profile, teacherDetails, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();

  const {
    assignments,
    loading: assignmentsLoading,
  } = useTeacherAssignments(undefined, undefined, {
    teacherId: teacherDetails?.id,
    enabled: Boolean(teacherDetails?.id),
  });

  const {
    routines: teacherRoutines,
    loading: routinesLoading,
    isWorkingDay,
    getHolidayForDate,
    getDayName,
    formatTime,
  } = useRoutines(undefined, undefined, undefined, {
    teacherId: teacherDetails?.id,
    enabled: Boolean(teacherDetails?.id),
  });

  const [selectedTechnology, setSelectedTechnology] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<number>(0);

  // Real Database Stats (no hardcoded defaults)
  const [studentCount, setStudentCount] = useState<number>(0);
  const [attendanceRate, setAttendanceRate] = useState<string>('—');
  const [recordedMarksCount, setRecordedMarksCount] = useState<number>(0);
  const [statsLoading, setStatsLoading] = useState<boolean>(false);
  const [syncTick, setSyncTick] = useState(0);

  useLiveSync(['attendance', 'assignments', 'routines'], () => {
    setSyncTick((n) => n + 1);
  });

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const allocatedTechnologies = useMemo(() => {
    const codes = Array.from(new Set(assignments.map((a) => a.technology_code)));
    return codes.map((code) => {
      const tech = technologies.find((t) => t.code === code);
      return { code, name: tech?.name || `Technology ${code}` };
    });
  }, [assignments, technologies]);

  const allocatedSemesters = useMemo(() => {
    const filtered = selectedTechnology
      ? assignments.filter((a) => a.technology_code === selectedTechnology)
      : assignments;
    return Array.from(new Set(filtered.map((a) => a.semester))).sort((a, b) => a - b);
  }, [assignments, selectedTechnology]);

  // Auto-select valid technology & semester from teacher's actual allocations
  useEffect(() => {
    if (allocatedTechnologies.length === 0) {
      if (selectedTechnology) setSelectedTechnology('');
      return;
    }
    if (!allocatedTechnologies.some((t) => t.code === selectedTechnology)) {
      setSelectedTechnology(allocatedTechnologies[0].code);
    }
  }, [allocatedTechnologies, selectedTechnology]);

  useEffect(() => {
    if (allocatedSemesters.length === 0) {
      if (selectedSemester !== 0) setSelectedSemester(0);
      return;
    }
    if (!allocatedSemesters.includes(selectedSemester)) {
      setSelectedSemester(allocatedSemesters[0]);
    }
  }, [allocatedSemesters, selectedSemester]);

  const filteredAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          (!selectedTechnology || a.technology_code === selectedTechnology) &&
          (!selectedSemester || a.semester === selectedSemester),
      ),
    [assignments, selectedTechnology, selectedSemester],
  );

  // Fetch real scoped statistics from Neon database (RLS-enforced)
  useEffect(() => {
    let isMounted = true;

    const fetchLiveStats = async () => {
      if (!teacherDetails?.id || filteredAssignments.length === 0) {
        if (isMounted) {
          setStudentCount(0);
          setRecordedMarksCount(0);
          setAttendanceRate('—');
          setStatsLoading(false);
        }
        return;
      }

      setStatsLoading(true);
      try {
        const subjectIds = Array.from(new Set(filteredAssignments.map((a) => a.subject_id)));
        const techCodes = Array.from(new Set(filteredAssignments.map((a) => a.technology_code)));
        const semesters = Array.from(new Set(filteredAssignments.map((a) => a.semester)));

        // 1. Enrolled active students visible under RLS matching allocated batch/section
        const { data: visibleStudents, error: studErr } = await supabase
          .from('students')
          .select('id, technology, semester, batch, batch_id, section_id')
          .in('technology', techCodes)
          .in('semester', semesters)
          .or('is_deleted.eq.false,is_deleted.is.null');

        if (studErr) throw studErr;

        const matchingStudents = (visibleStudents || []).filter((st) =>
          filteredAssignments.some(
            (a) =>
              a.technology_code === st.technology &&
              a.semester === st.semester &&
              (!a.batch || a.batch === st.batch) &&
              (!a.batch_id || a.batch_id === st.batch_id) &&
              (!a.section_id || a.section_id === st.section_id),
          ),
        );

        const matchingStudentIds = matchingStudents.map((s) => s.id);

        // 2. Real marks count for teacher's allocated subjects & students
        let marksTotal = 0;
        if (matchingStudentIds.length > 0 && subjectIds.length > 0) {
          const { count: mCount, error: mErr } = await supabase
            .from('assessment_marks')
            .select('id', { count: 'exact', head: true })
            .in('subject_id', subjectIds)
            .in('student_id', matchingStudentIds)
            .eq('teacher_id', teacherDetails.id);
          if (mErr) throw mErr;
          marksTotal = mCount ?? 0;
        }

        // 3. Real policy-aware attendance rate for allocated subjects & students (shows '—' if empty)
        let attPercent = '—';
        if (matchingStudentIds.length > 0 && subjectIds.length > 0) {
          const [attRes, polRes] = await Promise.all([
            supabase
              .from('attendance')
              .select('status')
              .in('subject_id', subjectIds)
              .in('student_id', matchingStudentIds),
            supabase.from('attendance_policies').select('*').eq('is_active', true),
          ]);
          if (attRes.error) throw attRes.error;

          const attRecords = attRes.data || [];
          if (attRecords.length > 0) {
            const counts = { present: 0, absent: 0, late: 0, excused: 0 };
            for (const r of attRecords) {
              counts[normalizeAttendanceStatus(r.status)] += 1;
            }
            const pol = resolveAttendancePolicy(
              (polRes.data || []) as unknown as AttendancePolicyConfig[],
              selectedTechnology || null,
              selectedSemester || null,
            );
            const metrics = computeAttendanceMetrics(counts, pol);
            attPercent = `${Math.round(metrics.percentage)}%`;
          }
        }

        if (isMounted) {
          setStudentCount(matchingStudentIds.length);
          setRecordedMarksCount(marksTotal);
          setAttendanceRate(attPercent);
        }
      } catch (err) {
        console.warn('Error fetching live teacher stats:', err);
        if (isMounted) {
          setStudentCount(0);
          setRecordedMarksCount(0);
          setAttendanceRate('—');
        }
      } finally {
        if (isMounted) setStatsLoading(false);
      }
    };

    fetchLiveStats();
    return () => {
      isMounted = false;
    };
  }, [teacherDetails?.id, filteredAssignments, selectedTechnology, selectedSemester, syncTick]);

  const isLoadingStats = assignmentsLoading || statsLoading;

  const today = new Date();
  const todayIndex = today.getDay();
  const todayHoliday = getHolidayForDate(today);
  const currentHHMM = `${String(today.getHours()).padStart(2, '0')}:${String(today.getMinutes()).padStart(2, '0')}`;

  const todayClasses = useMemo(() => {
    if (todayHoliday || !isWorkingDay(todayIndex)) return [];
    return teacherRoutines
      .filter((r) => r.day_of_week === todayIndex && r.status === 'published')
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [teacherRoutines, todayIndex, todayHoliday, isWorkingDay]);

  const upcomingClasses = useMemo(() => {
    const results: Array<{ routine: (typeof teacherRoutines)[number]; dayOffset: number; label: string }> = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const targetDate = new Date(today);
      targetDate.setDate(today.getDate() + offset);
      const dayIdx = targetDate.getDay();
      if (!isWorkingDay(dayIdx) || getHolidayForDate(targetDate)) continue;

      const daySlots = teacherRoutines
        .filter((r) => r.day_of_week === dayIdx && r.status === 'published')
        .filter((r) => offset > 0 || r.end_time.slice(0, 5) > currentHHMM)
        .sort((a, b) => a.start_time.localeCompare(b.start_time));

      for (const slot of daySlots) {
        results.push({
          routine: slot,
          dayOffset: offset,
          label: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : getDayName(dayIdx),
        });
      }
    }
    return results.slice(0, 6);
  }, [teacherRoutines, today, currentHHMM, isWorkingDay, getHolidayForDate, getDayName]);

  const stats = [
    {
      title: "Enrolled Students",
      value: isLoadingStats ? "..." : studentCount.toString(),
      icon: Users,
      color: 'primary' as const,
    },
    {
      title: "Allocated Subjects",
      value: assignmentsLoading ? "..." : filteredAssignments.length.toString(),
      icon: BookOpen,
      color: 'secondary' as const,
    },
    {
      title: "Class Attendance",
      value: isLoadingStats ? "..." : attendanceRate,
      icon: ClipboardCheck,
      color: 'success' as const,
    },
    {
      title: "Marks Records",
      value: isLoadingStats ? "..." : recordedMarksCount.toString(),
      icon: FileText,
      color: 'warning' as const,
    },
  ];

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Teacher';

  if (authLoading || profileLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/70 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-primary">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                Faculty Workspace
              </span>
            </div>
            <h1 className="text-2xl font-semibold text-foreground tracking-tight mt-1">
              Welcome back, {userName}
            </h1>
            <p className="text-muted-foreground text-xs sm:text-sm mt-0.5">
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-medium"
              onClick={() => navigate('/materials')}
            >
              <BookOpen className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Materials
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-medium"
              onClick={() => navigate('/coursework')}
            >
              <ClipboardList className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Coursework
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-medium"
              onClick={() => navigate('/routine')}
            >
              <Calendar className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Class Routine
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs font-medium"
              onClick={() => navigate('/attendance')}
            >
              <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.75} />
              Take Attendance
            </Button>
          </div>
        </div>

        {/* Allocated Technology and Semester Filter */}
        <div className="surface-card p-5">
          <h2 className="text-xs font-semibold uppercase tracking-[0.05em] text-muted-foreground mb-3 flex items-center gap-2">
            <Building2 className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
            My Allocated Technology & Semester
          </h2>
          {assignmentsLoading ? (
            <div className="text-xs text-muted-foreground py-2">Loading your teaching allocations...</div>
          ) : assignments.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                No active subject allocations found for your faculty profile yet. Contact an administrator to assign your courses and cohorts.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Select value={selectedTechnology} onValueChange={setSelectedTechnology}>
                <SelectTrigger>
                  <SelectValue placeholder="Allocated Technology" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  {allocatedTechnologies.map((tech) => (
                    <SelectItem key={tech.code} value={tech.code}>
                      {tech.name} ({tech.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={selectedSemester ? String(selectedSemester) : ''}
                onValueChange={(v) => setSelectedSemester(Number(v))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Allocated Semester" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  {allocatedSemesters.map((sem) => (
                    <SelectItem key={sem} value={String(sem)}>
                      Semester {sem}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => (
            <StatCard key={stat.title} {...stat} />
          ))}
        </div>

        {/* Quick Actions */}
        <div className="surface-card p-5">
          <div className="flex items-center justify-between mb-4 border-b border-border/60 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Academic Actions</h2>
              <p className="text-xs text-muted-foreground">
                Continuous assessment, attendance, and student evaluation
              </p>
            </div>
            <TeacherNotificationDialog />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {[
              { title: 'Take Attendance', desc: 'Class presence entry', icon: ClipboardCheck, path: '/attendance', primary: true },
              { title: 'Coursework & Tasks', desc: 'Assignments & grading', icon: ClipboardList, path: '/coursework', primary: true },
              { title: 'Course Materials', desc: 'Notes, PDFs, slides & links', icon: BookOpen, path: '/materials', primary: true },
              { title: 'Continuous Assessment', desc: 'Theory & Practical Marks', icon: FileText, path: '/assessment-marks' },
              { title: 'Result & Grades', desc: 'Full evaluation sheet', icon: Award, path: '/result-sheet' },
              { title: 'Enrolled Students', desc: 'Allocated student roster', icon: Users, path: '/student-list' },
              { title: 'Class Routine', desc: 'Weekly schedule', icon: Calendar, path: '/routine' },
              { title: 'Subject Syllabus', desc: 'Curriculum & credits', icon: BookOpen, path: '/subjects' },
              { title: 'Reports & Analytics', desc: 'Performance, workload & exports', icon: TrendingUp, path: '/teacher-performance' },
              { title: 'Announcements', desc: 'Class notifications', icon: Bell, path: '/notifications' },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.title}
                  onClick={() => navigate(action.path)}
                  className={`group flex flex-col text-left p-3.5 rounded-xl border transition-all duration-150 gap-2.5 ${
                    action.primary
                      ? 'bg-primary/[0.04] hover:bg-primary/[0.08] border-primary/25'
                      : 'bg-muted/30 hover:bg-muted/60 border-border/70'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                        action.primary
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-foreground border border-border/80'
                      }`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground/60 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold block text-foreground">{action.title}</span>
                    <span className="text-[11px] text-muted-foreground line-clamp-1">{action.desc}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Today's & Upcoming Classes (Real Routine Data) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="surface-card p-5">
            <div className="flex items-center justify-between mb-4 border-b border-border/60 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Today's Classes ({getDayName(todayIndex)})
                </h2>
                <p className="text-xs text-muted-foreground">
                  {todayHoliday
                    ? `Holiday: ${todayHoliday.title}`
                    : !isWorkingDay(todayIndex)
                      ? 'Configured non-working day'
                      : `${todayClasses.length} scheduled class${todayClasses.length === 1 ? '' : 'es'}`}
                </p>
              </div>
              <Button variant="ghost" size="sm" className="text-primary text-xs h-8" onClick={() => navigate('/routine')}>
                Full Routine <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>

            {routinesLoading ? (
              <div className="text-xs text-muted-foreground py-6 text-center">Loading today's classes...</div>
            ) : todayHoliday ? (
              <div className="text-center py-6 text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 rounded-lg border border-amber-500/20">
                Holiday today: {todayHoliday.title}
              </div>
            ) : !isWorkingDay(todayIndex) ? (
              <div className="text-center py-6 text-xs text-muted-foreground bg-muted/30 rounded-lg border border-dashed border-border">
                No classes — {getDayName(todayIndex)} is a non-working day.
              </div>
            ) : todayClasses.length === 0 ? (
              <div className="text-center py-6 text-xs text-muted-foreground bg-muted/30 rounded-lg border border-dashed border-border">
                No classes scheduled for today.
              </div>
            ) : (
              <div className="space-y-2.5">
                {todayClasses.map((slot) => {
                  const s = slot.start_time.slice(0, 5);
                  const e = slot.end_time.slice(0, 5);
                  const isCancelled = slot.status === 'cancelled';
                  const isOngoing = !isCancelled && currentHHMM >= s && currentHHMM <= e;
                  return (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg bg-muted/40 border border-border/60"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {slot.subject?.name || 'Subject'}
                          </span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {slot.class_type}
                          </Badge>
                          {isCancelled && <Badge variant="destructive" className="text-[10px]">Cancelled</Badge>}
                          {isOngoing && <Badge className="text-[10px]">Ongoing</Badge>}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                          {slot.subject?.code} • Tech {slot.technology_code} Sem {slot.semester} • Batch {slot.batch_id}
                          {slot.section ? ` Sec ${slot.section.section_code}` : ''}
                          {slot.room_number ? ` • ${slot.room_number}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-semibold text-primary">{formatTime(slot.start_time)}</p>
                        <p className="text-[10px] text-muted-foreground">{formatTime(slot.end_time)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="surface-card p-5">
            <div className="flex items-center justify-between mb-4 border-b border-border/60 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Upcoming Classes</h2>
                <p className="text-xs text-muted-foreground">Next published slots across your schedule</p>
              </div>
              <Button variant="ghost" size="sm" className="text-primary text-xs h-8" onClick={() => navigate('/routine')}>
                View Week <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>

            {routinesLoading ? (
              <div className="text-xs text-muted-foreground py-6 text-center">Loading upcoming classes...</div>
            ) : upcomingClasses.length === 0 ? (
              <div className="text-center py-6 text-xs text-muted-foreground bg-muted/30 rounded-lg border border-dashed border-border">
                No upcoming published classes scheduled.
              </div>
            ) : (
              <div className="space-y-2.5">
                {upcomingClasses.map(({ routine: slot, label }) => (
                  <div
                    key={`${slot.id}-${label}`}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-muted/40 border border-border/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px]">{label}</Badge>
                        <span className="text-xs font-semibold text-foreground truncate">
                          {slot.subject?.name || 'Subject'}
                        </span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {slot.class_type}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                        {slot.subject?.code} • Batch {slot.batch_id}
                        {slot.section ? ` Sec ${slot.section.section_code}` : ''}
                        {slot.room_number ? ` • ${slot.room_number}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-semibold text-primary">{formatTime(slot.start_time)}</p>
                      <p className="text-[10px] text-muted-foreground">{formatTime(slot.end_time)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Allocated Subjects Section */}
        <div className="surface-card p-5">
          <div className="flex items-center justify-between mb-4 border-b border-border/60 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                My Allocated Subjects
                {selectedSemester ? ` (Semester ${selectedSemester})` : ''}
              </h2>
              <p className="text-xs text-muted-foreground">
                {filteredAssignments.length} active allocation{filteredAssignments.length === 1 ? '' : 's'} assigned to you
              </p>
            </div>
            <Button variant="ghost" size="sm" className="text-primary text-xs h-8" onClick={() => navigate('/subjects')}>
              Curriculum Catalog <ChevronRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>

          {assignmentsLoading ? (
            <div className="text-center py-8">
              <div className="animate-spin w-5 h-5 border-2 border-primary border-t-transparent rounded-full mx-auto" />
              <p className="text-xs text-muted-foreground mt-2">Loading allocated subjects...</p>
            </div>
          ) : filteredAssignments.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-xs bg-muted/30 rounded-lg border border-dashed border-border">
              No subjects allocated to you yet. Once an administrator assigns your subjects and student groups, they will appear here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredAssignments.map((assignment) => {
                const sub = assignment.subject;
                if (!sub) return null;
                return (
                  <div key={assignment.id} className="space-y-1.5">
                    <SubjectCard
                      subject={{
                        code: sub.code,
                        nameEn: sub.name,
                        nameBn: sub.name,
                        credit: `${sub.credit_theory ?? 0}-${sub.credit_practical ?? 0}-${sub.credit_total ?? 0}`,
                        semester: assignment.semester,
                        type: sub.subject_type || 'theory',
                      }}
                      onClick={() => navigate('/assessment-marks')}
                    />
                    <div className="flex flex-wrap gap-1 px-1">
                      {assignment.session && (
                        <Badge variant="outline" className="text-[10px]">
                          Session {assignment.session.code}
                        </Badge>
                      )}
                      <Badge variant="secondary" className="text-[10px]">
                        {assignment.batch_ref?.batch_code || assignment.batch
                          ? `Batch ${assignment.batch_ref?.batch_code || assignment.batch}`
                          : 'All Batches'}
                      </Badge>
                      {assignment.section && (
                        <Badge variant="outline" className="text-[10px]">
                          Sec {assignment.section.section_code}
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
};

export default TeacherDashboard;
