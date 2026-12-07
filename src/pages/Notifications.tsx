import { useState, useEffect, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Bell, Check, CheckCheck, ArrowLeft, Clock, CreditCard, BookOpen, AlertTriangle, Settings, Search, Filter, X, Trash2, ChevronLeft, ChevronRight } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useNotifications } from "@/hooks/useNotifications";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";

type NotificationType = 'all' | 'class_reminder' | 'fee_reminder' | 'result_published' | 'attendance_alert' | 'assignment_alert' | 'material_published' | 'general';
type ReadFilter = 'all' | 'read' | 'unread';

const ITEMS_PER_PAGE = 10;

const Notifications = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { toast } = useToast();
  const { 
    notifications, 
    unreadCount, 
    loading, 
    markAsRead, 
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
    requestNotificationPermission 
  } = useNotifications();
  
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<NotificationType>('all');
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);

  // Filter notifications based on search and filters
  const filteredNotifications = useMemo(() => {
    return notifications.filter(notification => {
      const matchesSearch = searchQuery.trim() === '' || 
        notification.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        notification.message.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesType = typeFilter === 'all' || notification.type === typeFilter;
      
      const matchesRead = readFilter === 'all' || 
        (readFilter === 'read' && notification.is_read) ||
        (readFilter === 'unread' && !notification.is_read);
      
      return matchesSearch && matchesType && matchesRead;
    });
  }, [notifications, searchQuery, typeFilter, readFilter]);

  const totalPages = Math.ceil(filteredNotifications.length / ITEMS_PER_PAGE);
  const paginatedNotifications = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredNotifications.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredNotifications, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, typeFilter, readFilter]);

  const hasActiveFilters = searchQuery.trim() !== '' || typeFilter !== 'all' || readFilter !== 'all';

  const clearFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setReadFilter('all');
    setCurrentPage(1);
  };

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if ('Notification' in window) {
      setPermissionGranted(Notification.permission === 'granted');
    }
  }, []);

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    setPermissionGranted(granted);
  };

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'User';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  const getIcon = (type: string) => {
    switch (type) {
      case 'class_reminder': return <Clock className="w-5 h-5 text-primary" />;
      case 'fee_reminder': return <CreditCard className="w-5 h-5 text-amber-500" />;
      case 'result_published': return <BookOpen className="w-5 h-5 text-emerald-600" />;
      case 'attendance_alert': return <AlertTriangle className="w-5 h-5 text-destructive" />;
      case 'assignment_alert': return <BookOpen className="w-5 h-5 text-sky-600" />;
      case 'material_published': return <BookOpen className="w-5 h-5 text-indigo-600" />;
      default: return <Bell className="w-5 h-5 text-muted-foreground" />;
    }
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'class_reminder': return <Badge variant="default">Class</Badge>;
      case 'fee_reminder': return <Badge variant="secondary" className="bg-amber-500/10 text-amber-600">Fee</Badge>;
      case 'result_published': return <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600">Result</Badge>;
      case 'attendance_alert': return <Badge variant="destructive">Attendance</Badge>;
      case 'assignment_alert': return <Badge variant="secondary" className="bg-sky-500/10 text-sky-600">Assignment</Badge>;
      case 'material_published': return <Badge variant="secondary" className="bg-indigo-500/10 text-indigo-600">Material</Badge>;
      default: return <Badge variant="outline">General</Badge>;
    }
  };

  const portalHome =
    profile?.role === 'student'
      ? '/student'
      : profile?.role === 'admin'
      ? '/admin'
      : profile?.role === 'accountant'
      ? '/accounts'
      : '/teacher';

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto">
        {/* Back Button */}
        <Button 
          variant="ghost" 
          className="mb-4" 
          onClick={() => navigate(portalHome)}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        {/* Page Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
              <Bell className="w-8 h-8 text-primary" />
              Notifications & Alerts
            </h1>
            <p className="text-muted-foreground mt-1">
              {unreadCount > 0 ? `${unreadCount} unread message(s)` : 'All messages are read'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <Button variant="outline" onClick={markAllAsRead}>
                <CheckCheck className="w-4 h-4 mr-2" />
                Mark all as read
              </Button>
            )}
            {notifications.length > 0 && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" className="text-destructive hover:text-destructive">
                    <Trash2 className="w-4 h-4 mr-2" />
                    Clear all
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete all notifications?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This action cannot be undone. All notification logs will be permanently deleted.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction 
                      onClick={async () => {
                        const { error } = await deleteAllNotifications();
                        if (error) {
                          toast({
                            title: "Error",
                            description: "Failed to clear notifications",
                            variant: "destructive"
                          });
                        } else {
                          toast({
                            title: "Success",
                            description: "All notifications cleared"
                          });
                        }
                      }}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Delete All
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <Link to="/notification-settings">
              <Button variant="outline" size="icon">
                <Settings className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Search and Filter Section */}
        <Card className="mb-6">
          <CardContent className="p-4 space-y-4">
            {/* Search Input */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search alerts by title or content..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
              {searchQuery && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0"
                  onClick={() => setSearchQuery('')}
                >
                  <X className="w-3 h-3" />
                </Button>
              )}
            </div>

            {/* Filter Options */}
            <div className="flex flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Filter:</span>
              </div>
              
              {/* Type Filter */}
              <Select value={typeFilter} onValueChange={(value: NotificationType) => setTypeFilter(value)}>
                <SelectTrigger className="w-[170px] h-9">
                  <SelectValue placeholder="Alert Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Alert Types</SelectItem>
                  <SelectItem value="class_reminder">Class Reminders</SelectItem>
                  <SelectItem value="fee_reminder">Fee & Billing</SelectItem>
                  <SelectItem value="result_published">Results Published</SelectItem>
                  <SelectItem value="attendance_alert">Attendance Warnings</SelectItem>
                  <SelectItem value="assignment_alert">Assignments & Submissions</SelectItem>
                  <SelectItem value="material_published">Course Materials</SelectItem>
                  <SelectItem value="general">General Notices</SelectItem>
                </SelectContent>
              </Select>

              {/* Read Status Filter */}
              <Select value={readFilter} onValueChange={(value: ReadFilter) => setReadFilter(value)}>
                <SelectTrigger className="w-[130px] h-9">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="unread">Unread Only</SelectItem>
                  <SelectItem value="read">Read</SelectItem>
                </SelectContent>
              </Select>

              {/* Clear Filters */}
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
                  <X className="w-3 h-3 mr-1" />
                  Clear Filters
                </Button>
              )}
            </div>

            {/* Filter Results Count */}
            {hasActiveFilters && (
              <p className="text-sm text-muted-foreground">
                Found {filteredNotifications.length} notification(s)
              </p>
            )}
          </CardContent>
        </Card>

        {/* Browser Notification Permission */}
        {!permissionGranted && 'Notification' in window && (
          <Card className="mb-6 border-primary/50 bg-primary/5">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="font-medium">Desktop Notifications</p>
                <p className="text-sm text-muted-foreground">
                  Enable browser notifications to receive real-time class and marks reminders
                </p>
              </div>
              <Button onClick={handleEnableNotifications} className="gradient-primary text-primary-foreground">
                Enable Now
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Notifications List */}
        <Card className="glass-card">
          <CardHeader>
            <CardTitle className="text-lg">
              {hasActiveFilters ? 'Filtered Messages' : 'Inbox Messages'}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="text-center py-12">
                <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Bell className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p>{hasActiveFilters ? 'No matching notifications found' : 'Your notification inbox is empty'}</p>
                {hasActiveFilters && (
                  <Button variant="link" onClick={clearFilters} className="mt-2">
                    Reset search filters
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="divide-y">
                  {paginatedNotifications.map((notification) => (
                    <div 
                      key={notification.id}
                      className={`p-4 hover:bg-muted/50 transition-colors cursor-pointer ${
                        !notification.is_read ? 'bg-primary/5' : ''
                      }`}
                      onClick={() => !notification.is_read && markAsRead(notification.id)}
                    >
                      <div className="flex items-start gap-4">
                        <div className="mt-1">
                          {getIcon(notification.type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <h3 className={`font-medium truncate ${!notification.is_read ? 'text-foreground' : 'text-muted-foreground'}`}>
                              {notification.title}
                            </h3>
                            {getTypeBadge(notification.type)}
                            {!notification.is_read && (
                              <span className="w-2 h-2 rounded-full bg-primary flex-shrink-0"></span>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-2">
                            {notification.message}
                          </p>
                          <p className="text-xs text-muted-foreground mt-2">
                            {formatDistanceToNow(new Date(notification.created_at), { 
                              addSuffix: true 
                            })}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {!notification.is_read && (
                            <Button variant="ghost" size="sm" title="Mark as read">
                              <Check className="w-4 h-4" />
                            </Button>
                          )}
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            className="text-muted-foreground hover:text-destructive"
                            title="Delete"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const { error } = await deleteNotification(notification.id);
                              if (error) {
                                toast({
                                  title: "Error",
                                  description: "Failed to delete notification",
                                  variant: "destructive"
                                });
                              }
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3 border-t">
                    <p className="text-sm text-muted-foreground">
                      Showing {((currentPage - 1) * ITEMS_PER_PAGE) + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filteredNotifications.length)} of {filteredNotifications.length}
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                        disabled={currentPage === 1}
                      >
                        <ChevronLeft className="w-4 h-4 mr-1" />
                        Previous
                      </Button>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                          let pageNum: number;
                          if (totalPages <= 5) {
                            pageNum = i + 1;
                          } else if (currentPage <= 3) {
                            pageNum = i + 1;
                          } else if (currentPage >= totalPages - 2) {
                            pageNum = totalPages - 4 + i;
                          } else {
                            pageNum = currentPage - 2 + i;
                          }
                          return (
                            <Button
                              key={pageNum}
                              variant={currentPage === pageNum ? "default" : "outline"}
                              size="sm"
                              className="w-8 h-8 p-0"
                              onClick={() => setCurrentPage(pageNum)}
                            >
                              {pageNum}
                            </Button>
                          );
                        })}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                        disabled={currentPage === totalPages}
                      >
                        Next
                        <ChevronRight className="w-4 h-4 ml-1" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Notifications;