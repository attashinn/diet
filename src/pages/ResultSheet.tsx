import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  Download,
  FileText,
  GraduationCap,
  Loader2,
  Lock,
  Printer,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import SemesterSelector from '@/components/SemesterSelector';
import TechnologySelector from '@/components/TechnologySelector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useExaminations, type StudentSemesterResultRecord } from '@/hooks/useExaminations';
import { useStudentFees } from '@/hooks/useFees';
import { useFeePolicy } from '@/hooks/useFinancePortal';
import { evaluateStudentFinancialStanding } from '@/lib/finance-utils';
import { useProfile } from '@/hooks/useProfile';
import { useStudentMarks } from '@/hooks/useStudentMarks';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useUserRole } from '@/hooks/useUserRole';
import {
  computeCumulativeCgpa,
  getResultOriginDisclaimer,
  getResultOriginLabel,
  type ResultOrigin,
} from '@/lib/examination-utils';
import {
  exportResultBatchExcel,
  exportSemesterMarksheetPdf,
  mapSubjectResultsForPdf,
} from '@/lib/exam-exports';
import { resolveDepartmentCode } from '@/lib/hod-portal-utils';
import dietLogo from '@/assets/diet-logo.jpeg';

export default function ResultSheet() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { role: userRole, loading: roleLoading } = useUserRole(user?.id);
  const {
    studentDetails,
    studentEnrollment,
    teacherDetails,
    loading: profileLoading,
  } = useProfile();
  const { technologies } = useTechnologies();

  const isStudent = userRole === 'student';
  const isHod = userRole === 'hod';
  const isAdminOrStaff = userRole === 'admin' || userRole === 'hod' || userRole === 'teacher';

  const studentId = isStudent ? studentDetails?.id || null : null;
  const studentTechCode = studentEnrollment?.technologyCode || studentDetails?.technology || '';
  const studentSemester = studentEnrollment?.semester ?? studentDetails?.semester ?? 1;

  const { studentFees } = useStudentFees(studentId || undefined);
  const { policy: feePolicy } = useFeePolicy();
  const isRestricted = useMemo(() => {
    if (!isStudent) return false;
    return evaluateStudentFinancialStanding(
      studentFees.map((f) => ({
        amount_due: f.amount_due,
        amount_paid: f.amount_paid,
        late_fine_amount: f.late_fine_amount ?? 0,
        status: f.status,
        due_date: f.due_date,
        is_restricted: f.is_restricted,
      })),
      feePolicy,
    ).isMarksRestricted;
  }, [isStudent, studentFees, feePolicy]);

  const {
    examSessions,
    studentResults,
    regulations,
    loading: examsLoading,
  } = useExaminations({
    studentId,
    enabled: !authLoading && Boolean(user),
  });

  // Also load released continuous assessment marks purely as a clearly labeled Internal Preview when no exam result is published yet
  const { marks: releasedContinuousMarks, loading: marksLoading } = useStudentMarks(
    studentId || undefined,
    isStudent ? undefined : undefined,
  );

  const hodTechCode = useMemo(
    () =>
      isHod
        ? resolveDepartmentCode(
            teacherDetails?.department_code,
            teacherDetails?.department,
            technologies,
          )
        : '',
    [isHod, teacherDetails?.department, teacherDetails?.department_code, technologies],
  );

  const [selectedTechnology, setSelectedTechnology] = useState('');
  const [selectedSemester, setSelectedSemester] = useState(1);
  const [originFilter, setOriginFilter] = useState<'all' | ResultOrigin>('all');
  const [selectedSessionId, setSelectedSessionId] = useState('all');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [viewMode, setViewMode] = useState<'class' | 'individual'>('class');

  useEffect(() => {
    if (isHod && hodTechCode) {
      setSelectedTechnology(hodTechCode);
    } else if (isStudent && studentTechCode) {
      setSelectedTechnology(studentTechCode);
      setSelectedSemester(studentSemester);
      setViewMode('individual');
    } else if (!selectedTechnology && technologies.length > 0) {
      setSelectedTechnology(technologies[0].code);
    }
  }, [isHod, hodTechCode, isStudent, studentTechCode, studentSemester, selectedTechnology, technologies]);

  const techNameMap = useMemo(
    () => new Map(technologies.map((t) => [t.code, t.name])),
    [technologies],
  );

  const regVerifiedMap = useMemo(
    () => new Map(regulations.map((r) => [r.id, r.is_regulation_verified])),
    [regulations],
  );

  const visibleResults = useMemo(() => {
    return studentResults.filter((r) => {
      if (isStudent && !r.is_published) return false;
      if (originFilter !== 'all' && r.result_origin !== originFilter) return false;
      if (selectedSessionId !== 'all' && r.exam_session_id !== selectedSessionId) return false;
      if (!isStudent && selectedTechnology && r.technology_code !== selectedTechnology) return false;
      if (!isStudent && selectedSemester && r.semester !== Number(selectedSemester)) return false;
      return true;
    });
  }, [studentResults, isStudent, originFilter, selectedSessionId, selectedTechnology, selectedSemester]);

  const activeIndividualResult: StudentSemesterResultRecord | null = useMemo(() => {
    if (visibleResults.length === 0) return null;
    if (selectedStudentId) {
      const exact = visibleResults.find((r) => r.id === selectedStudentId || r.student_id === selectedStudentId);
      if (exact) return exact;
    }
    return visibleResults[visibleResults.length - 1] || visibleResults[0];
  }, [visibleResults, selectedStudentId]);

  const cumulativeSummary = useMemo(() => {
    const targetStudentId = isStudent ? studentId : activeIndividualResult?.student_id;
    if (!targetStudentId) {
      return { institutional: null, official: null };
    }
    const rowsForStudent = studentResults
      .filter((r) => r.student_id === targetStudentId && (!isStudent || r.is_published))
      .map((r) => ({
        semester: r.semester,
        gpa: r.gpa,
        totalCredits: r.total_credits,
        earnedCredits: r.earned_credits,
        resultOrigin: r.result_origin,
        resultStatus: r.result_status,
      }));

    return {
      institutional: computeCumulativeCgpa(rowsForStudent, { originFilter: 'institutional' }),
      official: computeCumulativeCgpa(rowsForStudent, { originFilter: 'official_bteb' }),
    };
  }, [studentResults, isStudent, studentId, activeIndividualResult?.student_id]);

  if (authLoading || roleLoading || profileLoading || examsLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Top Controls (hidden when printing) */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(isStudent ? '/student' : '/examinations')}
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-display font-bold text-foreground flex items-center gap-2">
                <GraduationCap className="w-6 h-6 text-primary" />
                Results, Marksheets & Transcripts
              </h1>
              <p className="text-sm text-muted-foreground">
                Verified Institutional & Official BTEB Examination Results (GPA / Cumulative CGPA)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdminOrStaff && (
              <Button variant="outline" size="sm" onClick={() => navigate('/examinations?tab=results')}>
                <ShieldCheck className="w-4 h-4 mr-1.5" />
                Manage & Publish Results
              </Button>
            )}
            {!isRestricted && visibleResults.length > 0 && !isStudent && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void exportResultBatchExcel(
                    {
                      examSessionName:
                        selectedSessionId !== 'all'
                          ? examSessions.find((s) => s.id === selectedSessionId)?.name || 'Exam Session'
                          : 'Filtered Results',
                      technologyName: techNameMap.get(selectedTechnology) || selectedTechnology,
                      semester: Number(selectedSemester),
                      resultOrigin:
                        originFilter === 'all' ? visibleResults[0].result_origin : originFilter,
                      regulationName: visibleResults[0].regulation_name,
                      workflowStatus: visibleResults[0].is_published ? 'Published' : 'Draft / Verified',
                      boardGazetteRef: visibleResults[0].board_gazette_ref,
                    },
                    visibleResults.map((r) => ({
                      rollNumber: r.roll_number,
                      registrationNumber: r.registration_number,
                      studentName: r.student_name,
                      gpa: r.gpa,
                      cumulativeCgpa: r.cumulative_cgpa,
                      totalCredits: r.total_credits,
                      earnedCredits: r.earned_credits,
                      totalObtained: r.total_obtained_marks,
                      totalMax: r.total_max_marks,
                      overallPercentage: r.overall_percentage,
                      resultStatus: r.result_status,
                      referredSubjectsText: r.referred_subjects
                        .map((rs) => `${rs.subject_code} (${rs.subject_name})`)
                        .join('; '),
                    })),
                    `Results_${selectedTechnology}_Sem${selectedSemester}.xlsx`,
                  )
                }
              >
                <Download className="w-4 h-4 mr-1.5" />
                Export Excel
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => window.print()}
              disabled={isRestricted || visibleResults.length === 0}
            >
              <Printer className="w-4 h-4 mr-1.5" />
              Print Marksheet
            </Button>
          </div>
        </div>

        {/* Fee Restriction Gate for Students */}
        {isRestricted ? (
          <Card className="glass-card border-destructive/30">
            <CardContent className="py-12 text-center space-y-3">
              <Lock className="w-12 h-12 text-destructive mx-auto" />
              <h2 className="text-lg font-semibold text-destructive">Marksheet Access Restricted</h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Your final marksheet and transcript download are locked due to overdue or restricted fee items. Clear your dues in Fees & Dues to unlock access.
              </p>
              <Button variant="destructive" size="sm" onClick={() => navigate('/student?tab=fees')}>
                View Fees & Dues
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* Filters */}
            <Card className="glass-card print:hidden">
              <CardContent className="pt-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                {!isStudent && (
                  <>
                    <div className="space-y-1.5">
                      {isHod ? (
                        <div className="h-10 px-3 rounded-md border bg-muted/40 flex items-center text-sm text-foreground">
                          {techNameMap.get(selectedTechnology) || selectedTechnology}
                        </div>
                      ) : (
                        <TechnologySelector
                          value={selectedTechnology}
                          onChange={setSelectedTechnology}
                        />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <SemesterSelector value={selectedSemester} onChange={setSelectedSemester} />
                    </div>
                  </>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Result Classification</label>
                  <Select
                    value={originFilter}
                    onValueChange={(v) => setOriginFilter(v as 'all' | ResultOrigin)}
                  >
                    <SelectTrigger data-testid="result-origin-filter">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Published Origins</SelectItem>
                      <SelectItem value="institutional">Institutional Results Only</SelectItem>
                      <SelectItem value="official_bteb">Official BTEB Results Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Exam Session</label>
                  <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Exam Sessions</SelectItem>
                      {examSessions.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Cumulative Transcript Summary (Separated cleanly by Result Origin) */}
            {(cumulativeSummary.institutional?.semestersIncluded ||
              cumulativeSummary.official?.semestersIncluded) ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:hidden">
                <Card className="glass-card">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center justify-between">
                      <span>Institutional Cumulative Record</span>
                      <Badge variant="secondary">Institutional Result</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm flex items-center justify-between">
                    <div>
                      <span className="text-muted-foreground">Semesters: </span>
                      <strong>{cumulativeSummary.institutional?.semestersIncluded || 0}</strong>
                      <span className="text-muted-foreground ml-3">Earned Credits: </span>
                      <strong>
                        {cumulativeSummary.institutional?.earnedCredits || 0}/
                        {cumulativeSummary.institutional?.totalCredits || 0}
                      </strong>
                    </div>
                    <div className="text-lg font-bold text-primary">
                      CGPA {(cumulativeSummary.institutional?.cgpa ?? 0).toFixed(2)}
                    </div>
                  </CardContent>
                </Card>

                <Card className="glass-card border-primary/20">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center justify-between">
                      <span>Official BTEB Cumulative Record</span>
                      <Badge>Official BTEB Result</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm flex items-center justify-between">
                    <div>
                      <span className="text-muted-foreground">Semesters: </span>
                      <strong>{cumulativeSummary.official?.semestersIncluded || 0}</strong>
                      <span className="text-muted-foreground ml-3">Earned Credits: </span>
                      <strong>
                        {cumulativeSummary.official?.earnedCredits || 0}/
                        {cumulativeSummary.official?.totalCredits || 0}
                      </strong>
                    </div>
                    <div className="text-lg font-bold text-primary">
                      CGPA {(cumulativeSummary.official?.cgpa ?? 0).toFixed(2)}
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : null}

            {/* Empty Published Result State -> Explain cleanly + Optional Internal Assessment Preview */}
            {visibleResults.length === 0 ? (
              <div className="space-y-4">
                <Card className="glass-card">
                  <CardContent className="py-10 text-center space-y-2">
                    <AlertCircle className="w-10 h-10 text-muted-foreground mx-auto" />
                    <h3 className="text-base font-semibold">No Examination Results Found for This Selection</h3>
                    <p className="text-sm text-muted-foreground max-w-xl mx-auto">
                      {isStudent
                        ? 'Final examination results are shown here only after Admin approval and publication against a verified BTEB grading regulation.'
                        : 'Generate and publish a semester result batch in Examination & Result Management to populate official marksheets and transcripts.'}
                    </p>
                  </CardContent>
                </Card>

                {isStudent && !marksLoading && releasedContinuousMarks.length > 0 && (
                  <Card className="glass-card border-amber-500/30">
                    <CardHeader>
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <BookOpen className="w-4 h-4 text-amber-600" />
                          Released Continuous Assessment Marks Preview
                        </CardTitle>
                        <Badge variant="outline">Internal Assessment Only — Not Published Result</Badge>
                      </div>
                      <CardDescription>
                        Live continuous assessment scores released by teachers. Final grades and GPA are issued only when an examination result batch is published.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Code</TableHead>
                            <TableHead>Subject</TableHead>
                            <TableHead>Sem</TableHead>
                            <TableHead className="text-right">TC</TableHead>
                            <TableHead className="text-right">PC</TableHead>
                            <TableHead className="text-right">Weighted Total</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {releasedContinuousMarks.map((m) => (
                            <TableRow key={`${m.semester}-${m.subjectId}`}>
                              <TableCell className="font-mono text-xs">{m.subjectCode}</TableCell>
                              <TableCell className="text-sm">{m.subjectName}</TableCell>
                              <TableCell className="text-xs">Sem {m.semester}</TableCell>
                              <TableCell className="text-right text-xs">{m.tcTotal}</TableCell>
                              <TableCell className="text-right text-xs">{m.pcTotal}</TableCell>
                              <TableCell className="text-right font-semibold text-sm">
                                {m.weightedTotal} / {m.weightedMax}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                )}
              </div>
            ) : (
              <Tabs
                value={isStudent ? 'individual' : viewMode}
                onValueChange={(v) => setViewMode(v as 'class' | 'individual')}
                className="space-y-4"
              >
                {!isStudent && (
                  <TabsList className="print:hidden">
                    <TabsTrigger value="class" className="gap-1.5">
                      <Users className="w-4 h-4" />
                      Cohort Tabulation ({visibleResults.length})
                    </TabsTrigger>
                    <TabsTrigger value="individual" className="gap-1.5">
                      <User className="w-4 h-4" />
                      Individual Transcript / Marksheet
                    </TabsTrigger>
                  </TabsList>
                )}

                {!isStudent && (
                  <TabsContent value="class">
                    <Card className="glass-card">
                      <CardContent className="p-0 overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Roll No</TableHead>
                              <TableHead>Student</TableHead>
                              <TableHead>Origin</TableHead>
                              <TableHead>Marks</TableHead>
                              <TableHead>%</TableHead>
                              <TableHead>GPA</TableHead>
                              <TableHead>CGPA</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right print:hidden">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {visibleResults.map((res) => (
                              <TableRow key={res.id}>
                                <TableCell className="font-mono text-xs">{res.roll_number}</TableCell>
                                <TableCell className="text-sm font-medium">{res.student_name}</TableCell>
                                <TableCell>
                                  <Badge
                                    variant={res.result_origin === 'official_bteb' ? 'default' : 'secondary'}
                                  >
                                    {getResultOriginLabel(res.result_origin)}
                                  </Badge>
                                </TableCell>
                                <TableCell className="font-mono text-xs">
                                  {res.total_obtained_marks} / {res.total_max_marks}
                                </TableCell>
                                <TableCell className="text-xs">{res.overall_percentage}%</TableCell>
                                <TableCell className="font-semibold text-sm">{res.gpa.toFixed(2)}</TableCell>
                                <TableCell className="text-sm">{res.cumulative_cgpa.toFixed(2)}</TableCell>
                                <TableCell>
                                  <Badge
                                    variant={
                                      res.result_status === 'passed'
                                        ? 'default'
                                        : res.result_status === 'referred'
                                          ? 'secondary'
                                          : 'destructive'
                                    }
                                  >
                                    {res.result_status.toUpperCase()}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right print:hidden">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setSelectedStudentId(res.id);
                                      setViewMode('individual');
                                    }}
                                  >
                                    <FileText className="w-3.5 h-3.5 mr-1" />
                                    Marksheet
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>
                  </TabsContent>
                )}

                <TabsContent value="individual" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                    <Select
                      value={activeIndividualResult?.id || ''}
                      onValueChange={setSelectedStudentId}
                    >
                      <SelectTrigger className="w-full sm:w-96">
                        <SelectValue placeholder="Select result record" />
                      </SelectTrigger>
                      <SelectContent>
                        {visibleResults.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {isStudent
                              ? `Sem ${r.semester} — ${r.exam_session_name} (${getResultOriginLabel(r.result_origin)})`
                              : `${r.roll_number} — ${r.student_name} (${getResultOriginLabel(r.result_origin)})`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {activeIndividualResult && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          exportSemesterMarksheetPdf(
                            {
                              studentName: activeIndividualResult.student_name,
                              rollNumber: activeIndividualResult.roll_number,
                              registrationNumber: activeIndividualResult.registration_number,
                              technologyName:
                                techNameMap.get(activeIndividualResult.technology_code) ||
                                activeIndividualResult.technology_code,
                              semester: activeIndividualResult.semester,
                              examSessionName: activeIndividualResult.exam_session_name,
                              resultOrigin: activeIndividualResult.result_origin,
                              resultStatus: activeIndividualResult.result_status,
                              gpa: activeIndividualResult.gpa,
                              cumulativeCgpa: activeIndividualResult.cumulative_cgpa,
                              totalCredits: activeIndividualResult.total_credits,
                              earnedCredits: activeIndividualResult.earned_credits,
                              regulationName: activeIndividualResult.regulation_name,
                              boardGazetteRef: activeIndividualResult.board_gazette_ref,
                              publishedAt: activeIndividualResult.published_at,
                              subjects: mapSubjectResultsForPdf(activeIndividualResult.subjects),
                            },
                            `Transcript_${activeIndividualResult.roll_number}_Sem${activeIndividualResult.semester}.pdf`,
                          )
                        }
                        data-testid="download-transcript-pdf-btn"
                      >
                        <Download className="w-4 h-4 mr-1.5" />
                        Download Marksheet PDF
                      </Button>
                    )}
                  </div>

                  {activeIndividualResult && (
                    <Card className="glass-card print:shadow-none print:border-2">
                      <CardContent className="p-6 sm:p-8 space-y-6">
                        {/* Institutional / Official BTEB Header */}
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b pb-5">
                          <div className="flex items-center gap-4">
                            <img
                              src={dietLogo}
                              alt="DIET Logo"
                              className="w-16 h-16 rounded-xl object-cover border"
                            />
                            <div>
                              <h2 className="text-lg font-display font-bold">
                                Daffodil Institute of Engineering & Technology (DIET)
                              </h2>
                              <p className="text-xs text-muted-foreground">
                                Academic Marksheet & Semester Transcript • {activeIndividualResult.exam_session_name}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                <Badge
                                  variant={
                                    activeIndividualResult.result_origin === 'official_bteb'
                                      ? 'default'
                                      : 'secondary'
                                  }
                                  data-testid="marksheet-origin-badge"
                                >
                                  {getResultOriginLabel(activeIndividualResult.result_origin)}
                                </Badge>
                                <Badge
                                  variant={
                                    activeIndividualResult.is_published ? 'default' : 'outline'
                                  }
                                >
                                  {activeIndividualResult.is_published ? 'Published' : 'Unpublished Draft'}
                                </Badge>
                                {!regVerifiedMap.get(activeIndividualResult.regulation_id) && (
                                  <Badge variant="destructive">Unverified Regulation</Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-center sm:text-right">
                            <div className="text-xs text-muted-foreground">Semester GPA</div>
                            <div className="text-2xl font-bold text-primary" data-testid="marksheet-gpa">
                              {activeIndividualResult.gpa.toFixed(2)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Cumulative CGPA: <strong>{activeIndividualResult.cumulative_cgpa.toFixed(2)}</strong>
                            </div>
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-muted/40 border text-xs text-muted-foreground">
                          {getResultOriginDisclaimer(activeIndividualResult.result_origin)}
                          {activeIndividualResult.board_gazette_ref && (
                            <span className="ml-2 font-mono text-foreground">
                              (Board Ref: {activeIndividualResult.board_gazette_ref})
                            </span>
                          )}
                        </div>

                        {/* Student Info Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                          <div>
                            <div className="text-xs text-muted-foreground">Student Name</div>
                            <div className="font-semibold">{activeIndividualResult.student_name}</div>
                          </div>
                          <div>
                            <div className="text-xs text-muted-foreground">Roll Number</div>
                            <div className="font-mono font-semibold">{activeIndividualResult.roll_number}</div>
                          </div>
                          <div>
                            <div className="text-xs text-muted-foreground">Department</div>
                            <div className="font-medium">
                              {techNameMap.get(activeIndividualResult.technology_code) ||
                                activeIndividualResult.technology_code}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-muted-foreground">Semester & Status</div>
                            <div className="font-semibold">
                              Sem {activeIndividualResult.semester} •{' '}
                              {activeIndividualResult.result_status.toUpperCase()}
                            </div>
                          </div>
                        </div>

                        {/* Subject Table */}
                        <div className="overflow-x-auto border rounded-xl">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Code</TableHead>
                                <TableHead>Subject Title</TableHead>
                                <TableHead className="text-right">Credits</TableHead>
                                <TableHead className="text-right">TC</TableHead>
                                <TableHead className="text-right">PC</TableHead>
                                <TableHead className="text-right">Th Exam</TableHead>
                                <TableHead className="text-right">Pr Exam</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                                <TableHead className="text-right">%</TableHead>
                                <TableHead className="text-center">Grade</TableHead>
                                <TableHead className="text-right">GP</TableHead>
                                <TableHead className="text-center">Status</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {activeIndividualResult.subjects.map((sub) => (
                                <TableRow key={sub.id}>
                                  <TableCell className="font-mono text-xs">{sub.subject_code}</TableCell>
                                  <TableCell className="text-sm">{sub.subject_name}</TableCell>
                                  <TableCell className="text-right text-xs">{sub.credits}</TableCell>
                                  <TableCell className="text-right text-xs">{sub.tc_obtained}</TableCell>
                                  <TableCell className="text-right text-xs">{sub.pc_obtained}</TableCell>
                                  <TableCell className="text-right text-xs">{sub.theory_exam_obtained}</TableCell>
                                  <TableCell className="text-right text-xs">{sub.practical_exam_obtained}</TableCell>
                                  <TableCell className="text-right text-xs font-mono">
                                    {sub.total_obtained}/{sub.total_max}
                                  </TableCell>
                                  <TableCell className="text-right text-xs">{sub.percentage}%</TableCell>
                                  <TableCell className="text-center font-semibold">{sub.grade_letter}</TableCell>
                                  <TableCell className="text-right text-xs">{sub.grade_point.toFixed(2)}</TableCell>
                                  <TableCell className="text-center">
                                    <Badge variant={sub.is_passed ? 'default' : 'destructive'}>
                                      {sub.is_passed ? 'PASS' : 'REFERRED'}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>

                        {activeIndividualResult.referred_subjects.length > 0 && (
                          <div className="p-3 rounded-xl border border-destructive/30 bg-destructive/5 text-xs space-y-1">
                            <div className="font-semibold text-destructive">
                              Referred Subjects ({activeIndividualResult.referred_subjects.length}):
                            </div>
                            <ul className="list-disc pl-5 space-y-0.5">
                              {activeIndividualResult.referred_subjects.map((rs) => (
                                <li key={rs.subject_id}>
                                  <strong>
                                    {rs.subject_code} — {rs.subject_name}
                                  </strong>{' '}
                                  ({rs.percentage}%): {rs.reasons.join('; ')}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <Separator />

                        {/* Signature Footer */}
                        <div className="grid grid-cols-3 gap-6 pt-6 text-center text-xs text-muted-foreground">
                          <div>
                            <div className="border-t border-border/70 pt-2">Head of Department</div>
                          </div>
                          <div>
                            <div className="border-t border-border/70 pt-2">Controller of Examinations</div>
                          </div>
                          <div>
                            <div className="border-t border-border/70 pt-2">Principal</div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>
              </Tabs>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
