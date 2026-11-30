import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useStudents } from '@/hooks/useStudents';
import { useSubjects } from '@/hooks/useSubjects';
import { useAssessmentMarks, AssessmentMarkInput } from '@/hooks/useAssessmentMarks';
import { useTechnologies } from '@/hooks/useTechnologies';
import { supabase } from '@/integrations/supabase/client';
import ExcelJS from 'exceljs';
import {
  filterStudentsBySection,
  summarizeEvaluationAttendance,
  type AttendanceSummary,
  type EvaluationAttendanceRecord,
} from '@/lib/evaluation-sheet';
import Header from '@/components/Header';
import TechnologySelector from '@/components/TechnologySelector';
import SemesterSelector from '@/components/SemesterSelector';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { 
  ArrowLeft,
  Loader2,
  Save,
  Users,
  BookOpen,
  AlertCircle,
  FileText,
  Calculator,
  ClipboardList,
  Download,
  Printer,
} from 'lucide-react';

interface StudentMark {
  studentId: string;
  rollNumber: string;
  name: string;
  batch: string | null;
  // Theory
  tc_attendance: number;
  tc_class_test: number;
  tc_quiz: number;
  tc_midterm: number;
  tc_assignment: number;
  tc_total: number;
  // Practical
  pc_attendance: number;
  pc_oral: number;
  pc_homework: number;
  pc_behavior: number;
  pc_job: number;
  pc_report: number;
  pc_total: number;
  // Grand
  grand_total: number;
}

// Max marks configuration
const MAX_MARKS = {
  // Theory (Total: 20)
  tc_attendance: 3,
  tc_class_test: 5,
  tc_quiz: 2,
  tc_midterm: 5,
  tc_assignment: 5,
  // Practical (Total: 30)
  pc_attendance: 5,
  pc_oral: 5,
  pc_homework: 5,
  pc_behavior: 5,
  pc_job: 5,
  pc_report: 5,
};

const EMPTY_ATTENDANCE_SUMMARY: AttendanceSummary = {
  classesHeld: 0,
  present: 0,
  absent: 0,
  late: 0,
  leave: 0,
  attendancePercentage: 0,
};

