import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Award,
  Ban,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  FileWarning,
  GraduationCap,
  KeyRound,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldOff,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UsersRound,
  Wallet,
  X
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole, useAllUserRoles, AppRole } from '@/hooks/useUserRole';
import { useStudents } from '@/hooks/useStudents';
import { useTeachers } from '@/hooks/useTeachers';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useSubjects, Subject, normalizeTechnologyCode } from '@/hooks/useSubjects';
import { useAcademicStructure } from '@/hooks/useAcademicStructure';
import { supabase } from '@/integrations/supabase/client';
import { onboardUserInNeon } from '@/lib/neon-onboarding';
import {
  deleteUserCompletely,
  enrollStudentTermRpc,
  logActivity,
  provisionStaffAccount,
  requestNeonPasswordReset,
  resolveRoleConflictRpc,
  setUserAccountStatusRpc,
} from '@/lib/neon-admin';
import {
  detectUserRoleConflicts,
  formatAccountStatusLabel,
  normalizeAccountStatus,
} from '@/lib/admin-utils';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import {
  computeAttendanceMetrics,
  normalizeAttendanceStatus,
  resolveAttendancePolicy,
  type AttendancePolicyConfig,
} from '@/lib/attendance-utils';
import DashboardLayout from '@/components/DashboardLayout';
import { cn } from '@/lib/utils';
import { getInitials, getAvatarColor } from '@/lib/avatar-utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import SendNotificationForm from '@/components/SendNotificationForm';
import BulkImport from '@/components/BulkImport';
import RecycleBin from '@/components/RecycleBin';
import ActivityLogViewer from '@/components/ActivityLogViewer';
import RealtimeAuditViewer from '@/components/RealtimeAuditViewer';
import AnomalyRuleManager from '@/components/AnomalyRuleManager';
import CredentialsDialog, { CredentialsTarget } from '@/components/CredentialsDialog';
import HodLeadershipPanel from '@/components/HodLeadershipPanel';
import { AcademicStructureManager } from '@/components/admin/AcademicStructureManager';
import { LegacyMappingReviewPanel } from '@/components/admin/LegacyMappingReviewPanel';
import { AdminApprovalQueuePanel } from '@/components/admin/AdminApprovalQueuePanel';
import { InstitutionSettingsPanel } from '@/components/admin/InstitutionSettingsPanel';

interface UserWithProfile {
  id: string;
  email: string;
  full_name: string;
  role: string;
  user_id: string;
  account_status?: string | null;
  suspension_reason?: string | null;
  revocation_reason?: string | null;
}

const formatSemesterLabel = (sem?: number | null) => {
  const n = sem || 1;
  if (n === 1) return '1st Semester';
  if (n === 2) return '2nd Semester';
  if (n === 3) return '3rd Semester';
  return `${n}th Semester`;
};

const roleLabels: Record<AppRole, string> = {
  admin: 'Administrator',
  hod: 'Head of Department',
  teacher: 'Faculty',
  student: 'Student',
  accountant: 'Accountant'
};

const roleBadgeStyles: Record<AppRole, { pill: string; dot: string }> = {
  admin: {
    pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
    dot: 'bg-rose-500',
  },
  hod: {
    pill: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/20',
    dot: 'bg-cyan-500',
  },
  teacher: {
    pill: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20',
    dot: 'bg-indigo-500',
  },
  student: {
    pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    dot: 'bg-emerald-500',
  },
  accountant: {
    pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
    dot: 'bg-amber-500',
  },
};

function RolePill({ role }: { role: AppRole }) {
  const style = roleBadgeStyles[role] || roleBadgeStyles.student;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        style.pill
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} />
      {roleLabels[role]}
    </span>
  );
}

// Teacher form interface
interface TeacherFormData {
  full_name: string;
  email: string;
  phone: string;
  employee_id: string;
  designation: string;
  department: string;
}

// Student form interface
interface StudentFormData {
  full_name: string;
  email: string;
  phone: string;
  roll_number: string;
  registration_number: string;
  technology: string;
  semester: number;
  batch: string;
  session_id: string;
  batch_id: string;
  section_id: string;
  generate_fees: boolean;
  guardian_name: string;
  guardian_phone: string;
  address: string;
  admission_gpa: string;
  is_golden_a_plus: boolean;
}

// Subject form interface
interface SubjectFormData {
  code: string;
  name: string;
  name_bn: string;
  semester: number;
  credit_theory: number;
  credit_practical: number;
  subject_type: 'theory' | 'practical' | 'both';
  technology: string;
}

