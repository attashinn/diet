import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useTeachers, Teacher } from '@/hooks/useTeachers';
import { useTeacherAssignments } from '@/hooks/useTeacherAssignments';
import { useTechnologies } from '@/hooks/useTechnologies';
import { filterDepartmentTeachers, resolveDepartmentCode } from '@/lib/hod-portal-utils';
import { supabase } from '@/integrations/supabase/client';
import DashboardLayout from '@/components/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import SignedAvatarImage from '@/components/SignedAvatarImage';
import { getInitials, getAvatarColor } from '@/lib/avatar-utils';
import { toast } from 'sonner';
import { 
  ArrowLeft,
  Loader2,
  UserPlus,
  Users,
  Search,
  Pencil,
  Trash2,
  Phone,
  Building,
  AlertCircle,
  Save,
  ArrowUpDown,
  ArrowUp,
  ArrowDown
} from 'lucide-react';

const designations = [
  { value: 'Principal', label: 'Principal' },
  { value: 'Vice Principal', label: 'Vice Principal' },
  { value: 'Chief Instructor', label: 'Chief Instructor' },
  { value: 'Senior Instructor', label: 'Senior Instructor' },
  { value: 'Instructor', label: 'Instructor' },
  { value: 'Junior Instructor', label: 'Junior Instructor' },
  { value: 'Lecturer', label: 'Lecturer' },
  { value: 'Senior Lecturer', label: 'Senior Lecturer' },
  { value: 'Lab Assistant', label: 'Lab Assistant' },
];

const departments = [
  { value: 'Computer Science & Technology', label: 'Computer Science & Technology' },
  { value: 'Civil Technology', label: 'Civil Technology' },
  { value: 'Electrical Technology', label: 'Electrical Technology' },
  { value: 'Mechanical Technology', label: 'Mechanical Technology' },
  { value: 'Automobile Technology', label: 'Automobile Technology' },
  { value: 'Textile Technology', label: 'Textile Technology' },
  { value: 'Non-Tech Department', label: 'Non-Tech Department' },
];

interface EditFormData {
  full_name: string;
  email: string;
  phone: string;
  employee_id: string;
  designation: string;
  department: string;
}

