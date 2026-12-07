import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  History,
  IdCard,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import DashboardLayout from '@/components/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useExaminations, type ExamEligibilityRecord } from '@/hooks/useExaminations';
import { useProfile } from '@/hooks/useProfile';
import { useSubjects } from '@/hooks/useSubjects';
import { useTeacherAssignments } from '@/hooks/useTeacherAssignments';
import { useTeachers } from '@/hooks/useTeachers';
import { useTechnologies } from '@/hooks/useTechnologies';
import { useUserRole } from '@/hooks/useUserRole';
import {
  assertVerifiedForPublication,
  formatResultBatchStatusLabel,
  getResultOriginDisclaimer,
  getResultOriginLabel,
  type ExamSessionStatus,
  type ExamType,
  type GradingRegulation,
  type GradingRegulationBand,
  type ResultOrigin,
} from '@/lib/examination-utils';
import {
  exportAdmitCardPdf,
  exportResultBatchExcel,
  exportSemesterMarksheetPdf,
  mapSubjectResultsForPdf,
} from '@/lib/exam-exports';
import { resolveDepartmentCode } from '@/lib/hod-portal-utils';
import { formatWorkflowStatusLabel, type AssessmentWorkflowStatus } from '@/lib/assessment-utils';
import { supabase } from '@/integrations/supabase/client';

const DEFAULT_STARTER_BANDS: GradingRegulationBand[] = [
  { grade_letter: 'A+', grade_point: 4.0, min_percentage: 80, max_percentage: 100, is_passing: true, sort_order: 1 },
  { grade_letter: 'A', grade_point: 3.75, min_percentage: 75, max_percentage: 79.99, is_passing: true, sort_order: 2 },
  { grade_letter: 'A-', grade_point: 3.5, min_percentage: 70, max_percentage: 74.99, is_passing: true, sort_order: 3 },
  { grade_letter: 'B+', grade_point: 3.25, min_percentage: 65, max_percentage: 69.99, is_passing: true, sort_order: 4 },
  { grade_letter: 'B', grade_point: 3.0, min_percentage: 60, max_percentage: 64.99, is_passing: true, sort_order: 5 },
  { grade_letter: 'B-', grade_point: 2.75, min_percentage: 55, max_percentage: 59.99, is_passing: true, sort_order: 6 },
  { grade_letter: 'C+', grade_point: 2.5, min_percentage: 50, max_percentage: 54.99, is_passing: true, sort_order: 7 },
  { grade_letter: 'C', grade_point: 2.25, min_percentage: 45, max_percentage: 49.99, is_passing: true, sort_order: 8 },
  { grade_letter: 'D', grade_point: 2.0, min_percentage: 40, max_percentage: 44.99, is_passing: true, sort_order: 9 },
  { grade_letter: 'F', grade_point: 0.0, min_percentage: 0, max_percentage: 39.99, is_passing: false, sort_order: 10 },
];

