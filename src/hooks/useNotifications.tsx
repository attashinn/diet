import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from './useAuth';
import { useNotificationSettings, NotificationType } from './useNotificationSettings';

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

  const fetchNotifications = async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      const typedData = (data || []) as NotificationItem[];
      setNotifications(typedData);
      setUnreadCount(typedData.filter(n => !n.is_read).length);
      isInitialFetch.current = false;
    } catch (error: any) {
      console.error('Error fetching notifications:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();

    // Subscribe to realtime notifications
    if (user?.id) {
      const channel = supabase
        .channel('notifications-realtime')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`
          },
          (payload) => {
            const newNotification = payload.new as NotificationItem;
            setNotifications(prev => [newNotification, ...prev]);
            setUnreadCount(prev => prev + 1);
            
            // Check if this notification type is enabled
            const isEnabled = isTypeEnabled(newNotification.type as NotificationType);
            
            // Check if silent mode is active
            const isSilent = isSilentModeActive();
            
            // Play sound for new notification (only after initial fetch and if enabled and not silent)
            if (!isInitialFetch.current && isEnabled && !isSilent) {
              if (settings.soundEnabled) {
                playNotificationSound();
              }
              
              // Show browser push notification if enabled
              if (settings.pushEnabled) {
                showBrowserNotification(
                  newNotification.title, 
                  newNotification.message,
                  newNotification.type as NotificationType
                );
              }
            }
            
            // Show toast for new notification (if type is enabled, regardless of silent mode)
            if (isEnabled) {
              toast({
                title: newNotification.title,
                description: isSilent ? `${newNotification.message} (🔇 Silent Mode)` : newNotification.message,
              });
            }
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [user?.id]);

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