const AdminPanel = () => {
  const navigate = useNavigate();
  const { user, signOut, loading: authLoading } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { role: userRole, isAdmin, loading: roleLoading } = useUserRole(user?.id);
  const { userRoles, assignRole, updateRole, removeRole, refetch: refetchRoles } = useAllUserRoles();
  const { students, loading: studentsLoading, refetch: refetchStudents } = useStudents();
  const { teachers, loading: teachersLoading, refetch: refetchTeachers } = useTeachers();
  const { technologies, loading: techLoading } = useTechnologies();
  const { subjects, loading: subjectsLoading, addSubject, updateSubject, deleteSubject, refetch: refetchSubjects } = useSubjects();
  const { sessions: academicSessions, batches: academicBatches, sections: academicSections, reviews: academicMappingReviews } = useAcademicStructure({ includeReviews: true });

  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(tabFromUrl || 'users');

  useEffect(() => {
    const target = tabFromUrl || 'users';
    if (target !== activeTab) {
      setActiveTab(target);
    }
  }, [tabFromUrl]);

  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab);
    setSearchParams({ tab: newTab });
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [teacherPage, setTeacherPage] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    const stored = Number(localStorage.getItem('admin.teacherPage'));
    return Number.isFinite(stored) && stored >= 1 ? stored : 1;
  });
  useEffect(() => {
    localStorage.setItem('admin.teacherPage', String(teacherPage));
  }, [teacherPage]);
  const [teachersPerPage, setTeachersPerPage] = useState<number>(() => {
    if (typeof window === 'undefined') return 10;
    const stored = Number(localStorage.getItem('admin.teachersPerPage'));
    return [10, 25, 50, 100].includes(stored) ? stored : 10;
  });
  useEffect(() => {
    localStorage.setItem('admin.teachersPerPage', String(teachersPerPage));
  }, [teachersPerPage]);

  // Auto-reset teacher page when filtered results shrink below current page
  const filteredTeachersCount = useMemo(() => {
    const q = teacherSearch.toLowerCase().trim();
    if (!q) return teachers.length;
    return teachers.filter(t =>
      t.profile?.full_name?.toLowerCase().includes(q) ||
      t.profile?.email?.toLowerCase().includes(q)
    ).length;
  }, [teachers, teacherSearch]);
  const totalTeacherPages = Math.max(1, Math.ceil(filteredTeachersCount / teachersPerPage));
  useEffect(() => {
    if (teacherPage > totalTeacherPages) setTeacherPage(totalTeacherPages);
    else if (teacherPage < 1) setTeacherPage(1);
  }, [totalTeacherPages, teacherPage]);
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all');
  const [allProfiles, setAllProfiles] = useState<UserWithProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(true);

  // Role assignment dialog
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<AppRole>('student');
  const [roleAssignReason, setRoleAssignReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Account suspension / permission revocation modal
  const [statusModal, setStatusModal] = useState<{
    userId: string;
    email: string;
    fullName: string;
    targetStatus: 'suspended' | 'revoked' | 'active';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // Staff (Admin / Accountant) account creation dialog
  const [isStaffDialogOpen, setIsStaffDialogOpen] = useState(false);
  const [staffForm, setStaffForm] = useState<{
    full_name: string;
    email: string;
    phone: string;
    role: 'admin' | 'accountant';
  }>({
    full_name: '',
    email: '',
    phone: '',
    role: 'accountant',
  });

  // Unified confirmation modal (replaces native browser confirm)
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [isConfirmingAction, setIsConfirmingAction] = useState(false);
  const [credentialsTarget, setCredentialsTarget] = useState<CredentialsTarget | null>(null);

  // Teacher dialog
  const [isTeacherDialogOpen, setIsTeacherDialogOpen] = useState(false);
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [editingTeacherProfileId, setEditingTeacherProfileId] = useState<string | null>(null);
  const [teacherForm, setTeacherForm] = useState<TeacherFormData>({
    full_name: '',
    email: '',
    phone: '',
    employee_id: '',
    designation: 'Teacher',
    department: ''
  });

  // Student dialog
  const [isStudentDialogOpen, setIsStudentDialogOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editingStudentProfileId, setEditingStudentProfileId] = useState<string | null>(null);
  const [studentForm, setStudentForm] = useState<StudentFormData>({
    full_name: '',
    email: '',
    phone: '',
    roll_number: '',
    registration_number: '',
    technology: '',
    semester: 1,
    batch: '',
    session_id: '',
    batch_id: '',
    section_id: '',
    generate_fees: false,
    guardian_name: '',
    guardian_phone: '',
    address: '',
    admission_gpa: '',
    is_golden_a_plus: false
  });

  // Subject dialog
  const [isSubjectDialogOpen, setIsSubjectDialogOpen] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subjectForm, setSubjectForm] = useState<SubjectFormData>({
    code: '',
    name: '',
    name_bn: '',
    semester: 1,
    credit_theory: 0,
    credit_practical: 0,
    subject_type: 'theory',
    technology: ''
  });
  const [subjectSearchQuery, setSubjectSearchQuery] = useState('');
  const [subjectFilterSemester, setSubjectFilterSemester] = useState<number | null>(null);
  const [subjectFilterTech, setSubjectFilterTech] = useState<string>('');
  const [subjectViewMode, setSubjectViewMode] = useState<'table' | 'grouped' | 'technology'>('table');

  // User deletion state
  const [userToDelete, setUserToDelete] = useState<{ id: string; email: string; name: string } | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Teacher Academic Workload & Portal Oversight state
  const [workloadTeacher, setWorkloadTeacher] = useState<any | null>(null);
  const [teacherAssignmentsList, setTeacherAssignmentsList] = useState<any[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [assignTech, setAssignTech] = useState('85');
  const [assignSemester, setAssignSemester] = useState(1);
  const [assignBatchId, setAssignBatchId] = useState('');
  const [assignSubjectId, setAssignSubjectId] = useState('');
  const [isSubmittingAssignment, setIsSubmittingAssignment] = useState(false);

  const [attendanceRateBadge, setAttendanceRateBadge] = useState<string>('—');
  const [courseworkCountBadge, setCourseworkCountBadge] = useState<number>(0);
  const [materialsCountBadge, setMaterialsCountBadge] = useState<number>(0);
  const [assessmentsCountBadge, setAssessmentsCountBadge] = useState<number>(0);
  const fetchAdminAttendanceSummary = useCallback(async () => {
    try {
      const [attRes, polRes, cwRes, matRes, sheetRes] = await Promise.all([
        supabase.from('attendance').select('status'),
        supabase.from('attendance_policies').select('*').eq('is_active', true),
        supabase.from('academic_assignments').select('id').in('status', ['published', 'closed']),
        supabase.from('course_materials').select('id').eq('status', 'published'),
        supabase.from('assessment_sheets').select('id'),
      ]);
      setCourseworkCountBadge(cwRes.data?.length ?? 0);
      setMaterialsCountBadge(matRes.data?.length ?? 0);
      setAssessmentsCountBadge(sheetRes.data?.length ?? 0);
      const rows = attRes.data || [];
      if (rows.length === 0) {
        setAttendanceRateBadge('—');
        return;
      }
      const counts = { present: 0, absent: 0, late: 0, excused: 0 };
      for (const r of rows) counts[normalizeAttendanceStatus(r.status)] += 1;
      const pol = resolveAttendancePolicy((polRes.data || []) as unknown as AttendancePolicyConfig[]);
      const metrics = computeAttendanceMetrics(counts, pol);
      setAttendanceRateBadge(`${Math.round(metrics.percentage)}%`);
    } catch {
      // Ignore transient summary errors
    }
  }, []);

  useEffect(() => {
    void fetchAdminAttendanceSummary();
  }, [fetchAdminAttendanceSummary]);

  useLiveSync(['attendance', 'routines', 'coursework', 'materials', 'marks'], fetchAdminAttendanceSummary);

  const assignBatchesForTech = useMemo(
    () => academicBatches.filter((b) => b.technology_code === assignTech),
    [academicBatches, assignTech],
  );

  useEffect(() => {
    if (assignBatchesForTech.length === 0) {
      if (assignBatchId) setAssignBatchId('');
    } else if (!assignBatchesForTech.some((b) => b.id === assignBatchId)) {
      setAssignBatchId(assignBatchesForTech[0].id);
    }
  }, [assignBatchesForTech, assignBatchId]);

  // Confirm delete user
  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    if (userToDelete.id === user?.id) {
      toast.error('You cannot delete your own admin account.');
      setUserToDelete(null);
      return;
    }
    setIsDeletingUser(true);
    try {
      await deleteUserCompletely(userToDelete.id);

      toast.success(`User ${userToDelete.email} permanently deleted`);
      setUserToDelete(null);
      setAllProfiles(prev => prev.filter(p => p.user_id !== userToDelete.id));
      emitSync(['users', 'roles', 'teachers', 'students', 'activity-logs']);
      refetchRoles();
      refetchTeachers();
      refetchStudents();
    } catch (err: any) {
      console.error('Delete user error:', err);
      toast.error(err.message || 'Failed to delete user');
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Open teacher academic workload and portals
  const handleOpenTeacherWorkload = async (teacher: any) => {
    setWorkloadTeacher(teacher);
    setLoadingAssignments(true);
    try {
      const { data, error } = await supabase
        .from('teacher_subject_assignments')
        .select(`
          id,
          teacher_id,
          subject_id,
          technology_code,
          semester,
          batch,
          is_active,
          subject:subjects (
            id,
            code,
            name,
            name_bn,
            credit_total,
            subject_type
          )
        `)
        .eq('teacher_id', teacher.id)
        .eq('is_active', true);
      if (!error && data) {
        setTeacherAssignmentsList(data);
      }
    } catch (err) {
      console.error('Failed to load assignments:', err);
    } finally {
      setLoadingAssignments(false);
    }
  };

  // Assign subject to teacher
  const handleAssignSubjectToTeacher = async () => {
    if (!workloadTeacher || !assignSubjectId) {
      toast.error('Please select a subject to assign');
      return;
    }
    const selectedBatch = assignBatchesForTech.find((b) => b.id === assignBatchId);
    const activeSessionId =
      selectedBatch?.session_id ||
      academicSessions.find((s) => s.is_current)?.id ||
      academicSessions[0]?.id;

    if (!selectedBatch || !activeSessionId) {
      toast.error('No batch/session configured for this technology; open Teacher Assignment console');
      return;
    }

    setIsSubmittingAssignment(true);
    try {
      const { error } = await supabase
        .from('teacher_subject_assignments')
        .insert([{
          teacher_id: workloadTeacher.id,
          subject_id: assignSubjectId,
          technology_code: assignTech,
          semester: assignSemester,
          session_id: activeSessionId,
          batch_id: selectedBatch.id,
          batch: selectedBatch.batch_code,
          scope_all_batches: false,
          scope_all_sections: true,
          is_active: true
        }]);
      if (error) throw error;
      emitSync('assignments');
      await logActivity('create', 'teacher', workloadTeacher.id, {
        subject_id: assignSubjectId,
        technology_code: assignTech,
        semester: assignSemester,
        batch: selectedBatch.batch_code,
      });
      toast.success('Subject assigned successfully!');
      setAssignSubjectId('');
      handleOpenTeacherWorkload(workloadTeacher);
    } catch (err: any) {
      toast.error(err.message || 'Failed to assign subject');
    } finally {
      setIsSubmittingAssignment(false);
    }
  };

  // Deactivate subject assignment
  const handleRemoveAssignment = async (assignmentId: string) => {
    try {
      const { error } = await supabase
        .from('teacher_subject_assignments')
        .update({ is_active: false })
        .eq('id', assignmentId);
      if (error) throw error;
      emitSync('assignments');
      await logActivity('update', 'teacher', workloadTeacher?.id ?? assignmentId, {
        assignment_id: assignmentId,
        is_active: false,
      });
      toast.success('Assignment deactivated');
      if (workloadTeacher) {
        handleOpenTeacherWorkload(workloadTeacher);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to deactivate assignment');
    }
  };

  // Password is now sent via email only for security - no modal needed

  // Fetch all profiles
  const fetchAllProfiles = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setAllProfiles(data as UserWithProfile[]);
    } catch (err) {
      console.error('Error fetching profiles:', err);
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      fetchAllProfiles();
    }
  }, [isAdmin, fetchAllProfiles]);

  useLiveSync(['users', 'roles', 'teachers', 'students'], fetchAllProfiles, {
    enabled: Boolean(isAdmin),
  });

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  // Check auth and admin status
  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  if (authLoading || profileLoading || roleLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  // Check if user is admin
  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="max-w-md">
          <CardContent className="pt-6">
            <div className="text-center">
              <AlertTriangle className="w-16 h-16 text-destructive mx-auto mb-4" />
              <h2 className="text-xl font-bold mb-2">Access Denied</h2>
              <p className="text-muted-foreground mb-4">
                Admin privileges required to access this portal.
              </p>
              <Button onClick={() => navigate('/')}>Return to Home</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const roleConflicts = detectUserRoleConflicts(
    allProfiles,
    userRoles.map((r) => ({ id: r.id, user_id: r.user_id, role: r.role })),
  );

  const handleAssignRole = async () => {
    if (!selectedUserId || !selectedRole) {
      toast.error('Please select user and role');
      return;
    }

    setIsSaving(true);
    const { error } = await assignRole(selectedUserId, selectedRole, roleAssignReason || null);

    if (error) {
      toast.error(error.message || 'Failed to assign role');
    } else {
      await fetchAllProfiles();
      refetchTeachers();
      emitSync(['users', 'roles', 'teachers']);
      toast.success('Role assigned and synced cleanly');
      setIsAssignDialogOpen(false);
      setSelectedUserId('');
      setSelectedRole('student');
      setRoleAssignReason('');
    }
    setIsSaving(false);
  };

  const handleUpdateRole = async (id: string, newRole: AppRole) => {
    const { error } = await updateRole(id, newRole, 'Role updated via Admin Role Matrix');
    if (error) {
      toast.error(error.message || 'Failed to update role');
    } else {
      await fetchAllProfiles();
      refetchTeachers();
      emitSync(['users', 'roles', 'teachers']);
      toast.success('Role updated and synced');
    }
  };

  const handleRemoveRole = (id: string) => {
    const existing = userRoles.find(r => r.id === id);
    setPendingConfirm({
      title: 'Revoke Role & Permissions',
      description: `Revoke "${existing?.role || ''}" permissions from ${existing?.profile?.full_name || existing?.profile?.email || 'this user'}? This immediately blocks all portal access.`,
      confirmLabel: 'Revoke Permissions',
      onConfirm: async () => {
        const { error } = await removeRole(id, 'Revoked via Admin Role Matrix');
        if (error) {
          toast.error(error.message || 'Failed to revoke permissions');
          return;
        }
        await fetchAllProfiles();
        refetchTeachers();
        emitSync(['users', 'roles', 'teachers']);
        toast.success('Permissions revoked successfully');
      },
    });
  };

  const handleAccountLifecycleSubmit = async () => {
    if (!statusModal) return;
    setIsSaving(true);
    try {
      await setUserAccountStatusRpc({
        targetUserId: statusModal.userId,
        status: statusModal.targetStatus,
        reason: statusReason || null,
      });
      toast.success(
        statusModal.targetStatus === 'suspended'
          ? `Account suspended: ${statusModal.email}`
          : statusModal.targetStatus === 'revoked'
            ? `Permissions revoked: ${statusModal.email}`
            : `Account reactivated: ${statusModal.email}`,
      );
      setStatusModal(null);
      setStatusReason('');
      await Promise.all([fetchAllProfiles(), refetchRoles(), refetchTeachers()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update account status');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResolveConflict = async (userId: string, keepRole: AppRole) => {
    setIsSaving(true);
    try {
      await resolveRoleConflictRpc({
        targetUserId: userId,
        keepRole,
        reason: `Resolved conflicting role overlap to canonical role "${keepRole}"`,
      });
      toast.success(`Role conflict resolved (${keepRole})`);
      await Promise.all([fetchAllProfiles(), refetchRoles(), refetchTeachers()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to resolve role conflict');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateStaff = async () => {
    if (!staffForm.full_name.trim() || !staffForm.email.trim()) {
      toast.error('Full name and email are required');
      return;
    }
    setIsSaving(true);
    try {
      const res = await provisionStaffAccount({
        email: staffForm.email,
        fullName: staffForm.full_name,
        phone: staffForm.phone,
        role: staffForm.role,
      });
      toast.success(
        res.tempPassword
          ? `${staffForm.role === 'admin' ? 'Admin' : 'Accountant'} account created. Temporary password: ${res.tempPassword}`
          : `${staffForm.role === 'admin' ? 'Admin' : 'Accountant'} role provisioned for ${staffForm.email}`,
        { duration: res.tempPassword ? 10000 : 4000 }
      );
      setIsStaffDialogOpen(false);
      setCredentialsTarget({
        userId: res.userId,
        email: staffForm.email.trim(),
        fullName: staffForm.full_name.trim(),
        roleLabel: staffForm.role,
        tempPassword: res.tempPassword,
      });
      setStaffForm({ full_name: '', email: '', phone: '', role: 'accountant' });
      await fetchAllProfiles();
      refetchRoles();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create account');
    } finally {
      setIsSaving(false);
    }
  };

  // Add new teacher using Neon onboarding
  const handleAddTeacher = async () => {
    if (!teacherForm.full_name.trim() || !teacherForm.email.trim()) {
      toast.error('Name and email are required');
      return;
    }

    setIsSaving(true);
    try {
      const result = await onboardUserInNeon({
        email: teacherForm.email.trim(),
        full_name: teacherForm.full_name.trim(),
        phone: teacherForm.phone.trim() || null,
        role: 'teacher',
        employee_id: teacherForm.employee_id.trim() || null,
        designation: teacherForm.designation.trim() || 'Teacher',
        department: teacherForm.department.trim() || null,
      });

      toast.success(result.message, { duration: result.temp_password ? 10000 : 4000 });
      await logActivity('create', 'teacher', result.user_id ?? teacherForm.email, {
        name: teacherForm.full_name.trim(),
        email: teacherForm.email.trim(),
      });
      emitSync(['teachers', 'users', 'roles']);
      setCredentialsTarget({
        userId: result.user_id,
        email: teacherForm.email.trim(),
        fullName: teacherForm.full_name.trim(),
        roleLabel: 'Faculty',
        employeeOrRoll: teacherForm.employee_id.trim() || null,
        tempPassword: result.temp_password,
      });
      closeTeacherDialog();
      refetchTeachers();
      refetchRoles();
      fetchAllProfiles();
    } catch (err: any) {
      console.error('Error adding teacher:', err);
      toast.error(err.message || 'Failed to onboard teacher');
    } finally {
      setIsSaving(false);
    }
  };

  // Edit teacher - open dialog with existing data
  const handleEditTeacher = (teacher: any) => {
    setEditingTeacherId(teacher.id);
    setEditingTeacherProfileId(teacher.profile?.id || null);
    setTeacherForm({
      full_name: teacher.profile?.full_name || '',
      email: teacher.profile?.email || '',
      phone: teacher.profile?.phone || '',
      employee_id: teacher.employee_id || '',
      designation: teacher.designation || 'Teacher',
      department: teacher.department || ''
    });
    setIsTeacherDialogOpen(true);
  };

  // Update existing teacher
  const handleUpdateTeacher = async () => {
    if (!teacherForm.full_name.trim() || !teacherForm.email.trim()) {
      toast.error('Name and email are required');
      return;
    }

    setIsSaving(true);
    try {
      // Update profile
      if (editingTeacherProfileId) {
        const { error: profileError } = await supabase
          .from('profiles')
          .update({
            full_name: teacherForm.full_name.trim(),
            email: teacherForm.email.trim(),
            phone: teacherForm.phone.trim() || null
          })
          .eq('id', editingTeacherProfileId);

        if (profileError) throw profileError;
      }

      // Update teacher record
      const deptVal = teacherForm.department.trim() || null;
      const matchingTech = deptVal
        ? technologies.find(
            (t) => t.code === deptVal || t.name.toLowerCase() === deptVal.toLowerCase(),
          )
        : null;
      const { error: teacherError } = await supabase
        .from('teachers')
        .update({
          employee_id: teacherForm.employee_id.trim() || null,
          designation: teacherForm.designation.trim() || 'Teacher',
          department: matchingTech?.name || deptVal,
          department_code: matchingTech?.code || (deptVal ? normalizeTechnologyCode(deptVal) : null),
          technology_id: matchingTech?.id || null,
        })
        .eq('id', editingTeacherId);

      if (teacherError) throw teacherError;

      await logActivity('update', 'teacher', editingTeacherId, {
        name: teacherForm.full_name.trim(),
        email: teacherForm.email.trim(),
      });
      emitSync(['teachers', 'users']);
      toast.success('Teacher information updated successfully');
      closeTeacherDialog();
      refetchTeachers();
      fetchAllProfiles();
    } catch (err: any) {
      console.error('Error updating teacher:', err);
      toast.error('Failed to update teacher record');
    } finally {
      setIsSaving(false);
    }
  };

  // Close teacher dialog and reset state
  const closeTeacherDialog = () => {
    setIsTeacherDialogOpen(false);
    setEditingTeacherId(null);
    setEditingTeacherProfileId(null);
    setTeacherForm({
      full_name: '',
      email: '',
      phone: '',
      employee_id: '',
      designation: 'Teacher',
      department: ''
    });
  };

  // Add new student using Neon onboarding
  const handleAddStudent = async () => {
    if (!studentForm.full_name.trim() || !studentForm.roll_number.trim()) {
      toast.error('Name and roll number are required');
      return;
    }

    setIsSaving(true);
    try {
      const studentEmail = studentForm.email.trim() || `${studentForm.roll_number.trim()}@student.dpi`;

      const selectedBatchObj = academicBatches.find((b) => b.id === studentForm.batch_id);

      const result = await onboardUserInNeon({
        email: studentEmail,
        full_name: studentForm.full_name.trim(),
        phone: studentForm.phone.trim() || null,
        role: 'student',
        roll_number: studentForm.roll_number.trim(),
        registration_number: studentForm.registration_number.trim() || null,
        technology: studentForm.technology || null,
        semester: studentForm.semester || 1,
        batch: studentForm.batch.trim() || selectedBatchObj?.batch_code || null,
        guardian_name: studentForm.guardian_name.trim() || null,
        guardian_phone: studentForm.guardian_phone.trim() || null,
        address: studentForm.address.trim() || null,
        admission_gpa: studentForm.admission_gpa ? parseFloat(studentForm.admission_gpa) : null,
        is_golden_a_plus: Boolean(studentForm.is_golden_a_plus && parseFloat(studentForm.admission_gpa || '0') >= 5),
      });

      if (result.profile_id && studentForm.technology) {
        const { data: createdStu } = await supabase
          .from('students')
          .select('id')
          .eq('profile_id', result.profile_id)
          .maybeSingle();
        if (createdStu?.id) {
          await enrollStudentTermRpc({
            studentId: createdStu.id,
            technologyCode: studentForm.technology,
            semester: studentForm.semester || 1,
            sessionId: studentForm.session_id || selectedBatchObj?.session_id || null,
            batchId: studentForm.batch_id || null,
            sectionId: studentForm.section_id || null,
            generateFees: studentForm.generate_fees,
          });
        }
      }

      toast.success(result.message, { duration: result.temp_password ? 10000 : 4000 });
      await logActivity('create', 'student', result.user_id ?? studentEmail, {
        name: studentForm.full_name.trim(),
        email: studentEmail,
      });
      emitSync(['students', 'users', 'roles']);
      setCredentialsTarget({
        userId: result.user_id,
        email: studentEmail,
        fullName: studentForm.full_name.trim(),
        roleLabel: 'Student',
        employeeOrRoll: studentForm.roll_number.trim(),
        tempPassword: result.temp_password,
      });
      closeStudentDialog();
      refetchStudents();
      refetchRoles();
      fetchAllProfiles();
    } catch (err: any) {
      console.error('Error adding student:', err);
      toast.error(err.message || 'Failed to add student');
    } finally {
      setIsSaving(false);
    }
  };

  // Edit student - open dialog with existing data
  const handleEditStudent = (student: any) => {
    const matchedBatch = academicBatches.find((b) => b.id === student.batch_id) ||
      academicBatches.find((b) => b.batch_code === student.batch && b.technology_code === normalizeTechnologyCode(student.technology));
    setEditingStudentId(student.id);
    setEditingStudentProfileId(student.profile?.id || null);
    setStudentForm({
      full_name: student.profile?.full_name || '',
      email: student.profile?.email || '',
      phone: student.profile?.phone || '',
      roll_number: student.roll_number || '',
      registration_number: student.registration_number || '',
      technology: normalizeTechnologyCode(student.technology) || student.technology || '',
      semester: student.semester || 1,
      batch: student.batch || matchedBatch?.batch_code || '',
      session_id: student.session_id || matchedBatch?.session_id || '',
      batch_id: student.batch_id || matchedBatch?.id || '',
      section_id: student.section_id || '',
      generate_fees: false,
      guardian_name: student.guardian_name || '',
      guardian_phone: student.guardian_phone || '',
      address: student.address || '',
      admission_gpa: student.admission_gpa ? String(student.admission_gpa) : '',
      is_golden_a_plus: Boolean(student.is_golden_a_plus)
    });
    setIsStudentDialogOpen(true);
  };

  // Update existing student
  const handleUpdateStudent = async () => {
    if (!studentForm.full_name.trim() || !studentForm.roll_number.trim()) {
      toast.error('Name and roll number are required');
      return;
    }

    setIsSaving(true);
    try {
      const selectedBatchObj = academicBatches.find((b) => b.id === studentForm.batch_id);
      // Update profile
      if (editingStudentProfileId) {
        const { error: profileError } = await supabase
          .from('profiles')
          .update({
            full_name: studentForm.full_name.trim(),
            email: studentForm.email.trim() || `${studentForm.roll_number.trim()}@student.dpi`,
            phone: studentForm.phone.trim() || null
          })
          .eq('id', editingStudentProfileId);

        if (profileError) throw profileError;
      }

      // Update student record
      const { error: studentError } = await supabase
        .from('students')
        .update({
          roll_number: studentForm.roll_number.trim(),
          registration_number: studentForm.registration_number.trim() || null,
          technology: studentForm.technology || null,
          semester: studentForm.semester || 1,
          batch: studentForm.batch.trim() || selectedBatchObj?.batch_code || null,
          guardian_name: studentForm.guardian_name.trim() || null,
          guardian_phone: studentForm.guardian_phone.trim() || null,
          address: studentForm.address.trim() || null,
          admission_gpa: studentForm.admission_gpa ? parseFloat(studentForm.admission_gpa) : null,
          is_golden_a_plus: Boolean(studentForm.is_golden_a_plus && parseFloat(studentForm.admission_gpa || '0') >= 5)
        })
        .eq('id', editingStudentId);

      if (studentError) throw studentError;

      if (editingStudentId && studentForm.technology) {
        await enrollStudentTermRpc({
          studentId: editingStudentId,
          technologyCode: studentForm.technology,
          semester: studentForm.semester || 1,
          sessionId: studentForm.session_id || selectedBatchObj?.session_id || null,
          batchId: studentForm.batch_id || null,
          sectionId: studentForm.section_id || null,
          generateFees: studentForm.generate_fees,
        });
      }

      await logActivity('update', 'student', editingStudentId, {
        name: studentForm.full_name.trim(),
        email: studentForm.email.trim(),
      });
      emitSync(['students', 'users']);
      toast.success('Student information updated successfully');
      closeStudentDialog();
      refetchStudents();
      fetchAllProfiles();
    } catch (err: any) {
      console.error('Error updating student:', err);
      toast.error('Failed to update student record');
    } finally {
      setIsSaving(false);
    }
  };

  // Close student dialog and reset state
  const closeStudentDialog = () => {
    setIsStudentDialogOpen(false);
    setEditingStudentId(null);
    setEditingStudentProfileId(null);
    setStudentForm({
      full_name: '',
      email: '',
      phone: '',
      roll_number: '',
      registration_number: '',
      technology: '',
      semester: 1,
      batch: '',
      session_id: '',
      batch_id: '',
      section_id: '',
      generate_fees: false,
      guardian_name: '',
      guardian_phone: '',
      address: '',
      admission_gpa: '',
      is_golden_a_plus: false
    });
  };

  // Soft-delete teacher
  const handleDeleteTeacher = (teacherId: string, _profileId: string | null) => {
    const target = teachers.find(t => t.id === teacherId);
    setPendingConfirm({
      title: 'Move Teacher to Recycle Bin',
      description: `Move ${target?.profile?.full_name || 'this faculty member'} to the Recycle Bin? You can restore them later.`,
      confirmLabel: 'Move to Recycle Bin',
      onConfirm: async () => {
        const { error } = await supabase
          .from('teachers')
          .update({ is_deleted: true, deleted_at: new Date().toISOString() })
          .eq('id', teacherId);

        if (error) {
          toast.error('Failed to remove teacher');
          return;
        }
        await logActivity('soft-delete', 'teacher', teacherId, {
          name: target?.profile?.full_name,
          email: target?.profile?.email,
        });
        emitSync(['teachers', 'recycle-bin', 'users']);
        toast.success('Teacher moved to Recycle Bin');
        refetchTeachers();
      },
    });
  };

  // Soft-delete student
  const handleDeleteStudent = (studentId: string) => {
    const target = students.find(s => s.id === studentId);
    setPendingConfirm({
      title: 'Move Student to Recycle Bin',
      description: `Move ${target?.profile?.full_name || 'this student'} (Roll: ${target?.roll_number || 'N/A'}) to the Recycle Bin? You can restore them later.`,
      confirmLabel: 'Move to Recycle Bin',
      onConfirm: async () => {
        const { error } = await supabase
          .from('students')
          .update({ is_deleted: true, deleted_at: new Date().toISOString() })
          .eq('id', studentId);

        if (error) {
          toast.error('Failed to remove student');
          return;
        }
        await logActivity('soft-delete', 'student', studentId, {
          name: target?.profile?.full_name,
          email: target?.profile?.email,
        });
        emitSync(['students', 'recycle-bin', 'users']);
        toast.success('Student moved to Recycle Bin');
        refetchStudents();
      },
    });
  };

  // Send password reset email via Neon Auth
  const handleSendPasswordReset = async (email: string, name: string) => {
    try {
      await requestNeonPasswordReset(email, `${window.location.origin}/auth`);
      await logActivity('update', 'role', email, { action: 'password_reset_email', name, email });
      toast.success(`Password reset link sent to ${email}`, { duration: 5000 });
    } catch (err: any) {
      console.error('Password reset error:', err);
      toast.error(err.message || 'Failed to send password reset email');
    }
  };

  // Export Teachers to Excel
  const exportTeachersToExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Teacher Directory');

    // Add headers
    worksheet.columns = [
      { header: 'Name', key: 'name', width: 25 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Phone', key: 'phone', width: 15 },
      { header: 'Employee ID', key: 'employee_id', width: 15 },
      { header: 'Designation', key: 'designation', width: 15 },
      { header: 'Department', key: 'department', width: 20 }
    ];

    // Style header row
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF2980B9' }
    };
    worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

    // Add data
    teachers.forEach(teacher => {
      worksheet.addRow({
        name: teacher.profile?.full_name || 'N/A',
        email: teacher.profile?.email || 'N/A',
        phone: teacher.profile?.phone || 'N/A',
        employee_id: teacher.employee_id || 'N/A',
        designation: teacher.designation || 'N/A',
        department: teacher.department || 'N/A'
      });
    });

    // Generate and download file
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Teacher_Directory_${new Date().toLocaleDateString('bn-BD')}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Teacher directory exported to Excel');
  };

  // Export Teachers to PDF
  const exportTeachersToPDF = () => {
    const doc = new jsPDF();
    
    // Add title
    doc.setFontSize(16);
    doc.text('Teacher List', 14, 20);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 28);

    const tableData = teachers.map(teacher => [
      teacher.profile?.full_name || 'N/A',
      teacher.profile?.email || 'N/A',
      teacher.profile?.phone || 'N/A',
      teacher.employee_id || 'N/A',
      teacher.designation || 'N/A',
      teacher.department || 'N/A'
    ]);

    autoTable(doc, {
      head: [['Name', 'Email', 'Phone', 'Employee ID', 'Designation', 'Department']],
      body: tableData,
      startY: 35,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [41, 128, 185] }
    });

    doc.save(`Teachers_${new Date().toISOString().split('T')[0]}.pdf`);
    toast.success('Teacher directory exported to PDF');
  };

  // Export Students to Excel
  const exportStudentsToExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Student Directory');

    // Add headers
    worksheet.columns = [
      { header: 'Name', key: 'name', width: 25 },
      { header: 'Roll Number', key: 'roll_number', width: 15 },
      { header: 'Registration', key: 'registration', width: 20 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Phone', key: 'phone', width: 15 },
      { header: 'Technology', key: 'technology', width: 20 },
      { header: 'Semester', key: 'semester', width: 12 },
      { header: 'Batch', key: 'batch', width: 12 },
      { header: 'Guardian', key: 'guardian', width: 20 },
      { header: 'Guardian Phone', key: 'guardian_phone', width: 15 },
      { header: 'Address', key: 'address', width: 30 }
    ];

    // Style header row
    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF2980B9' }
    };
    worksheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };

    // Add data
    students.forEach(student => {
      worksheet.addRow({
        name: student.profile?.full_name || 'N/A',
        roll_number: student.roll_number,
        registration: student.registration_number || 'N/A',
        email: student.profile?.email || 'N/A',
        phone: student.profile?.phone || 'N/A',
        technology: student.technology || 'N/A',
        semester: student.semester ? `${student.semester}th Semester` : 'N/A',
        batch: student.batch || 'N/A',
        guardian: student.guardian_name || 'N/A',
        guardian_phone: student.guardian_phone || 'N/A',
        address: student.address || 'N/A'
      });
    });

    // Generate and download file
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Student_Directory_${new Date().toLocaleDateString('bn-BD')}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Student directory exported to Excel');
  };

  // Export Students to PDF
  const exportStudentsToPDF = () => {
    const doc = new jsPDF('landscape');
    
    // Add title
    doc.setFontSize(16);
    doc.text('Student List', 14, 20);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()} | Total: ${students.length}`, 14, 28);

    const tableData = students.map(student => [
      student.profile?.full_name || 'N/A',
      student.roll_number,
      student.registration_number || 'N/A',
      student.technology || 'N/A',
      student.semester ? `${student.semester}` : 'N/A',
      student.batch || 'N/A',
      student.profile?.phone || 'N/A'
    ]);

    autoTable(doc, {
      head: [['Name', 'Roll', 'Registration', 'Technology', 'Semester', 'Batch', 'Phone']],
      body: tableData,
      startY: 35,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [46, 204, 113] }
    });

    doc.save(`Students_${new Date().toISOString().split('T')[0]}.pdf`);
    toast.success('Student directory exported to PDF');
  };

  const filteredProfiles = allProfiles.filter(p => {
    if (roleFilter !== 'all' && p.role !== roleFilter) return false;
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      p.full_name?.toLowerCase().includes(query) ||
      p.email?.toLowerCase().includes(query)
    );
  });

  // Subject CRUD handlers
  const handleAddSubject = async () => {
    if (!subjectForm.code.trim() || !subjectForm.name.trim()) {
      toast.error('Subject code and name are required');
      return;
    }

    setIsSaving(true);
    try {
      const { error } = await addSubject({
        code: subjectForm.code.trim(),
        name: subjectForm.name.trim(),
        name_bn: subjectForm.name_bn.trim() || null,
        semester: subjectForm.semester,
        credit_theory: subjectForm.credit_theory,
        credit_practical: subjectForm.credit_practical,
        subject_type: subjectForm.subject_type,
        technology: subjectForm.technology || 'common'
      });

      if (error) throw error;

      await logActivity('create', 'subject', subjectForm.code.trim(), {
        name: subjectForm.name.trim(),
        semester: subjectForm.semester,
      });
      toast.success('Subject added successfully');
      closeSubjectDialog();
      refetchSubjects();
    } catch (err: any) {
      console.error('Error adding subject:', err);
      if (err.message?.includes('duplicate')) {
        toast.error('This subject code is already in use');
      } else {
        toast.error('Failed to add subject');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditSubject = (subject: Subject) => {
    setEditingSubjectId(subject.id);
    setSubjectForm({
      code: subject.code,
      name: subject.name,
      name_bn: subject.name_bn || '',
      semester: subject.semester,
      credit_theory: subject.credit_theory,
      credit_practical: subject.credit_practical,
      subject_type: subject.subject_type,
      technology: subject.technology
    });
    setIsSubjectDialogOpen(true);
  };

  const handleUpdateSubject = async () => {
    if (!editingSubjectId || !subjectForm.code.trim() || !subjectForm.name.trim()) {
      toast.error('Subject code and name are required');
      return;
    }

    setIsSaving(true);
    try {
      const { error } = await updateSubject(editingSubjectId, {
        code: subjectForm.code.trim(),
        name: subjectForm.name.trim(),
        name_bn: subjectForm.name_bn.trim() || null,
        semester: subjectForm.semester,
        credit_theory: subjectForm.credit_theory,
        credit_practical: subjectForm.credit_practical,
        subject_type: subjectForm.subject_type,
        technology: subjectForm.technology || 'common'
      });

      if (error) throw error;

      await logActivity('update', 'subject', editingSubjectId, {
        name: subjectForm.name.trim(),
        code: subjectForm.code.trim(),
      });
      toast.success('Subject updated successfully');
      closeSubjectDialog();
      refetchSubjects();
    } catch (err: any) {
      console.error('Error updating subject:', err);
      toast.error('Failed to update course/subject');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSubject = (id: string) => {
    const target = subjects.find(s => s.id === id);
    setPendingConfirm({
      title: 'Delete Subject',
      description: `Deactivate and remove "${target?.code} - ${target?.name}" from active curriculum?`,
      confirmLabel: 'Delete Subject',
      onConfirm: async () => {
        const { error } = await deleteSubject(id);
        if (error) {
          toast.error('Failed to delete subject');
          return;
        }
        await logActivity('delete', 'subject', id, {
          name: target?.name,
          code: target?.code,
        });
        toast.success('Subject deleted successfully');
      },
    });
  };

  const closeSubjectDialog = () => {
    setIsSubjectDialogOpen(false);
    setEditingSubjectId(null);
    setSubjectForm({
      code: '',
      name: '',
      name_bn: '',
      semester: 1,
      credit_theory: 0,
      credit_practical: 0,
      subject_type: 'theory',
      technology: ''
    });
  };

  // Filter subjects
  const filteredSubjects = subjects.filter(s => {
    const matchesSearch = !subjectSearchQuery || 
      s.code.toLowerCase().includes(subjectSearchQuery.toLowerCase()) ||
      s.name.toLowerCase().includes(subjectSearchQuery.toLowerCase()) ||
      (s.name_bn && s.name_bn.includes(subjectSearchQuery));
    const matchesSemester = !subjectFilterSemester || s.semester === subjectFilterSemester;
    const matchesTech = !subjectFilterTech || s.technology === subjectFilterTech;
    return matchesSearch && matchesSemester && matchesTech;
  });

  const teacherProfileCount = allProfiles.filter(p => p.role === 'teacher').length;
  const studentProfileCount = allProfiles.filter(p => p.role === 'student').length;
  const accountantProfileCount = allProfiles.filter(p => p.role === 'accountant').length;

  const stats = {
    totalUsers: allProfiles.length,
    admins: userRoles.filter(r => r.role === 'admin').length,
    teachers: Math.max(teachers.length, teacherProfileCount),
    students: Math.max(students.length, studentProfileCount),
    accountants: accountantProfileCount,
    technologies: technologies.length,
    subjects: subjects.length
  };

  const userName = profile?.full_name || user?.email?.split('@')[0] || 'Administrator';

  return (
    <DashboardLayout>
      <div className="w-full min-w-0 space-y-5 animate-fade-in">
        {/* Page Header */}
        <div className="space-y-3 min-w-0">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-primary">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  System Administration
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Sync
                </span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                Institution Control Center
              </h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Manage access permissions, faculty, student cohorts, curriculum, and system logs.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs font-medium"
                onClick={() => {
                  emitSync('all');
                  toast.success('Synced all portal data');
                }}
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
                Sync Now
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs font-medium"
                onClick={() => setIsStaffDialogOpen(true)}
              >
                <UserPlus className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
                Add Staff
              </Button>
              <Button
                size="sm"
                className="h-8 text-xs font-medium"
                onClick={() => {
                  setSelectedUserId('');
                  setIsAssignDialogOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.75} />
                Assign Role
              </Button>
            </div>
          </div>

          {/* Connected Portal Quick Links */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs font-medium"
              onClick={() => navigate('/attendance')}
            >
              <ClipboardCheck className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Attendance ({attendanceRateBadge})
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs font-medium"
              onClick={() => navigate('/coursework')}
            >
              <ClipboardList className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Coursework ({courseworkCountBadge})
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs font-medium"
              onClick={() => navigate('/materials')}
            >
              <BookOpen className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Materials ({materialsCountBadge})
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs font-medium"
              onClick={() => navigate('/assessment-marks')}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Assessments ({assessmentsCountBadge})
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs font-medium"
              onClick={() => navigate('/teacher-performance')}
            >
              <BarChart3 className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Reports &amp; Analytics
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs font-medium"
              onClick={() => navigate('/accounts')}
            >
              <Wallet className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" strokeWidth={1.75} />
              Accounts
            </Button>
          </div>
        </div>

        {/* Precision Metric Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              key: 'all-users',
              label: 'Total Users',
              value: stats.totalUsers,
              icon: Users,
              active: roleFilter === 'all' && activeTab === 'users',
              onClick: () => { setRoleFilter('all'); handleTabChange('users'); },
            },
            {
              key: 'admins',
              label: 'Administrators',
              value: stats.admins,
              icon: Shield,
              active: roleFilter === 'admin' && activeTab === 'users',
              onClick: () => { setRoleFilter('admin'); handleTabChange('users'); },
            },
            {
              key: 'teachers',
              label: 'Faculty',
              value: stats.teachers,
              icon: UserCheck,
              active: activeTab === 'teachers',
              onClick: () => handleTabChange('teachers'),
            },
            {
              key: 'students',
              label: 'Students',
              value: stats.students,
              icon: GraduationCap,
              active: activeTab === 'students',
              onClick: () => handleTabChange('students'),
            },
            {
              key: 'technologies',
              label: 'Departments',
              value: stats.technologies,
              icon: Building2,
              active: activeTab === 'structure',
              onClick: () => handleTabChange('structure'),
            },
            {
              key: 'subjects',
              label: 'Subjects',
              value: stats.subjects,
              icon: BookOpen,
              active: activeTab === 'subjects',
              onClick: () => handleTabChange('subjects'),
            },
          ].map((metric) => {
            const Icon = metric.icon;
            const clickable = Boolean(metric.onClick);
            return (
              <button
                key={metric.key}
                type="button"
                onClick={metric.onClick}
                disabled={!clickable}
                className={cn(
                  'surface-card p-3.5 text-left transition-all duration-150',
                  clickable && 'cursor-pointer hover:border-primary/40 hover:-translate-y-[1px]',
                  !clickable && 'cursor-default',
                  metric.active && 'border-primary/50 bg-primary/[0.03]'
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-muted-foreground truncate">
                    {metric.label}
                  </span>
                  <Icon
                    className={cn(
                      'w-3.5 h-3.5 shrink-0',
                      metric.active ? 'text-primary' : 'text-muted-foreground/70'
                    )}
                    strokeWidth={1.75}
                  />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                    {metric.value}
                  </span>
                  {metric.active && (
                    <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Admin Workspace Section Navigation */}
        <div className="flex flex-wrap gap-1.5 border-b border-border/60 pb-3">
          {[
            { id: 'users', label: 'Users & Access', icon: Users },
            { id: 'roles', label: 'Role Matrix & HODs', icon: KeyRound },
            { id: 'structure', label: 'Depts, Sessions & Batches', icon: Building2 },
            { id: 'teachers', label: 'Faculty', icon: UserCheck },
            { id: 'students', label: 'Students & Admission', icon: GraduationCap },
            { id: 'subjects', label: 'Subjects', icon: BookOpen },
            { id: 'approvals', label: 'Approvals Queue', icon: CheckCircle2 },
            {
              id: 'legacy-mappings',
              label: `Legacy Review (${academicMappingReviews.filter((r) => r.status === 'pending_review').length})`,
              icon: FileWarning,
            },
            { id: 'settings', label: 'Institutional Settings', icon: Settings },
            { id: 'activity-log', label: 'Admin Audit Logs', icon: FileText },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <Button
                key={item.id}
                type="button"
                variant={active ? 'default' : 'outline'}
                size="sm"
                data-testid={`admin-nav-${item.id}`}
                className="h-8 text-xs gap-1.5"
                onClick={() => handleTabChange(item.id)}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </Button>
            );
          })}
        </div>

        {/* Active Section View (controlled via Sidebar & KPI Strip) */}
        <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-5">

          {/* Users Tab */}
          <TabsContent value="users" className="mt-0 space-y-4">
            {roleConflicts.length > 0 && (
              <Card className="border-amber-500/40 bg-amber-500/10" data-testid="role-conflicts-banner">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm flex items-center gap-2 text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Conflicting User Roles Detected ({roleConflicts.length})
                  </CardTitle>
                  <CardDescription className="text-xs text-amber-800/80 dark:text-amber-300/80">
                    Resolve multi-role overlaps or profile/RBAC mismatches to enforce least-privilege isolation.
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-4 pb-3 space-y-2">
                  {roleConflicts.map((conflict) => (
                    <div
                      key={conflict.userId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-background/80 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold">{conflict.fullName}</span>{' '}
                        <span className="font-mono text-muted-foreground">({conflict.email})</span>
                        <span className="ml-2 text-amber-700 dark:text-amber-300">
                          [{conflict.conflictType.replace(/_/g, ' ')}] Profile: {conflict.profileRole} | Roles:{' '}
                          {conflict.assignedRoles.join(', ') || 'none'}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        disabled={isSaving}
                        onClick={() => handleResolveConflict(conflict.userId, conflict.suggestedCanonicalRole)}
                      >
                        Resolve → {roleLabels[conflict.suggestedCanonicalRole]}
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
            <Card className="surface-card overflow-hidden">
              <CardHeader className="border-b border-border/60 py-4 px-5">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <CardTitle className="text-base font-semibold">Directory & Access</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      {filteredProfiles.length} of {allProfiles.length} registered accounts
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative w-60 sm:w-64">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
                      <Input
                        placeholder="Search name or email..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                    <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as typeof roleFilter)}>
                      <SelectTrigger className="w-36 h-8 text-xs">
                        <SelectValue placeholder="Filter by Role" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Roles</SelectItem>
                        <SelectItem value="admin">Administrator</SelectItem>
                        <SelectItem value="hod">Head of Department</SelectItem>
                        <SelectItem value="teacher">Faculty</SelectItem>
                        <SelectItem value="student">Student</SelectItem>
                        <SelectItem value="accountant">Accountant</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {profilesLoading ? (
                  <div className="flex justify-center py-12">
                    <Loader2 className="w-5 h-5 animate-spin text-primary" />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableHead className="text-xs font-medium pl-5">Member</TableHead>
                        <TableHead className="text-xs font-medium">Access Role</TableHead>
                        <TableHead className="text-xs font-medium">Account Status</TableHead>
                        <TableHead className="text-xs font-medium">Profile Sync</TableHead>
                        <TableHead className="text-right text-xs font-medium pr-5">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProfiles.map((userProfile) => {
                        const assignedRole = userRoles.find(r => r.user_id === userProfile.user_id);
                        const { background, text } = getAvatarColor(userProfile.full_name || userProfile.email);
                        const rolesMatch = !assignedRole || assignedRole.role === userProfile.role;
                        const acctStatus = normalizeAccountStatus(userProfile.account_status);
                        const isSelf = userProfile.user_id === user?.id;
                        return (
                          <TableRow key={userProfile.id} className="group hover:bg-muted/30 transition-colors">
                            <TableCell className="pl-5 py-3">
                              <div className="flex items-center gap-3">
                                <div
                                  className="h-8 w-8 rounded-full flex items-center justify-center shrink-0 text-xs font-semibold"
                                  style={{ backgroundColor: background, color: text }}
                                >
                                  {getInitials(userProfile.full_name || userProfile.email)}
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-foreground truncate">
                                    {userProfile.full_name}
                                  </p>
                                  <p className="text-xs text-muted-foreground font-mono truncate">
                                    {userProfile.email}
                                  </p>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="py-3">
                              {assignedRole ? (
                                <RolePill role={assignedRole.role} />
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
                                  <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
                                  Unassigned
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="py-3">
                              <Badge
                                variant={acctStatus === 'active' ? 'outline' : 'destructive'}
                                data-testid={`user-status-${userProfile.email}`}
                                className={
                                  acctStatus === 'active'
                                    ? 'border-emerald-500/30 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10'
                                    : ''
                                }
                              >
                                {formatAccountStatusLabel(acctStatus)}
                              </Badge>
                            </TableCell>
                            <TableCell className="py-3">
                              {rolesMatch ? (
                                <span className="text-xs text-muted-foreground capitalize">
                                  Synced ({userProfile.role})
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 font-medium">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                  Profile: {userProfile.role}
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-right pr-5 py-3">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                                  disabled={isSelf}
                                  onClick={() => {
                                    setSelectedUserId(userProfile.user_id);
                                    if (assignedRole) setSelectedRole(assignedRole.role);
                                    setIsAssignDialogOpen(true);
                                  }}
                                >
                                  <KeyRound className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.75} />
                                  Role
                                </Button>
                                {acctStatus === 'active' ? (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 w-7 p-0 text-amber-600 hover:bg-amber-500/10"
                                      disabled={isSelf}
                                      data-testid={`suspend-user-${userProfile.email}`}
                                      title={isSelf ? 'Cannot suspend own admin account' : 'Suspend Account'}
                                      onClick={() => {
                                        setStatusReason('');
                                        setStatusModal({
                                          userId: userProfile.user_id,
                                          email: userProfile.email,
                                          fullName: userProfile.full_name,
                                          targetStatus: 'suspended',
                                        });
                                      }}
                                    >
                                      <Ban className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-500/10"
                                      disabled={isSelf}
                                      data-testid={`revoke-user-${userProfile.email}`}
                                      title={isSelf ? 'Cannot revoke own admin permissions' : 'Revoke Permissions'}
                                      onClick={() => {
                                        setStatusReason('');
                                        setStatusModal({
                                          userId: userProfile.user_id,
                                          email: userProfile.email,
                                          fullName: userProfile.full_name,
                                          targetStatus: 'revoked',
                                        });
                                      }}
                                    >
                                      <ShieldOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    </Button>
                                  </>
                                ) : (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs text-emerald-600 hover:bg-emerald-500/10"
                                    disabled={isSelf}
                                    data-testid={`reactivate-user-${userProfile.email}`}
                                    title="Reactivate Account"
                                    onClick={() => {
                                      setStatusReason('');
                                      setStatusModal({
                                        userId: userProfile.user_id,
                                        email: userProfile.email,
                                        fullName: userProfile.full_name,
                                        targetStatus: 'active',
                                      });
                                    }}
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 mr-1" strokeWidth={1.75} />
                                    Activate
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                                  title="Login Credentials / Set Temporary Password"
                                  onClick={() => setCredentialsTarget({
                                    userId: userProfile.user_id,
                                    email: userProfile.email,
                                    fullName: userProfile.full_name,
                                    roleLabel: assignedRole?.role || userProfile.role,
                                  })}
                                >
                                  <Mail className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                  disabled={isSelf}
                                  title={isSelf ? "Cannot delete own admin account" : "Delete User Account"}
                                  onClick={() => setUserToDelete({
                                    id: userProfile.user_id,
                                    email: userProfile.email,
                                    name: userProfile.full_name
                                  })}
                                >
                                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                      {filteredProfiles.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-10 text-sm text-muted-foreground">
                            No matching accounts found.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Roles Tab */}
          <TabsContent value="roles" className="mt-0 space-y-4">
            <HodLeadershipPanel
              onUpdated={() => {
                refetchTeachers();
                refetchRoles();
                fetchAllProfiles();
              }}
            />
            <Card className="surface-card overflow-hidden">
              <CardHeader className="border-b border-border/60 py-4 px-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base font-semibold">Role Matrix</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Explicit RBAC assignments governing portal access
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    className="h-8 text-xs font-medium"
                    onClick={() => {
                      setSelectedUserId('');
                      setIsAssignDialogOpen(true);
                    }}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1.5" strokeWidth={1.75} />
                    Assign Role
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableHead className="text-xs font-medium pl-5">Member</TableHead>
                      <TableHead className="text-xs font-medium">Assigned Role</TableHead>
                      <TableHead className="text-xs font-medium">Assigned On</TableHead>
                      <TableHead className="text-right text-xs font-medium pr-5">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {userRoles.map((ur) => (
                      <TableRow key={ur.id} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="pl-5 py-3">
                          <div>
                            <p className="text-sm font-medium text-foreground">{ur.profile?.full_name || 'N/A'}</p>
                            <p className="text-xs text-muted-foreground font-mono">{ur.profile?.email || 'N/A'}</p>
                          </div>
                        </TableCell>
                        <TableCell className="py-3">
                          <Select
                            value={ur.role}
                            onValueChange={(v) => handleUpdateRole(ur.id, v as AppRole)}
                          >
                            <SelectTrigger className="w-36 h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-popover">
                              <SelectItem value="admin">Administrator</SelectItem>
                              <SelectItem value="hod">Head of Department</SelectItem>
                              <SelectItem value="teacher">Faculty</SelectItem>
                              <SelectItem value="student">Student</SelectItem>
                              <SelectItem value="accountant">Accountant</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="py-3 text-xs text-muted-foreground tabular-nums">
                          {new Date(ur.created_at).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </TableCell>
                        <TableCell className="text-right pr-5 py-3">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            onClick={() => handleRemoveRole(ur.id)}
                            title="Revoke role"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

{/* Teachers Tab */}
            <TabsContent value="teachers" className="space-y-4">
              <HodLeadershipPanel
                onUpdated={() => {
                  refetchTeachers();
                  refetchRoles();
                  fetchAllProfiles();
                }}
              />
              <BulkImport type="teacher" />
              <Card className="glass-card">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle>Teacher Directory</CardTitle>
                      <CardDescription>Total {teachers.length} faculty member(s)</CardDescription>
                    </div>
                    <div className="flex gap-2 items-center flex-wrap">
                      <div className="relative w-64">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search by name or email..."
                          value={teacherSearch}
                          onChange={(e) => { setTeacherSearch(e.target.value); setTeacherPage(1); }}
                          className="pl-10 pr-8"
                        />
                        {teacherSearch && (
                          <button
                            onClick={() => { setTeacherSearch(''); setTeacherPage(1); }}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            type="button"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline">
                            <Download className="w-4 h-4 mr-2" />
                            Export
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="bg-popover">
                          <DropdownMenuItem onClick={exportTeachersToExcel}>
                            <FileSpreadsheet className="w-4 h-4 mr-2" />
                            Export Excel
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={exportTeachersToPDF}>
                            <FileText className="w-4 h-4 mr-2" />
                            Export PDF
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <Dialog open={isTeacherDialogOpen} onOpenChange={(open) => open ? setIsTeacherDialogOpen(true) : closeTeacherDialog()}>
                        <DialogTrigger asChild>
                          <Button className="gradient-primary text-primary-foreground" onClick={() => {
                            setEditingTeacherId(null);
                            setEditingTeacherProfileId(null);
                            setIsTeacherDialogOpen(true);
                          }}>
                            <UserPlus className="w-4 h-4 mr-2" />
                            Add Faculty Member
                          </Button>
                        </DialogTrigger>
                      <DialogContent className="max-w-lg">
                        <DialogHeader>
                          <DialogTitle>
                            {editingTeacherId ? 'Edit Faculty Member' : 'Add Faculty Member'}
                          </DialogTitle>
                        </DialogHeader>
                        <div className="grid grid-cols-2 gap-4 py-4">
                          <div className="space-y-2">
                            <Label>Full Name *</Label>
                            <Input
                              placeholder="Faculty member full name"
                              value={teacherForm.full_name}
                              onChange={(e) => setTeacherForm({...teacherForm, full_name: e.target.value})}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Email *</Label>
                            <Input
                              type="email"
                              placeholder="email@example.com"
                              value={teacherForm.email}
                              onChange={(e) => setTeacherForm({...teacherForm, email: e.target.value})}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Phone</Label>
                            <Input
                              placeholder="01XXXXXXXXX"
                              value={teacherForm.phone}
                              onChange={(e) => setTeacherForm({...teacherForm, phone: e.target.value})}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Employee ID</Label>
                            <Input
                              placeholder="EMP-001"
                              value={teacherForm.employee_id}
                              onChange={(e) => setTeacherForm({...teacherForm, employee_id: e.target.value})}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Designation</Label>
                            <Select 
                              value={teacherForm.designation} 
                              onValueChange={(v) => setTeacherForm({...teacherForm, designation: v})}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-popover">
                                <SelectItem value="Teacher">Teacher</SelectItem>
                                <SelectItem value="Lecturer">Lecturer</SelectItem>
                                <SelectItem value="Assistant Professor">Assistant Professor</SelectItem>
                                <SelectItem value="Associate Professor">Associate Professor</SelectItem>
                                <SelectItem value="Professor">Professor</SelectItem>
                                <SelectItem value="Chief Instructor">Chief Instructor</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label>Department</Label>
                            <Select 
                              value={teacherForm.department} 
                              onValueChange={(v) => setTeacherForm({...teacherForm, department: v})}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select Department" />
                              </SelectTrigger>
                              <SelectContent className="bg-popover">
                                {technologies.map(tech => (
                                  <SelectItem key={tech.id} value={tech.name_bn}>
                                    {tech.name_bn}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={closeTeacherDialog}>
                            Cancel
                          </Button>
                          <Button 
                            onClick={editingTeacherId ? handleUpdateTeacher : handleAddTeacher} 
                            disabled={isSaving}
                          >
                            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            {editingTeacherId ? 'Save Changes' : 'Add Member'}
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {teachersLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Email</TableHead>
                          <TableHead>Employee ID</TableHead>
                          <TableHead>Designation</TableHead>
                          <TableHead>Department</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(() => {
                          const q = teacherSearch.toLowerCase().trim();
                          const filtered = teachers.filter(t => {
                            if (!q) return true;
                            return (
                              t.profile?.full_name?.toLowerCase().includes(q) ||
                              t.profile?.email?.toLowerCase().includes(q)
                            );
                          });
                          const totalPages = Math.max(1, Math.ceil(filtered.length / teachersPerPage));
                          const currentPage = Math.min(teacherPage, totalPages);
                          const start = (currentPage - 1) * teachersPerPage;
                          const pageItems = filtered.slice(start, start + teachersPerPage);
                          return pageItems.map((teacher) => (
                          <TableRow key={teacher.id}>
                            <TableCell className="font-medium">
                              {teacher.profile?.full_name || 'N/A'}
                            </TableCell>
                            <TableCell>{teacher.profile?.email || 'N/A'}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{teacher.employee_id || 'N/A'}</Badge>
                            </TableCell>
                            <TableCell>{teacher.designation || 'N/A'}</TableCell>
                            <TableCell>{teacher.department || 'N/A'}</TableCell>
                            <TableCell className="text-right space-x-1">
                              <Button 
                                variant="outline" 
                                size="sm" 
                                className="h-8 text-xs border-primary/20 text-primary hover:bg-primary/10"
                                title="View Teacher Workload & Subject Assignments"
                                onClick={() => handleOpenTeacherWorkload(teacher)}
                              >
                                <Eye className="w-3 h-3 mr-1" />
                                Workload
                              </Button>
                              {teacher.profile?.email && (
                                <Button 
                                  variant="ghost" 
                                  size="sm"
                                  className="h-8 w-8 p-0"
                                  title="Credentials & Temporary Password"
                                  onClick={() => setCredentialsTarget({
                                    email: teacher.profile?.email || '',
                                    fullName: teacher.profile?.full_name || 'Teacher',
                                    roleLabel: teacher.designation || 'Faculty',
                                    employeeOrRoll: teacher.employee_id,
                                  })}
                                >
                                  <KeyRound className="w-3.5 h-3.5 text-warning" />
                                </Button>
                              )}
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="h-8 w-8 p-0"
                                onClick={() => handleEditTeacher(teacher)}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </Button>
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={() => handleDeleteTeacher(teacher.id, teacher.profile?.id || null)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                          ));
                        })()}
                      </TableBody>
                    </Table>
                  )}
                  {(() => {
                    const q = teacherSearch.toLowerCase().trim();
                    const filteredCount = teachers.filter(t => {
                      if (!q) return true;
                      return (
                        t.profile?.full_name?.toLowerCase().includes(q) ||
                        t.profile?.email?.toLowerCase().includes(q)
                      );
                    }).length;
                    const totalPages = Math.max(1, Math.ceil(filteredCount / teachersPerPage));
                    const currentPage = Math.min(teacherPage, totalPages);
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t">
                        <div className="text-sm text-muted-foreground">
                          Page {currentPage} of {totalPages} • Total {filteredCount} records
                        </div>
                        <div className="flex items-center gap-3 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-muted-foreground">Per page:</span>
                            <Select
                              value={String(teachersPerPage)}
                              onValueChange={(v) => { setTeachersPerPage(Number(v)); setTeacherPage(1); }}
                            >
                              <SelectTrigger className="w-20 h-8">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-popover border shadow-lg z-50">
                                {[10, 25, 50, 100].map(n => (
                                  <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setTeacherPage(p => Math.max(1, p - 1))}
                              disabled={currentPage === 1}
                            >
                              Previous
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setTeacherPage(p => Math.min(totalPages, p + 1))}
                              disabled={currentPage === totalPages}
                            >
                              Next
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            </TabsContent>

{/* Students Tab */}
            <TabsContent value="students" className="space-y-4">
              <BulkImport type="student" />
              <Card className="glass-card">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle>Student Directory</CardTitle>
                      <CardDescription>Total {students.length} enrolled student(s)</CardDescription>
                    </div>
                    <div className="flex gap-2 items-center flex-wrap">
                      <div className="relative w-64">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search by name or email..."
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          className="pl-10 pr-8"
                        />
                        {studentSearch && (
                          <button
                            onClick={() => setStudentSearch('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            type="button"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline">
                            <Download className="w-4 h-4 mr-2" />
                            Export
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="bg-popover">
                          <DropdownMenuItem onClick={exportStudentsToExcel}>
                            <FileSpreadsheet className="w-4 h-4 mr-2" />
                            Export Excel
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={exportStudentsToPDF}>
                            <FileText className="w-4 h-4 mr-2" />
                            Export PDF
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <Dialog open={isStudentDialogOpen} onOpenChange={(open) => open ? setIsStudentDialogOpen(true) : closeStudentDialog()}>
                        <DialogTrigger asChild>
                          <Button className="gradient-primary text-primary-foreground" onClick={() => {
                            setEditingStudentId(null);
                            setEditingStudentProfileId(null);
                            setIsStudentDialogOpen(true);
                          }}>
                            <UserPlus className="w-4 h-4 mr-2" />
                            Add Student
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                          <DialogHeader>
                            <DialogTitle>
                              {editingStudentId ? 'Edit Student Details' : 'Add Enrolled Student'}
                            </DialogTitle>
                          </DialogHeader>
                          <div className="grid grid-cols-2 gap-4 py-4">
                            <div className="space-y-2">
                              <Label>Full Name *</Label>
                              <Input
                                placeholder="Student full name"
                                value={studentForm.full_name}
                                onChange={(e) => setStudentForm({...studentForm, full_name: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Roll Number *</Label>
                              <Input
                                placeholder="123456"
                                value={studentForm.roll_number}
                                onChange={(e) => setStudentForm({...studentForm, roll_number: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Email</Label>
                              <Input
                                type="email"
                                placeholder="email@example.com"
                                value={studentForm.email}
                                onChange={(e) => setStudentForm({...studentForm, email: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Phone</Label>
                              <Input
                                placeholder="01XXXXXXXXX"
                                value={studentForm.phone}
                                onChange={(e) => setStudentForm({...studentForm, phone: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Registration Number</Label>
                              <Input
                                placeholder="REG-2024-001"
                                value={studentForm.registration_number}
                                onChange={(e) => setStudentForm({...studentForm, registration_number: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Technology</Label>
                              <Select 
                                value={studentForm.technology} 
                                onValueChange={(v) => setStudentForm({...studentForm, technology: v})}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select Technology" />
                                </SelectTrigger>
                                <SelectContent className="bg-popover">
                                  {technologies.map(tech => (
                                    <SelectItem key={tech.id} value={tech.code}>
                                      {tech.code} — {tech.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label>Semester</Label>
                              <Select 
                                value={String(studentForm.semester)} 
                                onValueChange={(v) => setStudentForm({...studentForm, semester: parseInt(v)})}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-popover">
                                  {[1, 2, 3, 4, 5, 6, 7, 8].map(sem => (
                                    <SelectItem key={sem} value={String(sem)}>
                                      {formatSemesterLabel(sem)}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label>Batch Code</Label>
                              <Input
                                placeholder="2026"
                                value={studentForm.batch}
                                onChange={(e) => setStudentForm({...studentForm, batch: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Cohort Batch (Enrollment)</Label>
                              <Select
                                value={studentForm.batch_id || 'none'}
                                onValueChange={(v) => {
                                  const b = academicBatches.find((item) => item.id === v);
                                  setStudentForm({
                                    ...studentForm,
                                    batch_id: v === 'none' ? '' : v,
                                    session_id: b?.session_id || studentForm.session_id,
                                    batch: b?.batch_code || studentForm.batch,
                                    section_id: '',
                                  });
                                }}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Optional cohort batch" />
                                </SelectTrigger>
                                <SelectContent className="bg-popover">
                                  <SelectItem value="none">Unspecified</SelectItem>
                                  {academicBatches
                                    .filter((b) => !studentForm.technology || b.technology_code === studentForm.technology)
                                    .map((b) => (
                                      <SelectItem key={b.id} value={b.id}>
                                        {b.name} ({b.batch_code})
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label>Section</Label>
                              <Select
                                value={studentForm.section_id || 'none'}
                                onValueChange={(v) => setStudentForm({ ...studentForm, section_id: v === 'none' ? '' : v })}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Optional section" />
                                </SelectTrigger>
                                <SelectContent className="bg-popover">
                                  <SelectItem value="none">No Section</SelectItem>
                                  {academicSections
                                    .filter((sec) => !studentForm.batch_id || sec.batch_id === studentForm.batch_id)
                                    .map((sec) => (
                                      <SelectItem key={sec.id} value={sec.id}>
                                        {sec.name} ({sec.section_code})
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="col-span-2 flex items-center gap-2 rounded-md border px-3 py-2 text-xs">
                              <input
                                type="checkbox"
                                checked={studentForm.generate_fees}
                                onChange={(e) => setStudentForm({ ...studentForm, generate_fees: e.target.checked })}
                              />
                              <span>Automatically generate semester tuition invoices for selected semester</span>
                            </div>
                            <div className="space-y-2">
                              <Label>Guardian Name</Label>
                              <Input
                                placeholder="Guardian full name"
                                value={studentForm.guardian_name}
                                onChange={(e) => setStudentForm({...studentForm, guardian_name: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Guardian Phone</Label>
                              <Input
                                placeholder="01XXXXXXXXX"
                                value={studentForm.guardian_phone}
                                onChange={(e) => setStudentForm({...studentForm, guardian_phone: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Admission GPA (SSC / Equivalent)</Label>
                              <Input
                                type="number"
                                step="0.01"
                                min="1"
                                max="5"
                                placeholder="e.g. 4.50"
                                value={studentForm.admission_gpa}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === '' || (parseFloat(val) >= 0 && parseFloat(val) <= 5)) {
                                    setStudentForm({
                                      ...studentForm,
                                      admission_gpa: val,
                                      is_golden_a_plus: parseFloat(val) >= 5 ? studentForm.is_golden_a_plus : false,
                                    });
                                  }
                                }}
                              />
                              <div className="flex items-center justify-between pt-1">
                                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    className="rounded border-input accent-primary"
                                    checked={studentForm.is_golden_a_plus}
                                    disabled={parseFloat(studentForm.admission_gpa || '0') < 5}
                                    onChange={(e) => setStudentForm({ ...studentForm, is_golden_a_plus: e.target.checked })}
                                  />
                                  Golden A+ (100% Tuition Waiver)
                                </label>
                                {studentForm.admission_gpa && parseFloat(studentForm.admission_gpa) >= 3.5 && (
                                  <span className="text-[11px] font-medium text-primary">
                                    {studentForm.is_golden_a_plus && parseFloat(studentForm.admission_gpa) >= 5
                                      ? '100% Waiver'
                                      : parseFloat(studentForm.admission_gpa) >= 5
                                      ? '50% Waiver'
                                      : parseFloat(studentForm.admission_gpa) >= 4.5
                                      ? '25% Waiver'
                                      : parseFloat(studentForm.admission_gpa) >= 4
                                      ? '20% Waiver'
                                      : '15% Waiver'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="col-span-2 space-y-2">
                              <Label>Address</Label>
                              <Input
                                placeholder="House, Village/Street, Upazila, District"
                                value={studentForm.address}
                                onChange={(e) => setStudentForm({...studentForm, address: e.target.value})}
                              />
                            </div>
                          </div>
                          <DialogFooter>
                            <Button variant="outline" onClick={closeStudentDialog}>
                              Cancel
                            </Button>
                            <Button 
                              onClick={editingStudentId ? handleUpdateStudent : handleAddStudent} 
                              disabled={isSaving}
                            >
                              {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                              {editingStudentId ? 'Save Changes' : 'Add Student'}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                      <Button variant="outline" onClick={() => navigate('/student-list')}>
                        <ChevronRight className="w-4 h-4 mr-2" />
                        View Full Directory
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {studentsLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Roll</TableHead>
                          <TableHead>Registration</TableHead>
                          <TableHead>Technology</TableHead>
                          <TableHead>Semester</TableHead>
                          <TableHead>Batch</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(() => {
                          const q = studentSearch.toLowerCase().trim();
                          const filtered = q
                            ? students.filter(s =>
                                s.profile?.full_name?.toLowerCase().includes(q) ||
                                s.profile?.email?.toLowerCase().includes(q)
                              )
                            : students;
                          return filtered.slice(0, 10);
                        })().map((student) => (
                          <TableRow key={student.id}>
                            <TableCell className="font-medium">
                              {student.profile?.full_name || 'N/A'}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">{student.roll_number}</Badge>
                            </TableCell>
                            <TableCell>{student.registration_number || 'N/A'}</TableCell>
                            <TableCell>{student.technology || 'N/A'}</TableCell>
                            <TableCell>{formatSemesterLabel(student.semester)}</TableCell>
                            <TableCell>{student.batch || 'N/A'}</TableCell>
<TableCell className="text-right space-x-1">
                              {student.profile?.email && !student.profile?.email.endsWith('@student.dpi') && (
                                <Button 
                                  variant="ghost" 
                                  size="sm"
                                  title="Credentials & Temporary Password"
                                  onClick={() => setCredentialsTarget({
                                    email: student.profile?.email || '',
                                    fullName: student.profile?.full_name || 'Student',
                                    roleLabel: 'Student',
                                    employeeOrRoll: student.roll_number,
                                  })}
                                >
                                  <KeyRound className="w-4 h-4 text-warning" />
                                </Button>
                              )}
                              <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={() => handleEditStudent(student)}
                              >
                                <Edit2 className="w-4 h-4" />
                              </Button>
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="text-destructive hover:text-destructive"
                                onClick={() => handleDeleteStudent(student.id)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                  {students.length > 10 && (
                    <div className="text-center mt-4">
                      <Button variant="outline" onClick={() => navigate('/student-list')}>
                        View {students.length - 10} more students
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Subjects Tab */}
            <TabsContent value="subjects">
              <Card className="glass-card">
                <CardHeader>
                  <div className="flex items-center justify-between flex-wrap gap-4">
                    <div>
                      <CardTitle>Course & Curriculum Management</CardTitle>
                      <CardDescription>Total {subjects.length} subject(s)</CardDescription>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <div className="relative w-48">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search by course code or title..."
                          value={subjectSearchQuery}
                          onChange={(e) => setSubjectSearchQuery(e.target.value)}
                          className="pl-10"
                        />
                      </div>
                      <Select value={subjectFilterSemester ? String(subjectFilterSemester) : 'all'} onValueChange={(v) => setSubjectFilterSemester(v === 'all' ? null : parseInt(v))}>
                        <SelectTrigger className="w-32">
                          <SelectValue placeholder="Semester" />
                        </SelectTrigger>
                        <SelectContent className="bg-popover">
                          <SelectItem value="all">All Semesters</SelectItem>
                          {[1, 2, 3, 4, 5, 6, 7, 8].map(sem => (
                            <SelectItem key={sem} value={String(sem)}>{sem}th Semester</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={subjectFilterTech || 'all'} onValueChange={(v) => setSubjectFilterTech(v === 'all' ? '' : v)}>
                        <SelectTrigger className="w-40">
                          <SelectValue placeholder="Technology" />
                        </SelectTrigger>
                        <SelectContent className="bg-popover">
                          <SelectItem value="all">All Technologies</SelectItem>
                          <SelectItem value="common">Common</SelectItem>
                          {technologies.map(tech => (
                            <SelectItem key={tech.id} value={tech.code}>{tech.name_bn}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="flex border rounded-md">
                        <Button 
                          variant={subjectViewMode === 'table' ? 'default' : 'ghost'} 
                          size="sm"
                          className="rounded-r-none"
                          onClick={() => setSubjectViewMode('table')}
                          title="Table View"
                        >
                          <List className="w-4 h-4" />
                        </Button>
                        <Button 
                          variant={subjectViewMode === 'grouped' ? 'default' : 'ghost'} 
                          size="sm"
                          className="rounded-none border-x"
                          onClick={() => setSubjectViewMode('grouped')}
                          title="Semester View"
                        >
                          <LayoutGrid className="w-4 h-4" />
                        </Button>
                        <Button 
                          variant={subjectViewMode === 'technology' ? 'default' : 'ghost'} 
                          size="sm"
                          className="rounded-l-none"
                          onClick={() => setSubjectViewMode('technology')}
                          title="Technology View"
                        >
                          <BookOpen className="w-4 h-4" />
                        </Button>
                      </div>
                      <Dialog open={isSubjectDialogOpen} onOpenChange={(open) => open ? setIsSubjectDialogOpen(true) : closeSubjectDialog()}>
                        <DialogTrigger asChild>
                          <Button className="gradient-primary text-primary-foreground" onClick={() => {
                            setEditingSubjectId(null);
                            setIsSubjectDialogOpen(true);
                          }}>
                            <Plus className="w-4 h-4 mr-2" />
                            Add Subject
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-2xl">
                          <DialogHeader>
                            <DialogTitle>
                              {editingSubjectId ? 'Edit Subject' : 'Add New Subject'}
                            </DialogTitle>
                          </DialogHeader>
                          <div className="grid grid-cols-2 gap-4 py-4">
                            <div className="space-y-2">
                              <Label>Subject Code *</Label>
                              <Input
                                placeholder="25911"
                                value={subjectForm.code}
                                onChange={(e) => setSubjectForm({...subjectForm, code: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Course Title (English) *</Label>
                              <Input
                                placeholder="Mathematics-1"
                                value={subjectForm.name}
                                onChange={(e) => setSubjectForm({...subjectForm, name: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Course Title (Bangla / Alternative)</Label>
                              <Input
                                placeholder="Mathematics-1"
                                value={subjectForm.name_bn}
                                onChange={(e) => setSubjectForm({...subjectForm, name_bn: e.target.value})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Semester</Label>
                              <Select 
                                value={String(subjectForm.semester)} 
                                onValueChange={(v) => setSubjectForm({...subjectForm, semester: parseInt(v)})}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-popover">
                                  {[1, 2, 3, 4, 5, 6, 7, 8].map(sem => (
                                    <SelectItem key={sem} value={String(sem)}>{sem}th Semester</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label>Theory Credit</Label>
                              <Input
                                type="number"
                                min="0"
                                max="10"
                                value={subjectForm.credit_theory}
                                onChange={(e) => setSubjectForm({...subjectForm, credit_theory: parseInt(e.target.value) || 0})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Practical Credit</Label>
                              <Input
                                type="number"
                                min="0"
                                max="10"
                                value={subjectForm.credit_practical}
                                onChange={(e) => setSubjectForm({...subjectForm, credit_practical: parseInt(e.target.value) || 0})}
                              />
                            </div>
                            <div className="space-y-2">
                              <Label>Subject Type</Label>
                              <Select 
                                value={subjectForm.subject_type} 
                                onValueChange={(v) => setSubjectForm({...subjectForm, subject_type: v as 'theory' | 'practical' | 'both'})}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-popover">
                                  <SelectItem value="theory">Theory</SelectItem>
                                  <SelectItem value="practical">Practical</SelectItem>
                                  <SelectItem value="both">Both</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label>Technology</Label>
                              <Select 
                                value={subjectForm.technology} 
                                onValueChange={(v) => setSubjectForm({...subjectForm, technology: v})}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select Technology" />
                                </SelectTrigger>
                                <SelectContent className="bg-popover">
                                  <SelectItem value="common">Common (All Technologies)</SelectItem>
                                  {technologies.map(tech => (
                                    <SelectItem key={tech.id} value={tech.code}>{tech.name_bn}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <DialogFooter>
                            <Button variant="outline" onClick={closeSubjectDialog}>
                              Cancel
                            </Button>
                            <Button 
                              onClick={editingSubjectId ? handleUpdateSubject : handleAddSubject} 
                              disabled={isSaving}
                            >
                              {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                              {editingSubjectId ? 'Update Subject' : 'Add Subject'}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {subjectsLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : subjectViewMode === 'table' ? (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Code</TableHead>
                          <TableHead>Name</TableHead>
                          <TableHead>Alternative Title</TableHead>
                          <TableHead>Semester</TableHead>
                          <TableHead>Credits</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Technology</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredSubjects.map((subject) => (
                          <TableRow key={subject.id}>
                            <TableCell>
                              <Badge variant="outline">{subject.code}</Badge>
                            </TableCell>
                            <TableCell className="font-medium">{subject.name}</TableCell>
                            <TableCell>{subject.name_bn || '-'}</TableCell>
                            <TableCell>{subject.semester}th Semester</TableCell>
                            <TableCell>
                              {subject.credit_theory}-{subject.credit_practical}-{subject.credit_total}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={
                                  subject.subject_type === 'theory'
                                    ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20'
                                    : subject.subject_type === 'practical'
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                                    : 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20'
                                }
                              >
                                {subject.subject_type === 'theory' ? 'Theory' :
                                 subject.subject_type === 'practical' ? 'Practical' : 'Both'}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {subject.technology === 'common' ? 'Common' : 
                               technologies.find(t => t.code === subject.technology)?.name_bn || subject.technology}
                            </TableCell>
                            <TableCell className="text-right space-x-1">
                              <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={() => handleEditSubject(subject)}
                              >
                                <Edit2 className="w-4 h-4" />
                              </Button>
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="text-destructive hover:text-destructive"
                                onClick={() => handleDeleteSubject(subject.id)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                        {filteredSubjects.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                              No subjects found
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  ) : subjectViewMode === 'grouped' ? (
                    /* Semester-wise Grouped View */
                    <div className="space-y-6">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map(semester => {
                        const semesterSubjects = filteredSubjects.filter(s => s.semester === semester);
                        if (semesterSubjects.length === 0) return null;
                        
                        const totalCredits = semesterSubjects.reduce((sum, s) => sum + s.credit_total, 0);
                        
                        return (
                          <div key={semester} className="border rounded-lg overflow-hidden">
                            <div className="bg-muted/50 px-4 py-3 flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                                  <span className="text-lg font-bold text-primary">{semester}</span>
                                </div>
                                <div>
                                  <h3 className="font-semibold text-foreground">{semester}th Semester / Semester</h3>
                                  <p className="text-sm text-muted-foreground">
                                    {semesterSubjects.length} subjects • Total {totalCredits} credits
                                  </p>
                                </div>
                              </div>
                            </div>
                            <div className="p-4">
                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                {semesterSubjects.map(subject => (
                                  <div 
                                    key={subject.id} 
                                    className="border rounded-lg p-3 hover:bg-muted/30 transition-colors group"
                                  >
                                    <div className="flex items-start justify-between">
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                          <Badge variant="outline" className="text-xs">{subject.code}</Badge>
                                          <Badge
                                            variant="outline"
                                            className={`text-xs ${
                                              subject.subject_type === 'theory'
                                                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20'
                                                : subject.subject_type === 'practical'
                                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                                                : 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20'
                                            }`}
                                          >
                                            {subject.subject_type === 'theory' ? 'T' :
                                             subject.subject_type === 'practical' ? 'P' : 'T+P'}
                                          </Badge>
                                        </div>
                                        <h4 className="font-medium text-sm truncate" title={subject.name}>
                                          {subject.name}
                                        </h4>
                                        {subject.name_bn && (
                                          <p className="text-sm text-muted-foreground truncate" title={subject.name_bn}>
                                            {subject.name_bn}
                                          </p>
                                        )}
                                        <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                                          <span>Credits: {subject.credit_theory}-{subject.credit_practical}-{subject.credit_total}</span>
                                          <span>•</span>
                                          <span>{subject.technology === 'common' ? 'Common' : 
                                            technologies.find(t => t.code === subject.technology)?.name_bn || subject.technology}</span>
                                        </div>
                                      </div>
                                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Button 
                                          variant="ghost" 
                                          size="icon"
                                          className="h-7 w-7"
                                          onClick={() => handleEditSubject(subject)}
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                        </Button>
                                        <Button 
                                          variant="ghost" 
                                          size="icon"
                                          className="h-7 w-7 text-destructive hover:text-destructive"
                                          onClick={() => handleDeleteSubject(subject.id)}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </Button>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {filteredSubjects.length === 0 && (
                        <div className="text-center py-8 text-muted-foreground">
                          No subjects found
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Technology-wise View */
                    <div className="space-y-8">
                      {/* Common Subjects Section */}
                      <div className="border rounded-lg overflow-hidden">
                        <div className="bg-gradient-to-r from-blue-500/10 to-purple-500/10 px-4 py-3 border-b">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-lg bg-blue-500/20 flex items-center justify-center">
                              <BookOpen className="w-5 h-5 text-blue-600" />
                            </div>
                            <div>
                              <h3 className="font-semibold text-foreground">Common Subjects</h3>
                              <p className="text-sm text-muted-foreground">
                                Applicable across all technologies • {filteredSubjects.filter(s => s.technology === 'common').length} subjects
                              </p>
                            </div>
                          </div>
                        </div>
                        <div className="p-4">
                          {[1, 2, 3, 4, 5, 6, 7, 8].map(semester => {
                            const semesterSubjects = filteredSubjects.filter(s => s.technology === 'common' && s.semester === semester);
                            if (semesterSubjects.length === 0) return null;
                            
                            return (
                              <div key={semester} className="mb-4 last:mb-0">
                                <h4 className="text-sm font-medium text-muted-foreground mb-2 flex items-center gap-2">
                                  <span className="bg-muted rounded px-2 py-0.5">{semester}th Semester</span>
                                  <span className="text-xs">({semesterSubjects.length} courses)</span>
                                </h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                  {semesterSubjects.map(subject => (
                                    <div 
                                      key={subject.id} 
                                      className="border rounded-md p-2 hover:bg-muted/30 transition-colors flex items-center justify-between group"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <Badge variant="outline" className="text-xs shrink-0">{subject.code}</Badge>
                                        <span className="text-sm truncate" title={subject.name_bn || subject.name}>
                                          {subject.name_bn || subject.name}
                                        </span>
                                        <Badge className={`text-xs shrink-0 ${
                                          subject.subject_type === 'theory' ? 'bg-blue-500' :
                                          subject.subject_type === 'practical' ? 'bg-green-500' : 'bg-purple-500'
                                        }`}>
                                          {subject.credit_total}
                                        </Badge>
                                      </div>
                                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleEditSubject(subject)}>
                                          <Edit2 className="w-3 h-3" />
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => handleDeleteSubject(subject.id)}>
                                          <Trash2 className="w-3 h-3" />
                                        </Button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                          {filteredSubjects.filter(s => s.technology === 'common').length === 0 && (
                            <p className="text-center py-4 text-muted-foreground text-sm">No common subjects found</p>
                          )}
                        </div>
                      </div>

                      {/* Technology-specific Subjects */}
                      {technologies.map(tech => {
                        const techSubjects = filteredSubjects.filter(s => s.technology === tech.code);
                        if (techSubjects.length === 0) return null;

                        const techColors = [
                          'from-green-500/10 to-emerald-500/10',
                          'from-orange-500/10 to-amber-500/10', 
                          'from-pink-500/10 to-rose-500/10',
                          'from-cyan-500/10 to-teal-500/10',
                          'from-indigo-500/10 to-violet-500/10'
                        ];
                        const colorIndex = technologies.indexOf(tech) % techColors.length;
                        
                        return (
                          <div key={tech.id} className="border rounded-lg overflow-hidden">
                            <div className={`bg-gradient-to-r ${techColors[colorIndex]} px-4 py-3 border-b`}>
                              <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                                  <span className="text-sm font-bold text-primary">{tech.code}</span>
                                </div>
                                <div>
                                <h3 className="font-semibold text-foreground">{tech.name_bn}</h3>
                                  <p className="text-sm text-muted-foreground">
                                    {tech.name} • {techSubjects.length} specialized courses
                                  </p>
                                </div>
                              </div>
                            </div>
                            <div className="p-4">
                              {[1, 2, 3, 4, 5, 6, 7, 8].map(semester => {
                                const semesterSubjects = techSubjects.filter(s => s.semester === semester);
                                if (semesterSubjects.length === 0) return null;
                                
                                return (
                                  <div key={semester} className="mb-4 last:mb-0">
                                    <h4 className="text-sm font-medium text-muted-foreground mb-2 flex items-center gap-2">
                                      <span className="bg-muted rounded px-2 py-0.5">{semester}th Semester</span>
                                      <span className="text-xs">({semesterSubjects.length} courses)</span>
                                    </h4>
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                      {semesterSubjects.map(subject => (
                                        <div 
                                          key={subject.id} 
                                          className="border rounded-md p-2 hover:bg-muted/30 transition-colors flex items-center justify-between group"
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <Badge variant="outline" className="text-xs shrink-0">{subject.code}</Badge>
                                            <span className="text-sm truncate" title={subject.name_bn || subject.name}>
                                              {subject.name_bn || subject.name}
                                            </span>
                                            <Badge className={`text-xs shrink-0 ${
                                              subject.subject_type === 'theory' ? 'bg-blue-500' :
                                              subject.subject_type === 'practical' ? 'bg-green-500' : 'bg-purple-500'
                                            }`}>
                                              {subject.credit_total}
                                            </Badge>
                                          </div>
                                          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleEditSubject(subject)}>
                                              <Edit2 className="w-3 h-3" />
                                            </Button>
                                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => handleDeleteSubject(subject.id)}>
                                              <Trash2 className="w-3 h-3" />
                                            </Button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}

                      {filteredSubjects.length === 0 && (
                        <div className="text-center py-8 text-muted-foreground">
                          No subjects found
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Departments, Sessions, Batches & Sections Tab */}
            <TabsContent value="structure" className="mt-0">
              <AcademicStructureManager />
            </TabsContent>

            {/* Unified Approval Workflows Tab */}
            <TabsContent value="approvals" className="mt-0">
              <AdminApprovalQueuePanel />
            </TabsContent>

            {/* Unresolved Legacy Academic Mapping Review Tab */}
            <TabsContent value="legacy-mappings" className="mt-0">
              <LegacyMappingReviewPanel />
            </TabsContent>

            {/* Institutional Settings & Policies Tab */}
            <TabsContent value="settings" className="mt-0">
              <InstitutionSettingsPanel />
            </TabsContent>

            {/* Notifications Tab */}
            <TabsContent value="notifications">
              <SendNotificationForm />
            </TabsContent>

            {/* Recycle Bin Tab */}
            <TabsContent value="recycle-bin">
              <RecycleBin />
            </TabsContent>

            {/* Activity Log Tab */}
            <TabsContent value="activity-log">
              <ActivityLogViewer />
            </TabsContent>

            <TabsContent value="realtime-audit">
              <div className="space-y-4">
                <AnomalyRuleManager />
                <RealtimeAuditViewer />
              </div>
            </TabsContent>
          </Tabs>

          {/* Password is now sent via email only for security */}

          {/* ---- Delete User Confirmation Dialog ---- */}
          <Dialog open={!!userToDelete} onOpenChange={(open) => !open && setUserToDelete(null)}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle className="text-destructive flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5" />
                  Delete User Account
                </DialogTitle>
              </DialogHeader>
              <div className="py-3 space-y-2 text-sm text-slate-700">
                <p>You are about to permanently delete:</p>
                <div className="bg-slate-50 border border-slate-200 rounded px-3 py-2">
                  <p className="font-semibold">{userToDelete?.name}</p>
                  <p className="text-slate-500 text-xs">{userToDelete?.email}</p>
                </div>
                <p className="text-xs text-muted-foreground">
                  This will permanently remove the user&apos;s Neon Auth account, profile, role, and associated teacher/student records.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setUserToDelete(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isDeletingUser}
                  onClick={confirmDeleteUser}
                >
                  {isDeletingUser ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Trash2 className="w-4 h-4 mr-1" />}
                  Confirm Delete
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* ---- Teacher Workload & Academic Portal Dialog ---- */}
          <Dialog open={!!workloadTeacher} onOpenChange={(open) => { if (!open) { setWorkloadTeacher(null); setTeacherAssignmentsList([]); setAssignSubjectId(''); } }}>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-primary">
                  <GraduationCap className="w-5 h-5" />
                  {workloadTeacher?.profile?.full_name || 'Teacher'} — Workload & Assignments
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                {/* Teacher meta */}
                <div className="flex flex-wrap gap-3 text-sm">
                  <span className="bg-slate-100 border border-slate-200 rounded px-2 py-0.5 text-slate-600">
                    {workloadTeacher?.employee_id || 'No ID'}
                  </span>
                  <span className="bg-slate-100 border border-slate-200 rounded px-2 py-0.5 text-slate-600">
                    {workloadTeacher?.designation || 'No Designation'}
                  </span>
                  <span className="bg-slate-100 border border-slate-200 rounded px-2 py-0.5 text-slate-600">
                    {workloadTeacher?.department || 'No Department'}
                  </span>
                </div>

                {/* Quick Links */}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" className="text-xs border-slate-200" onClick={() => { navigate('/attendance'); setWorkloadTeacher(null); }}>
                    <ClipboardCheck className="w-3.5 h-3.5 mr-1 text-primary" /> Class Attendance
                  </Button>
                  <Button size="sm" variant="outline" className="text-xs border-slate-200" onClick={() => { navigate('/assessment-marks'); setWorkloadTeacher(null); }}>
                    <Award className="w-3.5 h-3.5 mr-1 text-amber-500" /> Assessment Marks
                  </Button>
                  <Button size="sm" variant="outline" className="text-xs border-slate-200" onClick={() => { navigate('/result-sheet'); setWorkloadTeacher(null); }}>
                    <FileText className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Result Sheet
                  </Button>
                </div>

                {/* Assigned Subjects */}
                <div>
                  <h4 className="text-sm font-semibold text-slate-800 mb-2 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-primary" />
                    Active Subject Assignments ({teacherAssignmentsList.length})
                  </h4>
                  {loadingAssignments ? (
                    <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
                  ) : teacherAssignmentsList.length === 0 ? (
                    <p className="text-slate-500 text-sm py-3 text-center bg-slate-50 border border-dashed border-slate-200 rounded">No subjects assigned yet</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Subject</TableHead>
                          <TableHead>Code</TableHead>
                          <TableHead>Tech</TableHead>
                          <TableHead>Sem</TableHead>
                          <TableHead className="text-right">Remove</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {teacherAssignmentsList.map(a => (
                          <TableRow key={a.id}>
                            <TableCell className="text-sm font-medium">{(a.subject as any)?.name || 'Unknown'}</TableCell>
                            <TableCell><Badge variant="outline">{(a.subject as any)?.code || '—'}</Badge></TableCell>
                            <TableCell>{a.technology_code}</TableCell>
                            <TableCell>Sem {a.semester}</TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                                onClick={() => handleRemoveAssignment(a.id)}
                              >
                                <X className="w-3.5 h-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>

                {/* Assign New Subject */}
                <div className="border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-semibold text-slate-800">Assign New Subject</h4>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-primary"
                      onClick={() => navigate('/teacher-assignment')}
                    >
                      Full Allocation Console
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2 items-end">
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground font-medium">Technology</label>
                      <Select value={assignTech} onValueChange={setAssignTech}>
                        <SelectTrigger className="w-32 h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {technologies.map(t => (
                            <SelectItem key={t.id} value={t.code}>{t.code} – {t.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground font-medium">Semester</label>
                      <Select value={String(assignSemester)} onValueChange={v => setAssignSemester(Number(v))}>
                        <SelectTrigger className="w-24 h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[1,2,3,4,5,6,7,8].map(s => (
                            <SelectItem key={s} value={String(s)}>Sem {s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground font-medium">Batch</label>
                      <Select
                        value={assignBatchId}
                        onValueChange={setAssignBatchId}
                        disabled={assignBatchesForTech.length === 0}
                      >
                        <SelectTrigger className="w-28 h-8 text-xs">
                          <SelectValue placeholder={assignBatchesForTech.length === 0 ? 'No batch' : 'Batch'} />
                        </SelectTrigger>
                        <SelectContent>
                          {assignBatchesForTech.map((b) => (
                            <SelectItem key={b.id} value={b.id}>Batch {b.batch_code}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1 flex-1 min-w-[180px]">
                      <label className="text-xs text-muted-foreground font-medium">Subject</label>
                      <Select value={assignSubjectId} onValueChange={setAssignSubjectId}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Select subject…" />
                        </SelectTrigger>
                        <SelectContent>
                          {subjects
                            .filter(
                              (s) =>
                                s.is_active &&
                                normalizeTechnologyCode(s.technology) === assignTech &&
                                s.semester === assignSemester,
                            )
                            .map(s => (
                              <SelectItem key={s.id} value={s.id}>{s.code} – {s.name}</SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      disabled={!assignSubjectId || !assignBatchId || isSubmittingAssignment}
                      onClick={handleAssignSubjectToTeacher}
                    >
                      {isSubmittingAssignment ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Plus className="w-3.5 h-3.5 mr-1" />}
                      Assign
                    </Button>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* ---- Assign System Role Dialog ---- */}
          <Dialog open={isAssignDialogOpen} onOpenChange={setIsAssignDialogOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">Assign System Role</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Account</Label>
                  <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select user account" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover max-h-60">
                      {allProfiles.map(p => (
                        <SelectItem key={p.user_id} value={p.user_id}>
                          {p.full_name} ({p.email})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">System Role</Label>
                  <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as AppRole)}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      <SelectItem value="admin">Administrator</SelectItem>
                      <SelectItem value="hod">Head of Department</SelectItem>
                      <SelectItem value="teacher">Faculty</SelectItem>
                      <SelectItem value="student">Student</SelectItem>
                      <SelectItem value="accountant">Accountant</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Authorization Reason (Optional)</Label>
                  <Input
                    value={roleAssignReason}
                    onChange={(e) => setRoleAssignReason(e.target.value)}
                    placeholder="e.g. Verified appointment letter"
                    className="h-9 text-xs"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setIsAssignDialogOpen(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleAssignRole} disabled={isSaving}>
                  {isSaving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Save Assignment
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* ---- Suspend / Revoke / Reactivate Account Dialog ---- */}
          <Dialog open={Boolean(statusModal)} onOpenChange={(o) => !o && setStatusModal(null)}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">
                  {statusModal?.targetStatus === 'suspended'
                    ? 'Suspend User Account'
                    : statusModal?.targetStatus === 'revoked'
                      ? 'Revoke Portal Permissions'
                      : 'Reactivate User Account'}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3 py-2 text-xs">
                <div className="rounded-md border bg-muted/30 p-3">
                  <p className="font-medium text-foreground">{statusModal?.fullName}</p>
                  <p className="font-mono text-muted-foreground">{statusModal?.email}</p>
                </div>
                <p className="text-muted-foreground">
                  {statusModal?.targetStatus === 'suspended'
                    ? 'Suspending immediately blocks all database queries, RPC calls, and UI portal access while preserving role records for future reactivation.'
                    : statusModal?.targetStatus === 'revoked'
                      ? 'Revoking deletes active role assignments and blocks all portal access until an Administrator explicitly assigns a new role.'
                      : 'Reactivating restores active status on the profile.'}
                </p>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Audit Reason</Label>
                  <Textarea
                    data-testid="account-status-reason-input"
                    rows={2}
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="Document reason for administrative audit log…"
                    className="text-xs"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setStatusModal(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant={statusModal?.targetStatus === 'active' ? 'default' : 'destructive'}
                  data-testid="confirm-account-status-btn"
                  disabled={isSaving}
                  onClick={handleAccountLifecycleSubmit}
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Confirm
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* ---- Add Admin / Accountant Staff Dialog ---- */}
          <Dialog open={isStaffDialogOpen} onOpenChange={setIsStaffDialogOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle className="text-base font-semibold">Create Staff Account</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Full Name *</Label>
                  <Input
                    value={staffForm.full_name}
                    onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })}
                    placeholder="e.g. Accounts Officer"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Email *</Label>
                  <Input
                    type="email"
                    value={staffForm.email}
                    onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    placeholder="staff@daffodil.ac.bd"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Phone</Label>
                  <Input
                    value={staffForm.phone}
                    onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                    placeholder="01XXXXXXXXX"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Portal Role</Label>
                  <Select
                    value={staffForm.role}
                    onValueChange={(v) => setStaffForm({ ...staffForm, role: v as 'admin' | 'accountant' })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover">
                      <SelectItem value="accountant">Accountant</SelectItem>
                      <SelectItem value="admin">Administrator</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setIsStaffDialogOpen(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleCreateStaff} disabled={isSaving}>
                  {isSaving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Create Account
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* ---- Unified Confirmation Dialog ---- */}
          <Dialog open={!!pendingConfirm} onOpenChange={(open) => !open && setPendingConfirm(null)}>
            <DialogContent className="max-w-sm">
              <DialogHeader>
                <DialogTitle className="text-destructive flex items-center gap-2 text-base">
                  <AlertTriangle className="w-4 h-4" />
                  {pendingConfirm?.title}
                </DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground py-2">
                {pendingConfirm?.description}
              </p>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setPendingConfirm(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isConfirmingAction}
                  onClick={async () => {
                    if (!pendingConfirm) return;
                    setIsConfirmingAction(true);
                    try {
                      await pendingConfirm.onConfirm();
                      setPendingConfirm(null);
                    } finally {
                      setIsConfirmingAction(false);
                    }
                  }}
                >
                  {isConfirmingAction && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  {pendingConfirm?.confirmLabel || 'Confirm'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <CredentialsDialog target={credentialsTarget} onClose={() => setCredentialsTarget(null)} />

      </div>
    </DashboardLayout>
  );
};

export default AdminPanel;
