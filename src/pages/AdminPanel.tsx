import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Users,
  UsersRound,
  GraduationCap,
  Shield,
  Loader2,
  Plus,
  Edit2,
  Trash2,
  Search,
  ChevronRight,
  AlertTriangle,
  UserPlus,
  Download,
  FileSpreadsheet,
  FileText,
  BookOpen,
  LayoutGrid,
  List,
  KeyRound,
  Bell,
  RotateCcw,
  ClipboardList,
  X,
  Eye,
  ExternalLink,
  ClipboardCheck,
  Calendar,
  Award
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole, useAllUserRoles, AppRole } from '@/hooks/useUserRole';
import { useStudents } from '@/hooks/useStudents';
import { useTeachers } from '@/hooks/useTeachers';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useSubjects, Subject } from '@/hooks/useSubjects';
import { supabase } from '@/integrations/supabase/client';
import Sidebar from '@/components/Sidebar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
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

interface UserWithProfile {
  id: string;
  email: string;
  full_name: string;
  role: string;
  user_id: string;
}

const roleLabels: Record<AppRole, string> = {
  admin: 'Administrator',
  teacher: 'Teacher',
  student: 'Student',
  accountant: 'Accountant'
};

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
  guardian_name: string;
  guardian_phone: string;
  address: string;
  admission_gpa: string;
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

  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(tabFromUrl || 'users');

  useEffect(() => {
    if (tabFromUrl && tabFromUrl !== activeTab) {
      setActiveTab(tabFromUrl);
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
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'teacher' | 'student' | 'accountant'>('all');
  const [allProfiles, setAllProfiles] = useState<UserWithProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(true);

  // Role assignment dialog
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<AppRole>('student');
  const [isSaving, setIsSaving] = useState(false);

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
    guardian_name: '',
    guardian_phone: '',
    address: '',
    admission_gpa: ''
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
  const [assignSubjectId, setAssignSubjectId] = useState('');
  const [isSubmittingAssignment, setIsSubmittingAssignment] = useState(false);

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
      // 1. Delete user role
      await supabase.from('user_roles').delete().eq('user_id', userToDelete.id);

      // 2. Find profile id
      const targetProfile = allProfiles.find(p => p.user_id === userToDelete.id);
      if (targetProfile) {
        // Find teacher record
        const { data: tData } = await supabase.from('teachers').select('id').eq('profile_id', targetProfile.id);
        if (tData && tData.length > 0) {
          for (const t of tData) {
            await supabase.from('teacher_subject_assignments').delete().eq('teacher_id', t.id);
          }
        }
        await supabase.from('teachers').delete().eq('profile_id', targetProfile.id);
        await supabase.from('students').delete().eq('profile_id', targetProfile.id);
        await supabase.from('profiles').delete().eq('id', targetProfile.id);
      }

      toast.success(`User ${userToDelete.email} deleted successfully`);
      setUserToDelete(null);
      setAllProfiles(prev => prev.filter(p => p.user_id !== userToDelete.id));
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
    setIsSubmittingAssignment(true);
    try {
      const { error } = await supabase
        .from('teacher_subject_assignments')
        .insert([{
          teacher_id: workloadTeacher.id,
          subject_id: assignSubjectId,
          technology_code: assignTech,
          semester: assignSemester,
          is_active: true
        }]);
      if (error) throw error;
      toast.success('Subject assigned successfully!');
      setAssignSubjectId('');
      handleOpenTeacherWorkload(workloadTeacher);
    } catch (err: any) {
      toast.error(err.message || 'Failed to assign subject');
    } finally {
      setIsSubmittingAssignment(false);
    }
  };

  // Remove subject assignment
  const handleRemoveAssignment = async (assignmentId: string) => {
    try {
      const { error } = await supabase
        .from('teacher_subject_assignments')
        .delete()
        .eq('id', assignmentId);
      if (error) throw error;
      toast.success('Assignment removed');
      if (workloadTeacher) {
        handleOpenTeacherWorkload(workloadTeacher);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove assignment');
    }
  };

  // Password is now sent via email only for security - no modal needed

  // Fetch all profiles
  useEffect(() => {
    const fetchProfiles = async () => {
      try {
        setProfilesLoading(true);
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
    };

    if (isAdmin) {
      fetchProfiles();
    }
  }, [isAdmin]);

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

  const handleAssignRole = async () => {
    if (!selectedUserId || !selectedRole) {
      toast.error('Please select user and role');
      return;
    }

    setIsSaving(true);
    const { error } = await assignRole(selectedUserId, selectedRole);
    
    if (error) {
      if (error.message.includes('duplicate')) {
        toast.error('This user already holds this assigned role');
      } else {
        toast.error('Failed to assign role');
      }
    } else {
      toast.success('Role assigned successfully');
      setIsAssignDialogOpen(false);
      setSelectedUserId('');
      setSelectedRole('student');
    }
    setIsSaving(false);
  };

  const handleUpdateRole = async (id: string, newRole: AppRole) => {
    const { error } = await updateRole(id, newRole);
    if (error) {
      toast.error('Failed to update role');
    } else {
      toast.success('Role updated successfully');
    }
  };

  const handleRemoveRole = async (id: string) => {
    if (!confirm('Are you sure you want to delete this role?')) return;
    
    const { error } = await removeRole(id);
    if (error) {
      toast.error('Failed to delete role');
    } else {
      toast.success('Role removed successfully');
    }
  };

  // Add new teacher using edge function
  const handleAddTeacher = async () => {
    if (!teacherForm.full_name.trim() || !teacherForm.email.trim()) {
      toast.error('Name and email are required');
      return;
    }

    setIsSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('invite-user', {
        body: {
          email: teacherForm.email.trim(),
          full_name: teacherForm.full_name.trim(),
          phone: teacherForm.phone.trim() || null,
          role: 'teacher',
          employee_id: teacherForm.employee_id.trim() || null,
          designation: teacherForm.designation.trim() || 'Teacher',
          department: teacherForm.department.trim() || null
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      // Password is sent via email only for security
      toast.success('Teacher added successfully. Password has been sent via email.');
      
      closeTeacherDialog();
      refetchTeachers();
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
      const { error: teacherError } = await supabase
        .from('teachers')
        .update({
          employee_id: teacherForm.employee_id.trim() || null,
          designation: teacherForm.designation.trim() || 'Teacher',
          department: teacherForm.department.trim() || null
        })
        .eq('id', editingTeacherId);

      if (teacherError) throw teacherError;

      toast.success('Teacher information updated successfully');
      closeTeacherDialog();
      refetchTeachers();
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

  // Add new student using edge function
  const handleAddStudent = async () => {
    if (!studentForm.full_name.trim() || !studentForm.roll_number.trim()) {
      toast.error('Name and roll number are required');
      return;
    }

    setIsSaving(true);
    try {
      const studentEmail = studentForm.email.trim() || `${studentForm.roll_number.trim()}@student.dpi`;
      
      const { data, error } = await supabase.functions.invoke('invite-user', {
        body: {
          email: studentEmail,
          full_name: studentForm.full_name.trim(),
          phone: studentForm.phone.trim() || null,
          role: 'student',
          roll_number: studentForm.roll_number.trim(),
          registration_number: studentForm.registration_number.trim() || null,
          technology: studentForm.technology || null,
          semester: studentForm.semester || 1,
          batch: studentForm.batch.trim() || null,
          guardian_name: studentForm.guardian_name.trim() || null,
          guardian_phone: studentForm.guardian_phone.trim() || null,
          address: studentForm.address.trim() || null,
          admission_gpa: studentForm.admission_gpa ? parseFloat(studentForm.admission_gpa) : null
        }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      // Password is sent via email only for security
      toast.success('Student added successfully. Password has been sent via email.');
      
      closeStudentDialog();
      refetchStudents();
    } catch (err: any) {
      console.error('Error adding student:', err);
      toast.error(err.message || 'Failed to add student');
    } finally {
      setIsSaving(false);
    }
  };

  // Edit student - open dialog with existing data
  const handleEditStudent = (student: any) => {
    setEditingStudentId(student.id);
    setEditingStudentProfileId(student.profile?.id || null);
    setStudentForm({
      full_name: student.profile?.full_name || '',
      email: student.profile?.email || '',
      phone: student.profile?.phone || '',
      roll_number: student.roll_number || '',
      registration_number: student.registration_number || '',
      technology: student.technology || '',
      semester: student.semester || 1,
      batch: student.batch || '',
      guardian_name: student.guardian_name || '',
      guardian_phone: student.guardian_phone || '',
      address: student.address || '',
      admission_gpa: student.admission_gpa ? String(student.admission_gpa) : ''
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
          batch: studentForm.batch.trim() || null,
          guardian_name: studentForm.guardian_name.trim() || null,
          guardian_phone: studentForm.guardian_phone.trim() || null,
          address: studentForm.address.trim() || null,
          admission_gpa: studentForm.admission_gpa ? parseFloat(studentForm.admission_gpa) : null
        })
        .eq('id', editingStudentId);

      if (studentError) throw studentError;

      toast.success('Student information updated successfully');
      closeStudentDialog();
      refetchStudents();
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
      guardian_name: '',
      guardian_phone: '',
      address: '',
      admission_gpa: ''
    });
  };

  // Soft-delete teacher
  const handleDeleteTeacher = async (teacherId: string, profileId: string | null) => {
    if (!confirm('Move this faculty member to Recycle Bin?')) return;
    
    try {
      const { error } = await supabase
        .from('teachers')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('id', teacherId);

      if (error) throw error;
      toast.success('Teacher moved to Recycle Bin');
      refetchTeachers();
    } catch (err: any) {
      toast.error('Failed to remove teacher');
    }
  };

  // Soft-delete student
  const handleDeleteStudent = async (studentId: string) => {
    if (!confirm('Move this student to Recycle Bin?')) return;
    
    try {
      const { error } = await supabase
        .from('students')
        .update({ is_deleted: true, deleted_at: new Date().toISOString() })
        .eq('id', studentId);

      if (error) throw error;
      toast.success('Student moved to Recycle Bin');
      refetchStudents();
    } catch (err: any) {
      toast.error('Failed to remove student');
    }
  };

  // Send password reset email
  const handleSendPasswordReset = async (email: string, name: string) => {
    try {
      const redirectUrl = `${window.location.origin}/auth`;
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: redirectUrl
      });

      if (error) throw error;
      
      toast.success(`${name} password reset link has been sent to email`, { duration: 5000 });
    } catch (err: any) {
      console.error('Password reset error:', err);
      toast.error('Failed to send password reset email');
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

  const handleDeleteSubject = async (id: string) => {
    if (!confirm('Are you sure you want to delete this subject?')) return;
    
    const { error } = await deleteSubject(id);
    if (error) {
      toast.error('Failed to delete subject');
    } else {
      toast.success('Subject deleted successfully');
    }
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
    <div className="min-h-screen bg-background">
      <Sidebar userRole="admin" userName={userName} onLogout={handleLogout} />
      
      <div className="ml-[260px] transition-all duration-300">
        <main className="container mx-auto px-6 py-8">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center gap-3 mb-2">
              <div className="h-12 w-12 rounded-xl gradient-primary flex items-center justify-center">
                <Shield className="w-6 h-6 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-3xl font-bold text-foreground">Admin Panel</h1>
                <p className="text-muted-foreground text-sm">System administration and institution management</p>
              </div>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mb-8">
            <Card
              className={`bg-white border-slate-200 shadow-sm cursor-pointer transition-all hover:border-primary/50 ${roleFilter === 'all' && activeTab === 'users' ? 'ring-2 ring-primary' : ''}`}
              onClick={() => { setRoleFilter('all'); handleTabChange('users'); }}
            >
              <CardContent className="pt-4 pb-4 text-center">
                <p className="text-2xl font-bold text-primary">{stats.totalUsers}</p>
                <p className="text-xs text-muted-foreground font-medium">Total Users</p>
              </CardContent>
            </Card>
            <Card
              className={`bg-white border-slate-200 shadow-sm cursor-pointer transition-all hover:border-destructive/50 ${roleFilter === 'admin' ? 'ring-2 ring-destructive' : ''}`}
              onClick={() => { setRoleFilter('admin'); handleTabChange('users'); }}
            >
              <CardContent className="pt-4 pb-4 text-center">
                <p className="text-2xl font-bold text-destructive">{stats.admins}</p>
                <p className="text-xs text-muted-foreground font-medium">Admins</p>
              </CardContent>
            </Card>
            <Card
              className={`bg-white border-slate-200 shadow-sm cursor-pointer transition-all hover:border-amber-400 ${activeTab === 'teachers' ? 'ring-2 ring-amber-500' : ''}`}
              onClick={() => { handleTabChange('teachers'); }}
            >
              <CardContent className="pt-4 pb-4 text-center">
                <p className="text-2xl font-bold text-amber-600">{stats.teachers}</p>
                <p className="text-xs text-muted-foreground font-medium">Teachers</p>
              </CardContent>
            </Card>
            <Card
              className={`bg-white border-slate-200 shadow-sm cursor-pointer transition-all hover:border-emerald-400 ${activeTab === 'students' ? 'ring-2 ring-emerald-500' : ''}`}
              onClick={() => { handleTabChange('students'); }}
            >
              <CardContent className="pt-4 pb-4 text-center">
                <p className="text-2xl font-bold text-emerald-600">{stats.students}</p>
                <p className="text-xs text-muted-foreground font-medium">Students</p>
              </CardContent>
            </Card>
            <Card className="bg-white border-slate-200 shadow-sm">
              <CardContent className="pt-4 pb-4 text-center">
                <p className="text-2xl font-bold text-indigo-600">{stats.technologies}</p>
                <p className="text-xs text-muted-foreground font-medium">Technologies</p>
              </CardContent>
            </Card>
            <Card 
              className={`bg-white border-slate-200 shadow-sm cursor-pointer transition-all hover:border-blue-400 ${activeTab === 'subjects' ? 'ring-2 ring-blue-500' : ''}`}
              onClick={() => handleTabChange('subjects')}
            >
              <CardContent className="pt-4 pb-4 text-center">
                <p className="text-2xl font-bold text-slate-800">{stats.subjects}</p>
                <p className="text-xs text-muted-foreground font-medium">Subjects</p>
              </CardContent>
            </Card>
          </div>

          {/* Tabs */}
          <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
             <TabsList className="grid w-full grid-cols-4 lg:grid-cols-9 lg:w-auto lg:inline-grid">
              <TabsTrigger value="users" className="gap-2">
                <Users className="w-4 h-4" />
                Users
              </TabsTrigger>
              <TabsTrigger value="roles" className="gap-2">
                <Shield className="w-4 h-4" />
                Roles
              </TabsTrigger>
              <TabsTrigger value="teachers" className="gap-2">
                <UsersRound className="w-4 h-4" />
                Teachers
              </TabsTrigger>
              <TabsTrigger value="students" className="gap-2">
                <GraduationCap className="w-4 h-4" />
                Students
              </TabsTrigger>
              <TabsTrigger value="subjects" className="gap-2">
                <BookOpen className="w-4 h-4" />
                Subjects
              </TabsTrigger>
              <TabsTrigger value="notifications" className="gap-2">
                <Bell className="w-4 h-4" />
                Notifications
              </TabsTrigger>
              <TabsTrigger value="recycle-bin" className="gap-2">
                <RotateCcw className="w-4 h-4" />
                Recycle Bin
              </TabsTrigger>
              <TabsTrigger value="activity-log" className="gap-2">
                <ClipboardList className="w-4 h-4" />
                Activity Log
              </TabsTrigger>
              <TabsTrigger value="realtime-audit" className="gap-2">
                <ClipboardList className="w-4 h-4" />
                Realtime Audit
              </TabsTrigger>
            </TabsList>

            {/* Users Tab */}
            <TabsContent value="users">
              <Card className="glass-card">
                <CardHeader>
                  <div className="flex items-center justify-between flex-wrap gap-4">
                    <div>
                      <CardTitle>All Users</CardTitle>
                      <CardDescription>All registered users across the system</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative w-64">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search by name or email..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-10"
                        />
                      </div>
                      <Select value={roleFilter} onValueChange={(v) => setRoleFilter(v as typeof roleFilter)}>
                        <SelectTrigger className="w-40">
                          <SelectValue placeholder="Filter by Role" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All Roles</SelectItem>
                          <SelectItem value="admin">Admin</SelectItem>
                          <SelectItem value="teacher">Teacher</SelectItem>
                          <SelectItem value="student">Student</SelectItem>
                          <SelectItem value="accountant">Accountant</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {profilesLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Name</TableHead>
                          <TableHead>Email</TableHead>
                          <TableHead>Profile Role</TableHead>
                          <TableHead>System Role</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredProfiles.map((userProfile) => {
                          const assignedRole = userRoles.find(r => r.user_id === userProfile.user_id);
                          return (
                            <TableRow key={userProfile.id}>
                              <TableCell className="font-medium">{userProfile.full_name}</TableCell>
                              <TableCell>{userProfile.email}</TableCell>
                              <TableCell>
                                <Badge variant="outline">{userProfile.role}</Badge>
                              </TableCell>
                              <TableCell>
                                {assignedRole ? (
                                  <Badge className={
                                    assignedRole.role === 'admin' ? 'bg-destructive' :
                                    assignedRole.role === 'teacher' ? 'bg-secondary' :
                                    assignedRole.role === 'accountant' ? 'bg-warning' : 'bg-success'
                                  }>
                                    {roleLabels[assignedRole.role]}
                                  </Badge>
                                ) : (
                                  <span className="text-muted-foreground text-sm">Not Assigned</span>
                                )}
                              </TableCell>
                              <TableCell className="text-right space-x-1">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-8 text-xs border-slate-200 hover:bg-slate-50"
                                  onClick={() => {
                                    setSelectedUserId(userProfile.user_id);
                                    setIsAssignDialogOpen(true);
                                  }}
                                >
                                  <Shield className="w-3.5 h-3.5 mr-1 text-primary" />
                                  Assign Role
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                                  disabled={userProfile.user_id === user?.id}
                                  title={userProfile.user_id === user?.id ? "Cannot delete own admin account" : "Delete User Account"}
                                  onClick={() => setUserToDelete({
                                    id: userProfile.user_id,
                                    email: userProfile.email,
                                    name: userProfile.full_name
                                  })}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* Roles Tab */}
            <TabsContent value="roles">
              <Card className="glass-card">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle>Role Management</CardTitle>
                      <CardDescription>Assigned system security roles</CardDescription>
                    </div>
                    <Dialog open={isAssignDialogOpen} onOpenChange={setIsAssignDialogOpen}>
                      <DialogTrigger asChild>
                        <Button className="gradient-primary text-primary-foreground">
                          <Plus className="w-4 h-4 mr-2" />
                          Assign New Role
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Assign Role</DialogTitle>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                          <div className="space-y-2">
                            <Label>User</Label>
                            <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                              <SelectTrigger>
                                <SelectValue placeholder="Select User" />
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
                          <div className="space-y-2">
                            <Label>Role</Label>
                            <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as AppRole)}>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-popover">
                                <SelectItem value="admin">Admin</SelectItem>
                                <SelectItem value="teacher">Teacher</SelectItem>
                                <SelectItem value="student">Student</SelectItem>
                                <SelectItem value="accountant">Accountant</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <DialogFooter>
                          <Button variant="outline" onClick={() => setIsAssignDialogOpen(false)}>
                            Cancel
                          </Button>
                          <Button onClick={handleAssignRole} disabled={isSaving}>
                            {isSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Assign Role
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>User</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Assigned Date</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {userRoles.map((ur) => (
                        <TableRow key={ur.id}>
                          <TableCell className="font-medium">
                            {ur.profile?.full_name || 'N/A'}
                          </TableCell>
                          <TableCell>{ur.profile?.email || 'N/A'}</TableCell>
                          <TableCell>
                            <Select
                              value={ur.role}
                              onValueChange={(v) => handleUpdateRole(ur.id, v as AppRole)}
                            >
                              <SelectTrigger className="w-32">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="bg-popover">
                                <SelectItem value="admin">Admin</SelectItem>
                                <SelectItem value="teacher">Teacher</SelectItem>
                                <SelectItem value="student">Student</SelectItem>
                                <SelectItem value="accountant">Accountant</SelectItem>
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            {new Date(ur.created_at).toLocaleDateString('bn-BD')}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive"
                              onClick={() => handleRemoveRole(ur.id)}
                            >
                              <Trash2 className="w-4 h-4" />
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
              <BulkImport type="teacher" />
              <Card className="glass-card">
                <CardHeader>
                  <div className="flex items-center justify-between">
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
                      <Dialog open={isTeacherDialogOpen} onOpenChange={(open) => !open && closeTeacherDialog()}>
                        <DialogTrigger asChild>
                          <Button className="gradient-primary text-primary-foreground" onClick={() => {
                            setEditingTeacherId(null);
                            setEditingTeacherProfileId(null);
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
                                  title="Send Password Reset Email"
                                  onClick={() => handleSendPasswordReset(
                                    teacher.profile?.email || '', 
                                    teacher.profile?.full_name || 'Teacher'
                                  )}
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
                  <div className="flex items-center justify-between">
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
                      <Dialog open={isStudentDialogOpen} onOpenChange={(open) => !open && closeStudentDialog()}>
                        <DialogTrigger asChild>
                          <Button className="gradient-primary text-primary-foreground" onClick={() => {
                            setEditingStudentId(null);
                            setEditingStudentProfileId(null);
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
                                    <SelectItem key={tech.id} value={tech.name_bn}>
                                      {tech.name_bn}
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
                                      {sem}th Semester
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label>Batch</Label>
                              <Input
                                placeholder="2024"
                                value={studentForm.batch}
                                onChange={(e) => setStudentForm({...studentForm, batch: e.target.value})}
                              />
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
                                    setStudentForm({...studentForm, admission_gpa: val});
                                  }
                                }}
                              />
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
                          <TableHead>Role</TableHead>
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
                            <TableCell>{student.semester}th Semester</TableCell>
                            <TableCell>{student.batch || 'N/A'}</TableCell>
<TableCell className="text-right space-x-1">
                              {student.profile?.email && !student.profile?.email.endsWith('@student.dpi') && (
                                <Button 
                                  variant="ghost" 
                                  size="sm"
                                  title="Send Password Reset Email"
                                  onClick={() => handleSendPasswordReset(
                                    student.profile?.email || '', 
                                    student.profile?.full_name || 'Student'
                                  )}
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
                      <Dialog open={isSubjectDialogOpen} onOpenChange={(open) => !open && closeSubjectDialog()}>
                        <DialogTrigger asChild>
                          <Button className="gradient-primary text-primary-foreground" onClick={() => {
                            setEditingSubjectId(null);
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
                              <Badge className={
                                subject.subject_type === 'theory' ? 'bg-blue-500' :
                                subject.subject_type === 'practical' ? 'bg-green-500' : 'bg-purple-500'
                              }>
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
                                          <Badge className={`text-xs ${
                                            subject.subject_type === 'theory' ? 'bg-blue-500' :
                                            subject.subject_type === 'practical' ? 'bg-green-500' : 'bg-purple-500'
                                          }`}>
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
                  This will remove the user's profile, role, and associated teacher/student records. Auth account must be deleted separately from the Neon Auth dashboard.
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
                  <h4 className="text-sm font-semibold text-slate-800 mb-2">Assign New Subject</h4>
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
                    <div className="space-y-1 flex-1 min-w-[180px]">
                      <label className="text-xs text-muted-foreground font-medium">Subject</label>
                      <Select value={assignSubjectId} onValueChange={setAssignSubjectId}>
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Select subject…" />
                        </SelectTrigger>
                        <SelectContent>
                          {subjects
                            .filter(s => s.is_active)
                            .map(s => (
                              <SelectItem key={s.id} value={s.id}>{s.code} – {s.name}</SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      disabled={!assignSubjectId || isSubmittingAssignment}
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

        </main>
      </div>
    </div>
  );
};

export default AdminPanel;
