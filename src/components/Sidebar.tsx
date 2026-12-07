import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { getInitials, getAvatarColor } from '@/lib/avatar-utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import dietLogo from '@/assets/diet-logo.jpeg';
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FileWarning,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutGrid,
  LogOut,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';

export type SidebarRole = 'teacher' | 'student' | 'admin' | 'accountant' | 'hod';

interface SidebarProps {
  userRole: SidebarRole;
  userName?: string;
  onLogout?: () => void;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
}

interface NavItem {
  title: string;
  icon: LucideIcon;
  path: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const roleNavGroups: Record<SidebarRole, NavGroup[]> = {
  admin: [
    {
      label: 'Access & Control',
      items: [
        { title: 'Users & Access', icon: Users, path: '/admin?tab=users' },
        { title: 'Role Matrix', icon: KeyRound, path: '/admin?tab=roles' },
        { title: 'Depts & Cohorts', icon: Building2, path: '/admin?tab=structure' },
        { title: 'Approvals Queue', icon: CheckCircle2, path: '/admin?tab=approvals' },
        { title: 'Legacy Review', icon: FileWarning, path: '/admin?tab=legacy-mappings' },
        { title: 'Inst. Settings', icon: Settings, path: '/admin?tab=settings' },
      ],
    },
    {
      label: 'Academics',
      items: [
        { title: 'Faculty', icon: UserCheck, path: '/admin?tab=teachers' },
        { title: 'Students', icon: GraduationCap, path: '/admin?tab=students' },
        { title: 'Subjects', icon: BookOpen, path: '/subjects' },
        { title: 'Assignments', icon: Layers, path: '/teacher-assignment' },
        { title: 'Class Routine', icon: CalendarDays, path: '/routine' },
        { title: 'Attendance', icon: ClipboardCheck, path: '/attendance' },
        { title: 'Coursework', icon: ClipboardList, path: '/coursework' },
        { title: 'Course Materials', icon: BookOpen, path: '/materials' },
        { title: 'Assessment Marks', icon: FileSpreadsheet, path: '/assessment-marks' },
        { title: 'Examinations', icon: Award, path: '/examinations' },
        { title: 'Results & Transcripts', icon: Award, path: '/result-sheet' },
        { title: 'Reports & Analytics', icon: BarChart3, path: '/teacher-performance' },
      ],
    },
    {
      label: 'Operations & System',
      items: [
        { title: 'Accounts Console', icon: Wallet, path: '/accounts' },
        { title: 'Fee Policies', icon: SlidersHorizontal, path: '/accounts/fee-structure' },
        { title: 'Announcements', icon: Megaphone, path: '/admin?tab=notifications' },
        { title: 'Audit & Logs', icon: Activity, path: '/activity-logs' },
        { title: 'Realtime Audit', icon: ShieldCheck, path: '/admin?tab=realtime-audit' },
        { title: 'Recycle Bin', icon: Trash2, path: '/admin?tab=recycle-bin' },
      ],
    },
  ],
  teacher: [
    {
      label: 'Teaching',
      items: [
        { title: 'Overview', icon: LayoutGrid, path: '/teacher' },
        { title: 'Attendance', icon: ClipboardCheck, path: '/attendance' },
        { title: 'Coursework', icon: ClipboardList, path: '/coursework' },
        { title: 'Materials', icon: BookOpen, path: '/materials' },
        { title: 'Assessment Marks', icon: FileSpreadsheet, path: '/assessment-marks' },
        { title: 'Examinations', icon: Award, path: '/examinations' },
        { title: 'Results & Grades', icon: Award, path: '/result-sheet' },
      ],
    },
    {
      label: 'Academics',
      items: [
        { title: 'Students', icon: GraduationCap, path: '/student-list' },
        { title: 'Class Routine', icon: CalendarDays, path: '/routine' },
        { title: 'Subject Catalog', icon: BookOpen, path: '/subjects' },
        { title: 'Reports & Analytics', icon: BarChart3, path: '/teacher-performance' },
      ],
    },
  ],
  hod: [
    {
      label: 'Department Oversight',
      items: [
        { title: 'HOD Portal', icon: LayoutGrid, path: '/hod' },
        { title: 'Allocations & Workload', icon: Layers, path: '/teacher-assignment' },
        { title: 'Class Routine', icon: CalendarDays, path: '/routine' },
        { title: 'Attendance Reports', icon: ClipboardCheck, path: '/attendance' },
        { title: 'Coursework Monitor', icon: ClipboardList, path: '/coursework' },
        { title: 'Materials Monitor', icon: BookOpen, path: '/materials' },
        { title: 'Assessment Marks', icon: FileSpreadsheet, path: '/assessment-marks' },
        { title: 'Examinations', icon: Award, path: '/examinations' },
        { title: 'Reports & Analytics', icon: BarChart3, path: '/teacher-performance' },
        { title: 'Students', icon: GraduationCap, path: '/student-list' },
        { title: 'Faculty', icon: UserCheck, path: '/teacher-list' },
        { title: 'Subject Catalog', icon: BookOpen, path: '/subjects' },
        { title: 'Results & Grades', icon: Award, path: '/result-sheet' },
      ],
    },
  ],
  student: [
    {
      label: 'Academics',
      items: [
        { title: 'Overview', icon: LayoutGrid, path: '/student' },
        { title: 'Class Routine', icon: CalendarDays, path: '/student?tab=routine' },
        { title: 'Attendance', icon: ClipboardCheck, path: '/student?tab=attendance' },
        { title: 'Assignments', icon: ClipboardList, path: '/coursework' },
        { title: 'Course Materials', icon: BookOpen, path: '/materials' },
        { title: 'Assessment Marks', icon: Award, path: '/student?tab=marks' },
        { title: 'Exams & Admit Card', icon: FileSpreadsheet, path: '/examinations' },
        { title: 'Published Results', icon: Award, path: '/result-sheet' },
      ],
    },
    {
      label: 'Campus & Account',
      items: [
        { title: 'Notices & Alerts', icon: Megaphone, path: '/student?tab=notices' },
        { title: 'Fees & Dues', icon: CreditCard, path: '/student?tab=fees' },
        { title: 'Academic Profile', icon: UserCheck, path: '/profile' },
        { title: 'Scholarship Calc', icon: Calculator, path: '/scholarship-calculator' },
      ],
    },
  ],
  accountant: [
    {
      label: 'Billing & Dues',
      items: [
        { title: 'Accounts Console', icon: Wallet, path: '/accounts' },
        { title: 'Fee Management', icon: Receipt, path: '/fee-management' },
        { title: 'Payment Entry', icon: CreditCard, path: '/payment-entry' },
        { title: 'Custom Invoices', icon: FileText, path: '/accounts/custom-invoices' },
        { title: 'Batch Fee Setup', icon: Layers, path: '/batch-fee-declaration' },
        { title: 'Fee Policies (View)', icon: SlidersHorizontal, path: '/accounts/fee-structure' },
      ],
    },
    {
      label: 'Reporting',
      items: [
        { title: 'General Ledger', icon: BookOpen, path: '/ledger' },
        { title: 'Financial Reports', icon: BarChart3, path: '/financial-reports' },
        { title: 'Activity Logs', icon: Activity, path: '/activity-logs' },
      ],
    },
  ],
};

const getRoleLabel = (role: SidebarRole) => {
  switch (role) {
    case 'teacher':
      return 'Faculty';
    case 'hod':
      return 'Dept. Head (HOD)';
    case 'student':
      return 'Student';
    case 'admin':
      return 'Administrator';
    case 'accountant':
      return 'Accounts';
    default:
      return 'Member';
  }
};

const Sidebar = ({
  userRole,
  userName,
  onLogout,
  collapsed: controlledCollapsed,
  onCollapsedChange,
  mobileOpen = false,
  onMobileOpenChange,
}: SidebarProps) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const collapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;
  const setCollapsed = (next: boolean) => {
    if (onCollapsedChange) onCollapsedChange(next);
    else setInternalCollapsed(next);
  };