export default function Examinations() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();
  const { role: userRole, loading: roleLoading } = useUserRole(user?.id);
  const { studentDetails, studentEnrollment, teacherDetails } = useProfile();

  const isAdmin = userRole === 'admin';
  const isHod = userRole === 'hod';
  const isTeacher = userRole === 'teacher';
  const isStudent = userRole === 'student';

  const { technologies } = useTechnologies();
  const { teachers } = useTeachers();

  const hodDepartmentCode = useMemo(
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

  const studentId = isStudent ? studentDetails?.id || null : null;
  const studentTech = studentEnrollment?.technologyCode || studentDetails?.technology || '';
  const studentSem = studentEnrollment?.semester ?? studentDetails?.semester ?? 1;

  const {
    regulations,
    examSessions,
    examRoutines,
    eligibilityRows,
    resultBatches,
    studentResults,
    correctionLogs,
    loading,
    createExamSession,
    updateExamSessionStatus,
    createExamRoutine,
    updateExamRoutineStatus,
    deleteExamRoutine,
    evaluateEligibility,
    overrideEligibility,
    saveRegulation,
    verifyRegulation,
    generateResultBatch,
    transitionResultBatch,
  } = useExaminations({
    studentId,
    enabled: !authLoading && Boolean(user),
  });

  const [selectedTech, setSelectedTech] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<string>('1');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Sync defaults once department/sessions load
  useEffect(() => {
    if (isHod && hodDepartmentCode) {
      setSelectedTech(hodDepartmentCode);
    } else if (isStudent && studentTech) {
      setSelectedTech(studentTech);
      setSelectedSemester(String(studentSem));
    } else if (!selectedTech && technologies.length > 0) {
      setSelectedTech(technologies[0].code);
    }
  }, [isHod, hodDepartmentCode, isStudent, studentTech, studentSem, selectedTech, technologies]);

  useEffect(() => {
    if (!selectedSessionId && examSessions.length > 0) {
      if (isStudent && eligibilityRows.length > 0) {
        const withAdmit = examSessions.find((s) =>
          eligibilityRows.some((e) => e.exam_session_id === s.id),
        );
        if (withAdmit) {
          setSelectedSessionId(withAdmit.id);
          return;
        }
      }
      setSelectedSessionId(examSessions[0].id);
    }
  }, [examSessions, selectedSessionId, isStudent, eligibilityRows]);

  const activeSession = useMemo(
    () => examSessions.find((s) => s.id === selectedSessionId) || examSessions[0] || null,
    [examSessions, selectedSessionId],
  );

  const effectiveTech =
    isHod && hodDepartmentCode
      ? hodDepartmentCode
      : isStudent && studentTech
        ? studentTech
        : selectedTech || activeSession?.technology_code || technologies[0]?.code || '85';

  const effectiveSem = Number(selectedSemester || activeSession?.semester || 1);

  const { subjects } = useSubjects(effectiveSem, effectiveTech, { enabled: Boolean(effectiveTech) });
  const { assignments: deptAllocations } = useTeacherAssignments(
    effectiveTech || undefined,
    effectiveSem,
    {
      teacherId: isTeacher && teacherDetails?.id ? teacherDetails.id : undefined,
      enabled: !isStudent,
    },
  );

  // Sheet statuses for Exam Marks Integration overview
  const [sheetMetaList, setSheetMetaList] = useState<
    Array<{
      teacher_assignment_id: string;
      workflow_status: AssessmentWorkflowStatus;
      is_released: boolean;
      blueprint_verified: boolean;
    }>
  >([]);

  useEffect(() => {
    if (isStudent) return;
    let active = true;
    void (async () => {
      const { data: sheets } = await supabase
        .from('assessment_sheets')
        .select('teacher_assignment_id, workflow_status, is_released, blueprint_id');
      const bpIds = Array.from(
        new Set((sheets || []).map((s) => s.blueprint_id).filter((x): x is string => Boolean(x))),
      );
      const { data: bps } =
        bpIds.length > 0
          ? await supabase
              .from('assessment_blueprints')
              .select('id, is_curriculum_verified')
              .in('id', bpIds)
          : { data: [] as Array<{ id: string; is_curriculum_verified: boolean }> };
      const bpMap = new Map((bps || []).map((b) => [b.id, Boolean(b.is_curriculum_verified)]));
      if (active) {
        setSheetMetaList(
          (sheets || []).map((s) => ({
            teacher_assignment_id: s.teacher_assignment_id,
            workflow_status: s.workflow_status as AssessmentWorkflowStatus,
            is_released: Boolean(s.is_released),
            blueprint_verified: s.blueprint_id ? bpMap.get(s.blueprint_id) ?? false : false,
          })),
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [isStudent, resultBatches, activeSession?.id]);

  const sheetByAssignmentId = useMemo(
    () => new Map(sheetMetaList.map((s) => [s.teacher_assignment_id, s])),
    [sheetMetaList],
  );

  const validTabs = isStudent
    ? ['sessions', 'eligibility']
    : ['sessions', 'eligibility', 'marks', 'regulations', 'results'];
  const requestedTab = searchParams.get('tab') || 'sessions';
  const activeTab = validTabs.includes(requestedTab) ? requestedTab : 'sessions';

  const setActiveTab = (tab: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  // --- New Exam Session Form State ---
  const [sessName, setSessName] = useState('');
  const [sessExamType, setSessExamType] = useState<ExamType>('semester_final');
  const [sessOrigin, setSessOrigin] = useState<ResultOrigin>('institutional');
  const [sessRegId, setSessRegId] = useState('');
  const [sessStartDate, setSessStartDate] = useState('');
  const [sessEndDate, setSessEndDate] = useState('');
  const [sessBoardRef, setSessBoardRef] = useState('');
  const [sessReqAttendance, setSessReqAttendance] = useState(true);
  const [sessReqFees, setSessReqFees] = useState(true);

  useEffect(() => {
    if (!sessRegId && regulations.length > 0) {
      setSessRegId(regulations[0].id);
    }
  }, [regulations, sessRegId]);

  // --- New Exam Routine Form State ---
  const [routSubjectId, setRoutSubjectId] = useState('');
  const [routDate, setRoutDate] = useState('');
  const [routStartTime, setRoutStartTime] = useState('10:00');
  const [routEndTime, setRoutEndTime] = useState('13:00');
  const [routExamType, setRoutExamType] = useState<'theory' | 'practical' | 'viva'>('theory');
  const [routRoom, setRoutRoom] = useState('');
  const [routInvigilatorId, setRoutInvigilatorId] = useState('none');
  const [routMaxMarks, setRoutMaxMarks] = useState('60');

  useEffect(() => {
    if (subjects.length > 0 && !subjects.some((s) => s.id === routSubjectId)) {
      setRoutSubjectId(subjects[0].id);
    }
  }, [subjects, routSubjectId]);

  // --- Override Eligibility Modal State ---
  const [overrideTarget, setOverrideTarget] = useState<ExamEligibilityRecord | null>(null);
  const [overrideDecision, setOverrideDecision] = useState<boolean>(true);
  const [overrideReason, setOverrideReason] = useState('');

  // --- Regulation Editor State ---
  const [editingRegId, setEditingRegId] = useState<string>('');
  const [regForm, setRegForm] = useState<{
    id?: string;
    code: string;
    name: string;
    description: string;
    gpa_scale: number;
    pass_percentage: number;
    separate_theory_practical_pass: boolean;
    theory_pass_percentage: number;
    practical_pass_percentage: number;
    max_referred_subjects: number;
    exclude_failed_from_cgpa: boolean;
    bands: GradingRegulationBand[];
  }>({
    code: '',
    name: '',
    description: '',
    gpa_scale: 4.0,
    pass_percentage: 40,
    separate_theory_practical_pass: true,
    theory_pass_percentage: 40,
    practical_pass_percentage: 40,
    max_referred_subjects: 3,
    exclude_failed_from_cgpa: false,
    bands: DEFAULT_STARTER_BANDS,
  });

  const loadRegulationIntoEditor = (reg: GradingRegulation) => {
    setEditingRegId(reg.id);
    setRegForm({
      id: reg.id,
      code: reg.code,
      name: reg.name,
      description: reg.description || '',
      gpa_scale: reg.gpa_scale,
      pass_percentage: reg.pass_percentage,
      separate_theory_practical_pass: reg.separate_theory_practical_pass,
      theory_pass_percentage: reg.theory_pass_percentage,
      practical_pass_percentage: reg.practical_pass_percentage,
      max_referred_subjects: reg.max_referred_subjects,
      exclude_failed_from_cgpa: reg.exclude_failed_from_cgpa,
      bands: reg.bands.length > 0 ? reg.bands : DEFAULT_STARTER_BANDS,
    });
  };

  useEffect(() => {
    if (!editingRegId && regulations.length > 0) {
      loadRegulationIntoEditor(regulations[0]);
    }
  }, [regulations, editingRegId]);

  // --- Results Workflow State ---
  const [workflowNote, setWorkflowNote] = useState('');
  const [gazetteRefInput, setGazetteRefInput] = useState('');

  const filteredRoutines = useMemo(() => {
    return examRoutines.filter((r) => {
      if (activeSession && r.exam_session_id !== activeSession.id) return false;
      if (effectiveTech && r.technology_code !== effectiveTech) return false;
      if (effectiveSem && r.semester !== effectiveSem) return false;
      return true;
    });
  }, [examRoutines, activeSession, effectiveTech, effectiveSem]);

  const filteredEligibility = useMemo(() => {
    return eligibilityRows.filter((e) => {
      if (activeSession && e.exam_session_id !== activeSession.id) return false;
      if (!isStudent && effectiveTech && e.technology_code !== effectiveTech) return false;
      if (!isStudent && effectiveSem && e.semester !== effectiveSem) return false;
      return true;
    });
  }, [eligibilityRows, activeSession, effectiveTech, effectiveSem, isStudent]);

  const activeResultBatch = useMemo(() => {
    if (!activeSession) return null;
    return (
      resultBatches.find(
        (b) =>
          b.exam_session_id === activeSession.id &&
          b.technology_code === effectiveTech &&
          b.semester === effectiveSem,
      ) || null
    );
  }, [resultBatches, activeSession, effectiveTech, effectiveSem]);

  const activeBatchResults = useMemo(() => {
    if (!activeResultBatch) return [];
    return studentResults
      .filter((r) => r.result_batch_id === activeResultBatch.id)
      .sort((a, b) => a.roll_number.localeCompare(b.roll_number));
  }, [studentResults, activeResultBatch]);

  const activeBatchLogs = useMemo(() => {
    if (!activeResultBatch) return [];
    return correctionLogs.filter((l) => l.result_batch_id === activeResultBatch.id);
  }, [correctionLogs, activeResultBatch]);

  const activeBatchRegulation = useMemo(() => {
    if (!activeResultBatch) {
      return activeSession
        ? regulations.find((r) => r.id === activeSession.regulation_id) || null
        : null;
    }
    return regulations.find((r) => r.id === activeResultBatch.regulation_id) || null;
  }, [activeResultBatch, activeSession, regulations]);

  const publicationCheck = useMemo(() => {
    if (!activeResultBatch) {
      return { canPublish: false, blockers: ['Generate a semester result batch first'] };
    }
    const unverifiedCodes = Array.from(
      new Set(
        activeBatchResults
          .flatMap((sr) => sr.subjects)
          .filter((subj) => !subj.is_blueprint_verified)
          .map((subj) => subj.subject_code),
      ),
    ).sort();

    return assertVerifiedForPublication({
      regulation: activeBatchRegulation,
      workflowStatus: activeResultBatch.workflow_status,
      unverifiedSubjectCodes: unverifiedCodes,
      resultOrigin: activeResultBatch.result_origin,
      boardReference: gazetteRefInput || activeResultBatch.board_gazette_ref || activeSession?.board_reference,
    });
  }, [activeResultBatch, activeBatchResults, activeBatchRegulation, gazetteRefInput, activeSession?.board_reference]);

  const techNameMap = useMemo(
    () => new Map(technologies.map((t) => [t.code, t.name])),
    [technologies],
  );

  // Handlers
  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessName.trim() || !sessRegId || !sessStartDate || !sessEndDate) {
      toast({
        title: 'Missing fields',
        description: 'Session name, grading regulation, start date, and end date are required.',
        variant: 'destructive',
      });
      return;
    }
    setBusyAction('create_session');
    try {
      const created = await createExamSession({
        name: sessName.trim(),
        regulation_id: sessRegId,
        exam_type: sessExamType,
        result_origin: sessOrigin,
        technology_code: effectiveTech || null,
        semester: effectiveSem || null,
        start_date: sessStartDate,
        end_date: sessEndDate,
        require_attendance_clearance: sessReqAttendance,
        require_fee_clearance: sessReqFees,
        board_reference: sessBoardRef.trim() || null,
      });
      setSelectedSessionId(created.id);
      setSessName('');
      setSessBoardRef('');
      toast({ title: 'Exam session created', description: created.name });
    } catch (err) {
      toast({
        title: 'Failed to create exam session',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !routSubjectId || !routDate || !routStartTime || !routEndTime) {
      toast({
        title: 'Missing exam paper details',
        description: 'Select an exam session, subject, exam date, and time window.',
        variant: 'destructive',
      });
      return;
    }
    setBusyAction('create_routine');
    try {
      await createExamRoutine({
        exam_session_id: activeSession.id,
        subject_id: routSubjectId,
        technology_code: effectiveTech,
        semester: effectiveSem,
        exam_date: routDate,
        start_time: routStartTime,
        end_time: routEndTime,
        exam_type: routExamType,
        room_number: routRoom.trim() || null,
        invigilator_teacher_id: routInvigilatorId === 'none' ? null : routInvigilatorId,
        max_marks: Number(routMaxMarks) || 60,
      });
      setRoutRoom('');
      toast({ title: 'Exam routine paper scheduled' });
    } catch (err) {
      toast({
        title: 'Scheduling conflict or error',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleEvaluateEligibility = async () => {
    if (!activeSession) return;
    setBusyAction('evaluate_eligibility');
    try {
      const summary = await evaluateEligibility(activeSession.id, effectiveTech, effectiveSem);
      toast({
        title: 'Eligibility Evaluated',
        description: `${summary.evaluated} students evaluated: ${summary.eligible} eligible, ${summary.provisional} provisional, ${summary.ineligible} ineligible.`,
      });
    } catch (err) {
      toast({
        title: 'Evaluation failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmOverride = async () => {
    if (!overrideTarget || !overrideReason.trim()) {
      toast({
        title: 'Reason required',
        description: 'Provide a clear reason before overriding exam eligibility.',
        variant: 'destructive',
      });
      return;
    }
    setBusyAction('override_eligibility');
    try {
      await overrideEligibility(overrideTarget.id, overrideDecision, overrideReason.trim());
      setOverrideTarget(null);
      setOverrideReason('');
      toast({
        title: overrideDecision ? 'Provisional Admit Card Issued' : 'Eligibility Withheld',
      });
    } catch (err) {
      toast({
        title: 'Override failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveRegulation = async () => {
    if (!regForm.code.trim() || !regForm.name.trim()) {
      toast({
        title: 'Invalid regulation',
        description: 'Regulation code and name are required.',
        variant: 'destructive',
      });
      return;
    }
    setBusyAction('save_regulation');
    try {
      const id = await saveRegulation({
        id: regForm.id,
        code: regForm.code.trim(),
        name: regForm.name.trim(),
        description: regForm.description.trim() || null,
        gpa_scale: regForm.gpa_scale,
        pass_percentage: regForm.pass_percentage,
        separate_theory_practical_pass: regForm.separate_theory_practical_pass,
        theory_pass_percentage: regForm.theory_pass_percentage,
        practical_pass_percentage: regForm.practical_pass_percentage,
        max_referred_subjects: regForm.max_referred_subjects,
        exclude_failed_from_cgpa: regForm.exclude_failed_from_cgpa,
        bands: regForm.bands,
      });
      if (id) setEditingRegId(id);
      toast({
        title: 'Regulation saved',
        description: 'Verify regulation against official BTEB rules before publishing results.',
      });
    } catch (err) {
      toast({
        title: 'Failed to save regulation',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyRegulation = async (reg: GradingRegulation, verified: boolean) => {
    setBusyAction(`verify_${reg.id}`);
    try {
      await verifyRegulation(
        reg.id,
        verified,
        verified ? 'Verified against applicable BTEB diploma curriculum regulation' : 'Marked unverified for review',
      );
      toast({
        title: verified ? 'Regulation Verified' : 'Verification Revoked',
        description: verified
          ? `${reg.name} is now verified for result publication.`
          : `${reg.name} can no longer be used to publish results.`,
      });
    } catch (err) {
      toast({
        title: 'Verification update failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateResults = async () => {
    if (!activeSession) return;
    setBusyAction('generate_results');
    try {
      const batch = await generateResultBatch(activeSession.id, effectiveTech, effectiveSem);
      toast({
        title: 'Semester Results Generated',
        description: `Calculated ${batch.total_students} student record(s): ${batch.passed_students} passed, ${batch.referred_students} referred, ${batch.failed_students} failed.`,
      });
    } catch (err) {
      toast({
        title: 'Failed to generate results',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleWorkflowTransition = async (
    action:
      | 'submit'
      | 'hod_verify'
      | 'request_correction'
      | 'admin_approve'
      | 'lock'
      | 'unlock'
      | 'publish'
      | 'unpublish',
  ) => {
    if (!activeResultBatch) return;
    if (action === 'request_correction' && !workflowNote.trim()) {
      toast({
        title: 'Correction notes required',
        description: 'Enter clear correction instructions before returning results.',
        variant: 'destructive',
      });
      return;
    }
    setBusyAction(`wf_${action}`);
    try {
      await transitionResultBatch(
        activeResultBatch.id,
        action,
        workflowNote.trim() || undefined,
        gazetteRefInput.trim() || undefined,
      );
      setWorkflowNote('');
      toast({ title: `Result batch action "${action}" completed` });
    } catch (err) {
      toast({
        title: 'Workflow transition blocked',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadAdmitPdf = (elig: ExamEligibilityRecord) => {
    if (!activeSession || !elig.admit_card_number) return;
    const studentRoutines = examRoutines.filter(
      (r) =>
        r.exam_session_id === elig.exam_session_id &&
        r.technology_code === elig.technology_code &&
        r.semester === elig.semester &&
        r.status !== 'cancelled',
    );
    exportAdmitCardPdf(
      {
        admitCardNumber: elig.admit_card_number,
        eligibilityStatus: elig.eligibility_status,
        studentName: elig.student_name,
        rollNumber: elig.roll_number,
        registrationNumber: elig.registration_number,
        technologyName: techNameMap.get(elig.technology_code) || elig.technology_code,
        semester: elig.semester,
        sessionName: activeSession.name,
        examSessionName: activeSession.name,
        resultOrigin: activeSession.result_origin,
        attendancePercentage: elig.attendance_percentage,
        feeCleared: elig.fee_cleared,
        routines: studentRoutines,
      },
      `Admit_Card_${elig.roll_number}_${elig.admit_card_number}.pdf`,
    );
  };

  const deptFilteredAllocations = useMemo(() => {
    return deptAllocations.filter(
      (a) =>
        a.is_active &&
        (!effectiveTech || a.technology_code === effectiveTech) &&
        (!effectiveSem || a.semester === effectiveSem),
    );
  }, [deptAllocations, effectiveTech, effectiveSem]);

  if (authLoading || roleLoading || loading) {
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
        {/* Header & Context Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold text-foreground flex items-center gap-2">
              <Award className="w-6 h-6 text-primary" />
              Examination & Result Management
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Exam sessions, schedules, eligibility, admit cards, BTEB regulation checks, and result publication
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isStudent && (
              <Button variant="outline" size="sm" onClick={() => navigate('/result-sheet')}>
                <Award className="w-4 h-4 mr-1.5" />
                My Published Results
              </Button>
            )}
            {!isStudent && (
              <Button variant="outline" size="sm" onClick={() => navigate('/assessment-marks')}>
                <FileSpreadsheet className="w-4 h-4 mr-1.5" />
                Assessment & Exam Marks Grid
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => navigate('/result-sheet')}>
              <FileSpreadsheet className="w-4 h-4 mr-1.5" />
              Marksheets & Transcripts
            </Button>
          </div>
        </div>

        {/* Scope Selector Card */}
        <Card className="glass-card">
          <CardContent className="pt-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs">Active Exam Session</Label>
              <Select value={activeSession?.id || ''} onValueChange={setSelectedSessionId}>
                <SelectTrigger data-testid="exam-session-select">
                  <SelectValue placeholder="No exam session created yet" />
                </SelectTrigger>
                <SelectContent>
                  {examSessions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({getResultOriginLabel(s.result_origin)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Department / Technology</Label>
              <Select
                value={effectiveTech}
                onValueChange={setSelectedTech}
                disabled={isHod || isStudent}
              >
                <SelectTrigger data-testid="exam-tech-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {technologies.map((t) => (
                    <SelectItem key={t.code} value={t.code}>
                      {t.name} ({t.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Semester</Label>
              <Select
                value={String(effectiveSem)}
                onValueChange={setSelectedSemester}
                disabled={isStudent}
              >
                <SelectTrigger data-testid="exam-semester-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                    <SelectItem key={sem} value={String(sem)}>
                      Semester {sem}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {activeSession && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-border/60 bg-muted/40">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={activeSession.result_origin === 'official_bteb' ? 'default' : 'secondary'}
              >
                {getResultOriginLabel(activeSession.result_origin)}
              </Badge>
              <Badge variant="outline" className="capitalize">
                {activeSession.exam_type.replace(/_/g, ' ')} • {activeSession.status}
              </Badge>
              <span className="text-xs text-muted-foreground">
                {activeSession.start_date} to {activeSession.end_date}
              </span>
              {activeSession.board_reference && (
                <span className="text-xs font-mono text-foreground">
                  Ref: {activeSession.board_reference}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {getResultOriginDisclaimer(activeSession.result_origin)}
            </p>
          </div>
        )}

        {/* Main Workspace Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
          <TabsList className="flex flex-wrap h-auto gap-1 bg-muted/60 p-1">
            <TabsTrigger value="sessions" className="gap-1.5" data-testid="tab-exam-sessions">
              <CalendarDays className="w-4 h-4" />
              Exam Sessions & Schedule
            </TabsTrigger>
            <TabsTrigger value="eligibility" className="gap-1.5" data-testid="tab-exam-eligibility">
              <IdCard className="w-4 h-4" />
              {isStudent ? 'My Admit Card' : 'Eligibility & Admit Cards'}
            </TabsTrigger>
            {!isStudent && (
              <>
                <TabsTrigger value="marks" className="gap-1.5" data-testid="tab-exam-marks">
                  <ClipboardCheck className="w-4 h-4" />
                  Exam Marks Entry
                </TabsTrigger>
                <TabsTrigger value="regulations" className="gap-1.5" data-testid="tab-exam-regulations">
                  <Scale className="w-4 h-4" />
                  Grading Rules (BTEB)
                </TabsTrigger>
                <TabsTrigger value="results" className="gap-1.5" data-testid="tab-exam-results">
                  <ShieldCheck className="w-4 h-4" />
                  Results Approval & Publish
                </TabsTrigger>
              </>
            )}
          </TabsList>

          {/* TAB 1: EXAM SESSIONS & ROUTINES */}
          <TabsContent value="sessions" className="space-y-6">
            {(isAdmin || isHod) && (
              <Card className="glass-card">
                <CardHeader>
                  <CardTitle className="text-base">Create Examination Session</CardTitle>
                  <CardDescription>
                    Explicitly choose whether results belong to an Institutional exam or Official BTEB board record.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateSession} className="grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
                    <div className="md:col-span-2 space-y-1">
                      <Label className="text-xs">Exam Session Name</Label>
                      <Input
                        placeholder="e.g., Spring 2026 Semester Final"
                        value={sessName}
                        onChange={(e) => setSessName(e.target.value)}
                        data-testid="new-exam-session-name"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Result Classification</Label>
                      <Select
                        value={sessOrigin}
                        onValueChange={(v) => setSessOrigin(v as ResultOrigin)}
                      >
                        <SelectTrigger data-testid="new-exam-session-origin">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="institutional">Institutional Result</SelectItem>
                          <SelectItem value="official_bteb">Official BTEB Result</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Exam Type</Label>
                      <Select
                        value={sessExamType}
                        onValueChange={(v) => setSessExamType(v as ExamType)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="semester_final">Semester Final</SelectItem>
                          <SelectItem value="midterm">Midterm</SelectItem>
                          <SelectItem value="supplementary">Supplementary / Referred</SelectItem>
                          <SelectItem value="board_final_record">Board Final Record</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <Label className="text-xs">Grading Regulation</Label>
                      <Select value={sessRegId} onValueChange={setSessRegId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select regulation" />
                        </SelectTrigger>
                        <SelectContent>
                          {regulations.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name} [{r.is_regulation_verified ? 'Verified' : 'Unverified'}]
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Start Date</Label>
                      <Input
                        type="date"
                        value={sessStartDate}
                        onChange={(e) => setSessStartDate(e.target.value)}
                        data-testid="new-exam-session-start"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">End Date</Label>
                      <Input
                        type="date"
                        value={sessEndDate}
                        onChange={(e) => setSessEndDate(e.target.value)}
                        data-testid="new-exam-session-end"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <Label className="text-xs">Board Gazette Ref (Required for Official BTEB)</Label>
                      <Input
                        placeholder="e.g., BTEB/DIPLOMA/2026/RES-09"
                        value={sessBoardRef}
                        onChange={(e) => setSessBoardRef(e.target.value)}
                      />
                    </div>
                    <div className="flex items-center gap-4 pb-2">
                      <label className="flex items-center gap-2 text-xs">
                        <Switch checked={sessReqAttendance} onCheckedChange={setSessReqAttendance} />
                        Min Attendance
                      </label>
                      <label className="flex items-center gap-2 text-xs">
                        <Switch checked={sessReqFees} onCheckedChange={setSessReqFees} />
                        Fee Clearance
                      </label>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        disabled={busyAction === 'create_session'}
                        data-testid="create-exam-session-btn"
                      >
                        {busyAction === 'create_session' ? (
                          <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                        ) : (
                          <Plus className="w-4 h-4 mr-1.5" />
                        )}
                        Create Session
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Schedule Examination Paper */}
            {(isAdmin || isHod) && activeSession && (
              <Card className="glass-card">
                <CardHeader className="flex flex-row items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-base">
                      Schedule Exam Paper ({techNameMap.get(effectiveTech) || effectiveTech} • Semester {effectiveSem})
                    </CardTitle>
                    <CardDescription>
                      Automatically prevents room, invigilator, and student cohort overlapping slots.
                    </CardDescription>
                  </div>
                  <Select
                    value={activeSession.status}
                    onValueChange={(v) =>
                      void updateExamSessionStatus(activeSession.id, v as ExamSessionStatus)
                    }
                  >
                    <SelectTrigger className="w-40 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="scheduled">Scheduled</SelectItem>
                      <SelectItem value="ongoing">Ongoing</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="published">Published</SelectItem>
                    </SelectContent>
                  </Select>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateRoutine} className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
                    <div className="md:col-span-2 space-y-1">
                      <Label className="text-xs">Subject</Label>
                      <Select value={routSubjectId} onValueChange={setRoutSubjectId}>
                        <SelectTrigger data-testid="routine-subject-select">
                          <SelectValue placeholder="Select subject" />
                        </SelectTrigger>
                        <SelectContent>
                          {subjects.map((sub) => (
                            <SelectItem key={sub.id} value={sub.id}>
                              {sub.code} — {sub.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Exam Date</Label>
                      <Input
                        type="date"
                        value={routDate}
                        onChange={(e) => setRoutDate(e.target.value)}
                        data-testid="routine-date-input"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Start Time</Label>
                      <Input
                        type="time"
                        value={routStartTime}
                        onChange={(e) => setRoutStartTime(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">End Time</Label>
                      <Input
                        type="time"
                        value={routEndTime}
                        onChange={(e) => setRoutEndTime(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Paper Type</Label>
                      <Select
                        value={routExamType}
                        onValueChange={(v) => setRoutExamType(v as 'theory' | 'practical' | 'viva')}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="theory">Theory</SelectItem>
                          <SelectItem value="practical">Practical</SelectItem>
                          <SelectItem value="viva">Viva</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Room No.</Label>
                      <Input
                        placeholder="e.g., Hall-A / Lab-2"
                        value={routRoom}
                        onChange={(e) => setRoutRoom(e.target.value)}
                        data-testid="routine-room-input"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <Label className="text-xs">Invigilator</Label>
                      <Select value={routInvigilatorId} onValueChange={setRoutInvigilatorId}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {teachers.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.profile?.full_name || t.employee_id || 'Teacher'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Max Exam Marks</Label>
                      <Input
                        type="number"
                        min={1}
                        max={500}
                        value={routMaxMarks}
                        onChange={(e) => setRoutMaxMarks(e.target.value)}
                      />
                    </div>
                    <div className="md:col-span-2 flex justify-end">
                      <Button
                        type="submit"
                        disabled={busyAction === 'create_routine' || subjects.length === 0}
                        data-testid="add-exam-routine-btn"
                      >
                        {busyAction === 'create_routine' ? (
                          <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                        ) : (
                          <Plus className="w-4 h-4 mr-1.5" />
                        )}
                        Add Exam Routine
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Examination Schedule Table */}
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-base">Examination Routine</CardTitle>
                <CardDescription>
                  Scheduled papers for {activeSession?.name || 'selected session'} ({effectiveTech} Sem {effectiveSem})
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {filteredRoutines.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    No exam papers scheduled yet for this cohort and session.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date & Time</TableHead>
                          <TableHead>Subject</TableHead>
                          <TableHead>Type</TableHead>
                          <TableHead>Room</TableHead>
                          <TableHead>Invigilator</TableHead>
                          <TableHead>Status</TableHead>
                          {(isAdmin || isHod) && <TableHead className="text-right">Actions</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredRoutines.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="text-xs whitespace-nowrap">
                              <div className="font-medium">{r.exam_date}</div>
                              <div className="text-muted-foreground">
                                {r.start_time.slice(0, 5)} – {r.end_time.slice(0, 5)}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm">
                              <span className="font-mono text-xs text-muted-foreground mr-1.5">
                                {r.subject_code}
                              </span>
                              {r.subject_name}
                            </TableCell>
                            <TableCell className="uppercase text-xs">{r.exam_type}</TableCell>
                            <TableCell className="text-xs">{r.room_number || 'TBA'}</TableCell>
                            <TableCell className="text-xs">{r.invigilator_name || '—'}</TableCell>
                            <TableCell>
                              <Badge variant={r.status === 'cancelled' ? 'destructive' : 'secondary'}>
                                {r.status}
                              </Badge>
                            </TableCell>
                            {(isAdmin || isHod) && (
                              <TableCell className="text-right space-x-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void updateExamRoutineStatus(
                                      r.id,
                                      r.status === 'completed' ? 'scheduled' : 'completed',
                                    )
                                  }
                                >
                                  {r.status === 'completed' ? 'Reopen' : 'Complete'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-destructive"
                                  onClick={() => void deleteExamRoutine(r.id)}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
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
          </TabsContent>

          {/* TAB 2: ELIGIBILITY & ADMIT CARDS */}
          <TabsContent value="eligibility" className="space-y-6">
            <Card className="glass-card">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base">
                    {isStudent ? 'My Examination Eligibility & Admit Card' : 'Student Eligibility & Admit Cards'}
                  </CardTitle>
                  <CardDescription>
                    Evaluates active cohort enrollment, department attendance policy threshold, and unpaid fees.
                  </CardDescription>
                </div>
                {(isAdmin || isHod) && activeSession && (
                  <Button
                    size="sm"
                    onClick={handleEvaluateEligibility}
                    disabled={busyAction === 'evaluate_eligibility'}
                    data-testid="evaluate-eligibility-btn"
                  >
                    {busyAction === 'evaluate_eligibility' ? (
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4 mr-1.5" />
                    )}
                    Evaluate Eligibility & Issue Admit Cards
                  </Button>
                )}
              </CardHeader>
              <CardContent className="p-0">
                {filteredEligibility.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    {isStudent
                      ? 'Your eligibility status has not been evaluated yet for this session.'
                      : 'Click "Evaluate Eligibility & Issue Admit Cards" to verify student eligibility.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Student</TableHead>
                          <TableHead>Attendance</TableHead>
                          <TableHead>Dues / Fee Clearance</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Admit Card No.</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredEligibility.map((e) => (
                          <TableRow key={e.id} data-testid={`elig-row-${e.roll_number}`}>
                            <TableCell>
                              <div className="font-medium text-sm">{e.student_name}</div>
                              <div className="text-xs font-mono text-muted-foreground">
                                Roll {e.roll_number}
                                {e.registration_number ? ` • Reg ${e.registration_number}` : ''}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">
                              {e.attendance_percentage !== null
                                ? `${e.attendance_percentage}% (Min ${e.min_attendance_required}%)`
                                : `No logs (Min ${e.min_attendance_required}%)`}
                            </TableCell>
                            <TableCell className="text-xs">
                              {e.fee_cleared ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  Cleared
                                </span>
                              ) : (
                                <span className="text-destructive font-medium">
                                  BDT {Math.round(e.total_due)} due
                                </span>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="space-y-1">
                                <Badge
                                  variant={
                                    e.eligibility_status === 'eligible'
                                      ? 'default'
                                      : e.eligibility_status === 'provisional'
                                        ? 'secondary'
                                        : 'destructive'
                                  }
                                >
                                  {e.eligibility_status.toUpperCase()}
                                </Badge>
                                {e.ineligibility_reasons.length > 0 && (
                                  <div className="text-[11px] text-muted-foreground max-w-xs">
                                    {e.ineligibility_reasons.join('; ')}
                                  </div>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {e.admit_card_number || '—'}
                            </TableCell>
                            <TableCell className="text-right space-x-1.5">
                              {e.admit_card_number && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleDownloadAdmitPdf(e)}
                                  data-testid={`download-admit-${e.roll_number}`}
                                >
                                  <Download className="w-3.5 h-3.5 mr-1" />
                                  Admit Card
                                </Button>
                              )}
                              {(isAdmin || isHod) && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setOverrideTarget(e);
                                    setOverrideDecision(!e.is_eligible);
                                    setOverrideReason('');
                                  }}
                                >
                                  Override
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: EXAM MARKS ENTRY (REUSES EXISTING ASSESSMENT ENGINE) */}
          {!isStudent && (
            <TabsContent value="marks" className="space-y-6">
              <Card className="glass-card border-primary/20">
                <CardHeader>
                  <CardTitle className="text-base">
                    Integrated Examination Marks Entry (Zero Duplication)
                  </CardTitle>
                  <CardDescription>
                    Theory Final Exam (<code>theory_exam_marks</code>) and Practical Final Exam (
                    <code>practical_exam_marks</code>) are recorded alongside existing continuous assessment marks in{' '}
                    <code>assessment_marks</code>. Assignment and attendance scores remain synchronized without duplication.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-muted/40 border border-border/50">
                    <div className="text-sm text-muted-foreground">
                      Configure active <strong>Theory Final Exam</strong> &{' '}
                      <strong>Practical Final Exam</strong> blueprint components and verify curriculum rules in{' '}
                      <strong className="text-foreground">Assessment Marks</strong> before result generation.
                    </div>
                    <Button onClick={() => navigate('/assessment-marks')} data-testid="open-assessment-marks-btn">
                      <FileSpreadsheet className="w-4 h-4 mr-1.5" />
                      Open Marks Entry Workspace
                    </Button>
                  </div>

                  {deptFilteredAllocations.length === 0 ? (
                    <div className="text-sm text-muted-foreground py-6 text-center">
                      No active teacher subject allocations found for {effectiveTech} Semester {effectiveSem}.
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Subject</TableHead>
                          <TableHead>Assigned Teacher</TableHead>
                          <TableHead>Blueprint Status</TableHead>
                          <TableHead>Sheet Workflow</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {deptFilteredAllocations.map((alloc) => {
                          const meta = sheetByAssignmentId.get(alloc.id);
                          return (
                            <TableRow key={alloc.id}>
                              <TableCell className="text-sm">
                                <span className="font-mono text-xs text-muted-foreground mr-1.5">
                                  {alloc.subject?.code}
                                </span>
                                {alloc.subject?.name}
                              </TableCell>
                              <TableCell className="text-xs">
                                {alloc.teacher?.profile?.full_name || 'Faculty'}
                              </TableCell>
                              <TableCell>
                                {meta?.blueprint_verified ? (
                                  <Badge className="bg-emerald-600 text-white">Curriculum Verified</Badge>
                                ) : (
                                  <Badge variant="outline" className="text-amber-600 border-amber-500/40">
                                    Unverified Blueprint
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="text-xs">
                                {meta
                                  ? formatWorkflowStatusLabel(meta.workflow_status, meta.is_released)
                                  : 'Not Initialized'}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => navigate('/assessment-marks')}
                                >
                                  Enter / Review Marks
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
          )}

          {/* TAB 4: GRADING REGULATIONS (CONFIGURABLE + VERIFICATION GATE) */}
          {!isStudent && (
            <TabsContent value="regulations" className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <Card className="glass-card lg:col-span-5">
                  <CardHeader>
                    <CardTitle className="text-base">Configured Grading Regulations</CardTitle>
                    <CardDescription>
                      Unverified grading configurations cannot be used to publish results.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {regulations.map((reg) => (
                      <div
                        key={reg.id}
                        className={`p-3 rounded-xl border transition-colors ${
                          editingRegId === reg.id
                            ? 'border-primary bg-primary/5'
                            : 'border-border/60 bg-card/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className="cursor-pointer flex-1"
                            onClick={() => loadRegulationIntoEditor(reg)}
                          >
                            <div className="font-medium text-sm">{reg.name}</div>
                            <div className="text-xs font-mono text-muted-foreground">
                              {reg.code} • Pass {reg.pass_percentage}% • Max Referred {reg.max_referred_subjects}
                            </div>
                          </div>
                          <Badge variant={reg.is_regulation_verified ? 'default' : 'destructive'}>
                            {reg.is_regulation_verified ? 'Verified' : 'Unverified'}
                          </Badge>
                        </div>

                        {(isAdmin || isHod) && (
                          <div className="flex items-center justify-end gap-2 mt-3 pt-2 border-t border-border/40">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => loadRegulationIntoEditor(reg)}
                            >
                              Edit Rules
                            </Button>
                            {!reg.is_regulation_verified ? (
                              <Button
                                size="sm"
                                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                disabled={busyAction === `verify_${reg.id}`}
                                onClick={() => void handleVerifyRegulation(reg, true)}
                                data-testid={`verify-regulation-${reg.code}`}
                              >
                                <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                                Mark Verified
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busyAction === `verify_${reg.id}`}
                                onClick={() => void handleVerifyRegulation(reg, false)}
                              >
                                Revoke Verification
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card className="glass-card lg:col-span-7">
                  <CardHeader className="flex flex-row items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">Regulation Parameters & Grade Scale</CardTitle>
                      <CardDescription>
                        Editing a verified regulation resets its verification flag until re-approved.
                      </CardDescription>
                    </div>
                    {(isAdmin || isHod) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingRegId('new');
                          setRegForm({
                            code: 'BTEB-REG-NEW',
                            name: 'New BTEB Grading Regulation',
                            description: 'Verify bands and pass criteria before publication.',
                            gpa_scale: 4.0,
                            pass_percentage: 40,
                            separate_theory_practical_pass: true,
                            theory_pass_percentage: 40,
                            practical_pass_percentage: 40,
                            max_referred_subjects: 3,
                            exclude_failed_from_cgpa: false,
                            bands: DEFAULT_STARTER_BANDS,
                          });
                        }}
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        New Regulation
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Regulation Code</Label>
                        <Input
                          value={regForm.code}
                          onChange={(e) => setRegForm((p) => ({ ...p, code: e.target.value }))}
                          disabled={!(isAdmin || isHod)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Regulation Name</Label>
                        <Input
                          value={regForm.name}
                          onChange={(e) => setRegForm((p) => ({ ...p, name: e.target.value }))}
                          disabled={!(isAdmin || isHod)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">GPA Scale</Label>
                        <Input
                          type="number"
                          step="0.5"
                          value={regForm.gpa_scale}
                          onChange={(e) => setRegForm((p) => ({ ...p, gpa_scale: Number(e.target.value) }))}
                          disabled={!(isAdmin || isHod)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Overall Pass %</Label>
                        <Input
                          type="number"
                          value={regForm.pass_percentage}
                          onChange={(e) =>
                            setRegForm((p) => ({ ...p, pass_percentage: Number(e.target.value) }))
                          }
                          disabled={!(isAdmin || isHod)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Theory Pass % (When Split)</Label>
                        <Input
                          type="number"
                          value={regForm.theory_pass_percentage}
                          onChange={(e) =>
                            setRegForm((p) => ({ ...p, theory_pass_percentage: Number(e.target.value) }))
                          }
                          disabled={!(isAdmin || isHod) || !regForm.separate_theory_practical_pass}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Practical Pass % (When Split)</Label>
                        <Input
                          type="number"
                          value={regForm.practical_pass_percentage}
                          onChange={(e) =>
                            setRegForm((p) => ({ ...p, practical_pass_percentage: Number(e.target.value) }))
                          }
                          disabled={!(isAdmin || isHod) || !regForm.separate_theory_practical_pass}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Max Referred Subjects Before Fail</Label>
                        <Input
                          type="number"
                          min={0}
                          max={12}
                          value={regForm.max_referred_subjects}
                          onChange={(e) =>
                            setRegForm((p) => ({ ...p, max_referred_subjects: Number(e.target.value) }))
                          }
                          disabled={!(isAdmin || isHod)}
                        />
                      </div>
                      <div className="flex flex-col justify-end gap-2 pb-1">
                        <label className="flex items-center gap-2 text-xs">
                          <Switch
                            checked={regForm.separate_theory_practical_pass}
                            onCheckedChange={(v) =>
                              setRegForm((p) => ({ ...p, separate_theory_practical_pass: v }))
                            }
                            disabled={!(isAdmin || isHod)}
                          />
                          Enforce Separate Theory & Practical Pass
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                          <Switch
                            checked={regForm.exclude_failed_from_cgpa}
                            onCheckedChange={(v) =>
                              setRegForm((p) => ({ ...p, exclude_failed_from_cgpa: v }))
                            }
                            disabled={!(isAdmin || isHod)}
                          />
                          Exclude Failed Credits from GPA Calculation
                        </label>
                      </div>
                    </div>

                    <div className="overflow-x-auto border rounded-xl">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Grade</TableHead>
                            <TableHead>GP</TableHead>
                            <TableHead>Min %</TableHead>
                            <TableHead>Max %</TableHead>
                            <TableHead>Passing</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {regForm.bands.map((band, idx) => (
                            <TableRow key={`${band.grade_letter}-${idx}`}>
                              <TableCell className="font-mono text-xs">{band.grade_letter}</TableCell>
                              <TableCell className="text-xs">{band.grade_point.toFixed(2)}</TableCell>
                              <TableCell className="text-xs">{band.min_percentage}%</TableCell>
                              <TableCell className="text-xs">{band.max_percentage}%</TableCell>
                              <TableCell className="text-xs">{band.is_passing ? 'Pass' : 'Fail'}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>

                    {(isAdmin || isHod) && (
                      <div className="flex justify-end">
                        <Button
                          onClick={handleSaveRegulation}
                          disabled={busyAction === 'save_regulation'}
                          data-testid="save-regulation-btn"
                        >
                          {busyAction === 'save_regulation' && (
                            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                          )}
                          Save Grading Regulation
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          )}

          {/* TAB 5: RESULTS GENERATION, APPROVAL, LOCKING, PUBLICATION & AUDIT */}
          {!isStudent && (
            <TabsContent value="results" className="space-y-6">
              <Card className="glass-card">
                <CardHeader className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Semester Result Processing ({techNameMap.get(effectiveTech) || effectiveTech} • Semester {effectiveSem})
                    </CardTitle>
                    <CardDescription>
                      Aggregates live <code>assessment_marks</code> across Theory Continuous, Practical Continuous, and Final Exams without duplicating continuous marks.
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      onClick={handleGenerateResults}
                      disabled={
                        !activeSession ||
                        busyAction === 'generate_results' ||
                        activeResultBatch?.workflow_status === 'locked' ||
                        activeResultBatch?.workflow_status === 'published'
                      }
                      data-testid="generate-results-btn"
                    >
                      {busyAction === 'generate_results' ? (
                        <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-4 h-4 mr-1.5" />
                      )}
                      {activeResultBatch ? 'Recalculate Batch Results' : 'Generate Result Batch'}
                    </Button>
                    {activeResultBatch && activeBatchResults.length > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void exportResultBatchExcel(
                            {
                              examSessionName: activeSession?.name || 'Semester Exam',
                              technologyName: techNameMap.get(effectiveTech) || effectiveTech,
                              semester: effectiveSem,
                              resultOrigin: activeResultBatch.result_origin,
                              regulationName: activeBatchRegulation?.name || 'Regulation',
                              workflowStatus: formatResultBatchStatusLabel(activeResultBatch.workflow_status),
                              boardGazetteRef: activeResultBatch.board_gazette_ref,
                            },
                            activeBatchResults.map((r) => ({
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
                            `Result_Batch_${effectiveTech}_Sem${effectiveSem}.xlsx`,
                          )
                        }
                        data-testid="export-result-batch-excel"
                      >
                        <Download className="w-4 h-4 mr-1.5" />
                        Export Batch Excel
                      </Button>
                    )}
                  </div>
                </CardHeader>

                {activeResultBatch && (
                  <CardContent className="space-y-4">
                    {/* Summary KPIs & Origin Banner */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <div className="p-3 rounded-xl bg-muted/40 border">
                        <div className="text-[11px] text-muted-foreground">Workflow State</div>
                        <div className="font-semibold text-sm mt-0.5" data-testid="result-batch-status">
                          {formatResultBatchStatusLabel(activeResultBatch.workflow_status)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-muted/40 border">
                        <div className="text-[11px] text-muted-foreground">Result Origin</div>
                        <div className="font-semibold text-sm mt-0.5">
                          {getResultOriginLabel(activeResultBatch.result_origin)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                        <div className="text-[11px] text-muted-foreground">Passed</div>
                        <div className="font-semibold text-sm mt-0.5">{activeResultBatch.passed_students}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                        <div className="text-[11px] text-muted-foreground">Referred</div>
                        <div className="font-semibold text-sm mt-0.5">{activeResultBatch.referred_students}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20">
                        <div className="text-[11px] text-muted-foreground">Failed</div>
                        <div className="font-semibold text-sm mt-0.5">{activeResultBatch.failed_students}</div>
                      </div>
                    </div>

                    {/* Hard Publication Verification Blockers */}
                    {!publicationCheck.canPublish && (
                      <div
                        className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-sm space-y-1.5"
                        data-testid="publication-blockers-alert"
                      >
                        <div className="font-semibold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                          <ShieldAlert className="w-4 h-4" />
                          Publication Gate Checks
                        </div>
                        <ul className="list-disc pl-5 text-xs space-y-0.5 text-foreground/90">
                          {publicationCheck.blockers.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Workflow Controls */}
                    <div className="p-4 rounded-xl border border-border/60 bg-muted/30 space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs">
                            Verification / Correction / Approval Note (Required for Correction Request)
                          </Label>
                          <Input
                            placeholder="e.g., Recheck Subject 68531 practical marks before Admin approval"
                            value={workflowNote}
                            onChange={(e) => setWorkflowNote(e.target.value)}
                            data-testid="result-workflow-note"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">
                            Official BTEB Gazette / Board Reference (Required if Official BTEB)
                          </Label>
                          <Input
                            placeholder={activeSession?.board_reference || 'e.g., BTEB-2026-S1-GAZETTE'}
                            value={gazetteRefInput}
                            onChange={(e) => setGazetteRefInput(e.target.value)}
                            data-testid="result-gazette-ref"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {(activeResultBatch.workflow_status === 'draft' ||
                          activeResultBatch.workflow_status === 'correction_requested') && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyAction !== null}
                            onClick={() => void handleWorkflowTransition('submit')}
                            data-testid="wf-submit-btn"
                          >
                            <Send className="w-3.5 h-3.5 mr-1.5" />
                            Submit to HOD
                          </Button>
                        )}

                        {(isHod || isAdmin) &&
                          (activeResultBatch.workflow_status === 'draft' ||
                            activeResultBatch.workflow_status === 'submitted' ||
                            activeResultBatch.workflow_status === 'correction_requested') && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyAction !== null}
                              onClick={() => void handleWorkflowTransition('hod_verify')}
                              data-testid="wf-hod-verify-btn"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                              HOD Verify Results
                            </Button>
                          )}

                        {(isHod || isAdmin) &&
                          activeResultBatch.workflow_status !== 'locked' &&
                          activeResultBatch.workflow_status !== 'published' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyAction !== null}
                              onClick={() => void handleWorkflowTransition('request_correction')}
                              data-testid="wf-request-correction-btn"
                            >
                              <XCircle className="w-3.5 h-3.5 mr-1.5" />
                              Request Correction
                            </Button>
                          )}

                        {isAdmin &&
                          (activeResultBatch.workflow_status === 'submitted' ||
                            activeResultBatch.workflow_status === 'hod_verified') && (
                            <Button
                              size="sm"
                              disabled={busyAction !== null}
                              onClick={() => void handleWorkflowTransition('admin_approve')}
                              data-testid="wf-admin-approve-btn"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                              Admin Approve
                            </Button>
                          )}

                        {isAdmin && activeResultBatch.workflow_status === 'admin_approved' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyAction !== null}
                            onClick={() => void handleWorkflowTransition('lock')}
                            data-testid="wf-lock-btn"
                          >
                            <Lock className="w-3.5 h-3.5 mr-1.5" />
                            Lock Results
                          </Button>
                        )}

                        {isAdmin &&
                          (activeResultBatch.workflow_status === 'locked' ||
                            activeResultBatch.workflow_status === 'published') && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyAction !== null}
                              onClick={() => void handleWorkflowTransition('unlock')}
                              data-testid="wf-unlock-btn"
                            >
                              <Unlock className="w-3.5 h-3.5 mr-1.5" />
                              Unlock Results
                            </Button>
                          )}

                        {isAdmin &&
                          (activeResultBatch.workflow_status === 'admin_approved' ||
                            activeResultBatch.workflow_status === 'locked') && (
                            <Button
                              size="sm"
                              className="bg-emerald-600 hover:bg-emerald-700 text-white"
                              disabled={busyAction !== null || !publicationCheck.canPublish}
                              onClick={() => void handleWorkflowTransition('publish')}
                              data-testid="wf-publish-btn"
                            >
                              <Award className="w-3.5 h-3.5 mr-1.5" />
                              Publish Results
                            </Button>
                          )}

                        {isAdmin && activeResultBatch.workflow_status === 'published' && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busyAction !== null}
                            onClick={() => void handleWorkflowTransition('unpublish')}
                          >
                            Unpublish Results
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                )}
              </Card>

              {/* Student Result Sheet Breakdown */}
              {activeBatchResults.length > 0 && (
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-base">Student Result Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Student</TableHead>
                            <TableHead>Marks</TableHead>
                            <TableHead>%</TableHead>
                            <TableHead>Credits</TableHead>
                            <TableHead>GPA</TableHead>
                            <TableHead>CGPA</TableHead>
                            <TableHead>Status & Referred</TableHead>
                            <TableHead className="text-right">Marksheet</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {activeBatchResults.map((res) => (
                            <TableRow key={res.id} data-testid={`result-row-${res.roll_number}`}>
                              <TableCell>
                                <div className="font-medium text-sm">{res.student_name}</div>
                                <div className="text-xs font-mono text-muted-foreground">
                                  Roll {res.roll_number}
                                </div>
                              </TableCell>
                              <TableCell className="text-xs font-mono">
                                {res.total_obtained_marks} / {res.total_max_marks}
                              </TableCell>
                              <TableCell className="text-xs">{res.overall_percentage}%</TableCell>
                              <TableCell className="text-xs">
                                {res.earned_credits} / {res.total_credits}
                              </TableCell>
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
                                {res.referred_subjects.length > 0 && (
                                  <div className="text-[11px] text-destructive mt-1">
                                    Referred:{' '}
                                    {res.referred_subjects.map((rs) => rs.subject_code).join(', ')}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    exportSemesterMarksheetPdf(
                                      {
                                        studentName: res.student_name,
                                        rollNumber: res.roll_number,
                                        registrationNumber: res.registration_number,
                                        technologyName:
                                          techNameMap.get(res.technology_code) || res.technology_code,
                                        semester: res.semester,
                                        examSessionName: res.exam_session_name,
                                        resultOrigin: res.result_origin,
                                        resultStatus: res.result_status,
                                        gpa: res.gpa,
                                        cumulativeCgpa: res.cumulative_cgpa,
                                        totalCredits: res.total_credits,
                                        earnedCredits: res.earned_credits,
                                        regulationName: res.regulation_name,
                                        boardGazetteRef: res.board_gazette_ref,
                                        publishedAt: res.published_at,
                                        subjects: mapSubjectResultsForPdf(res.subjects),
                                      },
                                      `Marksheet_${res.roll_number}_Sem${res.semester}.pdf`,
                                    )
                                  }
                                >
                                  <Download className="w-3.5 h-3.5 mr-1" />
                                  PDF
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Immutable Correction & Audit History */}
              {activeBatchLogs.length > 0 && (
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <History className="w-4 h-4 text-primary" />
                      Result Correction & Audit History
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Timestamp</TableHead>
                          <TableHead>Action</TableHead>
                          <TableHead>Actor</TableHead>
                          <TableHead>Transition</TableHead>
                          <TableHead>Notes</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeBatchLogs.map((log) => (
                          <TableRow key={log.id}>
                            <TableCell className="text-xs whitespace-nowrap">
                              {new Date(log.created_at).toLocaleString()}
                            </TableCell>
                            <TableCell className="font-mono text-xs">{log.action}</TableCell>
                            <TableCell className="text-xs">
                              {log.actor_name} ({log.actor_role})
                            </TableCell>
                            <TableCell className="text-xs">
                              {log.previous_status || '—'} → {log.new_status || '—'}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {log.notes || '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          )}
        </Tabs>
      </div>

      {/* Eligibility Override Dialog */}
      <Dialog open={Boolean(overrideTarget)} onOpenChange={(o) => !o && setOverrideTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Override Exam Eligibility</DialogTitle>
            <DialogDescription>
              {overrideTarget
                ? `${overrideTarget.student_name} (Roll ${overrideTarget.roll_number})`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Grant Provisional Admit Card</Label>
              <Switch checked={overrideDecision} onCheckedChange={setOverrideDecision} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Mandatory Reason</Label>
              <Textarea
                placeholder="e.g., Medical absence approved by Academic Council; installment commitment logged."
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOverrideTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleConfirmOverride}
              disabled={busyAction === 'override_eligibility'}
            >
              {busyAction === 'override_eligibility' && (
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
              )}
              Save Override
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
