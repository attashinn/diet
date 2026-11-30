import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { bn } from 'date-fns/locale';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useStudents } from '@/hooks/useStudents';
import { useSubjects } from '@/hooks/useSubjects';
import { useAttendance, AttendanceInput } from '@/hooks/useAttendance';
import { useTechnologies } from '@/hooks/useTechnologies';
import Header from '@/components/Header';
import TechnologySelector from '@/components/TechnologySelector';
import SemesterSelector from '@/components/SemesterSelector';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'sonner';
import { 
  ArrowLeft,
  CalendarIcon,
  CheckCircle2,
  XCircle,
  Clock,
  FileX,
  Loader2,
  Save,
  Users,
  BookOpen,
  AlertCircle,
  Download
} from 'lucide-react';
import { cn } from '@/lib/utils';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave';

interface StudentAttendance {
  studentId: string;
  rollNumber: string;
  name: string;
  status: AttendanceStatus;
}

const Attendance = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading, teacherDetails } = useProfile();
  const { technologies } = useTechnologies();

  const [selectedTechnology, setSelectedTechnology] = useState('');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [studentAttendance, setStudentAttendance] = useState<StudentAttendance[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // Get technology code from selected technology name or code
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
  const dateString = format(selectedDate, 'yyyy-MM-dd');

  const { students, loading: studentsLoading } = useStudents(technologyCode, selectedSemester);
  const { subjects, loading: subjectsLoading } = useSubjects(selectedSemester, technologyCode);
  const { attendance, loading: attendanceLoading, saveAttendance } = useAttendance(selectedSubjectId, dateString);

  // Initialize student attendance when students or existing attendance changes
  useEffect(() => {
    if (students.length > 0) {
      const attendanceMap = new Map(attendance.map(a => [a.student_id, a.status as AttendanceStatus]));
      
      const initialAttendance: StudentAttendance[] = students.map(student => ({
        studentId: student.id,
        rollNumber: student.roll_number,
        name: student.profile?.full_name || 'N/A',
        status: attendanceMap.get(student.id) || 'present'
      }));
      
      setStudentAttendance(initialAttendance);
    } else {
      setStudentAttendance([]);
    }
  }, [students, attendance]);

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

  const handleStatusChange = (studentId: string, status: AttendanceStatus) => {
    setStudentAttendance(prev => 
      prev.map(sa => sa.studentId === studentId ? { ...sa, status } : sa)
    );
  };

  const handleMarkAll = (status: AttendanceStatus) => {
    setStudentAttendance(prev => prev.map(sa => ({ ...sa, status })));
  };

  const handleSave = async () => {
    if (!selectedSubjectId) {
      toast.error('Please select a subject');
      return;
    }

    if (studentAttendance.length === 0) {
      toast.error('No students found');
      return;
    }

    setIsSaving(true);
    
    const records: AttendanceInput[] = studentAttendance.map(sa => ({
      student_id: sa.studentId,
      subject_id: selectedSubjectId,
      date: dateString,
      status: sa.status,
      recorded_by: teacherDetails?.id
    }));

    const { error } = await saveAttendance(records);

    if (error) {
      toast.error('Failed to save attendance');
    } else {
      toast.success('Attendance saved successfully');
    }
    
    setIsSaving(false);
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  const getStatusIcon = (status: AttendanceStatus) => {
    switch (status) {
      case 'present': return <CheckCircle2 className="w-5 h-5 text-success" />;
      case 'absent': return <XCircle className="w-5 h-5 text-destructive" />;
      case 'late': return <Clock className="w-5 h-5 text-warning" />;
      case 'leave': return <FileX className="w-5 h-5 text-muted-foreground" />;
    }
  };

  const getStatusBadge = (status: AttendanceStatus) => {
    const variants: Record<AttendanceStatus, { className: string; label: string }> = {
      present: { className: 'bg-success/10 text-success border-success/20', label: 'Present' },
      absent: { className: 'bg-destructive/10 text-destructive border-destructive/20', label: 'Absent' },
      late: { className: 'bg-warning/10 text-warning border-warning/20', label: 'Late' },
      leave: { className: 'bg-muted text-muted-foreground border-muted', label: 'Leave' }
    };
    
    return (
      <Badge variant="outline" className={variants[status].className}>
        {variants[status].label}
      </Badge>
    );
  };

  const stats = {
    total: studentAttendance.length,
    present: studentAttendance.filter(s => s.status === 'present').length,
    absent: studentAttendance.filter(s => s.status === 'absent').length,
    late: studentAttendance.filter(s => s.status === 'late').length,
    leave: studentAttendance.filter(s => s.status === 'leave').length,
  };

  const attendancePercentage = stats.total > 0 
    ? Math.round((stats.present / stats.total) * 100) 
    : 0;

  // Export attendance to PDF
  const exportAttendanceToPDF = () => {
    if (studentAttendance.length === 0) {
      toast.error('No data to export');
      return;
    }

    const doc = new jsPDF();
    const selectedSubjectInfo = subjects.find(s => s.id === selectedSubjectId);
    
    // Title
    doc.setFontSize(16);
    doc.text('Attendance Report', 14, 20);
    doc.setFontSize(10);
    doc.text(`Date: ${format(selectedDate, 'dd MMMM yyyy')}`, 14, 28);
    doc.text(`Technology: ${selectedTechnology}`, 14, 34);
    doc.text(`Semester: ${selectedSemester}`, 14, 40);
    doc.text(`Subject: ${selectedSubjectInfo?.name || 'N/A'} (${selectedSubjectInfo?.code || ''})`, 14, 46);
    
    // Stats
    doc.text(`Present: ${stats.present} | Absent: ${stats.absent} | Late: ${stats.late} | Leave: ${stats.leave} | Total: ${stats.total}`, 14, 54);

    const statusMap: Record<string, string> = {
      present: 'Present',
      absent: 'Absent',
      late: 'Late',
      leave: 'Leave'
    };

    const tableData = studentAttendance.map((sa, idx) => [
      idx + 1,
      sa.rollNumber,
      sa.name,
      statusMap[sa.status]
    ]);

    autoTable(doc, {
      head: [['#', 'Roll', 'Name', 'Status']],
      body: tableData,
      startY: 60,
      styles: { fontSize: 9 },
      headStyles: { fillColor: [41, 128, 185] },
      columnStyles: {
        0: { cellWidth: 15 },
        1: { cellWidth: 30 },
        2: { cellWidth: 80 },
        3: { cellWidth: 30 }
      }
    });

    doc.save(`Attendance_${format(selectedDate, 'yyyy-MM-dd')}.pdf`);
    toast.success('Attendance report downloaded as PDF');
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
        <div className="flex items-center gap-4 mb-6">
          <Button 
            variant="ghost" 
            size="icon"
            onClick={() => navigate('/teacher')}
            className="shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Daily Attendance</h1>
            <p className="text-muted-foreground text-sm">Record and manage student attendance</p>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6 glass-card">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-primary" />
              Class Information
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <TechnologySelector 
                value={selectedTechnology} 
                onChange={setSelectedTechnology}
              />
              <SemesterSelector 
                value={selectedSemester} 
                onChange={setSelectedSemester}
              />
              
              {/* Subject Select */}
              <Select value={selectedSubjectId} onValueChange={setSelectedSubjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Subject" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  {subjectsLoading ? (
                    <div className="p-2 text-center text-muted-foreground">Loading...</div>
                  ) : subjects.length === 0 ? (
                    <div className="p-2 text-center text-muted-foreground">No subjects found</div>
                  ) : (
                    subjects.map((subject) => (
                      <SelectItem key={subject.id} value={subject.id}>
                        <div className="flex flex-col">
                          <span>{subject.name}</span>
                          <span className="text-xs text-muted-foreground">{subject.code}</span>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              {/* Date Picker */}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "justify-start text-left font-normal",
                      !selectedDate && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {selectedDate ? format(selectedDate, 'dd MMMM yyyy') : 'Select Date'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 bg-popover" align="start">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={(date) => date && setSelectedDate(date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          </CardContent>
        </Card>

        {/* Attendance Stats */}
        {selectedTechnology && selectedSubjectId && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-foreground">{stats.total}</p>
                  <p className="text-xs text-muted-foreground">Total</p>
                </div>
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-success">{stats.present}</p>
                  <p className="text-xs text-muted-foreground">Present</p>
                </div>
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-destructive">{stats.absent}</p>
                  <p className="text-xs text-muted-foreground">Absent</p>
                </div>
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-warning">{stats.late}</p>
                  <p className="text-xs text-muted-foreground">Late</p>
                </div>
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-primary">{attendancePercentage}%</p>
                  <p className="text-xs text-muted-foreground">Rate</p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Attendance Table */}
        {selectedTechnology && selectedSubjectId && (
          <Card className="glass-card animate-fade-in">
            <CardHeader className="pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Users className="w-5 h-5 text-primary" />
                    Attendance Sheet
                  </CardTitle>
                  <CardDescription>
                    {format(selectedDate, 'dd MMMM yyyy')}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => handleMarkAll('present')}
                    className="text-success border-success/20 hover:bg-success/10"
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1" />
                    All Present
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => handleMarkAll('absent')}
                    className="text-destructive border-destructive/20 hover:bg-destructive/10"
                  >
                    <XCircle className="w-4 h-4 mr-1" />
                    All Absent
                  </Button>
                  <Button 
                    onClick={handleSave}
                    disabled={isSaving || studentAttendance.length === 0}
                    className="gradient-primary text-primary-foreground"
                  >
                    {isSaving ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Save Attendance
                  </Button>
                  <Button 
                    variant="outline"
                    size="sm"
                    onClick={exportAttendanceToPDF}
                    disabled={studentAttendance.length === 0}
                  >
                    <Download className="w-4 h-4 mr-1" />
                    PDF
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {studentsLoading || attendanceLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                </div>
              ) : studentAttendance.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
                  <p className="text-lg font-medium">No students found</p>
                  <p className="text-sm">No students enrolled in this technology and semester</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[60px]">#</TableHead>
                        <TableHead className="w-[100px]">Roll</TableHead>
                        <TableHead>Student Name</TableHead>
                        <TableHead className="text-center">Status</TableHead>
                        <TableHead className="text-center">Select Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {studentAttendance.map((sa, index) => (
                        <TableRow key={sa.studentId} className="hover:bg-muted/50">
                          <TableCell className="font-medium">{index + 1}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{sa.rollNumber}</Badge>
                          </TableCell>
                          <TableCell className="font-medium">{sa.name}</TableCell>
                          <TableCell className="text-center">
                            <div className="flex items-center justify-center gap-2">
                              {getStatusIcon(sa.status)}
                              {getStatusBadge(sa.status)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                variant={sa.status === 'present' ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => handleStatusChange(sa.studentId, 'present')}
                                className={cn(
                                  "h-8 w-8 p-0",
                                  sa.status === 'present' && "bg-success hover:bg-success/90"
                                )}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </Button>
                              <Button
                                variant={sa.status === 'absent' ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => handleStatusChange(sa.studentId, 'absent')}
                                className={cn(
                                  "h-8 w-8 p-0",
                                  sa.status === 'absent' && "bg-destructive hover:bg-destructive/90"
                                )}
                              >
                                <XCircle className="w-4 h-4" />
                              </Button>
                              <Button
                                variant={sa.status === 'late' ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => handleStatusChange(sa.studentId, 'late')}
                                className={cn(
                                  "h-8 w-8 p-0",
                                  sa.status === 'late' && "bg-warning hover:bg-warning/90"
                                )}
                              >
                                <Clock className="w-4 h-4" />
                              </Button>
                              <Button
                                variant={sa.status === 'leave' ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => handleStatusChange(sa.studentId, 'leave')}
                                className={cn(
                                  "h-8 w-8 p-0",
                                  sa.status === 'leave' && "bg-muted-foreground hover:bg-muted-foreground/90"
                                )}
                              >
                                <FileX className="w-4 h-4" />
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
        )}

        {/* No Selection Message */}
        {(!selectedTechnology || !selectedSubjectId) && (
          <Card className="glass-card">
            <CardContent className="py-12">
              <div className="flex flex-col items-center justify-center text-muted-foreground">
                <BookOpen className="w-16 h-16 mb-4 opacity-30" />
                <p className="text-lg font-medium">Select Technology & Subject</p>
                <p className="text-sm">Choose technology, semester, and subject from above to record attendance</p>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
};

export default Attendance;
