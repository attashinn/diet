import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { getInitials, getAvatarColor } from '@/lib/avatar-utils';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import dietLogo from '@/assets/diet-logo.jpeg';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  ClipboardCheck,
  FileText,
  CreditCard,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  UserPlus,
  UsersRound,
  Award,
  Receipt,
  BarChart3,
  Shield,
  Bell,
  DollarSign,
  Activity
} from 'lucide-react';

interface SidebarProps {
  userRole: 'teacher' | 'student' | 'admin' | 'accountant';
  userName?: string;
  onLogout?: () => void;
}

interface NavItem {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  path: string;
  roles: string[];
}

const navItems: NavItem[] = [
  { title: 'Admin Panel', icon: Shield, path: '/admin', roles: ['admin'] },
  { title: 'Teacher Dashboard', icon: LayoutDashboard, path: '/teacher', roles: ['teacher', 'admin'] },
  { title: 'Student Dashboard', icon: LayoutDashboard, path: '/student', roles: ['student'] },
  { title: 'Student Directory', icon: Users, path: '/student-list', roles: ['teacher', 'admin'] },
  { title: 'Teacher Directory', icon: UsersRound, path: '/teacher-list', roles: ['teacher', 'admin'] },
  { title: 'Teacher Registration', icon: UserPlus, path: '/teacher-registration', roles: ['admin'] },
  { title: 'Subject Catalog', icon: BookOpen, path: '/subjects', roles: ['teacher', 'admin'] },
  { title: 'Teacher Assignment', icon: GraduationCap, path: '/teacher-assignment', roles: ['teacher', 'admin'] },
  { title: 'Attendance', icon: ClipboardCheck, path: '/attendance', roles: ['teacher', 'admin'] },
  { title: 'Assessment Marks', icon: FileText, path: '/assessment-marks', roles: ['teacher', 'admin'] },
  { title: 'Result Sheet', icon: Award, path: '/result-sheet', roles: ['teacher', 'admin', 'student'] },
  { title: 'Accounts Dashboard', icon: DollarSign, path: '/accounts', roles: ['admin', 'accountant'] },
  { title: 'Activity Logs', icon: Activity, path: '/activity-logs', roles: ['admin', 'accountant'] },
  { title: 'Fee Structure & Policy', icon: Settings, path: '/accounts/fee-structure', roles: ['admin'] },
  { title: 'Custom Invoices', icon: Receipt, path: '/accounts/custom-invoices', roles: ['admin', 'accountant'] },
  { title: 'Fee Configuration', icon: CreditCard, path: '/fee-management', roles: ['admin', 'accountant'] },
  { title: 'Batch Fee Declaration', icon: Users, path: '/batch-fee-declaration', roles: ['admin', 'accountant'] },
  { title: 'Payment Entry', icon: Receipt, path: '/payment-entry', roles: ['accountant', 'admin'] },
  { title: 'Ledger Management', icon: DollarSign, path: '/ledger', roles: ['accountant', 'admin'] },
  { title: 'Financial Reports', icon: BarChart3, path: '/financial-reports', roles: ['accountant', 'admin'] },
  { title: 'Notification Settings', icon: Bell, path: '/notification-settings', roles: ['teacher', 'student', 'admin', 'accountant'] },
];

const Sidebar = ({ userRole, userName, onLogout }: SidebarProps) => {
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const filteredNavItems = navItems.filter(item => item.roles.includes(userRole));

  const getRoleLabel = (role: string) => {
    switch (role) {
      case 'teacher': return 'Teacher';
      case 'student': return 'Student';
      case 'admin': return 'Administrator';
      case 'accountant': return 'Accountant';
      default: return 'User';
    }
  };

  return (
    <aside 
      className={cn(
        "fixed left-0 top-0 z-40 h-screen border-r border-border bg-sidebar transition-all duration-300",
        collapsed ? "w-[70px]" : "w-[260px]"
      )}
    >
      <div className="flex h-full flex-col">
        {/* Header with Logo and Institute Name */}
        <div className="flex h-20 items-center border-b border-sidebar-border px-4">
          <div className="flex items-center gap-3 overflow-hidden">
            <img 
              src={dietLogo} 
              alt="DIET Logo" 
              className="h-11 w-11 rounded-xl object-cover shrink-0"
            />
            {!collapsed && (
              <div className="flex flex-col overflow-hidden">
                <h1 className="text-sm font-bold text-sidebar-foreground truncate">
                  Daffodil Institute
                </h1>
                <p className="text-[11px] text-muted-foreground truncate">
                  Engineering & Technology
                </p>
              </div>
            )}
          </div>
        </div>

        {/* User Info */}
        {!collapsed && (
          <div className="border-b border-sidebar-border p-4">
            <div className="flex items-center gap-3">
              {(() => {
                const { background, text } = getAvatarColor(userName ?? '');
                return (
                  <div
                    className="h-10 w-10 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: background, color: text }}
                  >
                    <span className="font-semibold text-lg">
                      {getInitials(userName)}
                    </span>
                  </div>
                );
              })()}
              <div className="flex-1 overflow-hidden">
                <p className="text-sm font-medium text-sidebar-foreground truncate">
                  {userName || 'User'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {getRoleLabel(userRole)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation */}
        <ScrollArea className="flex-1 px-3 py-4">
          <nav className="space-y-1">
            {filteredNavItems.map((item) => {
              const isActive = location.pathname === item.path;
              const Icon = item.icon;
              
              return (
                <Button
                  key={item.path}
                  variant="ghost"
                  className={cn(
                    "w-full justify-start gap-3 h-10 text-sm",
                    collapsed && "justify-center px-2",
                    isActive && "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                  )}
                  onClick={() => navigate(item.path)}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", isActive && "text-primary")} />
                  {!collapsed && <span className="truncate">{item.title}</span>}
                </Button>
              );
            })}
          </nav>
        </ScrollArea>

        {/* Footer Actions */}
        <div className="border-t border-sidebar-border p-3 space-y-1">
          <Button
            variant="ghost"
            className={cn(
              "w-full justify-start gap-3 h-10 text-sm",
              collapsed && "justify-center px-2"
            )}
            onClick={() => navigate('/notification-settings')}
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Settings</span>}
          </Button>
          
          {onLogout && (
            <Button
              variant="ghost"
              className={cn(
                "w-full justify-start gap-3 h-10 text-sm text-destructive hover:text-destructive hover:bg-destructive/10",
                collapsed && "justify-center px-2"
              )}
              onClick={onLogout}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!collapsed && <span>Logout</span>}
            </Button>
          )}
        </div>

        {/* Collapse Toggle */}
        <Button
          variant="ghost"
          size="icon"
          className="absolute -right-4 top-24 h-8 w-8 rounded-full border border-border bg-background shadow-sm hover:bg-muted"
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>
    </aside>
  );
};

export default Sidebar;
