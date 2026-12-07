import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  BookOpen,
  Check,
  ChevronRight,
  DollarSign,
  LogOut,
  Menu,
  Settings,
  User,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import SignedAvatarImage from "@/components/SignedAvatarImage";
import { useProfile } from "@/hooks/useProfile";
import { getInitials, getAvatarColor } from "@/lib/avatar-utils";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useNotifications } from "@/hooks/useNotifications";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDistanceToNow } from "date-fns";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import dietLogo from "@/assets/diet-logo.jpeg";

interface HeaderProps {
  userName?: string;
  userRole?: 'teacher' | 'student' | 'admin' | 'accountant' | 'hod';
  onLogout?: () => void;
  inShell?: boolean;
  onOpenMobileMenu?: () => void;
}

const routeTitles: Record<string, string> = {
  '/admin': 'Admin Console',
  '/teacher': 'Teacher Workspace',
  '/hod': 'Department Head Portal',
  '/student': 'Student Portal',
  '/accounts': 'Accounts Console',
  '/accounts/fee-structure': 'Fee Policies',
  '/accounts/custom-invoices': 'Custom Invoices',
  '/subjects': 'Subject Catalog',
  '/teacher-assignment': 'Teacher Assignments',
  '/routine': 'Class Routine',
  '/attendance': 'Daily Attendance',
  '/coursework': 'Coursework & Assignments',
  '/materials': 'Course Materials',
  '/assessment-marks': 'Assessment Marks',
  '/examinations': 'Examination & Result Management',
  '/result-sheet': 'Results & Grades',
  '/student-list': 'Student Directory',
  '/student-registration': 'Student Registration',
  '/teacher-list': 'Faculty Directory',
  '/teacher-registration': 'Faculty Registration',
  '/teacher-performance': 'Reports & Academic Analytics',
  '/fee-management': 'Fee Management',
  '/payment-entry': 'Payment Entry',
  '/batch-fee-declaration': 'Batch Fee Declaration',
  '/ledger': 'General Ledger',
  '/financial-reports': 'Financial Reports',
  '/activity-logs': 'Audit & Activity Logs',
  '/notifications': 'Notifications',
  '/notification-settings': 'Settings',
  '/profile': 'Profile',
  '/scholarship-calculator': 'Scholarship Calculator',
};

const adminTabLabels: Record<string, string> = {
  users: 'Users & Access',
  roles: 'Role Matrix',
  structure: 'Depts & Cohorts',
  teachers: 'Faculty Directory',
  students: 'Student Directory',
  subjects: 'Subjects',
  approvals: 'Approvals Queue',
  'legacy-mappings': 'Legacy Review',
  settings: 'Institutional Settings',
  notifications: 'Announcements',
  'recycle-bin': 'Recycle Bin',
  'activity-log': 'Activity Log',
  'realtime-audit': 'Realtime Audit',
};

