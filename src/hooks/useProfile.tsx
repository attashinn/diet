import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getAvatarSignedUrl, uploadAvatarToNeonStorage } from '@/lib/neon-admin';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { normalizeTechnologyCode } from '@/hooks/useSubjects';
import { useAuth } from './useAuth';

export interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: 'teacher' | 'student' | 'hod' | 'admin' | 'accountant';
  created_at: string;
  updated_at: string;
}

export interface TeacherDetails {
  id: string;
  profile_id: string;
  employee_id: string | null;
  department: string;
  department_code?: string | null;
  technology_id?: string | null;
  system_role?: string | null;
  designation: string;
  joining_date: string | null;
  subjects: string[] | null;
}

export interface StudentDetails {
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
  admission_gpa?: number | null;
  diploma_registration?: string | null;
  student_id_diploma?: string | null;
  student_contract?: string | null;
  status?: string | null;
}

export interface StudentEnrollmentSummary {
  termEnrollmentId: string | null;
  sessionId: string | null;
  sessionName: string | null;
  batchId: string | null;
  batchCode: string | null;
  batchName: string | null;
  sectionId: string | null;
  sectionName: string | null;
  technologyCode: string;
  technologyName: string | null;
  semester: number;
  enrollmentStatus: string | null;
  enrolledSubjectIds: string[];
  excludedSubjectIds: string[];
}

