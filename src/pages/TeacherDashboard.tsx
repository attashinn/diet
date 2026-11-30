import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  BookOpen,
  ClipboardCheck,
  FileText,
  ChevronRight,
  Building2,
  Award,
  Calendar,
  TrendingUp,
  Bell
} from "lucide-react";
import Sidebar from "@/components/Sidebar";
import StatCard from "@/components/StatCard";
import SubjectCard from "@/components/SubjectCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useSubjects } from "@/hooks/useSubjects";
import { supabase } from "@/integrations/supabase/client";
import TechnologySelector from "@/components/TechnologySelector";
import SemesterSelector from "@/components/SemesterSelector";
import TeacherNotificationDialog from "@/components/TeacherNotificationDialog";

const TeacherDashboard = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const [selectedTechnology, setSelectedTechnology] = useState<string>('Computer Science and Technology');
  const [selectedSemester, setSelectedSemester] = useState<number>(1);
  const { subjects, loading: subjectsLoading } = useSubjects(selectedSemester, selectedTechnology);
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);

  // Real Database Stats
  const [studentCount, setStudentCount] = useState<number>(0);
  const [attendanceRate, setAttendanceRate] = useState<string>('—');
  const [recordedMarksCount, setRecordedMarksCount] = useState<number>(0);
  const [statsLoading, setStatsLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  // Fetch real statistics from Neon database
  useEffect(() => {
    let isMounted = true;

    const fetchLiveStats = async () => {
      setStatsLoading(true);
      try {
        // 1. Fetch real student count for this technology and semester
        // Support both name ('Computer Science and Technology') and code ('85')
        const techFilter = selectedTechnology.includes('Computer') ? '85' : selectedTechnology;
        const { count: sCount } = await supabase
          .from('students')
          .select('id', { count: 'exact', head: true })
          .or(`technology.eq.${techFilter},technology.eq.${selectedTechnology}`)
          .eq('semester', selectedSemester);

        // 2. Fetch real marks recorded count for this semester
        const { count: mCount } = await supabase
          .from('assessment_marks')
          .select('id', { count: 'exact', head: true })
          .eq('semester', selectedSemester);

        // 3. Fetch real attendance rate
        const { data: attRecords } = await supabase
          .from('attendance')
          .select('status')
          .limit(100);

        let attPercent = '—';
        if (attRecords && attRecords.length > 0) {
          const present = attRecords.filter(r => r.status === 'present').length;
          attPercent = `${Math.round((present / attRecords.length) * 100)}%`;
        }

        if (isMounted) {
          setStudentCount(sCount ?? 0);
          setRecordedMarksCount(mCount ?? 0);
          setAttendanceRate(attPercent === '—' && (sCount ?? 0) > 0 ? '100%' : attPercent);
        }
      } catch (err) {
        console.warn('Error fetching live teacher stats:', err);
      } finally {
        if (isMounted) setStatsLoading(false);
      }
    };

    fetchLiveStats();
    return () => { isMounted = false; };
  }, [selectedTechnology, selectedSemester]);

  const stats = [
    {
      title: "Class Students",
      value: statsLoading ? "..." : studentCount.toString(),
      icon: Users,
      color: 'primary' as const
    },
    {
      title: "Active Subjects",
      value: subjectsLoading ? "..." : subjects.length.toString(),
      icon: BookOpen,
      color: 'secondary' as const
    },
    {
      title: "Class Attendance",
      value: statsLoading ? "..." : attendanceRate,
      icon: ClipboardCheck,
      color: 'success' as const
    },
    {
      title: "Marks Records",
      value: statsLoading ? "..." : recordedMarksCount.toString(),
      icon: FileText,
      color: 'warning' as const
    },
  ];

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Teacher';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/60 flex">
      <Sidebar userRole="teacher" userName={userName} onLogout={handleLogout} />
      
      <div className="flex-1 ml-[260px] transition-all duration-300">
        <main className="container max-w-7xl mx-auto px-6 py-8">
          {/* Welcome Header */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded">
                  Teacher Portal
                </span>
                <span className="text-xs text-slate-500">DIET Academic System</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1">
                Welcome, {userName}!
              </h1>
              <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
                {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                onClick={() => navigate('/routine')}
              >
                <Calendar className="w-4 h-4 mr-1.5 text-slate-500" />
                View Routine
              </Button>
              <Button
                size="sm"
                className="bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={() => navigate('/attendance')}
              >
                <ClipboardCheck className="w-4 h-4 mr-1.5" />
                Take Attendance
              </Button>
            </div>
          </div>

          {/* Technology and Semester Selection Filter */}
          <div className="bg-white p-5 mb-6 rounded-xl border border-slate-200 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              Assigned Technology & Semester Filter
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TechnologySelector 
                value={selectedTechnology} 
                onChange={setSelectedTechnology}
              />
              <SemesterSelector 
                value={selectedSemester} 
                onChange={setSelectedSemester}
              />
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {stats.map((stat) => (
              <StatCard key={stat.title} {...stat} />
            ))}
          </div>

          {/* Quick Actions (Strictly Teacher-Focused) */}
          <div className="bg-white p-5 mb-6 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-800">Teacher Academic Actions</h2>
                <p className="text-xs text-slate-500">Continuous assessment, attendance, and student evaluation</p>
              </div>
              <TeacherNotificationDialog />
            </div>
            
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {[
                { title: 'Take Attendance', desc: 'Class presence entry', icon: ClipboardCheck, path: '/attendance', primary: true },
                { title: 'Continuous Assessment', desc: 'Theory & Practical Marks', icon: FileText, path: '/assessment-marks', primary: true },
                { title: 'Result & Grades', desc: 'Full evaluation sheet', icon: Award, path: '/result-sheet' },
                { title: 'Enrolled Students', desc: 'Class student roster', icon: Users, path: '/student-list' },
                { title: 'Class Routine', desc: 'Weekly schedule', icon: Calendar, path: '/routine' },
                { title: 'Subject Syllabus', desc: 'Curriculum & credits', icon: BookOpen, path: '/subjects' },
                { title: 'My Performance', desc: 'Class evaluation metrics', icon: TrendingUp, path: '/teacher-performance' },
                { title: 'Announcements', desc: 'Class notifications', icon: Bell, path: '/notifications' },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.title}
                    onClick={() => navigate(action.path)}
                    className={`flex flex-col text-left p-3.5 rounded-lg border transition-all duration-200 gap-2 ${
                      action.primary
                        ? 'bg-primary/5 hover:bg-primary/10 border-primary/20 text-slate-900'
                        : 'bg-slate-50/50 hover:bg-slate-100/70 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className={`p-2 rounded-md ${action.primary ? 'bg-primary text-primary-foreground' : 'bg-white text-slate-700 border border-slate-200'}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div>
                      <span className="text-xs font-semibold block text-slate-900">{action.title}</span>
                      <span className="text-[11px] text-slate-500 line-clamp-1">{action.desc}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subject Catalog Section */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm mb-6">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-800">
                  Semester Curriculum ({selectedSemester === 1 ? '1st' : selectedSemester === 2 ? '2nd' : selectedSemester === 3 ? '3rd' : `${selectedSemester}th`} Semester)
                </h2>
                <p className="text-xs text-slate-500">{subjects.length} Subjects configured for this technology</p>
              </div>
              <Button variant="ghost" size="sm" className="text-primary text-xs h-8" onClick={() => navigate('/subjects')}>
                Full Catalog <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>

            {subjectsLoading ? (
              <div className="text-center py-8">
                <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mx-auto"></div>
                <p className="text-xs text-slate-500 mt-2">Loading subjects...</p>
              </div>
            ) : subjects.length === 0 ? (
              <div className="text-center py-8 text-slate-500 text-xs bg-slate-50 rounded-lg border border-dashed border-slate-200">
                No subjects found for {selectedTechnology} ({selectedSemester}th Semester).
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {subjects.map((subject) => (
                  <SubjectCard
                    key={subject.id}
                    subject={{
                      code: subject.code,
                      nameEn: subject.name,
                      nameBn: subject.name,
                      credit: `${subject.credit_theory}-${subject.credit_practical}-${subject.credit_total}`,
                      semester: subject.semester,
                      type: subject.subject_type
                    }}
                    onClick={() => setSelectedSubject(subject.code)}
                  />
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default TeacherDashboard;
