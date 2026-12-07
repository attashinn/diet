import { useState, useEffect, useCallback } from 'react';

export type NotificationType = 'class_reminder' | 'fee_reminder' | 'result_published' | 'attendance_alert' | 'assignment_alert' | 'material_published' | 'general';

export interface SilentModeSettings {
  enabled: boolean;
  startTime: string; // HH:MM format (24hr)
  endTime: string;   // HH:MM format (24hr)
}

export interface NotificationSettings {
  soundEnabled: boolean;
  pushEnabled: boolean;
  enabledTypes: NotificationType[];
  silentMode: SilentModeSettings;
}

const DEFAULT_SETTINGS: NotificationSettings = {
  soundEnabled: true,
  pushEnabled: true,
  enabledTypes: ['class_reminder', 'fee_reminder', 'result_published', 'attendance_alert', 'assignment_alert', 'material_published', 'general'],
  silentMode: {
    enabled: false,
    startTime: '22:00', // 10 PM
    endTime: '08:00',   // 8 AM
  },
};

const STORAGE_KEY = 'notification_settings';

// Check if current time is within silent hours
const isWithinSilentHours = (startTime: string, endTime: string): boolean => {
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  
  const [startHour, startMin] = startTime.split(':').map(Number);
  const [endHour, endMin] = endTime.split(':').map(Number);
  
  const startMinutes = startHour * 60 + startMin;
  const endMinutes = endHour * 60 + endMin;
  
  // Handle overnight range (e.g., 22:00 - 08:00)
  if (startMinutes > endMinutes) {
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }
  
  // Normal range (e.g., 08:00 - 17:00)
  return currentMinutes >= startMinutes && currentMinutes < endMinutes;
};

export const useNotificationSettings = () => {
  const [settings, setSettings] = useState<NotificationSettings>(DEFAULT_SETTINGS);
  const [isLoaded, setIsLoaded] = useState(false);

  // Load settings from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as NotificationSettings;
        // Merge with defaults to handle new fields
        setSettings({
          ...DEFAULT_SETTINGS,
          ...parsed,
          silentMode: {
            ...DEFAULT_SETTINGS.silentMode,
            ...(parsed.silentMode || {}),
          },
        });
      }
    } catch (error) {
      console.error('Error loading notification settings:', error);
    }
    setIsLoaded(true);
  }, []);

  // Save settings to localStorage
  const saveSettings = useCallback((newSettings: NotificationSettings) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newSettings));
      setSettings(newSettings);
    } catch (error) {
      console.error('Error saving notification settings:', error);
    }
  }, []);

  const toggleSound = useCallback(() => {
    saveSettings({ ...settings, soundEnabled: !settings.soundEnabled });
  }, [settings, saveSettings]);

  const togglePush = useCallback(() => {
    saveSettings({ ...settings, pushEnabled: !settings.pushEnabled });
  }, [settings, saveSettings]);

  const toggleType = useCallback((type: NotificationType) => {
    const newTypes = settings.enabledTypes.includes(type)
      ? settings.enabledTypes.filter(t => t !== type)
      : [...settings.enabledTypes, type];
    saveSettings({ ...settings, enabledTypes: newTypes });
  }, [settings, saveSettings]);

  const enableAllTypes = useCallback(() => {
    saveSettings({ 
      ...settings, 
      enabledTypes: ['class_reminder', 'fee_reminder', 'result_published', 'attendance_alert', 'general'] 
    });
  }, [settings, saveSettings]);

  const disableAllTypes = useCallback(() => {
    saveSettings({ ...settings, enabledTypes: [] });
  }, [settings, saveSettings]);

  const isTypeEnabled = useCallback((type: NotificationType) => {
    return settings.enabledTypes.includes(type);
  }, [settings.enabledTypes]);

  // Silent mode functions
  const toggleSilentMode = useCallback(() => {
    saveSettings({
      ...settings,
      silentMode: { ...settings.silentMode, enabled: !settings.silentMode.enabled },
    });
  }, [settings, saveSettings]);

  const setSilentModeTime = useCallback((startTime: string, endTime: string) => {
    saveSettings({
      ...settings,
      silentMode: { ...settings.silentMode, startTime, endTime },
    });
  }, [settings, saveSettings]);

  const isSilentModeActive = useCallback((): boolean => {
    if (!settings.silentMode.enabled) return false;
    return isWithinSilentHours(settings.silentMode.startTime, settings.silentMode.endTime);
  }, [settings.silentMode]);

  return {
    settings,
    isLoaded,
    toggleSound,
    togglePush,
    toggleType,
    enableAllTypes,
    disableAllTypes,
    isTypeEnabled,
    saveSettings,
    toggleSilentMode,
    setSilentModeTime,
    isSilentModeActive,
  };
};