export const useProfile = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const userEmail = user?.email;
  const userFullName = user?.user_metadata?.full_name as string | undefined;
  const [profile, setProfile] = useState<Profile | null>(null);
  const [teacherDetails, setTeacherDetails] = useState<TeacherDetails | null>(null);
  const [studentDetails, setStudentDetails] = useState<StudentDetails | null>(null);
  const [studentEnrollment, setStudentEnrollment] = useState<StudentEnrollmentSummary | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadedUserIdRef = useRef<string | null>(null);

  // Resolve a stored avatar path into a fresh signed URL.
  // Falls back to the original value if it already looks like a URL (legacy data).
  const resolveAvatarUrl = async (avatarPath: string | null): Promise<string | null> => {
    if (!avatarPath) return null;
    if (/^https?:\/\//i.test(avatarPath)) return avatarPath;
    return getAvatarSignedUrl(avatarPath);
  };

  const fetchProfile = useCallback(async (background = false) => {
    if (!userId) {
      loadedUserIdRef.current = null;
      setProfile(null);
      setTeacherDetails(null);
      setStudentDetails(null);
      setStudentEnrollment(null);
      setAvatarUrl(null);
      setLoading(false);
      return;
    }

    if (!background && loadedUserIdRef.current !== userId) {
      setLoading(true);
    }

    if (userId.startsWith('demo-')) {
      const isStudent = userId.includes('student');
      const isTeacher = userId.includes('teacher');
      const isAccountant = userId.includes('account');
      const role = isStudent ? 'student' : isTeacher ? 'teacher' : 'admin';
      const defaultName = isStudent
        ? 'Arif Hossain (Student)'
        : isTeacher
        ? 'Engr. Tashin Khan (Teacher)'
        : isAccountant
        ? 'Accounts Officer'
        : 'Administrator';
      setProfile({
        id: userId,
        user_id: userId,
        full_name: userFullName || defaultName,
        email: userEmail || 'admin@daffodil.ac.bd',
        phone: '01700000000',
        avatar_url: null,
        role: role as 'student' | 'teacher',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      setStudentEnrollment(null);
      loadedUserIdRef.current = userId;
      setLoading(false);
      return;
    }

    try {
      // Fetch profile
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profileData) {
        setProfile(profileData as Profile);
        // Resolve avatar signed URL non-blocking so storage latency never blocks workspace load
        void resolveAvatarUrl(profileData.avatar_url)
          .then((resolved) => setAvatarUrl(resolved))
          .catch(() => setAvatarUrl(null));

        // Fetch role-specific details
        if (profileData.role === 'teacher' || profileData.role === 'hod' || profileData.role === 'admin') {
          const { data: teacherData } = await supabase
            .from('teachers')
            .select(
              'id, employee_id, designation, department, department_code, technology_id, system_role, profile_id, joining_date, linkedin_id, google_sites, is_deleted, deleted_at, created_at, updated_at',
            )
            .eq('profile_id', profileData.id)
            .maybeSingle();

          let merged: TeacherDetails | null = teacherData
            ? ({ ...(teacherData as unknown as TeacherDetails) })
            : null;
          if (teacherData?.id) {
            try {
              const { data: sensitive } = await supabase.rpc('get_teacher_sensitive_info', {
                _teacher_id: teacherData.id,
              });
              const row = Array.isArray(sensitive) ? sensitive[0] : sensitive;
              if (row && merged) {
                merged = {
                  ...merged,
                  ...(row as Partial<TeacherDetails>),
                };
              }
            } catch {
              // Optional sensitive details
            }
          }
          setTeacherDetails(merged);
          setStudentDetails(null);
          setStudentEnrollment(null);
        } else if (profileData.role === 'student') {
          const { data: studentData } = await supabase
            .from('students')
            .select('*')
            .eq('profile_id', profileData.id)
            .maybeSingle();

          const typedStudent = (studentData as StudentDetails | null) || null;
          setStudentDetails(typedStudent);
          setTeacherDetails(null);

          if (typedStudent) {
            const [termRes, techRes] = await Promise.all([
              supabase
                .from('student_term_enrollments')
                .select('*')
                .eq('student_id', typedStudent.id)
                .order('enrolled_at', { ascending: false })
                .order('created_at', { ascending: false })
                .limit(5),
              supabase.from('technologies').select('code, name'),
            ]);

            const termRows = termRes.data || [];
            const activeTerm =
              termRows.find((r) => r.status === 'active' || r.status === 'enrolled') ||
              termRows[0] ||
              null;
            const resolvedTechCode =
              normalizeTechnologyCode(activeTerm?.technology_code || typedStudent.technology) ||
              activeTerm?.technology_code ||
              typedStudent.technology;
            const resolvedSemester = activeTerm?.semester ?? typedStudent.semester;

            const matchingTech = (techRes.data || []).find(
              (t) =>
                t.code === resolvedTechCode ||
                t.code === typedStudent.technology ||
                t.name === typedStudent.technology,
            );

            const [subjEnrollRes, sessionRes, batchRes, sectionRes] = await Promise.all([
              activeTerm?.id
                ? supabase
                    .from('student_subject_enrollments')
                    .select('subject_id, status')
                    .eq('student_id', typedStudent.id)
                    .eq('term_enrollment_id', activeTerm.id)
                : supabase
                    .from('student_subject_enrollments')
                    .select('subject_id, status')
                    .eq('student_id', typedStudent.id)
                    .eq('semester', resolvedSemester),
              activeTerm?.session_id
                ? supabase
                    .from('academic_sessions')
                    .select('id, name')
                    .eq('id', activeTerm.session_id)
                    .maybeSingle()
                : Promise.resolve({ data: null, error: null }),
              activeTerm?.batch_id
                ? supabase
                    .from('academic_batches')
                    .select('id, batch_code, name')
                    .eq('id', activeTerm.batch_id)
                    .maybeSingle()
                : Promise.resolve({ data: null, error: null }),
              activeTerm?.section_id
                ? supabase
                    .from('academic_sections')
                    .select('id, section_code, name')
                    .eq('id', activeTerm.section_id)
                    .maybeSingle()
                : Promise.resolve({ data: null, error: null }),
            ]);

            const subjectRows = subjEnrollRes.data || [];
            const excludedSubjectIds: string[] = [];
            const enrolledSubjectIds: string[] = [];
            for (const row of subjectRows) {
              if (row.status === 'dropped' || row.status === 'withdrawn') {
                excludedSubjectIds.push(row.subject_id);
              } else {
                enrolledSubjectIds.push(row.subject_id);
              }
            }

            setStudentEnrollment({
              termEnrollmentId: activeTerm?.id || null,
              sessionId: activeTerm?.session_id || null,
              sessionName: sessionRes.data?.name || null,
              batchId: activeTerm?.batch_id || null,
              batchCode: batchRes.data?.batch_code || typedStudent.batch || null,
              batchName: batchRes.data?.name || null,
              sectionId: activeTerm?.section_id || null,
              sectionName: sectionRes.data?.name || sectionRes.data?.section_code || null,
              technologyCode: resolvedTechCode,
              technologyName: matchingTech?.name || null,
              semester: resolvedSemester,
              enrollmentStatus: activeTerm?.status || typedStudent.status || null,
              enrolledSubjectIds,
              excludedSubjectIds,
            });
          } else {
            setStudentEnrollment(null);
          }
        }
      }
      loadedUserIdRef.current = userId;
    } catch (error) {
      console.error('Error fetching profile:', error);
    } finally {
      setLoading(false);
    }
  }, [userId, userEmail, userFullName]);

  useEffect(() => {
    void fetchProfile(false);
  }, [fetchProfile]);

  useLiveSync(['profiles', 'students', 'assignments', 'subjects'], () => fetchProfile(true), {
    enabled: Boolean(userId) && !userId?.startsWith('demo-'),
    intervalMs: 12000,
  });

  const updateProfile = async (updates: Partial<Profile>) => {
    if (!user || !profile) return { error: new Error('Not authenticated') };

    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', profile.id);

    if (!error) {
      setProfile({ ...profile, ...updates });
      emitSync('profiles');
    }

    return { error };
  };

  // Avatar upload validation constants
  const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

  const uploadAvatar = async (file: File) => {
    if (!user) return { error: new Error('Not authenticated'), url: null };

    // Validate file type
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return {
        error: new Error('Only image files (JPEG, PNG, WebP, GIF) are allowed'),
        url: null,
      };
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return {
        error: new Error('File size cannot exceed 5MB'),
        url: null,
      };
    }

    try {
      const { key, viewUrl } = await uploadAvatarToNeonStorage(file);
      await updateProfile({ avatar_url: key });
      setAvatarUrl(viewUrl);
      return { error: null, url: viewUrl };
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err : new Error('Avatar upload failed'),
        url: null,
      };
    }
  };

  return {
    profile,
    teacherDetails,
    studentDetails,
    studentEnrollment,
    avatarUrl,
    loading,
    updateProfile,
    uploadAvatar,
    refetch: () => fetchProfile(false),
  };
};