const AssessmentMarks = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { profile, loading: profileLoading, teacherDetails } = useProfile();
  const { technologies } = useTechnologies();

  const [selectedTechnology, setSelectedTechnology] = useState('');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedSection, setSelectedSection] = useState('all');
  const [studentMarks, setStudentMarks] = useState<StudentMark[]>([]);
  const [attendanceSummaries, setAttendanceSummaries] = useState<Map<string, AttendanceSummary>>(() => new Map());
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('theory');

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

  const { students, loading: studentsLoading } = useStudents(technologyCode, selectedSemester);
  const { subjects, loading: subjectsLoading } = useSubjects(selectedSemester, technologyCode);
  const { marks, loading: marksLoading, bulkUpsertMarks, getMarkByStudentId } = useAssessmentMarks(selectedSubjectId, selectedSemester);

  // Get selected subject info
  const selectedSubject = subjects.find(s => s.id === selectedSubjectId);
  const sectionOptions = Array.from(new Set(
    students.map((student) => student.batch?.trim()).filter((batch): batch is string => Boolean(batch)),
  )).sort((a, b) => a.localeCompare(b, 'bn'));
  const sectionFilteredMarks = filterStudentsBySection(studentMarks, selectedSection);
  const evaluationRows = sectionFilteredMarks.map((student) => ({
    ...student,
    attendance: attendanceSummaries.get(student.studentId) ?? EMPTY_ATTENDANCE_SUMMARY,
  }));
  const selectedSectionLabel = selectedSection === 'all'
    ? 'All Sections / Batches'
    : selectedSection === 'unassigned'
      ? 'Unassigned Section'
      : selectedSection.slice('batch:'.length);

  // Initialize student marks when students or existing marks change
  useEffect(() => {
    if (students.length > 0) {
      const initialMarks: StudentMark[] = students.map(student => {
        const existingMark = getMarkByStudentId(student.id);
        
        return {
          studentId: student.id,
          rollNumber: student.roll_number,
          name: student.profile?.full_name || 'N/A',
          batch: student.batch,
          tc_attendance: existingMark?.tc_attendance || 0,
          tc_class_test: existingMark?.tc_class_test || 0,
          tc_quiz: existingMark?.tc_quiz || 0,
          tc_midterm: existingMark?.tc_midterm || 0,
          tc_assignment: existingMark?.tc_assignment || 0,
          tc_total: existingMark?.tc_total || 0,
          pc_attendance: existingMark?.pc_attendance || 0,
          pc_oral: existingMark?.pc_oral || 0,
          pc_homework: existingMark?.pc_homework || 0,
          pc_behavior: existingMark?.pc_behavior || 0,
          pc_job: existingMark?.pc_job || 0,
          pc_report: existingMark?.pc_report || 0,
          pc_total: existingMark?.pc_total || 0,
          grand_total: existingMark?.grand_total || 0,
        };
      });
      
      setStudentMarks(initialMarks);
    } else {
      setStudentMarks([]);
    }
  }, [students, marks]);

  useEffect(() => {
    setSelectedSection('all');
  }, [selectedTechnology, selectedSemester]);

  useEffect(() => {
    const studentIds = students.map((student) => student.id);
    if (!selectedSubjectId || studentIds.length === 0) {
      setAttendanceSummaries(new Map());
      setAttendanceLoading(false);
      setAttendanceError(false);
      return;
    }

    let cancelled = false;
    setAttendanceLoading(true);
    setAttendanceError(false);

    const fetchAttendance = async () => {
      const records: EvaluationAttendanceRecord[] = [];
      try {
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await supabase
            .from('attendance')
            .select('student_id, status')
            .eq('subject_id', selectedSubjectId)
            .in('student_id', studentIds)
            .range(offset, offset + 999);

          if (error) throw error;
          records.push(...(data || []));
          if (!data || data.length < 1000) break;
        }

        if (!cancelled) {
          setAttendanceSummaries(summarizeEvaluationAttendance(studentIds, records));
        }
      } catch {
        if (!cancelled) {
          setAttendanceSummaries(new Map());
          setAttendanceError(true);
          toast.error('Could not load attendance data');
        }
      } finally {
        if (!cancelled) setAttendanceLoading(false);
      }
    };

    void fetchAttendance();
    return () => {
      cancelled = true;
    };
  }, [selectedSubjectId, students]);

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

  const handleMarkChange = (studentId: string, field: keyof StudentMark, value: number) => {
    const maxValue = MAX_MARKS[field as keyof typeof MAX_MARKS] || 100;
    const clampedValue = Math.min(Math.max(0, value), maxValue);

    setStudentMarks(prev => 
      prev.map(sm => {
        if (sm.studentId !== studentId) return sm;
        
        const updated = { ...sm, [field]: clampedValue };
        
        // Recalculate totals
        updated.tc_total = updated.tc_attendance + updated.tc_class_test + 
                          updated.tc_quiz + updated.tc_midterm + updated.tc_assignment;
        updated.pc_total = updated.pc_attendance + updated.pc_oral + 
                          updated.pc_homework + updated.pc_behavior + 
                          updated.pc_job + updated.pc_report;
        updated.grand_total = updated.tc_total + updated.pc_total;
        
        return updated;
      })
    );
  };

  const handleSave = async () => {
    if (!selectedSubjectId) {
      toast.error('Please select a subject');
      return;
    }

    if (sectionFilteredMarks.length === 0) {
      toast.error('No students found');
      return;
    }

    setIsSaving(true);
    
    const inputs: AssessmentMarkInput[] = sectionFilteredMarks.map(sm => ({
      student_id: sm.studentId,
      subject_id: selectedSubjectId,
      semester: selectedSemester,
      teacher_id: teacherDetails?.id,
      tc_attendance: sm.tc_attendance,
      tc_class_test: sm.tc_class_test,
      tc_quiz: sm.tc_quiz,
      tc_midterm: sm.tc_midterm,
      tc_assignment: sm.tc_assignment,
      pc_attendance: sm.pc_attendance,
      pc_oral: sm.pc_oral,
      pc_homework: sm.pc_homework,
      pc_behavior: sm.pc_behavior,
      pc_job: sm.pc_job,
      pc_report: sm.pc_report,
    }));

    const { error } = await bulkUpsertMarks(inputs);

    if (error) {
      toast.error('Failed to save assessment marks');
    } else {
      toast.success('Assessment marks saved successfully');
    }
    
    setIsSaving(false);
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/auth');
  };

  // Calculate averages
  const calculateAverage = (field: keyof StudentMark) => {
    if (sectionFilteredMarks.length === 0) return 0;
    const sum = sectionFilteredMarks.reduce((acc, sm) => acc + (sm[field] as number), 0);
    return (sum / sectionFilteredMarks.length).toFixed(1);
  };

  // Print evaluation sheet; browsers can save this printout as a PDF.
  const exportMarksToPDF = () => {
    if (attendanceLoading) {
      toast.info('Please wait while attendance data loads');
      return;
    }
    if (attendanceError) {
      toast.error('Cannot generate evaluation sheet without attendance data');
      return;
    }
    if (evaluationRows.length === 0) {
      toast.error('No evaluation records available');
      return;
    }

    toast.info('Select "Save as PDF" in the browser print dialogue');
    window.print();
  };

  const exportMarksToExcel = async () => {
    if (attendanceLoading) {
      toast.info('Please wait while attendance data loads');
      return;
    }
    if (attendanceError) {
      toast.error('Cannot generate evaluation sheet without attendance data');
      return;
    }
    if (evaluationRows.length === 0) {
      toast.error('No evaluation records available');
      return;
    }

    try {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Evaluation Sheet');
      const headers = [
        'SL', 'Roll No', 'Student Name', 'Section / Batch',
        'Total Classes', 'Present', 'Absent', 'Late', 'Leave', 'Attendance %',
        'TC Attendance', 'Class Test', 'Quiz', 'Midterm', 'Assignment', 'TC Total',
        'PC Attendance', 'Oral / Viva', 'Homework', 'Behavior', 'Job Practice', 'Report', 'PC Total', 'Grand Total',
      ];

      sheet.addRow(['Faculty Assessment & Evaluation Sheet']);
      sheet.mergeCells(1, 1, 1, headers.length);
      sheet.addRow([
        `Technology: ${selectedTechnology} | Semester: ${selectedSemester} | Subject: ${selectedSubject?.name || selectedSubject?.name_bn || ''} (${selectedSubject?.code || ''}) | Section: ${selectedSectionLabel}`,
      ]);
      sheet.mergeCells(2, 1, 2, headers.length);
      sheet.addRow([`Total Students: ${evaluationRows.length} | Instructor: ${profile?.full_name || ''}`]);
      sheet.mergeCells(3, 1, 3, headers.length);
      sheet.addRow(headers);
      sheet.columns = [8, 13, 24, 16, 12, 10, 10, 10, 10, 12, 11, 11, 9, 11, 13, 10, 11, 10, 11, 10, 9, 10, 10, 11]
        .map((width) => ({ width }));

      const headerRow = sheet.getRow(4);
      headerRow.font = { bold: true };
      headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      headerRow.height = 34;

      evaluationRows.forEach((row, index) => {
        sheet.addRow([
          index + 1,
          row.rollNumber,
          row.name,
          row.batch || '',
          row.attendance.classesHeld,
          row.attendance.present,
          row.attendance.absent,
          row.attendance.late,
          row.attendance.leave,
          row.attendance.attendancePercentage / 100,
          row.tc_attendance,
          row.tc_class_test,
          row.tc_quiz,
          row.tc_midterm,
          row.tc_assignment,
          row.tc_total,
          row.pc_attendance,
          row.pc_oral,
          row.pc_homework,
          row.pc_behavior,
          row.pc_job,
          row.pc_report,
          row.pc_total,
          row.grand_total,
        ]);
      });

      sheet.getColumn(10).numFmt = '0.0%';
      sheet.autoFilter = { from: 'A4', to: 'X4' };
      sheet.views = [{ state: 'frozen', xSplit: 4, ySplit: 4 }];

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const safeSubjectCode = (selectedSubject?.code || 'subject').replace(/[^\w-]/g, '_');
      const safeSection = selectedSection === 'all'
        ? 'all'
        : selectedSection === 'unassigned'
          ? 'unassigned'
          : selectedSection.slice('batch:'.length).replace(/[^\w-]/g, '_');
      anchor.href = url;
      anchor.download = `Evaluation_${safeSubjectCode}_Sem${selectedSemester}_${safeSection}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success('Excel evaluation sheet downloaded');
    } catch {
      toast.error('Failed to create Excel evaluation sheet');
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="print:hidden">
        <Header
          userName={profile?.full_name}
          userRole="teacher"
          onLogout={handleLogout}
        />
      </div>

      <main className="container mx-auto px-4 py-6 max-w-7xl print:hidden">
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
            <h1 className="text-2xl font-bold text-foreground">Continuous Assessment Marks</h1>
            <p className="text-muted-foreground text-sm">Enter and manage theoretical (TC) and practical (PC) marks</p>
          </div>
        </div>

        {/* Filters */}
        <Card className="mb-6 glass-card">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-primary" />
              Course Selection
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

              <Select value={selectedSection} onValueChange={setSelectedSection}>
                <SelectTrigger aria-label="Select Section / Batch">
                  <SelectValue placeholder="Select Section / Batch" />
                </SelectTrigger>
                <SelectContent className="bg-popover border shadow-lg z-50">
                  <SelectItem value="all">All Sections / Batches</SelectItem>
                  {sectionOptions.map((batch) => (
                    <SelectItem key={batch} value={`batch:${batch}`}>
                      {batch}
                    </SelectItem>
                  ))}
                  {students.some((student) => !student.batch?.trim()) && (
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Subject Info */}
        {selectedSubject && (
          <Card className="mb-6 glass-card animate-fade-in">
            <CardContent className="pt-6">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-primary" />
                  <span className="font-medium">{selectedSubject.name}</span>
                </div>
                <Badge variant="outline">{selectedSubject.code}</Badge>
                <Badge variant="secondary">{selectedSubject.subject_type === 'theory' ? 'Theory' : selectedSubject.subject_type === 'practical' ? 'Practical' : 'Theory + Practical'}</Badge>
                <Badge className="bg-primary/10 text-primary">
                  Credits: {selectedSubject.credit_theory}-{selectedSubject.credit_practical}-{selectedSubject.credit_total}
                </Badge>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Stats Summary */}
        {selectedTechnology && selectedSubjectId && sectionFilteredMarks.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-3">
                  <Users className="w-8 h-8 text-primary" />
                  <div>
                  <p className="text-2xl font-bold">{sectionFilteredMarks.length}</p>
                    <p className="text-xs text-muted-foreground">Total Students</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-3">
                  <ClipboardList className="w-8 h-8 text-accent" />
                  <div>
                    <p className="text-2xl font-bold">{calculateAverage('tc_total')}</p>
                    <p className="text-xs text-muted-foreground">Avg TC (/20)</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-3">
                  <Calculator className="w-8 h-8 text-success" />
                  <div>
                    <p className="text-2xl font-bold">{calculateAverage('pc_total')}</p>
                    <p className="text-xs text-muted-foreground">Avg PC (/30)</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="glass-card">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-3">
                  <FileText className="w-8 h-8 text-warning" />
                  <div>
                    <p className="text-2xl font-bold">{calculateAverage('grand_total')}</p>
                    <p className="text-xs text-muted-foreground">Avg Total (/50)</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Marks Entry Table */}
        {selectedTechnology && selectedSubjectId && (
          <Card className="glass-card animate-fade-in">
            <CardHeader className="pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <FileText className="w-5 h-5 text-primary" />
                    Marks Evaluation Sheet
                  </CardTitle>
                  <CardDescription>
                    Theory Component (20) + Practical Component (30) = Total (50)
                    {attendanceError && <span className="ml-2 text-destructive">Attendance data unavailable</span>}
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button 
                    onClick={handleSave}
                    disabled={isSaving || studentMarks.length === 0}
                    className="gradient-primary text-primary-foreground"
                  >
                    {isSaving ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    Save Marks
                  </Button>
                  <Button 
                    variant="outline"
                    onClick={exportMarksToPDF}
                    disabled={sectionFilteredMarks.length === 0 || attendanceLoading || attendanceError}
                  >
                    <Printer className="w-4 h-4 mr-2" />
                    PDF
                  </Button>
                  <Button
                    variant="outline"
                    onClick={exportMarksToExcel}
                    disabled={sectionFilteredMarks.length === 0 || attendanceLoading || attendanceError}
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Excel
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {studentsLoading || marksLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-primary" />
                </div>
              ) : sectionFilteredMarks.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <AlertCircle className="w-12 h-12 mb-4 opacity-50" />
                  <p className="text-lg font-medium">No students found</p>
                  <p className="text-sm">No students enrolled in this technology and semester</p>
                </div>
              ) : (
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                  <TabsList className="mb-4">
                    <TabsTrigger value="theory">Theory Component (TC)</TabsTrigger>
                    <TabsTrigger value="practical">Practical Component (PC)</TabsTrigger>
                    <TabsTrigger value="summary">Summary</TabsTrigger>
                  </TabsList>

                  {/* Theory Component Tab */}
                  <TabsContent value="theory">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-[50px]">#</TableHead>
                            <TableHead className="w-[80px]">Roll</TableHead>
                            <TableHead className="min-w-[150px]">Name</TableHead>
                            <TableHead className="text-center w-[80px]">Attendance<br/><span className="text-xs">(3)</span></TableHead>
                            <TableHead className="text-center w-[80px]">Class Test<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[80px]">Quiz<br/><span className="text-xs">(2)</span></TableHead>
                            <TableHead className="text-center w-[80px]">Midterm<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[80px]">Assignment<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[80px]">Total<br/><span className="text-xs">(20)</span></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {sectionFilteredMarks.map((sm, index) => (
                            <TableRow key={sm.studentId} className="hover:bg-muted/50">
                              <TableCell>{index + 1}</TableCell>
                              <TableCell><Badge variant="outline">{sm.rollNumber}</Badge></TableCell>
                              <TableCell className="font-medium">{sm.name}</TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.tc_attendance}
                                  value={sm.tc_attendance}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'tc_attendance', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.tc_class_test}
                                  value={sm.tc_class_test}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'tc_class_test', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.tc_quiz}
                                  value={sm.tc_quiz}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'tc_quiz', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.tc_midterm}
                                  value={sm.tc_midterm}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'tc_midterm', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.tc_assignment}
                                  value={sm.tc_assignment}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'tc_assignment', parseFloat(e.target.value) || 0)}
                                  className="w-16 text-center"
                                />
                              </TableCell>
                              <TableCell className="text-center font-bold text-primary">{sm.tc_total}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </TabsContent>

                  {/* Practical Component Tab */}
                  <TabsContent value="practical">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-[50px]">#</TableHead>
                            <TableHead className="w-[80px]">Roll</TableHead>
                            <TableHead className="min-w-[150px]">Name</TableHead>
                            <TableHead className="text-center w-[70px]">Attendance<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[70px]">Viva/Oral<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[70px]">Homework<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[70px]">Behavior<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[70px]">Lab Job<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[70px]">Report<br/><span className="text-xs">(5)</span></TableHead>
                            <TableHead className="text-center w-[80px]">Total<br/><span className="text-xs">(30)</span></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {sectionFilteredMarks.map((sm, index) => (
                            <TableRow key={sm.studentId} className="hover:bg-muted/50">
                              <TableCell>{index + 1}</TableCell>
                              <TableCell><Badge variant="outline">{sm.rollNumber}</Badge></TableCell>
                              <TableCell className="font-medium">{sm.name}</TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.pc_attendance}
                                  value={sm.pc_attendance}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'pc_attendance', parseFloat(e.target.value) || 0)}
                                  className="w-14 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.pc_oral}
                                  value={sm.pc_oral}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'pc_oral', parseFloat(e.target.value) || 0)}
                                  className="w-14 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.pc_homework}
                                  value={sm.pc_homework}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'pc_homework', parseFloat(e.target.value) || 0)}
                                  className="w-14 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.pc_behavior}
                                  value={sm.pc_behavior}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'pc_behavior', parseFloat(e.target.value) || 0)}
                                  className="w-14 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.pc_job}
                                  value={sm.pc_job}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'pc_job', parseFloat(e.target.value) || 0)}
                                  className="w-14 text-center"
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_MARKS.pc_report}
                                  value={sm.pc_report}
                                  onChange={(e) => handleMarkChange(sm.studentId, 'pc_report', parseFloat(e.target.value) || 0)}
                                  className="w-14 text-center"
                                />
                              </TableCell>
                              <TableCell className="text-center font-bold text-success">{sm.pc_total}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </TabsContent>

                  {/* Summary Tab */}
                  <TabsContent value="summary">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-[50px]">#</TableHead>
                            <TableHead className="w-[100px]">Roll</TableHead>
                            <TableHead>Student Name</TableHead>
                            <TableHead className="text-center">TC (20)</TableHead>
                            <TableHead className="text-center">PC (30)</TableHead>
                            <TableHead className="text-center">Total (50)</TableHead>
                            <TableHead className="text-center">Percentage</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {sectionFilteredMarks.map((sm, index) => {
                            const percentage = ((sm.grand_total / 50) * 100).toFixed(1);
                            return (
                              <TableRow key={sm.studentId} className="hover:bg-muted/50">
                                <TableCell>{index + 1}</TableCell>
                                <TableCell><Badge variant="outline">{sm.rollNumber}</Badge></TableCell>
                                <TableCell className="font-medium">{sm.name}</TableCell>
                                <TableCell className="text-center font-semibold text-primary">{sm.tc_total}</TableCell>
                                <TableCell className="text-center font-semibold text-success">{sm.pc_total}</TableCell>
                                <TableCell className="text-center font-bold text-foreground">{sm.grand_total}</TableCell>
                                <TableCell className="text-center">
                                  <Badge variant={parseFloat(percentage) >= 60 ? 'default' : 'destructive'}>
                                    {percentage}%
                                  </Badge>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </TabsContent>
                </Tabs>
              )}
            </CardContent>
          </Card>
        )}

        {/* No Selection Message */}
        {(!selectedTechnology || !selectedSubjectId) && (
          <Card className="glass-card">
            <CardContent className="py-12">
              <div className="flex flex-col items-center justify-center text-muted-foreground">
                <FileText className="w-16 h-16 mb-4 opacity-30" />
                <p className="text-lg font-medium">Select Technology & Subject</p>
                <p className="text-sm">Choose technology, semester, and subject from above to enter assessment marks</p>
              </div>
            </CardContent>
          </Card>
        )}
      </main>

      <style>{`
        .evaluation-print-sheet { display: none; }
        @media print {
          @page { size: A3 landscape; margin: 8mm; }
          body * { visibility: hidden; }
          .evaluation-print-sheet,
          .evaluation-print-sheet * { visibility: visible; }
          .evaluation-print-sheet {
            display: block !important;
            position: absolute;
            inset: 0;
            width: 100%;
            font-family: inherit;
          }
          .evaluation-print-sheet h1 { margin: 0 0 4pt; font-size: 15pt; }
          .evaluation-print-sheet .evaluation-print-meta { margin-bottom: 8pt; font-size: 9pt; }
          .evaluation-print-sheet table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            font-size: 6.5pt;
            line-height: 1.15;
          }
          .evaluation-print-sheet th,
          .evaluation-print-sheet td {
            border: 0.5pt solid currentColor;
            padding: 2pt;
            text-align: center;
            overflow-wrap: anywhere;
          }
          .evaluation-print-sheet th:nth-child(3),
          .evaluation-print-sheet td:nth-child(3) { text-align: left; }
          .evaluation-print-sheet thead { display: table-header-group; }
          .evaluation-print-sheet tr { break-inside: avoid; }
        }
      `}</style>
      <section className="evaluation-print-sheet hidden" aria-label="Faculty Assessment Sheet">
        <h1>Daffodil Institute of Engineering & Technology</h1>
        <p className="evaluation-print-meta">
          Continuous Assessment Sheet | Technology: {selectedTechnology} | Semester: {selectedSemester} | Subject: {selectedSubject?.name || ''} ({selectedSubject?.code || ''}) | Section: {selectedSectionLabel} | Students: {evaluationRows.length} | Instructor: {profile?.full_name || ''}
        </p>
        <table>
          <thead>
            <tr>
              <th rowSpan={2}>#</th>
              <th rowSpan={2}>Roll</th>
              <th rowSpan={2}>Student Name</th>
              <th rowSpan={2}>Batch</th>
              <th colSpan={6}>Attendance Summary</th>
              <th colSpan={6}>Theory Component (TC)</th>
              <th colSpan={7}>Practical Component (PC)</th>
              <th rowSpan={2}>Total (50)</th>
            </tr>
            <tr>
              <th>Classes</th><th>Present</th><th>Absent</th><th>Late</th><th>Leave</th><th>%</th>
              <th>Attend (3)</th><th>CT (5)</th><th>Quiz (2)</th><th>Mid (5)</th><th>Assign (5)</th><th>TC (20)</th>
              <th>Attend (5)</th><th>Viva (5)</th><th>HW (5)</th><th>Beh (5)</th><th>Job (5)</th><th>Rep (5)</th><th>PC (30)</th>
            </tr>
          </thead>
          <tbody>
            {evaluationRows.map((row, index) => (
              <tr key={row.studentId}>
                <td>{index + 1}</td>
                <td>{row.rollNumber}</td>
                <td>{row.name}</td>
                <td>{row.batch || '—'}</td>
                <td>{row.attendance.classesHeld}</td>
                <td>{row.attendance.present}</td>
                <td>{row.attendance.absent}</td>
                <td>{row.attendance.late}</td>
                <td>{row.attendance.leave}</td>
                <td>{row.attendance.attendancePercentage.toFixed(1)}%</td>
                <td>{row.tc_attendance}</td>
                <td>{row.tc_class_test}</td>
                <td>{row.tc_quiz}</td>
                <td>{row.tc_midterm}</td>
                <td>{row.tc_assignment}</td>
                <td>{row.tc_total}</td>
                <td>{row.pc_attendance}</td>
                <td>{row.pc_oral}</td>
                <td>{row.pc_homework}</td>
                <td>{row.pc_behavior}</td>
                <td>{row.pc_job}</td>
                <td>{row.pc_report}</td>
                <td>{row.pc_total}</td>
                <td>{row.grand_total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};

export default AssessmentMarks;
