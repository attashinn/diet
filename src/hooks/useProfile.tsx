import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';

interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: 'teacher' | 'student';
  created_at: string;
  updated_at: string;
}

interface TeacherDetails {
  id: string;
  profile_id: string;
  employee_id: string | null;
  department: string;
  designation: string;
  joining_date: string | null;
  subjects: string[] | null;
}

interface StudentDetails {
  id: string;
  profile_id: string;
  roll_number: string;
  registration_number: string | null;
  semester: number;
  technology: string;
  batch: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  address: string | null;
}

export const useProfile = () => {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [teacherDetails, setTeacherDetails] = useState<TeacherDetails | null>(null);
  const [studentDetails, setStudentDetails] = useState<StudentDetails | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Resolve a stored avatar path into a fresh signed URL.
  // Falls back to the original value if it already looks like a URL (legacy data).
  const resolveAvatarUrl = async (avatarPath: string | null): Promise<string | null> => {
    if (!avatarPath) return null;
    if (/^https?:\/\//i.test(avatarPath)) return avatarPath;
    const { data, error } = await supabase.storage
      .from('avatars')
      .createSignedUrl(avatarPath, 3600);
    if (error || !data) return null;
    return data.signedUrl;
  };

  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) {
        setProfile(null);
        setTeacherDetails(null);
        setStudentDetails(null);
        setAvatarUrl(null);
        setLoading(false);
        return;
      }

      if (user.id.startsWith('demo-')) {
        const isStudent = user.id.includes('student');
        const isTeacher = user.id.includes('teacher');
        const isAccountant = user.id.includes('account');
        const role = isStudent ? 'student' : isTeacher ? 'teacher' : 'admin';
        const defaultName = isStudent 
          ? 'Arif Hossain (Student)' 
          : isTeacher 
          ? 'Engr. Tashin Khan (Teacher)' 
          : isAccountant 
          ? 'Accounts Officer' 
          : 'Administrator';
        setProfile({
          id: user.id,
          user_id: user.id,
          full_name: (user.user_metadata?.full_name as string) || defaultName,
          email: user.email || 'admin@daffodil.ac.bd',
          phone: '01700000000',
          avatar_url: null,
          role: role as 'student' | 'teacher',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
        setLoading(false);
        return;
      }

      try {
        // Fetch profile
        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();

        if (profileError) throw profileError;
        
        if (profileData) {
          setProfile(profileData as Profile);
          // Resolve avatar signed URL for private bucket
          setAvatarUrl(await resolveAvatarUrl(profileData.avatar_url));

          // Fetch role-specific details
          if (profileData.role === 'teacher') {
            const { data: teacherData } = await supabase
              .from('teachers')
              .select('id, employee_id, designation, department, system_role, profile_id, joining_date, linkedin_id, google_sites, is_deleted, deleted_at, created_at, updated_at')
              .eq('profile_id', profileData.id)
              .maybeSingle();

            let merged: any = teacherData;
            if (teacherData?.id) {
              const { data: sensitive } = await supabase
                .rpc('get_teacher_sensitive_info', { _teacher_id: teacherData.id });
              const row = Array.isArray(sensitive) ? sensitive[0] : sensitive;
              if (row) merged = { ...teacherData, ...row };
            }
            setTeacherDetails(merged as TeacherDetails | null);

          } else if (profileData.role === 'student') {
            const { data: studentData } = await supabase
              .from('students')
              .select('*')
              .eq('profile_id', profileData.id)
              .maybeSingle();
            
            setStudentDetails(studentData as StudentDetails | null);
          }
        }
      } catch (error) {
        console.error('Error fetching profile:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [user]);

  const updateProfile = async (updates: Partial<Profile>) => {
    if (!user || !profile) return { error: new Error('Not authenticated') };

    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', profile.id);

    if (!error) {
      setProfile({ ...profile, ...updates });
    }

    return { error };
  };

  // Avatar upload validation constants
  const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
  const MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif'
  };

  const uploadAvatar = async (file: File) => {
    if (!user) return { error: new Error('Not authenticated'), url: null };

    // Validate file type
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return { 
        error: new Error('Only image files (JPEG, PNG, WebP, GIF) are allowed'), 
        url: null 
      };
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return { 
        error: new Error('File size cannot exceed 5MB'), 
        url: null 
      };
    }

    // Get extension from MIME type (not from filename)
    const fileExt = MIME_TO_EXT[file.type] || 'jpg';
    const filePath = `${user.id}/${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, file);

    if (uploadError) return { error: uploadError, url: null };

    // Use signed URL for private bucket (1 hour expiry)
    const { data, error: signedUrlError } = await supabase.storage
      .from('avatars')
      .createSignedUrl(filePath, 3600);

    if (signedUrlError || !data) {
      return { error: signedUrlError || new Error('Failed to get signed URL'), url: null };
    }

    // Store the file path (not the signed URL) in profile for later retrieval
    const avatarPath = filePath;
    await updateProfile({ avatar_url: avatarPath });
    setAvatarUrl(data.signedUrl);

    return { error: null, url: data.signedUrl };
  };

  return {
    profile,
    teacherDetails,
    studentDetails,
    avatarUrl,
    loading,
    updateProfile,
    uploadAvatar
  };
};