const TeacherList = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { teacherDetails, loading: profileLoading } = useProfile();
  const { role, isAdmin, loading: roleLoading } = useUserRole(user?.id);
  const isHod = role === 'hod';
  const { technologies } = useTechnologies();
  const { teachers, loading: teachersLoading, refetch } = useTeachers();
  const hodTechCode = useMemo(
    () =>
      isHod
        ? resolveDepartmentCode(teacherDetails?.department_code, teacherDetails?.department, technologies)
        : '',
    [isHod, teacherDetails?.department_code, teacherDetails?.department, technologies],
  );
  const { assignments: deptAssignments } = useTeacherAssignments(
    isHod && hodTechCode ? hodTechCode : undefined,
    undefined,
    { enabled: Boolean(isHod && hodTechCode) },
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'email' | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const toggleSort = (field: 'name' | 'email') => {
    if (sortBy === field) {
      if (sortDir === 'asc') setSortDir('desc');
      else { setSortBy(null); setSortDir('asc'); }
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const SortIcon = ({ field }: { field: 'name' | 'email' }) => {
    if (sortBy !== field) return <ArrowUpDown className="w-3 h-3 ml-1 opacity-50" />;
    return sortDir === 'asc' ? <ArrowUp className="w-3 h-3 ml-1" /> : <ArrowDown className="w-3 h-3 ml-1" />;
  };

  const [selectedTeacher, setSelectedTeacher] = useState<Teacher | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editFormData, setEditFormData] = useState<EditFormData>({
    full_name: '',
    email: '',
    phone: '',
    employee_id: '',
    designation: '',
    department: '',
  });

  if (!user) {
    navigate('/auth');
    return null;
  }

  if (profileLoading || roleLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const scopedTeachers = isHod && hodTechCode
    ? filterDepartmentTeachers(teachers, hodTechCode, deptAssignments, technologies)
    : teachers;

  const filteredTeachers = scopedTeachers.filter(teacher => {
    const searchLower = searchQuery.toLowerCase();
    return (
      teacher.profile?.full_name?.toLowerCase().includes(searchLower) ||
      teacher.employee_id?.toLowerCase().includes(searchLower) ||
      teacher.profile?.email?.toLowerCase().includes(searchLower) ||
      teacher.department?.toLowerCase().includes(searchLower) ||
      teacher.designation?.toLowerCase().includes(searchLower)
    );
  });

  const sortedTeachers = sortBy
    ? [...filteredTeachers].sort((a, b) => {
        const av = (sortBy === 'name' ? a.profile?.full_name : a.profile?.email) || '';
        const bv = (sortBy === 'name' ? b.profile?.full_name : b.profile?.email) || '';
        const cmp = av.localeCompare(bv);
        return sortDir === 'asc' ? cmp : -cmp;
      })
    : filteredTeachers;

  const handleEdit = (teacher: Teacher) => {
    setSelectedTeacher(teacher);
    setEditFormData({
      full_name: teacher.profile?.full_name || '',
      email: teacher.profile?.email || '',
      phone: teacher.profile?.phone || '',
      employee_id: teacher.employee_id || '',
      designation: teacher.designation || '',
      department: teacher.department || '',
    });
    setIsEditDialogOpen(true);
  };

  const handleDelete = (teacher: Teacher) => {
    setSelectedTeacher(teacher);
    setIsDeleteDialogOpen(true);
  };

  const handleUpdateTeacher = async () => {
    if (!selectedTeacher) return;

    setIsSubmitting(true);
    try {
      if (selectedTeacher.profile?.id) {
        const { error: profileError } = await supabase
          .from('profiles')
          .update({
            full_name: editFormData.full_name,
            phone: editFormData.phone || null,
          })
          .eq('id', selectedTeacher.profile.id);

        if (profileError) throw profileError;
      }

      const { error: teacherError } = await supabase
        .from('teachers')
        .update({
          employee_id: editFormData.employee_id,
          designation: editFormData.designation,
          department: editFormData.department,
        })
        .eq('id', selectedTeacher.id);

      if (teacherError) throw teacherError;

      toast.success('Teacher record updated successfully');
      setIsEditDialogOpen(false);
      refetch();
    } catch (err: any) {
      console.error(err);
      toast.error('Failed to update teacher record');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedTeacher) return;

    setIsSubmitting(true);
    try {
      const { error: teacherError } = await supabase
        .from('teachers')
        .delete()
        .eq('id', selectedTeacher.id);

      if (teacherError) throw teacherError;

      if (selectedTeacher.profile?.id) {
        const { error: profileError } = await supabase
          .from('profiles')
          .delete()
          .eq('id', selectedTeacher.profile.id);

        if (profileError) throw profileError;
      }

      toast.success('Teacher removed successfully');
      setIsDeleteDialogOpen(false);
      refetch();
    } catch (err: any) {
      console.error(err);
      toast.error('Failed to remove teacher');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  return (
    <DashboardLayout>
      <div>
        {/* Back Button & Title */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <Button 
              variant="ghost" 
              size="icon"
              onClick={() => navigate(isAdmin ? '/admin' : isHod ? '/hod' : '/teacher')}
              className="shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">
                {isHod && hodTechCode ? `Department Faculty (${hodTechCode})` : 'Faculty & Staff Directory'}
              </h1>
              <p className="text-muted-foreground text-sm">
                {isAdmin
                  ? 'View, search and manage faculty members'
                  : isHod
                    ? 'Department faculty members and cross-department instructors'
                    : 'View institution faculty directory'}
              </p>
            </div>
          </div>
          {isAdmin && (
            <Button 
              onClick={() => navigate('/teacher-registration')}
              className="gradient-primary text-primary-foreground"
            >
              <UserPlus className="w-4 h-4 mr-2" />
              Add Faculty Member
            </Button>
          )}
        </div>

        {/* Search & Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="md:col-span-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input 
                placeholder="Search by name, employee ID, email, or department..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
          <Card className="glass-card">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center gap-3">
                <Users className="w-8 h-8 text-primary" />
                <div>
                  <p className="text-2xl font-bold">{scopedTeachers.length}</p>
                  <p className="text-xs text-muted-foreground">Total Faculty</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass-card">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center gap-3">
                <Building className="w-8 h-8 text-accent" />
                <div>
                  <p className="text-2xl font-bold">
                    {new Set(scopedTeachers.map(t => t.department).filter(Boolean)).size}
                  </p>
                  <p className="text-xs text-muted-foreground">Departments</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Teachers Table */}
        <Card className="glass-card">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              Faculty Members
            </CardTitle>
            <CardDescription>
              Showing {filteredTeachers.length} registered faculty member(s)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {teachersLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : filteredTeachers.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
                <p className="text-lg font-medium">No faculty members found</p>
                <p className="text-sm">
                  {searchQuery ? 'Try adjusting your search criteria' : 'Click "Add Faculty Member" above to onboard teachers'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[50px]">#</TableHead>
                      <TableHead>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSort('name')}
                            className="flex items-center hover:text-foreground transition-colors"
                          >
                            Faculty <SortIcon field="name" />
                          </button>
                          <span className="text-muted-foreground">|</span>
                          <button
                            type="button"
                            onClick={() => toggleSort('email')}
                            className="flex items-center hover:text-foreground transition-colors text-xs"
                          >
                            Email <SortIcon field="email" />
                          </button>
                        </div>
                      </TableHead>
                      <TableHead>Employee ID</TableHead>
                      <TableHead>Designation</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead>Contact</TableHead>
                      {isAdmin && <TableHead className="text-right">Actions</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedTeachers.map((teacher, index) => (
                      <TableRow key={teacher.id} className="hover:bg-muted/50">
                        <TableCell>{index + 1}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {(() => {
                              const tName = teacher.profile?.full_name || 'NA';
                              const { background, text } = getAvatarColor(tName);
                              return (
                                <Avatar className="h-10 w-10">
                                  <SignedAvatarImage path={teacher.profile?.avatar_url} alt={tName} />
                                  <AvatarFallback style={{ backgroundColor: background, color: text }}>
                                    {getInitials(tName)}
                                  </AvatarFallback>
                                </Avatar>
                              );
                            })()}
                            <div>
                              <p className="font-medium">{teacher.profile?.full_name || 'No Name'}</p>
                              <p className="text-xs text-muted-foreground">{teacher.profile?.email}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-mono">
                            {teacher.employee_id || 'N/A'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="secondary">
                              {teacher.designation || 'N/A'}
                            </Badge>
                            {teacher.system_role === 'hod' && (
                              <Badge variant="default" className="text-[10px]">
                                HOD
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>{teacher.department || 'N/A'}</TableCell>
                        <TableCell>
                          <div className="text-sm">
                            {teacher.profile?.phone && (
                              <div className="flex items-center gap-1 text-muted-foreground font-mono">
                                <Phone className="w-3 h-3" />
                                {teacher.profile.phone}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        {isAdmin && (
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEdit(teacher)}
                              className="text-primary hover:text-primary hover:bg-primary/10"
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(teacher)}
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-5 h-5 text-primary" />
              Edit Faculty Information
            </DialogTitle>
            <DialogDescription>
              Update contact and department details for this faculty member
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name</Label>
                <Input 
                  value={editFormData.full_name}
                  onChange={(e) => setEditFormData({ ...editFormData, full_name: e.target.value })}
                  placeholder="Faculty name"
                />
              </div>
              <div className="space-y-2">
                <Label>Employee ID</Label>
                <Input 
                  value={editFormData.employee_id}
                  onChange={(e) => setEditFormData({ ...editFormData, employee_id: e.target.value })}
                  placeholder="EMP-001"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Phone Number</Label>
                <Input 
                  value={editFormData.phone}
                  onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                  placeholder="01XXXXXXXXX"
                />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input 
                  value={editFormData.email}
                  disabled
                  className="bg-muted text-muted-foreground"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Designation</Label>
                <Select 
                  value={editFormData.designation} 
                  onValueChange={(value) => setEditFormData({ ...editFormData, designation: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select designation" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {designations.map((d) => (
                      <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Department</Label>
                <Select 
                  value={editFormData.department} 
                  onValueChange={(value) => setEditFormData({ ...editFormData, department: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select department" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {departments.map((d) => (
                      <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              onClick={handleUpdateTeacher}
              disabled={isSubmitting}
              className="gradient-primary text-primary-foreground"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Save className="w-4 h-4 mr-2" />
              )}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="w-5 h-5" />
              Delete Faculty Member
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to remove <strong>{selectedTeacher?.profile?.full_name}</strong>? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setIsDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4 mr-2" />
              )}
              Delete Member
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default TeacherList;