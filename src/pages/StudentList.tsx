import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ExcelJS from 'exceljs';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useStudents, Student } from '@/hooks/useStudents';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useScholarships } from '@/hooks/useScholarships';
import { supabase } from '@/integrations/supabase/client';
import Header from '@/components/Header';
import TechnologySelector from '@/components/TechnologySelector';
import SemesterSelector from '@/components/SemesterSelector';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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
  Mail,
  Phone,
  GraduationCap,
  AlertCircle,
  Save,
  Hash,
  Calendar,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  Download,
  FileSpreadsheet
} from 'lucide-react';

interface EditFormData {
  full_name: string;
  email: string;
  phone: string;
  roll_number: string;
  registration_number: string;
  semester: number;
  batch: string;
  guardian_name: string;
  guardian_phone: string;
  address: string;
  student_id_diploma: string;
  student_contract: string;
  diploma_registration: string;
}

const semesters = [
  { value: 1, label: '1st Semester' },
  { value: 2, label: '2nd Semester' },
  { value: 3, label: '3rd Semester' },
  { value: 4, label: '4th Semester' },
  { value: 5, label: '5th Semester' },
  { value: 6, label: '6th Semester' },
  { value: 7, label: '7th Semester' },
  { value: 8, label: '8th Semester' },
];

