import { ReactNode, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole, AppRole } from '@/hooks/useUserRole';
import { cn } from '@/lib/utils';

interface DashboardLayoutProps {
  children: ReactNode;
}

const DashboardLayout = ({ children }: DashboardLayoutProps) => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { role: fetchedRole, loading: roleLoading } = useUserRole(user?.id);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('diet.sidebarCollapsed') === 'true';
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleCollapsedChange = (next: boolean) => {
    setSidebarCollapsed(next);
    localStorage.setItem('diet.sidebarCollapsed', String(next));
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  if (!authLoading && !user) {
    return null;
  }

  if (authLoading || profileLoading || roleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-muted-foreground">Loading workspace...</p>
        </div>
      </div>
    );
  }

  const userRole: AppRole = fetchedRole || (profile?.role as AppRole) || 'student';
  const userName = profile?.full_name || user?.email?.split('@')[0] || 'User';

  return (
    <div className="min-h-screen w-full bg-background flex flex-col overflow-x-clip">
      <Sidebar
        userRole={userRole}
        userName={userName}
        onLogout={handleLogout}
        collapsed={sidebarCollapsed}
        onCollapsedChange={handleCollapsedChange}
        mobileOpen={mobileOpen}
        onMobileOpenChange={setMobileOpen}
      />

      <div
        className={cn(
          'flex-1 w-full min-w-0 max-w-full flex flex-col overflow-x-clip transition-[padding-left] duration-200 ease-framer print:pl-0',
          sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[248px]'
        )}
      >
        <Header
          userName={userName}
          userRole={userRole}
          onLogout={handleLogout}
          inShell
          onOpenMobileMenu={() => setMobileOpen(true)}
        />
        <main className="flex-1 w-full min-w-0 max-w-[1440px] mx-auto px-4 sm:px-6 py-6 overflow-x-hidden print:p-0 print:max-w-none">
          {children}
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