const Header = ({
  userName = "User",
  userRole,
  onLogout,
  inShell = false,
  onOpenMobileMenu,
}: HeaderProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    loading,
    permissionStatus,
    requestNotificationPermission,
  } = useNotifications();
  const { profile } = useProfile();
  const { toast } = useToast();

  const fallbackName = userName?.trim() || "User";
  const avatarFallback = getInitials(fallbackName);
  const { background: avatarBg, text: avatarText } = getAvatarColor(fallbackName);

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    if (granted) {
      toast({
        title: "Notifications Enabled",
        description: "You will now receive browser notifications.",
      });
    } else {
      toast({
        title: "Notifications Blocked",
        description: "Please allow notifications from your browser settings.",
        variant: "destructive",
      });
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'class_reminder':
        return <BookOpen className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />;
      case 'fee_reminder':
        return <DollarSign className="w-3.5 h-3.5 text-amber-500" strokeWidth={1.75} />;
      case 'result_published':
        return <Check className="w-3.5 h-3.5 text-emerald-500" strokeWidth={1.75} />;
      case 'attendance_alert':
        return <AlertTriangle className="w-3.5 h-3.5 text-destructive" strokeWidth={1.75} />;
      default:
        return <BellRing className="w-3.5 h-3.5 text-muted-foreground" strokeWidth={1.75} />;
    }
  };

  const currentTab = new URLSearchParams(location.search).get('tab');
  const baseTitle = routeTitles[location.pathname] || 'Workspace';
  const subTitle = location.pathname === '/admin' && currentTab ? adminTabLabels[currentTab] : null;
  const recentNotifications = notifications.slice(0, 5);

  return (
    <header className="sticky top-0 z-30 h-14 w-full border-b border-border/70 bg-background/80 backdrop-blur-md print:hidden">
      <div className="flex h-full items-center justify-between px-4 sm:px-6 max-w-[1440px] mx-auto">
        {/* Left: Breadcrumb / Mobile Trigger */}
        <div className="flex items-center gap-3 min-w-0">
          {inShell ? (
            <>
              <button
                type="button"
                onClick={onOpenMobileMenu}
                className="lg:hidden h-8 w-8 rounded-lg border border-border/70 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
                <Link
                  to="/"
                  className="text-muted-foreground hover:text-foreground transition-colors font-medium shrink-0"
                >
                  DIET
                </Link>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
                <span
                  className={
                    subTitle
                      ? "text-muted-foreground font-medium truncate"
                      : "text-foreground font-medium truncate"
                  }
                >
                  {baseTitle}
                </span>
                {subTitle && (
                  <>
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
                    <span className="text-foreground font-medium truncate">{subTitle}</span>
                  </>
                )}
              </nav>
            </>
          ) : (
            <Link to="/" className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
              <img
                src={dietLogo}
                alt="DIET Logo"
                className="w-7 h-7 rounded-md object-cover ring-1 ring-border/70"
              />
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-foreground text-sm tracking-tight">
                  DIET
                </span>
                <span className="hidden sm:inline text-xs text-muted-foreground">
                  Academic Management
                </span>
              </div>
            </Link>
          )}
        </div>

        {/* Right: Utilities */}
        <div className="flex items-center gap-2">
          {permissionStatus === 'default' && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={handleEnableNotifications}
                    className="hidden sm:flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border/70 bg-background/60 hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-medium transition-colors"
                  >
                    <BellOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Enable alerts</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="text-xs">Enable browser notifications</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}

          {/* Notification Bell Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="relative h-8 w-8 rounded-lg border border-border/70 bg-background/60 hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" strokeWidth={1.75} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] flex items-center justify-center text-[10px] font-semibold text-primary-foreground bg-primary rounded-full px-1 tabular-nums">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80">
              <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                <span className="font-semibold text-xs">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllAsRead}
                    className="text-xs text-primary hover:underline font-medium"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <ScrollArea className="max-h-[300px]">
                {loading ? (
                  <div className="p-4 text-center text-muted-foreground text-xs">Loading...</div>
                ) : recentNotifications.length === 0 ? (
                  <div className="p-6 text-center text-muted-foreground text-xs">
                    You're all caught up
                  </div>
                ) : (
                  recentNotifications.map((notification) => (
                    <div
                      key={notification.id}
                      onClick={() => {
                        if (!notification.is_read) {
                          markAsRead(notification.id);
                        }
                      }}
                      className={`flex items-start gap-2.5 p-3 hover:bg-muted/50 cursor-pointer border-b border-border/50 last:border-0 ${
                        !notification.is_read ? 'bg-primary/[0.04]' : ''
                      }`}
                    >
                      <div className="mt-0.5 shrink-0">{getNotificationIcon(notification.type)}</div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs ${!notification.is_read ? 'font-semibold text-foreground' : 'text-foreground/90'}`}>
                          {notification.title}
                        </p>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          {notification.message}
                        </p>
                        <p className="text-[10px] text-muted-foreground/80 mt-1">
                          {formatDistanceToNow(new Date(notification.created_at), {
                            addSuffix: true,
                          })}
                        </p>
                      </div>
                      {!notification.is_read && (
                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                      )}
                    </div>
                  ))
                )}
              </ScrollArea>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => navigate('/notifications')}
                className="justify-center text-primary cursor-pointer text-xs font-medium"
              >
                View all notifications
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* User Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-2 h-8 pl-1.5 pr-2.5 rounded-lg border border-border/70 bg-background/60 hover:bg-muted transition-colors cursor-pointer"
              >
                <Avatar className="w-5 h-5">
                  <SignedAvatarImage path={profile?.avatar_url} alt={userName} />
                  <AvatarFallback
                    className="text-[10px] font-semibold"
                    style={{ backgroundColor: avatarBg, color: avatarText }}
                  >
                    {avatarFallback}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden sm:inline text-xs font-medium text-foreground max-w-[120px] truncate">
                  {userName}
                </span>
                {userRole && (
                  <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-muted-foreground capitalize">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {userRole}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem asChild>
                <Link to="/profile" className="flex items-center gap-2 cursor-pointer text-xs">
                  <User className="w-3.5 h-3.5 text-muted-foreground" strokeWidth={1.75} />
                  <span>Profile</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/notification-settings" className="flex items-center gap-2 cursor-pointer text-xs">
                  <Settings className="w-3.5 h-3.5 text-muted-foreground" strokeWidth={1.75} />
                  <span>Preferences</span>
                </Link>
              </DropdownMenuItem>
              {onLogout && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={onLogout}
                    className="text-destructive focus:text-destructive cursor-pointer text-xs"
                  >
                    <LogOut className="w-3.5 h-3.5 mr-2" strokeWidth={1.75} />
                    <span>Sign out</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};

export default Header;
