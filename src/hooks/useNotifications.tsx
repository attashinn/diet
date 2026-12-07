import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from './useAuth';
import { useNotificationSettings, NotificationType } from './useNotificationSettings';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';

export type { NotificationType };

interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: NotificationType;
  reference_id: string | null;
  reference_type: string | null;
  is_read: boolean;
  scheduled_for: string | null;
  sent_at: string | null;
  created_at: string;
}

// Create notification sound using Web Audio API
const playNotificationSound = () => {
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    
    // Create oscillator for a pleasant notification tone
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    // Pleasant notification sound - two quick tones
    oscillator.frequency.setValueAtTime(880, audioContext.currentTime); // A5
    oscillator.frequency.setValueAtTime(1100, audioContext.currentTime + 0.1); // C#6
    
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.3);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.3);
  } catch (error) {
    console.log('Could not play notification sound:', error);
  }
};

// Show browser push notification
const showBrowserNotification = (title: string, message: string, type: NotificationType) => {
  if ('Notification' in window && Notification.permission === 'granted') {
    const iconMap: Record<NotificationType, string> = {
      class_reminder: '📚',
      fee_reminder: '💰',
      result_published: '📊',
      attendance_alert: '⚠️',
      assignment_alert: '📝',
      material_published: '📖',
      general: '🔔'
    };

    new Notification(title, {
      body: message,
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      tag: 'notification-' + Date.now(),
      requireInteraction: false,
      silent: false
    });
  }
};

export const useNotifications = () => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission>('default');
  const { toast } = useToast();
  const { user } = useAuth();
  const { settings, isTypeEnabled, isSilentModeActive } = useNotificationSettings();
  const isInitialFetch = useRef(true);

  // Check notification permission on mount
  useEffect(() => {
    if ('Notification' in window) {
      setPermissionStatus(Notification.permission);
    }
  }, []);

  const seenIdsRef = useRef<Set<string>>(new Set());

  const fetchNotifications = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      const typedData = (data || []) as NotificationItem[];
      if (!isInitialFetch.current) {
        for (const n of typedData) {
          if (!seenIdsRef.current.has(n.id) && !n.is_read) {
            const isEnabled = isTypeEnabled(n.type as NotificationType);
            const isSilent = isSilentModeActive();
            if (isEnabled && !isSilent) {
              if (settings.soundEnabled) playNotificationSound();
              if (settings.pushEnabled) {
                showBrowserNotification(n.title, n.message, n.type as NotificationType);
              }
            }
            if (isEnabled) {
              toast({
                title: n.title,
                description: isSilent ? `${n.message} (Silent Mode)` : n.message,
              });
            }
          }
        }
      }

      seenIdsRef.current = new Set(typedData.map(n => n.id));
      setNotifications(typedData);
      setUnreadCount(typedData.filter(n => !n.is_read).length);
      isInitialFetch.current = false;
    } catch (error: any) {
      console.error('Error fetching notifications:', error);
    } finally {
      setLoading(false);
    }
  }, [user?.id, isTypeEnabled, isSilentModeActive, settings.soundEnabled, settings.pushEnabled, toast]);

  useEffect(() => {
    isInitialFetch.current = true;
    seenIdsRef.current.clear();
    fetchNotifications();
  }, [fetchNotifications]);

  useLiveSync(['notifications'], fetchNotifications, {
    intervalMs: 6000,
    enabled: Boolean(user?.id),
  });

  const markAsRead = async (notificationId: string) => {
    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId);

      if (error) throw error;

      setNotifications(prev =>
        prev.map(n => n.id === notificationId ? { ...n, is_read: true } : n)
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (error: any) {
      console.error('Error marking notification as read:', error);
    }
  };

  const markAllAsRead = async () => {
    if (!user?.id) return;

    try {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', user.id)
        .eq('is_read', false);

      if (error) throw error;

      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (error: any) {
      console.error('Error marking all as read:', error);
    }
  };

  const deleteNotification = async (notificationId: string) => {
    try {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('id', notificationId);

      if (error) throw error;

      const deletedNotification = notifications.find(n => n.id === notificationId);
      setNotifications(prev => prev.filter(n => n.id !== notificationId));
      
      if (deletedNotification && !deletedNotification.is_read) {
        setUnreadCount(prev => Math.max(0, prev - 1));
      }
      
      return { error: null };
    } catch (error: any) {
      console.error('Error deleting notification:', error);
      return { error: error.message };
    }
  };

  const deleteAllNotifications = async () => {
    if (!user?.id) return { error: 'User not logged in' };

    try {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('user_id', user.id);

      if (error) throw error;

      setNotifications([]);
      setUnreadCount(0);
      
      return { error: null };
    } catch (error: any) {
      console.error('Error deleting all notifications:', error);
      return { error: error.message };
    }
  };

  const requestNotificationPermission = async () => {
    if ('Notification' in window) {
      const permission = await Notification.requestPermission();
      setPermissionStatus(permission);
      return permission === 'granted';
    }
    return false;
  };

  const getNotificationIcon = (type: NotificationType) => {
    switch (type) {
      case 'class_reminder': return '📚';
      case 'fee_reminder': return '💰';
      case 'result_published': return '📊';
      case 'attendance_alert': return '⚠️';
      case 'assignment_alert': return '📝';
      case 'material_published': return '📖';
      default: return '🔔';
    }
  };

  const testMessages: Record<NotificationType, { title: string; message: string }> = {
    class_reminder: {
      title: '🧪 Test: Class Reminder',
      message: 'This is a test class reminder. Your upcoming class will start shortly.'
    },
    fee_reminder: {
      title: '🧪 Test: Fee Reminder',
      message: 'This is a test fee reminder. Semester fees are due soon.'
    },
    result_published: {
      title: '🧪 Test: Result Published',
      message: 'This is a test result notification. Term examination results have been released.'
    },
    attendance_alert: {
      title: '🧪 Test: Attendance Alert',
      message: 'This is a test attendance warning. Your class attendance is below the threshold.'
    },
    assignment_alert: {
      title: '🧪 Test: Assignment Alert',
      message: 'This is a test coursework reminder. A new assignment or grade update is available.'
    },
    material_published: {
      title: '🧪 Test: Study Material Published',
      message: 'This is a test study material alert. New lecture notes or lab manuals are available.'
    },
    general: {
      title: '🧪 Test: General Notification',
      message: 'This is a test notification. All alert channels are operating normally!'
    }
  };

  const sendTestNotification = async (type: NotificationType): Promise<{ error: string | null }> => {
    if (!user?.id) return { error: 'User not logged in' };

    const { error } = await supabase
      .from('notifications')
      .insert({
        user_id: user.id,
        title: testMessages[type].title,
        message: testMessages[type].message,
        type: type,
        is_read: false
      });

    if (error) {
      console.error('Error sending test notification:', error);
      return { error: error.message };
    }

    emitSync('notifications');
    return { error: null };
  };

  return {
    notifications,
    unreadCount,
    loading,
    permissionStatus,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
    requestNotificationPermission,
    getNotificationIcon,
    refetch: fetchNotifications,
    playNotificationSound,
    sendTestNotification
  };
};
