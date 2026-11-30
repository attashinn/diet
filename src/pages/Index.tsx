import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { GraduationCap, Users, Shield, Calculator, LogIn, ArrowRight, LogOut, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useUserRole } from "@/hooks/useUserRole";
import IndexSkeleton from "@/components/IndexSkeleton";
import ThemeToggle from "@/components/ThemeToggle";
import dietLogo from "@/assets/diet-logo.jpeg";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

const useStats = () => {
  return useQuery({
    queryKey: ["dashboard-stats"],
    queryFn: async () => {
      const [teachers, students, subjects, fees] = await Promise.all([
        supabase.from("teachers").select("id", { count: "exact", head: true }),
        supabase.from("students").select("id", { count: "exact", head: true }),
        supabase.from("subjects").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("student_fees").select("id", { count: "exact", head: true }).eq("status", "pending"),
      ]);
      return {
        teachers: teachers.count ?? 0,
        students: students.count ?? 0,
        subjects: subjects.count ?? 0,
        pendingFees: fees.count ?? 0,
      };
    },
    staleTime: 60000,
  });
};

const Index = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { role, isAdmin, isTeacher, isAccountant, isStudent } = useUserRole(user?.id);
  const [isLoading, setIsLoading] = useState(true);
  const { data: stats } = useStats();

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 800);
    return () => clearTimeout(timer);
  }, []);

  if (isLoading) return <IndexSkeleton />;

  const userName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || '';

  const handleLogout = async () => {
    await signOut();
    navigate('/');
  };

  const handleRoleNav = (path: string) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    navigate(path);
  };

  const roles = [
    {
      title: "Teacher",
      subtitle: "Teacher Portal",
      description: "Attendance, marks entry, and student assessments",
      icon: Users,
      path: "/teacher",
      gradient: "from-[hsl(200,80%,50%)] to-[hsl(220,70%,45%)]",
      stat: stats?.teachers ?? "—",
      statLabel: "Teachers",
    },
    {
      title: "Student",
      subtitle: "Student Portal",
      description: "Check attendance, grades, and class schedules",
      icon: GraduationCap,
      path: "/student",
      gradient: "from-[hsl(150,60%,40%)] to-[hsl(170,50%,35%)]",
      stat: stats?.students ?? "—",
      statLabel: "Students",
    },
    {
      title: "Admin",
      subtitle: "Admin Panel",
      description: "System configuration, users, and institute settings",
      icon: Shield,
      path: "/admin",
      gradient: "from-[hsl(270,60%,50%)] to-[hsl(290,50%,40%)]",
      stat: stats?.subjects ?? "—",
      statLabel: "Subjects",
    },
    {
      title: "Accounts",
      subtitle: "Accounts & Fees",
      description: "Fee management, ledger, and financial reports",
      icon: Calculator,
      path: "/fee-management",
      gradient: "from-[hsl(30,80%,50%)] to-[hsl(15,70%,45%)]",
      stat: stats?.pendingFees ?? "—",
      statLabel: "Pending Fees",
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 relative overflow-hidden">
      {/* Subtle grid background */}
      <div className="absolute inset-0 pointer-events-none" style={{
        backgroundImage: 'linear-gradient(hsl(215 20% 90%) 1px, transparent 1px), linear-gradient(90deg, hsl(215 20% 90%) 1px, transparent 1px)',
        backgroundSize: '48px 48px'
      }} />

      {/* Top Bar */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        {user ? (
          <div className="flex items-center gap-2 bg-card/90 backdrop-blur-sm rounded-full px-4 py-2 border border-border shadow-sm">
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
              <User className="w-4 h-4 text-primary" />
            </div>
            <div className="text-sm">
              <span className="text-foreground font-medium">Logged in as {userName}</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/auth')}
              className="ml-2 text-xs h-7 px-2"
            >
              <LogIn className="w-3.5 h-3.5 mr-1" />
              Switch
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        ) : (
          <Button
            onClick={() => navigate('/auth')}
            size="sm"
            className="rounded-full shadow-sm"
          >
            <LogIn className="w-4 h-4 mr-1.5" />
            Sign In / Login
          </Button>
        )}
        <ThemeToggle />
      </div>

      <div className="relative z-10 flex flex-col items-center justify-center min-h-screen px-4 py-8">
        {/* Header */}
        <header className="text-center mb-10 md:mb-14 animate-fade-in">
          <div className="relative inline-block mb-5 md:mb-6">
            <div className="absolute inset-0 rounded-full bg-primary/20 blur-xl scale-150" />
            <img
              src={dietLogo}
              alt="Institute Logo"
              className="relative w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 lg:w-32 lg:h-32 object-contain rounded-full border-2 border-border/50 shadow-lg"
            />
          </div>
          <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-bold text-foreground mb-2 tracking-tight">
            Daffodil Institute of Engineering & Technology
          </h1>
          <p className="text-base sm:text-lg md:text-xl text-muted-foreground font-medium">
            Academic Assessment & Management System
          </p>
        </header>

        {/* Login Button */}
        {!user && (
          <div className="text-center mb-8 md:mb-12 animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <Button
              onClick={() => navigate('/auth')}
              size="lg"
              className="gradient-primary px-8 py-3 text-base sm:text-lg rounded-xl shadow-lg hover:shadow-xl transition-all duration-300 hover:scale-105"
            >
              <LogIn className="w-5 h-5 mr-2" />
              Sign In / Register
            </Button>
          </div>
        )}

        {/* Role Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 max-w-5xl w-full mx-auto mb-12">
          {roles.map((role, i) => (
            <button
              key={role.path}
              onClick={() => handleRoleNav(role.path)}
              className="animate-slide-up group relative rounded-2xl border border-border/40 bg-card/60 backdrop-blur-xl p-5 sm:p-6 text-left transition-all duration-300 hover:shadow-elevated hover:-translate-y-1.5 hover:border-border/80 overflow-hidden"
              style={{ animationDelay: `${0.1 + i * 0.05}s` }}
            >
              {/* Hover glow */}
              <div className={`absolute inset-0 bg-gradient-to-br ${role.gradient} opacity-0 group-hover:opacity-10 transition-opacity duration-300`} />

              <div className="relative z-10">
                <div className="flex items-center justify-between mb-4">
                  <div className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br ${role.gradient} flex items-center justify-center shadow-md group-hover:scale-110 transition-transform duration-300`}>
                    <role.icon className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
                  </div>
                  <div className="text-center">
                    <span className="text-2xl sm:text-3xl font-bold text-foreground leading-none block">{role.stat}</span>
                    <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5">{role.statLabel}</p>
                  </div>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-foreground mb-0.5">{role.title}</h3>
                <p className="text-xs text-muted-foreground mb-2 font-medium uppercase tracking-wider">{role.subtitle}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{role.description}</p>
                <div className="mt-4 flex items-center text-sm font-medium text-primary group-hover:text-accent transition-colors">
                  <span>Open Portal</span>
                  <ArrowRight className="w-4 h-4 ml-1.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Footer */}
        <footer className="text-center text-xs text-muted-foreground/60 animate-fade-in" style={{ animationDelay: '0.4s' }}>
          <p>© {new Date().getFullYear()} Institute Management System</p>
        </footer>
      </div>
    </div>
  );
};

export default Index;
