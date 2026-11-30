import { useState } from 'react';
import { Bell, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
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
      // Build request body based on target type
      const body: Record<string, unknown> = {
        title: formData.title.trim(),
        message: formData.message.trim(),
        type: formData.type,
      };

      if (formData.targetType === 'role') {
        body.role = formData.targetRole;
      } else if (formData.targetType === 'user') {
        body.user_id = formData.targetUserId.trim();
      } else if (formData.targetType === 'all') {
        // Send to all roles separately
        const roles = ['student', 'teacher', 'admin', 'accountant'];
        let totalSent = 0;

        for (const role of roles) {
          const { data, error } = await supabase.functions.invoke('system-notification', {
            body: { ...body, role },
          });

          if (error) {
            console.error(`Error sending to ${role}:`, error);
          } else if (data?.count) {
            totalSent += data.count;
          }
        }

        toast.success(`Notification successfully sent to ${totalSent} users`);
        resetForm();
        setIsSending(false);
        return;
      }

      const { data, error } = await supabase.functions.invoke('system-notification', {
        body,
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast.success(data?.message || 'Notification broadcast sent successfully');
      resetForm();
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
  );
};

export default SendNotificationForm;
