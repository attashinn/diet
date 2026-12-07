import { useState } from 'react';
import { Bell, Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { sendNeonNotification } from '@/lib/neon-admin';
import { toast } from 'sonner';

const notificationTypes = [
  { value: 'class_reminder', label: 'Class Reminder', icon: '📚' },
  { value: 'attendance_alert', label: 'Attendance Warning', icon: '⚠️' },
  { value: 'result_published', label: 'Result Published', icon: '📊' },
  { value: 'announcement', label: 'Department / Class Announcement', icon: '📣' },
  { value: 'general', label: 'General Notice', icon: '📢' },
];

interface TeacherNotificationDialogProps {
  mode?: 'teacher' | 'hod';
  departmentCode?: string;
  departmentName?: string;
  compactTrigger?: boolean;
}

const TeacherNotificationDialog = ({
  mode = 'teacher',
  departmentCode,
  departmentName,
  compactTrigger = false,
}: TeacherNotificationDialogProps) => {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState(mode === 'hod' ? 'announcement' : 'class_reminder');
  const [audience, setAudience] = useState<'student' | 'teacher' | 'all'>('student');
  const [isSending, setIsSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      toast.error('Title is required');
      return;
    }

    if (!message.trim()) {
      toast.error('Message is required');
      return;
    }

    setIsSending(true);

    try {
      const count = await sendNeonNotification({
        targetType: 'role',
        role: mode === 'hod' ? audience : 'student',
        technologyCode: mode === 'hod' ? departmentCode || null : null,
        title: title.trim(),
        message: message.trim(),
        type,
      });

      toast.success(
        count > 0
          ? `Notice dispatched to ${count} recipient${count === 1 ? '' : 's'}`
          : 'No matching recipients found in this scope',
      );
      resetForm();
      setOpen(false);
    } catch (err: unknown) {
      console.error('Error sending notification:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to send notification';
      toast.error(errorMessage);
    } finally {
      setIsSending(false);
    }
  };

  const resetForm = () => {
    setTitle('');
    setMessage('');
    setType(mode === 'hod' ? 'announcement' : 'class_reminder');
    setAudience('student');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {compactTrigger ? (
          <Button variant="outline" size="sm">
            <Bell className="w-4 h-4 mr-1.5" />
            {mode === 'hod' ? 'Department Notice' : 'Notify Students'}
          </Button>
        ) : (
          <Button
            variant="outline"
            className="h-auto py-4 flex flex-col items-center gap-2 border-primary/50 text-primary hover:bg-primary/10"
          >
            <Bell className="w-6 h-6" />
            <span>{mode === 'hod' ? 'Department Notice' : 'Notify Students'}</span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            {mode === 'hod' ? 'Send Department Notice' : 'Send Notice to Allocated Students'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'hod'
              ? `Broadcast a scoped notice inside ${departmentName || 'your assigned department'}${departmentCode ? ` (${departmentCode})` : ''}.`
              : 'Notify students actively enrolled in your assigned courses and batches.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'hod' && (
            <div className="space-y-2">
              <Label>Target Audience</Label>
              <Select
                value={audience}
                onValueChange={(v) => setAudience(v as 'student' | 'teacher' | 'all')}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="student">Department Students</SelectItem>
                  <SelectItem value="teacher">Department Faculty</SelectItem>
                  <SelectItem value="all">All Department Members (Students &amp; Faculty)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Notification Type */}
          <div className="space-y-2">
            <Label>Notification Category</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover">
                {notificationTypes.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    <span className="flex items-center gap-2">
                      <span>{t.icon}</span>
                      <span>{t.label}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Title */}
          <div className="space-y-2">
            <Label>Title *</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Tomorrow's Lab Schedule"
              maxLength={100}
            />
          </div>

          {/* Message */}
          <div className="space-y-2">
            <Label>Message Content *</Label>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter notice details..."
              rows={3}
              maxLength={500}
            />
            <p className="text-xs text-muted-foreground text-right">{message.length}/500</p>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSending} className="gap-2">
              {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send Notice
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default TeacherNotificationDialog;