  const navigate = useNavigate();
  const location = useLocation();

  const currentGroups = roleNavGroups[userRole] || roleNavGroups.teacher;
  const currentSearchParams = new URLSearchParams(location.search);
  const currentTab = currentSearchParams.get('tab');

  const isItemActive = (itemPath: string) => {
    const [basePath, query] = itemPath.split('?');
    if (location.pathname !== basePath) return false;
    if (!query) {
      if (basePath === '/student') {
        return !currentTab || currentTab === 'overview';
      }
      return true;
    }
    const itemTab = new URLSearchParams(query).get('tab');
    if (!currentTab && itemTab === 'users') return true;
    return currentTab === itemTab;
  };

  const handleNav = (path: string) => {
    navigate(path);
    onMobileOpenChange?.(false);
  };

  const { background: avatarBg, text: avatarText } = getAvatarColor(userName ?? 'User');

  const renderSidebarBody = (isMobile = false) => {
    const isCompact = !isMobile && collapsed;

    return (
      <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground select-none">
        {/* Top Brand Bar */}
        <div
          className={cn(
            'flex h-14 items-center border-b border-sidebar-border px-3.5 shrink-0',
            isCompact ? 'justify-center px-2' : 'justify-between'
          )}
        >
          <button
            type="button"
            onClick={() => handleNav('/')}
            className={cn(
              'flex items-center gap-2.5 min-w-0 rounded-lg py-1 transition-opacity hover:opacity-80',
              isCompact && 'justify-center'
            )}
          >
            <img
              src={dietLogo}
              alt="DIET Logo"
              className="h-7 w-7 rounded-md object-cover shrink-0 ring-1 ring-border/80"
            />
            {!isCompact && (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-display text-sm font-bold tracking-tight text-foreground">
                  DIET
                </span>
                <span className="text-[10px] font-mono font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                  OS
                </span>
              </div>
            )}
          </button>

          {isMobile ? (
            <button
              type="button"
              onClick={() => onMobileOpenChange?.(false)}
              className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed */}
        {isCompact && (
          <div className="px-2 pt-2.5 flex justify-center">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        )}

        {/* Navigation Groups */}
        <ScrollArea className="flex-1 px-2.5 py-3">
          <nav className="space-y-5">
            {currentGroups.map((group) => (
              <div key={group.label} className="space-y-1">
                {!isCompact && (
                  <p className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground/75">
                    {group.label}
                  </p>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = isItemActive(item.path);
                    const Icon = item.icon;

                    const btn = (
                      <button
                        key={item.path}
                        type="button"
                        onClick={() => handleNav(item.path)}
                        className={cn(
                          'group relative w-full flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-all duration-150',
                          isCompact ? 'h-9 justify-center px-0' : 'h-8 px-2.5',
                          active
                            ? 'bg-primary/[0.09] text-primary font-semibold'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                        )}
                      >
                        {active && !isCompact && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-primary" />
                        )}
                        <Icon
                          className={cn(
                            'h-4 w-4 shrink-0 transition-colors',
                            active
                              ? 'text-primary'
                              : 'text-muted-foreground/80 group-hover:text-foreground'
                          )}
                          strokeWidth={1.75}
                        />
                        {!isCompact && <span className="truncate">{item.title}</span>}
                      </button>
                    );

                    if (isCompact) {
                      return (
                        <Tooltip key={item.path} delayDuration={120}>
                          <TooltipTrigger asChild>{btn}</TooltipTrigger>
                          <TooltipContent side="right" className="text-xs font-medium">
                            {item.title}
                          </TooltipContent>
                        </Tooltip>
                      );
                    }

                    return btn;
                  })}
                </div>
              </div>
            ))}
          </nav>
        </ScrollArea>

        {/* Compact Account Footer */}
        <div className="border-t border-sidebar-border p-2.5 shrink-0">
          {isCompact ? (
            <div className="flex flex-col items-center gap-1.5">
              <Tooltip delayDuration={120}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => handleNav('/notification-settings')}
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    aria-label="Settings"
                  >
                    <Settings className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" className="text-xs">
                  Settings
                </TooltipContent>
              </Tooltip>
              {onLogout && (
                <Tooltip delayDuration={120}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={onLogout}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      aria-label="Sign out"
                    >
                      <LogOut className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="text-xs">
                    Sign out
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 bg-muted/40 border border-border/50">
              <button
                type="button"
                onClick={() => handleNav('/profile')}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left hover:opacity-80 transition-opacity"
              >
                <div
                  className="h-7 w-7 rounded-full flex items-center justify-center shrink-0 font-semibold text-[11px]"
                  style={{ backgroundColor: avatarBg, color: avatarText }}
                >
                  {getInitials(userName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground truncate leading-tight">
                    {userName || 'User'}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate leading-tight">
                    {getRoleLabel(userRole)}
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNav('/notification-settings')}
                  className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background transition-colors"
                  title="Settings"
                  aria-label="Settings"
                >
                  <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    title="Sign out"
                    aria-label="Sign out"
                  >
                    <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:block print:hidden fixed left-0 top-0 z-40 h-screen border-r border-sidebar-border transition-[width] duration-200 ease-framer',
          collapsed ? 'w-[68px]' : 'w-[248px]'
        )}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs animate-fade-in"
            onClick={() => onMobileOpenChange?.(false)}
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full border-r border-sidebar-border shadow-elevated">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}
    </>
  );
};

export default Sidebar;
