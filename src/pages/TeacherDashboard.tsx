import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Users, BookOpen, ClipboardCheck, FileText, ChevronRight, Building2, UserPlus, Award, UsersRound, CreditCard, Receipt, BarChart3, Calendar, TrendingUp, Bell, Calculator } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import StatCard from "@/components/StatCard";
import SubjectCard from "@/components/SubjectCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useSubjects } from "@/hooks/useSubjects";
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

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const stats = [
    { title: "Total Students", value: "32", icon: Users, color: 'primary' as const },
    { title: "Active Subjects", value: subjects.length.toString(), icon: BookOpen, color: 'secondary' as const },
    { title: "Today's Attendance", value: "87%", icon: ClipboardCheck, color: 'success' as const },
    { title: "Pending Marks", value: "5", icon: FileText, color: 'warning' as const },
  ];

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Teacher';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Sidebar userRole="teacher" userName={userName} onLogout={handleLogout} />
      
      <div className="ml-[260px] transition-all duration-300">
      <main className="container mx-auto px-6 py-8">
        {/* Welcome Section */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground tracking-tight">Welcome, {userName}!</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>

        {/* Technology and Semester Selection */}
        <div className="glass-card p-6 mb-8 rounded-2xl border border-border/60 shadow-sm">
          <h2 className="text-base font-semibold text-foreground mb-4 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-primary" />
            Technology & Semester Filter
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {stats.map((stat) => (
            <StatCard key={stat.title} {...stat} />
          ))}
        </div>

        {/* Quick Actions */}
        <div className="glass-card p-6 mb-8 rounded-2xl border border-border/60 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-foreground">Quick Actions</h2>
            <span className="text-xs text-muted-foreground">Shortcuts to key portals</span>
          </div>
          
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {[
              { title: 'Take Attendance', icon: ClipboardCheck, path: '/attendance', primary: true },
              { title: 'Enter Marks', icon: FileText, path: '/assessment-marks' },
              { title: 'Result Sheet', icon: Award, path: '/result-sheet' },
              { title: 'Subject Catalog', icon: BookOpen, path: '/subjects' },
              { title: 'Assign Teacher', icon: UserPlus, path: '/teacher-assignment' },
              { title: 'Teacher List', icon: UsersRound, path: '/teacher-list' },
              { title: 'Student List', icon: Users, path: '/student-list' },
              { title: 'Fee Management', icon: CreditCard, path: '/fee-management' },
              { title: 'Payment Entry', icon: Receipt, path: '/payment-entry' },
              { title: 'Financial Reports', icon: BarChart3, path: '/financial-reports' },
              { title: 'Class Routine', icon: Calendar, path: '/routine' },
              { title: 'Performance', icon: TrendingUp, path: '/teacher-performance' },
              { title: 'Scholarship Calc', icon: Calculator, path: '/scholarship-calculator' },
              { title: 'Notifications', icon: Bell, path: '/notifications' },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.title}
                  onClick={() => navigate(action.path)}
                  className={`group relative flex flex-col items-center justify-center p-4 rounded-xl border transition-all text-center gap-2 ${
                    action.primary
                      ? 'bg-primary text-primary-foreground border-primary shadow-sm hover:opacity-95'
                      : 'bg-card hover:bg-accent/40 border-border/70 hover:border-primary/40 text-foreground'
                  }`}
                >
                  <div className={`p-2 rounded-lg transition-transform group-hover:scale-110 ${
                    action.primary ? 'bg-primary-foreground/20' : 'bg-muted text-primary'
                  }`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-medium tracking-tight line-clamp-1">{action.title}</span>
                </button>
              );
            })}
            <div className="flex flex-col justify-center">
              <TeacherNotificationDialog />
            </div>
          </div>
        </div>

        {/* Subject Selection */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-foreground">
              Semester Subjects ({selectedSemester === 1 ? '1st' : selectedSemester === 2 ? '2nd' : selectedSemester === 3 ? '3rd' : `${selectedSemester}th`} Semester • {subjects.length} Subjects)
            </h2>
            <Button variant="ghost" size="sm" className="text-primary text-xs" onClick={() => navigate('/subjects')}>
              View All <ChevronRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
          {subjectsLoading ? (
            <div className="text-center py-8">
              <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
            </div>
          ) : subjects.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground glass-card p-6 rounded-2xl">
              No subjects found for this semester & technology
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

        {/* Recent Activity */}
        <div className="glass-card p-6 rounded-2xl border border-border/60 shadow-sm">
          <h2 className="text-base font-semibold text-foreground mb-4">Recent System Activity</h2>
          <div className="space-y-3">
            {[
              { action: 'Attendance Recorded', subject: 'Computer Application', time: '2 hours ago' },
              { action: 'Midterm Marks Published', subject: 'Mathematics-1', time: 'Yesterday' },
              { action: 'Quiz Evaluation Completed', subject: 'Engineering Drawing', time: '3 days ago' },
            ].map((activity, index) => (
              <div key={index} className="flex items-center justify-between p-3 rounded-xl bg-muted/40 hover:bg-muted/70 transition-colors border border-border/40">
                <div>
                  <p className="font-medium text-sm text-foreground">{activity.action}</p>
                  <p className="text-xs text-muted-foreground">{activity.subject}</p>
                </div>
                <span className="text-xs text-muted-foreground">{activity.time}</span>
              </div>
            ))}
          </div>
        </div>
      </main>
      </div>
    </div>
  );
};

export default TeacherDashboard;