const StudentList = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading } = useProfile();
  const { technologies } = useTechnologies();
  const { calculateWaiver, getScholarshipName } = useScholarships();

  const [selectedTechnology, setSelectedTechnology] = useState('');
  const [selectedSemester, setSelectedSemester] = useState<number | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState('');
  const [gpaSort, setGpaSort] = useState<'none' | 'asc' | 'desc'>('none');
  const [gpaFilterMin, setGpaFilterMin] = useState('');
  const [gpaFilterMax, setGpaFilterMax] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editFormData, setEditFormData] = useState<EditFormData>({
    full_name: '',
    email: '',
    phone: '',
    roll_number: '',
    registration_number: '',
    semester: 1,
    batch: '',
    guardian_name: '',
    guardian_phone: '',
    address: '',
    student_id_diploma: '',
    student_contract: '',
    diploma_registration: '',
  });

  const getTechnologyCode = (techIdentifier: string) => {
    if (!techIdentifier) return '';
    const tech = technologies.find(t => 
      t.code === techIdentifier || 
      t.name_bn === techIdentifier || 
      t.name === techIdentifier ||
      (techIdentifier.includes('Computer') && t.code === '85') ||
      (techIdentifier.includes('কম্পিউটার') && t.code === '85')
    );
    return tech?.code || techIdentifier;
  };

  const technologyCode = getTechnologyCode(selectedTechnology);

  const { students, loading: studentsLoading, refetch } = useStudents(
    technologyCode || undefined, 
    selectedSemester
  );

  if (!user) {
    navigate('/auth');
    return null;
  }

  if (profileLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const filteredStudents = students
    .filter(student => {
      const searchLower = searchQuery.toLowerCase();
      const matchesSearch = (
        student.profile?.full_name?.toLowerCase().includes(searchLower) ||
        student.roll_number?.toLowerCase().includes(searchLower) ||
        student.registration_number?.toLowerCase().includes(searchLower) ||
        student.profile?.email?.toLowerCase().includes(searchLower) ||
        student.batch?.toLowerCase().includes(searchLower) ||
        student.student_id_diploma?.toLowerCase().includes(searchLower) ||
        student.diploma_registration?.toLowerCase().includes(searchLower) ||
        student.student_contract?.toLowerCase().includes(searchLower)
      );

      // GPA range filter
      const gpa = student.admission_gpa;
      const minGpa = gpaFilterMin ? parseFloat(gpaFilterMin) : null;
      const maxGpa = gpaFilterMax ? parseFloat(gpaFilterMax) : null;
      const matchesGpa = 
        (minGpa === null || (gpa !== null && gpa >= minGpa)) &&
        (maxGpa === null || (gpa !== null && gpa <= maxGpa));

      return matchesSearch && matchesGpa;
    })
    .sort((a, b) => {
      if (gpaSort === 'none') return 0;
      const gpaA = a.admission_gpa ?? -1;
      const gpaB = b.admission_gpa ?? -1;
      return gpaSort === 'asc' ? gpaA - gpaB : gpaB - gpaA;
    });

  const exportToExcel = async () => {
    try {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Student Directory');

      sheet.columns = [
        { header: 'SL', key: 'sl', width: 8 },
        { header: 'Name', key: 'name', width: 25 },
        { header: 'Roll No', key: 'roll', width: 15 },
        { header: 'Registration', key: 'reg', width: 18 },
        { header: 'Semester', key: 'semester', width: 12 },
        { header: 'Batch', key: 'batch', width: 12 },
        { header: 'Admission GPA', key: 'gpa', width: 12 },
        { header: 'Waiver %', key: 'waiver', width: 12 },
        { header: 'Email', key: 'email', width: 25 },
        { header: 'Phone', key: 'phone', width: 15 },
        { header: 'Guardian Name', key: 'guardian', width: 20 },
        { header: 'Guardian Phone', key: 'guardian_phone', width: 15 },
        { header: 'Student ID (Diploma)', key: 'student_id_diploma', width: 20 },
        { header: 'Student Contract', key: 'student_contract', width: 18 },
        { header: 'Diploma Registration', key: 'diploma_registration', width: 20 },
      ];

      const headerRow = sheet.getRow(1);
      headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4472C4' } };
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };

      filteredStudents.forEach((s, i) => {
        const waiver = s.admission_gpa ? calculateWaiver(s.admission_gpa) : 0;
        sheet.addRow({
          sl: i + 1,
          name: s.profile?.full_name || '',
          roll: s.roll_number,
          reg: s.registration_number || '',
          semester: s.semester || '',
          batch: s.batch || '',
          gpa: s.admission_gpa?.toFixed(2) || '',
          waiver: waiver > 0 ? `${waiver}%` : '0%',
          email: s.profile?.email || '',
          phone: s.profile?.phone || '',
          guardian: s.guardian_name || '',
          guardian_phone: s.guardian_phone || '',
          student_id_diploma: s.student_id_diploma || '',
          student_contract: s.student_contract || '',
          diploma_registration: s.diploma_registration || '',
        });
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Student_Directory_${new Date().toISOString().split('T')[0]}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Excel file exported successfully');
    } catch (err) {
      console.error(err);
      toast.error('Failed to export Excel file');
    }
  };

  const exportToCSV = () => {
    const headers = ['SL,Name,Roll No,Registration,Semester,Batch,Admission GPA,Waiver %,Email,Phone,Guardian Name,Guardian Phone,Student ID (Diploma),Student Contract,Diploma Registration'];
    const rows = filteredStudents.map((s, i) => {
      const waiver = s.admission_gpa ? calculateWaiver(s.admission_gpa) : 0;
      return [
        i + 1,
        `"${s.profile?.full_name || ''}"`,
        s.roll_number,
        s.registration_number || '',
        s.semester || '',
        s.batch || '',
        s.admission_gpa?.toFixed(2) || '',
        `${waiver}%`,
        s.profile?.email || '',
        s.profile?.phone || '',
        `"${s.guardian_name || ''}"`,
        s.guardian_phone || '',
        `"${s.student_id_diploma || ''}"`,
        `"${s.student_contract || ''}"`,
        `"${s.diploma_registration || ''}"`,
      ].join(',');
    });

    const csv = '\uFEFF' + [...headers, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Student_Directory_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('CSV file exported successfully');
  };

  const handleEdit = (student: Student) => {
    setSelectedStudent(student);
    setEditFormData({
      full_name: student.profile?.full_name || '',
      email: student.profile?.email || '',
      phone: student.profile?.phone || '',
      roll_number: student.roll_number || '',
      registration_number: student.registration_number || '',
      semester: student.semester || 1,
      batch: student.batch || '',
      guardian_name: student.guardian_name || '',
      guardian_phone: student.guardian_phone || '',
      address: student.address || '',
      student_id_diploma: student.student_id_diploma || '',
      student_contract: student.student_contract || '',
      diploma_registration: student.diploma_registration || '',
    });
    setIsEditDialogOpen(true);
  };

  const handleDelete = (student: Student) => {
    setSelectedStudent(student);
    setIsDeleteDialogOpen(true);
  };

  const handleUpdateStudent = async () => {
    if (!selectedStudent) return;

    setIsSubmitting(true);
    try {
      // Update profile
      if (selectedStudent.profile?.id) {
        const { error: profileError } = await supabase
          .from('profiles')
          .update({
            full_name: editFormData.full_name,
            phone: editFormData.phone || null,
          })
          .eq('id', selectedStudent.profile.id);

        if (profileError) throw profileError;
      }

      // Update student
      const { error: studentError } = await supabase
        .from('students')
        .update({
          roll_number: editFormData.roll_number,
          registration_number: editFormData.registration_number || null,
          semester: editFormData.semester,
          batch: editFormData.batch || null,
          guardian_name: editFormData.guardian_name || null,
          guardian_phone: editFormData.guardian_phone || null,
          address: editFormData.address || null,
          student_id_diploma: editFormData.student_id_diploma || null,
          student_contract: editFormData.student_contract || null,
          diploma_registration: editFormData.diploma_registration || null,
        })
        .eq('id', selectedStudent.id);

      if (studentError) throw studentError;

      toast.success('Student record updated successfully');
      setIsEditDialogOpen(false);
      refetch();
    } catch (err: any) {
      console.error(err);
      toast.error('Failed to update student record');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedStudent) return;

    setIsSubmitting(true);
    try {
      // Delete student record first
      const { error: studentError } = await supabase
        .from('students')
        .delete()
        .eq('id', selectedStudent.id);

      if (studentError) throw studentError;

      // Delete profile
      if (selectedStudent.profile?.id) {
        const { error: profileError } = await supabase
          .from('profiles')
          .delete()
          .eq('id', selectedStudent.profile.id);

        if (profileError) throw profileError;
      }

      toast.success('Student deleted successfully');
      setIsDeleteDialogOpen(false);
      refetch();
    } catch (err: any) {
      console.error(err);
      toast.error('Failed to delete student');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };


  const getSemesterLabel = (sem: number | null) => {
    if (!sem) return 'N/A';
    const semester = semesters.find(s => s.value === sem);
    return semester?.label || `${sem}th Semester`;
  };

  return (
    <div className="min-h-screen bg-background">
      <Header 
        userName={profile?.full_name} 
        userRole="teacher"
        onLogout={handleLogout} 
      />

      <main className="container mx-auto px-4 py-6 max-w-7xl">
        {/* Back Button & Title */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div className="flex items-center gap-4">
            <Button 
              variant="ghost" 
              size="icon"
              onClick={() => navigate('/teacher')}
              className="shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Student Directory</h1>
              <p className="text-muted-foreground text-sm">Manage, search and review student records</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={exportToExcel}
              disabled={filteredStudents.length === 0}
            >
              <FileSpreadsheet className="w-4 h-4 mr-2" />
              Excel
            </Button>
            <Button
              variant="outline"
              onClick={exportToCSV}
              disabled={filteredStudents.length === 0}
            >
              <Download className="w-4 h-4 mr-2" />
              CSV
            </Button>
            <Button 
              onClick={() => navigate('/student-registration')}
              className="gradient-primary text-primary-foreground shadow-sm hover:opacity-95"
            >
              <UserPlus className="w-4 h-4 mr-2" />
              Add Student
            </Button>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6 glass-card rounded-2xl border border-border/60">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-primary" />
              Search & Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <TechnologySelector 
                value={selectedTechnology} 
                onChange={setSelectedTechnology}
              />
              <Select 
                value={selectedSemester?.toString() || ''} 
                onValueChange={(v) => setSelectedSemester(v && v !== 'all' ? parseInt(v) : undefined)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All Semesters" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  <SelectItem value="all">All Semesters</SelectItem>
                  {semesters.map((sem) => (
                    <SelectItem key={sem.value} value={sem.value.toString()}>
                      {sem.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="md:col-span-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input 
                    placeholder="Search by name, roll, registration, batch, ID..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>

                {/* GPA Filter */}
                <div className="flex flex-wrap items-center gap-3 mt-3">
                  <div className="flex items-center gap-2">
                    <Filter className="w-3.5 h-3.5 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground">GPA Filter:</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max="5"
                      placeholder="Min"
                      value={gpaFilterMin}
                      onChange={(e) => setGpaFilterMin(e.target.value)}
                      className="w-20 h-8 text-xs"
                    />
                    <span className="text-muted-foreground text-xs">—</span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max="5"
                      placeholder="Max"
                      value={gpaFilterMax}
                      onChange={(e) => setGpaFilterMax(e.target.value)}
                      className="w-20 h-8 text-xs"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const next = gpaSort === 'none' ? 'desc' : gpaSort === 'desc' ? 'asc' : 'none';
                      setGpaSort(next);
                    }}
                    className="h-8 text-xs gap-1"
                  >
                    {gpaSort === 'none' && <ArrowUpDown className="w-3.5 h-3.5" />}
                    {gpaSort === 'desc' && <ArrowDown className="w-3.5 h-3.5" />}
                    {gpaSort === 'asc' && <ArrowUp className="w-3.5 h-3.5" />}
                    Sort GPA
                  </Button>
                  {(gpaFilterMin || gpaFilterMax || gpaSort !== 'none') && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => { setGpaFilterMin(''); setGpaFilterMax(''); setGpaSort('none'); }}
                      className="h-8 text-xs text-muted-foreground hover:text-foreground"
                    >
                      Reset
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <Card className="glass-card rounded-2xl border border-border/60">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center gap-3">
                <Users className="w-8 h-8 text-primary" />
                <div>
                  <p className="text-2xl font-bold">{students.length}</p>
                  <p className="text-xs text-muted-foreground">Total Students</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass-card rounded-2xl border border-border/60">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center gap-3">
                <GraduationCap className="w-8 h-8 text-accent" />
                <div>
                  <p className="text-2xl font-bold">
                    {new Set(students.map(s => s.semester).filter(Boolean)).size}
                  </p>
                  <p className="text-xs text-muted-foreground">Semesters</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass-card rounded-2xl border border-border/60">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center gap-3">
                <Calendar className="w-8 h-8 text-success" />
                <div>
                  <p className="text-2xl font-bold">
                    {new Set(students.map(s => s.batch).filter(Boolean)).size}
                  </p>
                  <p className="text-xs text-muted-foreground">Batches</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="glass-card rounded-2xl border border-border/60">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center gap-3">
                <Hash className="w-8 h-8 text-warning" />
                <div>
                  <p className="text-2xl font-bold">{filteredStudents.length}</p>
                  <p className="text-xs text-muted-foreground">Filtered Results</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Students Table */}
        <Card className="glass-card rounded-2xl border border-border/60">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              Student Records
            </CardTitle>
            <CardDescription className="text-xs">
              Showing {filteredStudents.length} enrolled student(s)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {studentsLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                <AlertCircle className="w-12 h-12 mb-3 opacity-40" />
                <p className="text-base font-semibold text-foreground">No students found</p>
                <p className="text-xs mt-1">
                  {searchQuery ? 'Try adjusting your search criteria' : 'Click "Add Student" above to enroll students'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[50px]">#</TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Roll No.</TableHead>
                      <TableHead>Registration</TableHead>
                      <TableHead>Semester</TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead>GPA</TableHead>
                      <TableHead>Waiver</TableHead>
                      <TableHead>Student ID</TableHead>
                      <TableHead>Contract</TableHead>
                      <TableHead>Diploma Reg</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStudents.map((student, index) => (
                      <TableRow key={student.id} className="hover:bg-muted/50">
                        <TableCell>{index + 1}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            {(() => {
                              const sName = student.profile?.full_name || 'NA';
                              const { background, text } = getAvatarColor(sName);
                              return (
                                <Avatar className="h-10 w-10">
                                  <SignedAvatarImage path={student.profile?.avatar_url} alt={sName} />
                                  <AvatarFallback style={{ backgroundColor: background, color: text }}>
                                    {getInitials(sName)}
                                  </AvatarFallback>
                                </Avatar>
                              );
                            })()}
                            <div>
                              <p className="font-medium">{student.profile?.full_name || 'No Name'}</p>
                              <p className="text-xs text-muted-foreground">{student.profile?.email}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="font-mono">
                            {student.roll_number}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm font-mono">
                            {student.registration_number || 'N/A'}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {getSemesterLabel(student.semester)}
                          </Badge>
                        </TableCell>
                        <TableCell>{student.batch || 'N/A'}</TableCell>
                        <TableCell>
                          {student.admission_gpa ? (
                            <Badge variant="secondary" className="font-mono font-bold">
                              {student.admission_gpa.toFixed(2)}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">N/A</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {student.admission_gpa ? (
                            (() => {
                              const waiver = calculateWaiver(student.admission_gpa);
                              return waiver > 0 ? (
                                <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold">
                                  {waiver}%
                                </Badge>
                              ) : (
                                <span className="text-xs text-muted-foreground">0%</span>
                              );
                            })()
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <span className="text-xs font-mono">{student.student_id_diploma || 'N/A'}</span>
                        </TableCell>
                        <TableCell>
                          <span className="text-xs font-mono">{student.student_contract || 'N/A'}</span>
                        </TableCell>
                        <TableCell>
                          <span className="text-xs font-mono">{student.diploma_registration || 'N/A'}</span>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs">
                            {student.profile?.phone && (
                              <div className="flex items-center gap-1 text-muted-foreground font-mono">
                                <Phone className="w-3 h-3" />
                                {student.profile.phone}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEdit(student)}
                              className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/10"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(student)}
                              className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-5 h-5 text-primary" />
              Edit Student Record
            </DialogTitle>
            <DialogDescription>
              Update academic and profile information for this student
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name</Label>
                <Input 
                  value={editFormData.full_name}
                  onChange={(e) => setEditFormData({ ...editFormData, full_name: e.target.value })}
                  placeholder="Student name"
                />
              </div>
              <div className="space-y-2">
                <Label>Roll Number</Label>
                <Input 
                  value={editFormData.roll_number}
                  onChange={(e) => setEditFormData({ ...editFormData, roll_number: e.target.value })}
                  placeholder="Roll number"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Registration Number</Label>
                <Input 
                  value={editFormData.registration_number}
                  onChange={(e) => setEditFormData({ ...editFormData, registration_number: e.target.value })}
                  placeholder="Registration number"
                />
              </div>
              <div className="space-y-2">
                <Label>Phone Number</Label>
                <Input 
                  value={editFormData.phone}
                  onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                  placeholder="01XXXXXXXXX"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Semester</Label>
                <Select 
                  value={editFormData.semester.toString()} 
                  onValueChange={(value) => setEditFormData({ ...editFormData, semester: parseInt(value) })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select Semester" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border shadow-lg z-50">
                    {semesters.map((sem) => (
                      <SelectItem key={sem.value} value={sem.value.toString()}>{sem.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Batch</Label>
                <Input 
                  value={editFormData.batch}
                  onChange={(e) => setEditFormData({ ...editFormData, batch: e.target.value })}
                  placeholder="e.g. 2025-26"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Diploma Student ID</Label>
                <Input
                  value={editFormData.student_id_diploma}
                  onChange={(e) => setEditFormData({ ...editFormData, student_id_diploma: e.target.value })}
                  placeholder="Student ID"
                />
              </div>
              <div className="space-y-2">
                <Label>Student Contract</Label>
                <Input
                  value={editFormData.student_contract}
                  onChange={(e) => setEditFormData({ ...editFormData, student_contract: e.target.value })}
                  placeholder="Regular / Scholarship"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Diploma Registration</Label>
              <Input
                value={editFormData.diploma_registration}
                onChange={(e) => setEditFormData({ ...editFormData, diploma_registration: e.target.value })}
                placeholder="Registration reference"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Guardian Name</Label>
                <Input
                  value={editFormData.guardian_name}
                  onChange={(e) => setEditFormData({ ...editFormData, guardian_name: e.target.value })}
                  placeholder="Guardian's name"
                />
              </div>
              <div className="space-y-2">
                <Label>Guardian Phone</Label>
                <Input
                  value={editFormData.guardian_phone}
                  onChange={(e) => setEditFormData({ ...editFormData, guardian_phone: e.target.value })}
                  placeholder="01XXXXXXXXX"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Address</Label>
              <Input
                value={editFormData.address}
                onChange={(e) => setEditFormData({ ...editFormData, address: e.target.value })}
                placeholder="Current address"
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

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              onClick={handleUpdateStudent}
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
              Delete Student Record
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete <strong>{selectedStudent?.profile?.full_name}</strong> (Roll: {selectedStudent?.roll_number})? This action cannot be undone.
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
              Delete Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StudentList;
