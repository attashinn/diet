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
  Activity,
  Calendar,
  TrendingUp,
  FileSpreadsheet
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
}

const roleNavMap: Record<'admin' | 'teacher' | 'student' | 'accountant', NavItem[]> = {
  admin: [
    { title: 'Admin Overview', icon: Shield, path: '/admin' },
    { title: 'Faculty & Teachers', icon: UsersRound, path: '/admin?tab=teachers' },
    { title: 'Students Directory', icon: Users, path: '/admin?tab=students' },
    { title: 'Subject Catalog', icon: BookOpen, path: '/subjects' },
    { title: 'Teacher Assignment', icon: GraduationCap, path: '/teacher-assignment' },
    { title: 'Class Routine', icon: Calendar, path: '/routine' },
    { title: 'Fee Structure & Policy', icon: CreditCard, path: '/accounts/fee-structure' },
    { title: 'Activity Audit Logs', icon: Activity, path: '/activity-logs' },
  ],
  teacher: [
    { title: 'Teacher Dashboard', icon: LayoutDashboard, path: '/teacher' },
    { title: 'Class Attendance', icon: ClipboardCheck, path: '/attendance' },
    { title: 'Continuous Assessment', icon: FileText, path: '/assessment-marks' },
    { title: 'Result & Grades', icon: Award, path: '/result-sheet' },
    { title: 'Student Directory', icon: Users, path: '/student-list' },
    { title: 'Class Routine', icon: Calendar, path: '/routine' },
    { title: 'Subject Catalog', icon: BookOpen, path: '/subjects' },
    { title: 'My Performance', icon: TrendingUp, path: '/teacher-performance' },
  ],
  student: [
    { title: 'Student Dashboard', icon: LayoutDashboard, path: '/student' },
    { title: 'Results & Marks', icon: Award, path: '/result-sheet' },
    { title: 'Class Routine', icon: Calendar, path: '/routine' },
    { title: 'Scholarship Calc', icon: BarChart3, path: '/scholarship-calculator' },
  ],
  accountant: [
    { title: 'Accounts Dashboard', icon: DollarSign, path: '/accounts' },
    { title: 'Fee Management', icon: CreditCard, path: '/fee-management' },
    { title: 'Payment Entry', icon: Receipt, path: '/payment-entry' },
    { title: 'Custom Invoices', icon: FileSpreadsheet, path: '/accounts/custom-invoices' },
    { title: 'Batch Fee Declaration', icon: Users, path: '/batch-fee-declaration' },
    { title: 'General Ledger', icon: BookOpen, path: '/ledger' },
    { title: 'Financial Reports', icon: BarChart3, path: '/financial-reports' },
  ]
};

const Sidebar = ({ userRole, userName, onLogout }: SidebarProps) => {
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const currentNavItems = roleNavMap[userRole] || roleNavMap.teacher;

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
        "fixed left-0 top-0 z-40 h-screen border-r border-slate-200 bg-white transition-all duration-300 shadow-sm",
        collapsed ? "w-[70px]" : "w-[260px]"
      )}
    >
      <div className="flex h-full flex-col">
        {/* Header with DIET Logo and Institute Name */}
        <div className="flex h-20 items-center border-b border-slate-100 px-4">
          <div className="flex items-center gap-3 overflow-hidden cursor-pointer" onClick={() => navigate('/')}>
            <img 
              src={dietLogo} 
              alt="DIET Logo" 
              className="h-10 w-10 rounded-lg object-contain shrink-0 border border-slate-200"
            />
            {!collapsed && (
              <div className="flex flex-col overflow-hidden">
                <h1 className="text-sm font-bold text-slate-900 truncate tracking-tight">
                  DIET
                </h1>
                <p className="text-[11px] text-slate-500 truncate font-medium">
                  Daffodil Institute of Eng. & Tech.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* User Info Card */}
        {!collapsed && (
          <div className="border-b border-slate-100 p-4 bg-slate-50/50">
            <div className="flex items-center gap-3">
              {(() => {
                const { background, text } = getAvatarColor(userName ?? '');
                return (
                  <div
                    className="h-9 w-9 rounded-full flex items-center justify-center shrink-0 shadow-sm font-semibold text-sm"
                    style={{ backgroundColor: background, color: text }}
                  >
                    {getInitials(userName)}
                  </div>
                );
              })()}
              <div className="flex-1 overflow-hidden">
                <p className="text-sm font-semibold text-slate-800 truncate">
                  {userName || 'User'}
                </p>
                <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium bg-primary/10 text-primary rounded capitalize">
                  {getRoleLabel(userRole)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Items */}
        <ScrollArea className="flex-1 px-3 py-4">
          <nav className="space-y-1">
            {currentNavItems.map((item) => {
              const isActive = location.pathname === item.path;
              const Icon = item.icon;
              
              return (
                <Button
                  key={item.path}
                  variant="ghost"
                  className={cn(
                    "w-full justify-start gap-3 h-10 text-sm font-medium transition-colors",
                    collapsed && "justify-center px-2",
                    isActive 
                      ? "bg-primary text-primary-foreground font-semibold hover:bg-primary/95 hover:text-primary-foreground shadow-sm" 
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  )}
                  onClick={() => navigate(item.path)}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-primary-foreground" : "text-slate-500")} />
                  {!collapsed && <span className="truncate">{item.title}</span>}
                </Button>
              );
            })}
          </nav>
        </ScrollArea>

        {/* Footer Actions */}
        <div className="border-t border-slate-100 p-3 space-y-1 bg-slate-50/40">
          <Button
            variant="ghost"
            className={cn(
              "w-full justify-start gap-3 h-9 text-sm text-slate-600 hover:text-slate-900 hover:bg-slate-100",
              collapsed && "justify-center px-2"
            )}
            onClick={() => navigate('/notification-settings')}
          >
            <Settings className="h-4 w-4 shrink-0 text-slate-500" />
            {!collapsed && <span>Settings</span>}
          </Button>
          
          {onLogout && (
            <Button
              variant="ghost"
              className={cn(
                "w-full justify-start gap-3 h-9 text-sm text-red-600 hover:text-red-700 hover:bg-red-50",
                collapsed && "justify-center px-2"
              )}
              onClick={onLogout}
            >
              <LogOut className="h-4 w-4 shrink-0 text-red-500" />
              {!collapsed && <span>Logout</span>}
            </Button>
          )}
        </div>

        {/* Collapse Toggle */}
        <Button
          variant="outline"
          size="icon"
          className="absolute -right-3.5 top-24 h-7 w-7 rounded-full border border-slate-200 bg-white shadow-sm hover:bg-slate-50 text-slate-600 z-50"
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>
    </aside>
  );
};

export default Sidebar;
