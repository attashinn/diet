import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  ArrowLeft,
  User, 
  Mail, 
  Phone, 
  Lock, 
  Save, 
  Loader2, 
  Camera,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { supabase } from '@/integrations/supabase/client';
import DashboardLayout from '@/components/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { getInitials, getAvatarColor } from '@/lib/avatar-utils';
import { toast } from 'sonner';

const Profile = () => {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const {
    profile,
    teacherDetails,
    studentDetails,
    studentEnrollment,
    avatarUrl,
    loading: profileLoading,
    updateProfile,
    uploadAvatar,
  } = useProfile();
  const { role } = useUserRole(user?.id);

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Avatar upload
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  // Initialize form with profile data
  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
    }
  }, [profile]);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  if (authLoading || profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const handleProfileUpdate = async () => {
    if (!fullName.trim()) {
      toast.error('Full name is required');
      return;
    }

    setIsSaving(true);
    try {
      const { error } = await updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim() || null
      });

      if (error) throw error;
      toast.success('Profile updated successfully');
    } catch (err: any) {
      console.error('Profile update error:', err);
      toast.error('Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordChange = async () => {
    // Validation
    if (!newPassword || !confirmPassword) {
      toast.error('Please enter new password and confirm it');
      return;
    }

    if (newPassword.length < 6) {
      toast.error('Password must be at least 6 characters long');
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setIsChangingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      toast.success('Password changed successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      console.error('Password change error:', err);
      if (err.message?.includes('same')) {
        toast.error('New password cannot be identical to the previous password');
      } else {
        toast.error(err.message || 'Failed to change password');
      }
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast.error('Only image files are allowed');
      return;
    }

    // Validate file size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image size cannot exceed 2 MB');
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const { error } = await uploadAvatar(file);
      if (error) throw error;
      toast.success('Profile avatar updated');
    } catch (err: any) {
      console.error('Avatar upload error:', err);
      toast.error('Failed to upload image');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const getRoleBadge = () => {
    const roleLabels: Record<string, string> = {
      admin: 'Administrator',
      teacher: 'Teacher / Faculty',
      hod: 'Department Head (HOD)',
      student: 'Student',
      accountant: 'Accountant'
    };

    const roleColors: Record<string, string> = {
      admin: 'bg-destructive text-destructive-foreground',
      teacher: 'bg-primary text-primary-foreground',
      hod: 'bg-primary text-primary-foreground',
      student: 'bg-secondary text-secondary-foreground',
      accountant: 'bg-warning text-warning-foreground'
    };

    return (
      <Badge className={roleColors[role || 'student']}>
        {roleLabels[role || 'student'] || role}
      </Badge>
    );
  };

  const portalHome =
    role === 'student'
      ? '/student'
      : role === 'admin'
      ? '/admin'
      : role === 'accountant'
      ? '/accounts'
      : '/teacher';

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto">
        <Button
          variant="ghost"
          size="sm"
          className="mb-3 -ml-2"
          onClick={() => navigate(portalHome)}
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Back to Dashboard
        </Button>
        <h1 className="text-3xl font-bold mb-8">Profile & Settings</h1>

        {/* Profile Info Card */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="w-5 h-5" />
              Personal Information
            </CardTitle>
            <CardDescription>Update your personal identity and contact details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Avatar */}
            <div className="flex items-center gap-6">
              <div className="relative">
                {(() => {
                  const pName = profile?.full_name || 'U';
                  const { background, text } = getAvatarColor(pName);
                  return (
                    <Avatar className="w-24 h-24">
                      <AvatarImage src={avatarUrl || undefined} />
                      <AvatarFallback className="text-2xl" style={{ backgroundColor: background, color: text }}>
                        {getInitials(pName)}
                      </AvatarFallback>
                    </Avatar>
                  );
                })()}
                <label 
                  htmlFor="avatar-upload" 
                  className="absolute bottom-0 right-0 p-1.5 bg-primary text-primary-foreground rounded-full cursor-pointer hover:bg-primary/90 transition-colors"
                  title="Upload profile picture"
                >
                  {isUploadingAvatar ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                </label>
                <input
                  id="avatar-upload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarUpload}
                  disabled={isUploadingAvatar}
                />
              </div>
              <div>
                <h3 className="text-xl font-semibold">{profile?.full_name}</h3>
                <p className="text-muted-foreground">{profile?.email}</p>
                <div className="mt-2">{getRoleBadge()}</div>
              </div>
            </div>

            <Separator />

            {/* Profile Form */}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="fullName">Full Name</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="fullName"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="pl-10"
                    placeholder="Your Full Name"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="email"
                    value={profile?.email || ''}
                    className="pl-10 bg-muted"
                    disabled
                  />
                </div>
                <p className="text-xs text-muted-foreground">Primary login email cannot be edited directly</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="pl-10"
                    placeholder="01XXXXXXXXX"
                  />
                </div>
              </div>

              {/* Role-specific info */}
              {teacherDetails && (
                <div className="p-4 bg-muted rounded-lg space-y-2">
                  <h4 className="font-medium text-sm text-muted-foreground">Faculty / Teacher Details</h4>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="text-muted-foreground">Employee ID:</span>
                      <span className="ml-2 font-medium">{teacherDetails.employee_id || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Designation:</span>
                      <span className="ml-2 font-medium">{teacherDetails.designation || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Department:</span>
                      <span className="ml-2 font-medium">{teacherDetails.department || 'N/A'}</span>
                    </div>
                  </div>
                </div>
              )}

              {studentDetails && (
                <div className="p-4 bg-muted rounded-lg space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-medium text-sm text-muted-foreground">Student Academic Record</h4>
                    {studentEnrollment?.enrollmentStatus && (
                      <Badge variant="outline" className="capitalize text-xs">
                        {studentEnrollment.enrollmentStatus}
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-muted-foreground">Roll Number:</span>
                      <span className="ml-2 font-medium font-mono">{studentDetails.roll_number}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Registration No:</span>
                      <span className="ml-2 font-medium font-mono">{studentDetails.registration_number || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Technology:</span>
                      <span className="ml-2 font-medium">
                        {studentEnrollment?.technologyName
                          ? `${studentEnrollment.technologyName} (${studentEnrollment.technologyCode})`
                          : studentDetails.technology || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Current Semester:</span>
                      <span className="ml-2 font-medium">
                        Semester {studentEnrollment?.semester ?? studentDetails.semester}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Session:</span>
                      <span className="ml-2 font-medium">{studentEnrollment?.sessionName || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Batch & Section:</span>
                      <span className="ml-2 font-medium">
                        {studentEnrollment?.batchCode || studentDetails.batch || 'N/A'}
                        {studentEnrollment?.sectionName ? ` • Section ${studentEnrollment.sectionName}` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Diploma ID:</span>
                      <span className="ml-2 font-medium font-mono">
                        {studentDetails.student_id_diploma || studentDetails.diploma_registration || 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Admission GPA:</span>
                      <span className="ml-2 font-medium">
                        {studentDetails.admission_gpa !== null && studentDetails.admission_gpa !== undefined
                          ? Number(studentDetails.admission_gpa).toFixed(2)
                          : 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Guardian:</span>
                      <span className="ml-2 font-medium">{studentDetails.guardian_name || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Guardian Contact:</span>
                      <span className="ml-2 font-medium font-mono">{studentDetails.guardian_phone || 'N/A'}</span>
                    </div>
                  </div>
                </div>
              )}

              <Button 
                onClick={handleProfileUpdate} 
                disabled={isSaving}
                className="w-full sm:w-auto"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Saving Changes...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    Save Profile
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Password Change Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="w-5 h-5" />
              Security & Password
            </CardTitle>
            <CardDescription>Update your login credentials</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="newPassword">New Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="newPassword"
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="pl-10 pr-10"
                  placeholder="Enter new secure password"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {newPassword && (
                <div className="flex items-center gap-2 text-xs">
                  {newPassword.length >= 6 ? (
                    <CheckCircle2 className="w-3 h-3 text-green-500" />
                  ) : (
                    <AlertCircle className="w-3 h-3 text-destructive" />
                  )}
                  <span className={newPassword.length >= 6 ? 'text-green-500' : 'text-destructive'}>
                    Minimum 6 characters required
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm New Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pl-10 pr-10"
                  placeholder="Repeat new password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPassword && (
                <div className="flex items-center gap-2 text-xs">
                  {newPassword === confirmPassword ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-green-500" />
                      <span className="text-green-500">Passwords match</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-3 h-3 text-destructive" />
                      <span className="text-destructive">Passwords do not match</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <Button 
              onClick={handlePasswordChange} 
              disabled={isChangingPassword || !newPassword || !confirmPassword || newPassword !== confirmPassword || newPassword.length < 6}
              variant="default"
              className="w-full sm:w-auto"
            >
              {isChangingPassword ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Updating Password...
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 mr-2" />
                  Update Password
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Profile;
