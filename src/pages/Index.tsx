import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calculator,
  GraduationCap,
  LogIn,
  LogOut,
  Shield,
  User,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useUserRole } from "@/hooks/useUserRole";
import IndexSkeleton from "@/components/IndexSkeleton";
import dietLogo from "@/assets/diet-logo.jpeg";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

const useStats = (enabled: boolean) => {
  return useQuery({
    queryKey: ["dashboard-stats", enabled],
    enabled,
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
  const { role } = useUserRole(user?.id);
  const [isLoading, setIsLoading] = useState(true);
  const { data: stats } = useStats(Boolean(user));

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 350);
    return () => clearTimeout(timer);
  }, []);

  if (isLoading) return <IndexSkeleton />;

  const userName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "";

  const userHomePath =
    role === "admin" ? "/admin" :
    role === "hod" ? "/hod" :
    role === "teacher" ? "/teacher" :
    role === "student" ? "/student" :
    role === "accountant" ? "/accounts" :
    "/auth";

  const handleLogout = async () => {
    await signOut();
    navigate("/");
  };

  const canEnterPortal = (path: string) => {
    if (!role) return false;
    if (path === "/teacher") return role === "teacher";
    if (path === "/student") return role === "student";
    if (path === "/admin") return role === "admin";
    if (path === "/accounts") return role === "accountant" || role === "admin";
    return false;
  };

  const handleRoleNav = (path: string) => {
    if (!user) {
      navigate("/auth");
      return;
    }
    if (role && !canEnterPortal(path)) {
      navigate("/auth");
      return;
    }
    navigate(path);
  };

  const portals = [
    {
      title: "Faculty",
      subtitle: "Teacher Portal",
      description: "Daily attendance, continuous assessment marks, and class evaluation.",
      icon: Users,
      path: "/teacher",
      stat: stats?.teachers ?? "—",
      statLabel: "Faculty",
    },
    {
      title: "Student",
      subtitle: "Student Portal",
      description: "Academic results, attendance analytics, class routine, and fee dues.",
      icon: GraduationCap,
      path: "/student",
      stat: stats?.students ?? "—",
      statLabel: "Enrolled",
    },
    {
      title: "Admin",
      subtitle: "Control Center",
      description: "System configuration, role access matrix, curriculum, and audit logs.",
      icon: Shield,
      path: "/admin",
      stat: stats?.subjects ?? "—",
      statLabel: "Subjects",
    },
    {
      title: "Accounts",
      subtitle: "Billing & Ledger",
      description: "Tuition billing, payment collection, custom invoices, and ledger reports.",
      icon: Calculator,
      path: "/accounts",
      stat: stats?.pendingFees ?? "—",
      statLabel: "Open Dues",
    },
  ];

  return (
    <div className="min-h-screen bg-background relative overflow-hidden flex flex-col">
      {/* Subtle architectural hairline grid & soft top spotlight */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.45] dark:opacity-[0.18]"
        style={{
          backgroundImage:
            "linear-gradient(hsl(var(--border)) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--border)) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse 80% 60% at 50% 25%, black 35%, transparent 100%)",
        }}
      />
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[780px] h-[360px] pointer-events-none opacity-40 dark:opacity-25 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, hsl(var(--primary) / 0.18) 0%, transparent 70%)",
        }}
      />

      {/* Minimal Top Navigation */}
      <header className="relative z-20 border-b border-border/60 bg-background/70 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src={dietLogo}
              alt="DIET Logo"
              className="w-7 h-7 rounded-md object-cover ring-1 ring-border/80"
            />
            <span className="font-display font-bold text-sm tracking-tight text-foreground">
              DIET
            </span>
            <span className="hidden sm:inline-block text-[11px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
              BTEB 2022
            </span>
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <div className="flex items-center gap-2 rounded-lg border border-border/80 bg-card/80 px-2.5 py-1">
                <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
                  <User className="w-3 h-3 text-primary" strokeWidth={2} />
                </div>
                <span className="text-xs font-medium text-foreground max-w-[140px] truncate">
                  {userName}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate("/auth")}
                  className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Switch
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleLogout}
                  className="h-6 w-6 text-muted-foreground hover:text-destructive"
                  title="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                </Button>
              </div>
            ) : (
              <Button
                onClick={() => navigate("/auth")}
                size="sm"
                className="h-8 px-3.5 text-xs font-medium rounded-lg"
              >
                <LogIn className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.75} />
                Sign In
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Hero + Bento Portal Grid */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-12 sm:py-16">
        <div className="max-w-3xl mx-auto text-center mb-12 animate-fade-in">
          <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/80 px-3 py-1 text-xs font-medium text-muted-foreground mb-5">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Daffodil Institute of Engineering & Technology
          </div>

          <h1 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-foreground leading-[1.12] mb-4">
            Academic Assessment &<br className="hidden sm:inline" /> Institution Operating System
          </h1>

          <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto leading-relaxed">
            Unified workspace for BTEB curriculum, daily attendance, continuous evaluation, and student billing.
          </p>

          <div className="mt-7 flex items-center justify-center gap-3">
            {user && role ? (
              <Button
                onClick={() => navigate(userHomePath)}
                size="lg"
                className="h-10 px-6 text-sm font-medium rounded-lg shadow-sm"
              >
                Continue to Workspace
                <ArrowRight className="w-4 h-4 ml-1.5" strokeWidth={1.75} />
              </Button>
            ) : (
              <Button
                onClick={() => navigate("/auth")}
                size="lg"
                className="h-10 px-6 text-sm font-medium rounded-lg shadow-sm"
              >
                Access Portal
                <ArrowRight className="w-4 h-4 ml-1.5" strokeWidth={1.75} />
              </Button>
            )}
          </div>
        </div>

        {/* Bento Portal Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 max-w-5xl w-full mx-auto">
          {portals.map((portal, i) => {
            const Icon = portal.icon;
            return (
              <button
                key={portal.path}
                type="button"
                onClick={() => handleRoleNav(portal.path)}
                className="animate-slide-up surface-interactive group p-5 text-left flex flex-col justify-between min-h-[200px]"
                style={{ animationDelay: `${0.05 + i * 0.04}s` }}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-5">
                    <div className="h-9 w-9 rounded-lg border border-border/80 bg-muted/50 flex items-center justify-center text-foreground group-hover:border-primary/40 group-hover:bg-primary/[0.08] group-hover:text-primary transition-colors">
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <div className="text-right">
                      <span className="text-lg font-semibold text-foreground tabular-nums leading-none block">
                        {portal.stat}
                      </span>
                      <span className="text-[11px] text-muted-foreground mt-0.5 block">
                        {portal.statLabel}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground mb-1">
                    {portal.subtitle}
                  </p>
                  <h2 className="text-base font-semibold text-foreground tracking-tight mb-1.5">
                    {portal.title}
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {portal.description}
                  </p>
                </div>

                <div className="mt-5 pt-3 border-t border-border/60 flex items-center justify-between text-xs font-medium text-muted-foreground group-hover:text-primary transition-colors">
                  <span>
                    {user && role && !canEnterPortal(portal.path) ? "Switch account" : "Open workspace"}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" strokeWidth={1.75} />
                </div>
              </button>
            );
          })}
        </div>
      </main>

      <footer className="relative z-10 py-5 text-center text-xs text-muted-foreground/70 border-t border-border/40">
        <p>© {new Date().getFullYear()} Daffodil Institute of Engineering & Technology</p>
      </footer>
    </div>
  );
};

export default Index;
