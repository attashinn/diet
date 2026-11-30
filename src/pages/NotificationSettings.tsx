import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Bell, BellOff, Volume2, VolumeX, Clock, CreditCard, BookOpen, AlertTriangle, Check, Send, Rocket, Loader2, Moon, Sun } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useNotificationSettings, NotificationType } from "@/hooks/useNotificationSettings";
import { useNotifications } from "@/hooks/useNotifications";
import { useToast } from "@/hooks/use-toast";

const NotificationSettings = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { 
    settings, 
    toggleSound, 
    togglePush, 
    toggleType, 
    enableAllTypes, 
    disableAllTypes,
    isTypeEnabled,
    toggleSilentMode,
    setSilentModeTime,
    isSilentModeActive
  } = useNotificationSettings();
  const { permissionStatus, requestNotificationPermission, playNotificationSound, sendTestNotification } = useNotifications();
  const { toast } = useToast();
  const [sendingType, setSendingType] = useState<NotificationType | 'all' | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    if (granted) {
      toast({
        title: "Notifications Enabled! 🔔",
        description: "You will now receive desktop and browser alerts.",
      });
    } else {
      toast({
        title: "Notifications Blocked",
        description: "Please permit notifications in your browser settings.",
        variant: "destructive",
      });
    }
  };

  const handleTestSound = () => {
    playNotificationSound();
    toast({
      title: "Audio Chime Test",
      description: "Notification chime played successfully.",
    });
  };

  const handleSendTestNotification = async (type: NotificationType) => {
    setSendingType(type);
    const { error } = await sendTestNotification(type);
    setSendingType(null);
    
    if (error) {
      toast({
        title: "Test Notification Failed",
        description: error,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Test Notification Sent! ✅",
        description: "Notification dispatched successfully.",
      });
    }
  };

  const handleSendAllTestNotifications = async () => {
    setSendingType('all');
    const types: NotificationType[] = ['class_reminder', 'fee_reminder', 'result_published', 'attendance_alert', 'general'];
    
    for (const type of types) {
      await sendTestNotification(type);
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    setSendingType(null);
    toast({
      title: "All Test Notifications Sent! 🚀",
      description: "5 simulated alert types dispatched successfully.",
    });
  };

  const handleSilentModeTimeChange = (type: 'start' | 'end', value: string) => {
    if (type === 'start') {
      setSilentModeTime(value, settings.silentMode.endTime);
    } else {
      setSilentModeTime(settings.silentMode.startTime, value);
    }
  };

  const isSilentNow = isSilentModeActive();
  const userName = profile?.full_name || user?.email?.split('@')[0] || 'User';

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  const notificationTypes: { type: NotificationType; label: string; icon: React.ReactNode; description: string }[] = [
    {
      type: 'class_reminder',
      label: 'Class Schedule Reminders',
      icon: <Clock className="w-5 h-5 text-primary" />,
      description: 'Reminders before scheduled lectures and lab classes begin',
    },
    {
      type: 'fee_reminder',
      label: 'Fee & Billing Alerts',
      icon: <CreditCard className="w-5 h-5 text-amber-500" />,
      description: 'Invoices, tuition deadlines, and payment confirmations',
    },
    {
      type: 'result_published',
      label: 'Academic Results & Grades',
      icon: <BookOpen className="w-5 h-5 text-emerald-600" />,
      description: 'Published exam results, marks sheets, and semester CGPA',
    },
    {
      type: 'attendance_alert',
      label: 'Attendance Threshold Alerts',
      icon: <AlertTriangle className="w-5 h-5 text-destructive" />,
      description: 'Warnings when class presence drops near minimum eligibility',
    },
    {
      type: 'general',
      label: 'General Announcements',
      icon: <Bell className="w-5 h-5 text-muted-foreground" />,
      description: 'Notice board memos and campus-wide communications',
    },
  ];

  const allEnabled = notificationTypes.every(nt => isTypeEnabled(nt.type));
  const noneEnabled = notificationTypes.every(nt => !isTypeEnabled(nt.type));

  return (
    <div className="min-h-screen bg-background">
      <Header userName={userName} onLogout={handleLogout} />

      <main className="container mx-auto px-4 py-8 max-w-2xl">
        {/* Back Button */}
        <Button 
          variant="ghost" 
          className="mb-4" 
          onClick={() => navigate(-1)}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Button>

        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
            <Bell className="w-8 h-8 text-primary" />
            Notification Preferences
          </h1>
          <p className="text-muted-foreground mt-1">
            Customize notification delivery channels, quiet hours, and alerts
          </p>
        </div>

        {/* General Settings */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">Delivery Channels</CardTitle>
            <CardDescription>Control chime sounds and push notifications in your browser</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Sound Toggle */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {settings.soundEnabled ? (
                  <Volume2 className="w-5 h-5 text-primary" />
                ) : (
                  <VolumeX className="w-5 h-5 text-muted-foreground" />
                )}
                <div>
                  <Label htmlFor="sound-toggle" className="text-base font-medium">
                    Audio Chime Alert
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Play a gentle audio chime when new notifications arrive
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleTestSound}
                  disabled={!settings.soundEnabled}
                >
                  Test Sound
                </Button>
                <Switch
                  id="sound-toggle"
                  checked={settings.soundEnabled}
                  onCheckedChange={toggleSound}
                />
              </div>
            </div>

            <Separator />

            {/* Push Notification Toggle */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {settings.pushEnabled ? (
                  <Bell className="w-5 h-5 text-primary" />
                ) : (
                  <BellOff className="w-5 h-5 text-muted-foreground" />
                )}
                <div>
                  <Label htmlFor="push-toggle" className="text-base font-medium">
                    Browser Push Notifications
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Show desktop banners even when this window is in the background
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {permissionStatus !== 'granted' && (
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={handleEnableNotifications}
                  >
                    Grant Permission
                  </Button>
                )}
                <Switch
                  id="push-toggle"
                  checked={settings.pushEnabled}
                  onCheckedChange={togglePush}
                  disabled={permissionStatus !== 'granted'}
                />
              </div>
            </div>

            {permissionStatus !== 'granted' && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30">
                <p className="text-sm text-amber-600 dark:text-amber-400">
                  ⚠️ Browser notification permission is not granted yet. Click "Grant Permission" above to allow desktop push alerts.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Silent Mode Settings */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Moon className="w-5 h-5 text-primary" />
              Do Not Disturb / Quiet Hours
            </CardTitle>
            <CardDescription>Mute alerts during designated resting or non-class periods</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Silent Mode Toggle */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {settings.silentMode.enabled ? (
                  <Moon className="w-5 h-5 text-primary" />
                ) : (
                  <Sun className="w-5 h-5 text-muted-foreground" />
                )}
                <div>
                  <Label htmlFor="silent-toggle" className="text-base font-medium">
                    Quiet Hours Schedule
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    Suppress audio chimes and popups during the specified interval
                  </p>
                </div>
              </div>
              <Switch
                id="silent-toggle"
                checked={settings.silentMode.enabled}
                onCheckedChange={toggleSilentMode}
              />
            </div>

            {settings.silentMode.enabled && (
              <>
                <Separator />
                
                {/* Time Range */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Clock className="w-4 h-4" />
                    <span>Set Active Quiet Hours</span>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="start-time" className="text-sm">
                        Start Time
                      </Label>
                      <input
                        type="time"
                        id="start-time"
                        value={settings.silentMode.startTime}
                        onChange={(e) => handleSilentModeTimeChange('start', e.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="end-time" className="text-sm">
                        End Time
                      </Label>
                      <input
                        type="time"
                        id="end-time"
                        value={settings.silentMode.endTime}
                        onChange={(e) => handleSilentModeTimeChange('end', e.target.value)}
                        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      />
                    </div>
                  </div>

                  {/* Status Indicator */}
                  <div className={`p-3 rounded-lg ${isSilentNow ? 'bg-primary/10 border border-primary/30' : 'bg-muted/50'}`}>
                    <p className="text-sm text-center">
                      {isSilentNow ? (
                        <span className="text-primary font-medium">
                          🔇 Quiet Hours Active ({settings.silentMode.startTime} – {settings.silentMode.endTime})
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          🔔 Notifications Active — Quiet Hours resume at: {settings.silentMode.startTime}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Notification Type Filters */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg">Subscribed Alert Topics</CardTitle>
                <CardDescription>Select the types of alerts you wish to receive</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={enableAllTypes}
                  disabled={allEnabled}
                >
                  <Check className="w-4 h-4 mr-1" />
                  Enable All
                </Button>
                <Button 
                  variant="outline" 
                  size="sm"
                  onClick={disableAllTypes}
                  disabled={noneEnabled}
                >
                  Disable All
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {notificationTypes.map((nt, index) => (
              <div key={nt.type}>
                <div className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-3">
                    {nt.icon}
                    <div>
                      <Label htmlFor={`type-${nt.type}`} className="text-base font-medium">
                        {nt.label}
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        {nt.description}
                      </p>
                    </div>
                  </div>
                  <Switch
                    id={`type-${nt.type}`}
                    checked={isTypeEnabled(nt.type)}
                    onCheckedChange={() => toggleType(nt.type)}
                  />
                </div>
                {index < notificationTypes.length - 1 && <Separator />}
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Test Notification Section */}
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Send className="w-5 h-5 text-primary" />
              Simulate Alerts
            </CardTitle>
            <CardDescription>Dispatch sample notifications to test your browser configurations</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {notificationTypes.map((nt, index) => (
              <div key={nt.type}>
                <div className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-3">
                    {nt.icon}
                    <div>
                      <span className="text-base font-medium">
                        {nt.label}
                      </span>
                      <p className="text-sm text-muted-foreground">
                        {nt.description}
                      </p>
                    </div>
                  </div>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => handleSendTestNotification(nt.type)}
                    disabled={sendingType !== null || !isTypeEnabled(nt.type)}
                  >
                    {sendingType === nt.type ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4 mr-1" />
                    )}
                    Send Test
                  </Button>
                </div>
                {index < notificationTypes.length - 1 && <Separator />}
              </div>
            ))}
            
            <Separator className="my-4" />
            
            <Button 
              className="w-full gradient-primary text-primary-foreground" 
              onClick={handleSendAllTestNotifications}
              disabled={sendingType !== null}
            >
              {sendingType === 'all' ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Rocket className="w-4 h-4 mr-2" />
              )}
              Test All Subscribed Channels
            </Button>
            
            <p className="text-xs text-muted-foreground text-center">
              💡 Only enabled notification categories can be tested
            </p>
          </CardContent>
        </Card>

        {/* Info */}
        <div className="mt-6 p-4 rounded-lg bg-muted/50">
          <p className="text-sm text-muted-foreground text-center">
            💡 Notification preferences are saved automatically and synced locally in this browser.
          </p>
        </div>
      </main>
    </div>
  );
};

export default NotificationSettings;