import { Settings, LogOut, User, Bell, Check, BookOpen, DollarSign, AlertTriangle, BellRing, BellOff } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import SignedAvatarImage from "@/components/SignedAvatarImage";
import { useProfile } from "@/hooks/useProfile";
import { getInitials, getAvatarColor } from "@/lib/avatar-utils";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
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

interface HeaderProps {
  userName?: string;
  userRole?: 'teacher' | 'student' | 'admin' | 'accountant';
  onLogout?: () => void;
}

const Header = ({ userName = "User", userRole, onLogout }: HeaderProps) => {
  const navigate = useNavigate();
  const { notifications, unreadCount, markAsRead, markAllAsRead, loading, permissionStatus, requestNotificationPermission } = useNotifications();
  const { profile } = useProfile();
  const { toast } = useToast();
  const fallbackName = userName?.trim() || "User";
  const avatarFallback = getInitials(fallbackName);
  const { background: avatarBg, text: avatarText } = getAvatarColor(fallbackName);

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    if (granted) {
      toast({
        title: "Notifications Enabled! 🔔",
        description: "You will now receive desktop notifications.",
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
      case 'class_reminder': return <BookOpen className="w-4 h-4 text-primary" />;
      case 'fee_reminder': return <DollarSign className="w-4 h-4 text-amber-500" />;
      case 'result_published': return <Check className="w-4 h-4 text-emerald-500" />;
      case 'attendance_alert': return <AlertTriangle className="w-4 h-4 text-destructive" />;
      default: return <BellRing className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const recentNotifications = notifications.slice(0, 5);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/80 backdrop-blur-xl">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          <Link to="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
            <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-lg">D</span>
            </div>
            <div>
              <h1 className="font-bold text-foreground text-sm">Daffodil Institute</h1>
              <p className="text-xs text-muted-foreground">Assessment System</p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {/* Theme Toggle */}
            <ThemeToggle />
            {/* Notification Permission Button */}
            {permissionStatus !== 'granted' && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={handleEnableNotifications}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-primary/10 hover:bg-primary/20 text-primary text-xs font-medium transition-colors"
                    >
                      <BellOff className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Enable Notifications</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Enable browser notifications</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}

            {/* Notification Bell Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="relative p-2 rounded-full hover:bg-muted transition-colors"
                  aria-label="Notifications"
                >
                  <Bell className="w-5 h-5 text-muted-foreground" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center text-[10px] font-bold text-primary-foreground bg-destructive rounded-full px-1 animate-pulse">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <div className="flex items-center justify-between px-3 py-2 border-b border-border">
                  <span className="font-semibold text-sm">Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-xs text-primary hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <ScrollArea className="max-h-[300px]">
                  {loading ? (
                    <div className="p-4 text-center text-muted-foreground text-sm">
                      Loading...
                    </div>
                  ) : recentNotifications.length === 0 ? (
                    <div className="p-4 text-center text-muted-foreground text-sm">
                      No notifications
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
                        className={`flex items-start gap-3 p-3 hover:bg-muted/50 cursor-pointer border-b border-border/50 last:border-0 ${
                          !notification.is_read ? 'bg-primary/5' : ''
                        }`}
                      >
                        <div className="mt-0.5">
                          {getNotificationIcon(notification.type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm ${!notification.is_read ? 'font-medium' : ''}`}>
                            {notification.title}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {notification.message}
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-1">
                            {formatDistanceToNow(new Date(notification.created_at), {
                              addSuffix: true
                            })}
                          </p>
                        </div>
                        {!notification.is_read && (
                          <div className="w-2 h-2 rounded-full bg-primary mt-1.5" />
                        )}
                      </div>
                    ))
                  )}
                </ScrollArea>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => navigate('/notifications')}
                  className="justify-center text-primary cursor-pointer text-xs"
                >
                  View all notifications
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* User Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted hover:bg-muted/80 transition-colors cursor-pointer">
                  <Avatar className="w-6 h-6">
                    <SignedAvatarImage path={profile?.avatar_url} alt={userName} />
                    <AvatarFallback className="text-[10px]" style={{ backgroundColor: avatarBg, color: avatarText }}>
                      {avatarFallback}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm font-medium text-foreground">{userName}</span>
                  {userRole && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary capitalize font-medium">
                      {userRole}
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem asChild>
                  <Link to="/profile" className="flex items-center gap-2 cursor-pointer">
                    <Settings className="w-4 h-4" />
                    <span>Profile Settings</span>
                  </Link>
                </DropdownMenuItem>
                {onLogout && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem 
                      onClick={onLogout} 
                      className="text-destructive focus:text-destructive cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 mr-2" />
                      <span>Log out</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
