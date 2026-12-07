import { useState, useEffect, useCallback } from 'react';
import { Bell, Loader2, RefreshCw, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { sendNeonNotification } from '@/lib/neon-admin';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { toast } from 'sonner';

interface NotificationFormData {
  title: string;
  message: string;
  type: string;
  targetType: 'all' | 'role' | 'user';
  targetRole: string;
  targetUserId: string;
}

const notificationTypes = [
  { value: 'general', label: 'General Notice', icon: '📢' },
  { value: 'class_reminder', label: 'Class Reminder', icon: '📚' },
  { value: 'fee_reminder', label: 'Fee Due Reminder', icon: '💰' },
  { value: 'result_published', label: 'Result Published', icon: '📊' },
  { value: 'attendance_alert', label: 'Attendance Warning', icon: '⚠️' },
  { value: 'announcement', label: 'Official Announcement', icon: '📣' },
];

interface SentNoticeRow {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

const SendNotificationForm = () => {
  const [formData, setFormData] = useState<NotificationFormData>({
    title: '',
    message: '',
    type: 'general',
    targetType: 'role',
    targetRole: 'student',
    targetUserId: '',
  });
  const [isSending, setIsSending] = useState(false);
  const [recentNotices, setRecentNotices] = useState<SentNoticeRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  const fetchRecentNotices = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, user_id, title, message, type, is_read, created_at')
        .order('created_at', { ascending: false })
        .limit(20);
      if (!error && data) {
        setRecentNotices(data as SentNoticeRow[]);
      }
    } catch (err) {
      console.error('Error loading notifications history:', err);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchRecentNotices();
  }, [fetchRecentNotices]);

  useLiveSync(['notifications'], fetchRecentNotices, { intervalMs: 6000 });

  const handleDeleteNotice = async (id: string) => {
    const { error } = await supabase.from('notifications').delete().eq('id', id);
    if (error) {
      toast.error('Failed to delete notification');
      return;
    }
    setRecentNotices(prev => prev.filter(n => n.id !== id));
    emitSync('notifications');
    toast.success('Notification removed');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title.trim()) {
      toast.error('Notification title is required');
      return;
    }

    if (!formData.message.trim()) {
      toast.error('Message body is required');
      return;
    }

    if (formData.targetType === 'user' && !formData.targetUserId.trim()) {
      toast.error('Recipient User ID is required');
      return;
    }

    setIsSending(true);

    try {
      const count = await sendNeonNotification({
        title: formData.title,
        message: formData.message,
        type: formData.type,
        targetType: formData.targetType,
        role: formData.targetType === 'role' ? formData.targetRole : undefined,
        userId: formData.targetType === 'user' ? formData.targetUserId : undefined,
      });

      toast.success(
        count > 0
          ? `Notification sent to ${count} user${count === 1 ? '' : 's'}`
          : 'No matching recipients found for the selected audience'
      );
      resetForm();
      await fetchRecentNotices();
    } catch (err: unknown) {
      console.error('Error sending notification:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to deliver notification';
      toast.error(errorMessage);
    } finally {
      setIsSending(false);
    }
  };

  const resetForm = () => {
    setFormData({
      title: '',
      message: '',
      type: 'general',
      targetType: 'role',
      targetRole: 'student',
      targetUserId: '',
    });
  };

  return (
    <>
      <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="w-5 h-5 text-primary" />
          Broadcast Notification
        </CardTitle>
        <CardDescription>
          Send system alerts and notices to students, faculty members, or all users
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Target Selection */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Target Audience</Label>
              <Select
                value={formData.targetType}
                onValueChange={(value: 'all' | 'role' | 'user') =>
                  setFormData({ ...formData, targetType: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="role">Specific User Role</SelectItem>
                  <SelectItem value="all">All Registered Users</SelectItem>
                  <SelectItem value="user">Specific User ID</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {formData.targetType === 'role' && (
              <div className="space-y-2">
                <Label>User Role</Label>
                <Select
                  value={formData.targetRole}
                  onValueChange={(value) =>
                    setFormData({ ...formData, targetRole: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-popover">
                    <SelectItem value="student">Students</SelectItem>
                    <SelectItem value="teacher">Teachers / Faculty</SelectItem>
                    <SelectItem value="admin">Administrators</SelectItem>
                    <SelectItem value="accountant">Accountants</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {formData.targetType === 'user' && (
              <div className="space-y-2">
                <Label>Target User ID</Label>
                <Input
                  value={formData.targetUserId}
                  onChange={(e) =>
                    setFormData({ ...formData, targetUserId: e.target.value })
                  }
                  placeholder="Enter User UUID"
                />
              </div>
            )}
          </div>

          {/* Notification Type */}
          <div className="space-y-2">
            <Label>Notification Category</Label>
            <Select
              value={formData.type}
              onValueChange={(value) => setFormData({ ...formData, type: value })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover">
                {notificationTypes.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    <span className="flex items-center gap-2">
                      <span>{type.icon}</span>
                      <span>{type.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Title */}
          <div className="space-y-2">
            <Label>Notice Title *</Label>
            <Input
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="e.g. Midterm Examination Routine Published"
              maxLength={100}
            />
          </div>

          {/* Message */}
          <div className="space-y-2">
            <Label>Message Content *</Label>
            <Textarea
              value={formData.message}
              onChange={(e) => setFormData({ ...formData, message: e.target.value })}
              placeholder="Enter comprehensive notice text..."
              rows={4}
              maxLength={500}
            />
            <p className="text-xs text-muted-foreground text-right">
              {formData.message.length}/500
            </p>
          </div>

          {/* Preview */}
          {(formData.title || formData.message) && (
            <div className="border rounded-lg p-4 bg-muted/30">
              <p className="text-xs text-muted-foreground mb-2">Live Preview:</p>
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <p className="font-medium text-sm">
                    {formData.title || 'Notification Title...'}
                  </p>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {formData.message || 'Notification content body...'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Submit */}
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="outline" onClick={resetForm}>
              Reset Form
            </Button>
            <Button type="submit" disabled={isSending} className="gap-2">
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Dispatch Notification
            </Button>
          </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Recent Dispatched Notifications</CardTitle>
              <CardDescription className="text-xs">
                Live feed of the latest 20 system notifications delivered across portals
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={fetchRecentNotices} disabled={loadingHistory}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loadingHistory ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loadingHistory ? (
            <div className="flex justify-center py-6">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : recentNotices.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No notifications dispatched yet.
            </p>
          ) : (
            <div className="space-y-2">
              {recentNotices.map((n) => (
                <div
                  key={n.id}
                  className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium truncate">{n.title}</span>
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {n.type.replace('_', ' ')}
                      </Badge>
                      <Badge variant={n.is_read ? 'secondary' : 'default'} className="text-[10px]">
                        {n.is_read ? 'Read' : 'Unread'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{n.message}</p>
                    <p className="text-[11px] text-muted-foreground/70 mt-1 font-mono">
                      User: {n.user_id.slice(0, 8)} • {new Date(n.created_at).toLocaleString('en-US')}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => handleDeleteNotice(n.id)}
                    title="Delete notification"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
};

export default SendNotificationForm;
