import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { useLiveSync } from '@/lib/realtime-sync';
import type {
  EligibilityStatus,
  ExamSessionStatus,
  ExamType,
  GradingRegulation,
  GradingRegulationBand,
  ReferredSubjectItem,
  ResultBatchWorkflowStatus,
  ResultOrigin,
  StudentResultStatus,
} from '@/lib/examination-utils';

type RpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

export interface ExamSessionRecord {
  id: string;
  session_id: string | null;
  regulation_id: string;
  name: string;
  exam_type: ExamType;
  result_origin: ResultOrigin;
  technology_code: string | null;
  semester: number | null;
  start_date: string;
  end_date: string;
  status: ExamSessionStatus;
  require_attendance_clearance: boolean;
  min_attendance_override: number | null;
  require_fee_clearance: boolean;
  board_reference: string | null;
  board_published_date: string | null;
  notes: string | null;
  created_at: string;
}

export interface ExamRoutineRecord {
  id: string;
  exam_session_id: string;
  subject_id: string;
  subject_code: string;
  subject_name: string;
  technology_code: string;
  semester: number;
  batch_id: string | null;
  section_id: string | null;
  exam_date: string;
  start_time: string;
  end_time: string;
  exam_type: 'theory' | 'practical' | 'viva';
  room_number: string | null;
  invigilator_teacher_id: string | null;
  invigilator_name: string | null;
  max_marks: number;
  status: 'scheduled' | 'postponed' | 'cancelled' | 'completed';
  instructions: string | null;
}

export interface ExamEligibilityRecord {
  id: string;
  exam_session_id: string;
  student_id: string;
  student_name: string;
  roll_number: string;
  registration_number: string;
  technology_code: string;
  semester: number;
  attendance_percentage: number | null;
  min_attendance_required: number;
  fee_cleared: boolean;
  total_due: number;
  is_eligible: boolean;
  eligibility_status: EligibilityStatus;
  ineligibility_reasons: string[];
  admit_card_number: string | null;
  admit_card_issued_at: string | null;
  override_by: string | null;
  override_reason: string | null;
  evaluated_at: string;
}

export interface SemesterResultBatchRecord {
  id: string;
  exam_session_id: string;
  technology_code: string;
  semester: number;
  regulation_id: string;
  result_origin: ResultOrigin;
  workflow_status: ResultBatchWorkflowStatus;
  is_published: boolean;
  correction_notes: string | null;
  board_gazette_ref: string | null;
  total_students: number;
  passed_students: number;
  referred_students: number;
  failed_students: number;
  submitted_at: string | null;
  hod_verified_at: string | null;
  admin_approved_at: string | null;
  locked_at: string | null;
  published_at: string | null;
  updated_at: string;
}

export interface StudentSubjectResultRecord {
  id: string;
  student_semester_result_id: string;
  result_batch_id: string;
  student_id: string;
  subject_id: string;
  subject_code: string;
  subject_name: string;
  subject_type: string;
  assessment_mark_id: string | null;
  blueprint_id: string | null;
  is_blueprint_verified: boolean;
  credits: number;
  tc_obtained: number;
  tc_max: number;
  pc_obtained: number;
  pc_max: number;
  theory_exam_obtained: number;
  theory_exam_max: number;
  practical_exam_obtained: number;
  practical_exam_max: number;
  total_obtained: number;
  total_max: number;
  percentage: number;
  grade_letter: string;
  grade_point: number;
  is_passed: boolean;
  is_referred: boolean;
  failure_reasons: string[];
}

export interface StudentSemesterResultRecord {
  id: string;
  result_batch_id: string;
  exam_session_id: string;
  exam_session_name: string;
  student_id: string;
  student_name: string;
  roll_number: string;
  registration_number: string;
  technology_code: string;
  semester: number;
  regulation_id: string;
  regulation_name: string;
  result_origin: ResultOrigin;
  result_status: StudentResultStatus;
  gpa: number;
  cumulative_cgpa: number;
  total_credits: number;
  earned_credits: number;
  total_obtained_marks: number;
  total_max_marks: number;
  overall_percentage: number;
  referred_subjects: ReferredSubjectItem[];
  is_published: boolean;
  published_at: string | null;
  board_gazette_ref: string | null;
  subjects: StudentSubjectResultRecord[];
}

export interface ResultCorrectionLogRecord {
  id: string;
  result_batch_id: string;
  exam_session_id: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  notes: string | null;
  actor_name: string | null;
  actor_role: string | null;
  created_at: string;
}

function parseReferredSubjects(raw: Json): ReferredSubjectItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, Json> => typeof item === 'object' && item !== null && !Array.isArray(item))
    .map((item) => ({
      subject_id: String(item.subject_id ?? ''),
      subject_code: String(item.subject_code ?? ''),
      subject_name: String(item.subject_name ?? ''),
      credits: Number(item.credits ?? 1),
      percentage: Number(item.percentage ?? 0),
      reasons: Array.isArray(item.reasons) ? item.reasons.map((r) => String(r)) : [],
    }));
}

export function useExaminations(options?: { studentId?: string | null; enabled?: boolean }) {
  const enabled = options?.enabled ?? true;
  const studentIdFilter = options?.studentId ?? null;

  const [regulations, setRegulations] = useState<GradingRegulation[]>([]);
  const [examSessions, setExamSessions] = useState<ExamSessionRecord[]>([]);
  const [examRoutines, setExamRoutines] = useState<ExamRoutineRecord[]>([]);
  const [eligibilityRows, setEligibilityRows] = useState<ExamEligibilityRecord[]>([]);
  const [resultBatches, setResultBatches] = useState<SemesterResultBatchRecord[]>([]);
  const [studentResults, setStudentResults] = useState<StudentSemesterResultRecord[]>([]);
  const [correctionLogs, setCorrectionLogs] = useState<ResultCorrectionLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const callRpc = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      const caller = supabase.rpc.bind(supabase) as unknown as RpcCaller;
      return caller(fn, args);
    },
    [],
  );

  const fetchAll = useCallback(async () => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    try {
      setError(null);

      const [regRes, bandRes, sessRes, routRes, eligRes, batchRes, stuResRes, subjResRes, logRes] =
        await Promise.all([
          supabase.from('grading_regulations').select('*').order('created_at', { ascending: false }),
          supabase.from('grading_regulation_bands').select('*').order('sort_order', { ascending: true }),
          supabase.from('exam_sessions').select('*').order('start_date', { ascending: false }),
          supabase.from('exam_routines').select('*').order('exam_date', { ascending: true }).order('start_time', { ascending: true }),
          studentIdFilter
            ? supabase.from('exam_eligibility').select('*').eq('student_id', studentIdFilter)
            : supabase.from('exam_eligibility').select('*').order('evaluated_at', { ascending: false }),
          supabase.from('semester_result_batches').select('*').order('updated_at', { ascending: false }),
          studentIdFilter
            ? supabase
                .from('student_semester_results')
                .select('*')
                .eq('student_id', studentIdFilter)
                .order('semester', { ascending: true })
            : supabase
                .from('student_semester_results')
                .select('*')
                .order('semester', { ascending: true }),
          studentIdFilter
            ? supabase.from('student_subject_results').select('*').eq('student_id', studentIdFilter)
            : supabase.from('student_subject_results').select('*'),
          supabase.from('result_correction_logs').select('*').order('created_at', { ascending: false }).limit(200),
        ]);

      if (regRes.error) throw regRes.error;
      if (sessRes.error) throw sessRes.error;

      // Lookup metadata cleanly without failing if role limits certain directory views
      const subjectIds = Array.from(
        new Set([
          ...(routRes.data || []).map((r) => r.subject_id),
          ...(subjResRes.data || []).map((s) => s.subject_id),
        ]),
      );
      const studentIds = Array.from(
        new Set([
          ...(eligRes.data || []).map((e) => e.student_id),
          ...(stuResRes.data || []).map((r) => r.student_id),
        ]),
      );
      const teacherIds = Array.from(
        new Set((routRes.data || []).map((r) => r.invigilator_teacher_id).filter((x): x is string => Boolean(x))),
      );

      const [subjectsLookup, studentsLookup, teachersLookup] = await Promise.all([
        subjectIds.length > 0
          ? supabase.from('subjects').select('id, code, name, subject_type').in('id', subjectIds)
          : Promise.resolve({ data: [] as Array<{ id: string; code: string; name: string; subject_type: string }>, error: null }),
        studentIds.length > 0
          ? supabase.from('students').select('id, roll_number, registration_number, profile_id').in('id', studentIds)
          : Promise.resolve({ data: [] as Array<{ id: string; roll_number: string; registration_number: string | null; profile_id: string | null }>, error: null }),
        teacherIds.length > 0
          ? supabase.from('teachers').select('id, profile_id').in('id', teacherIds)
          : Promise.resolve({ data: [] as Array<{ id: string; profile_id: string }>, error: null }),
      ]);

      const profileIds = Array.from(
        new Set([
          ...(studentsLookup.data || []).map((s) => s.profile_id).filter((x): x is string => Boolean(x)),
          ...(teachersLookup.data || []).map((t) => t.profile_id).filter((x): x is string => Boolean(x)),
        ]),
      );
      const profilesLookup =
        profileIds.length > 0
          ? await supabase.from('profiles').select('id, full_name').in('id', profileIds)
          : { data: [] as Array<{ id: string; full_name: string }>, error: null };

      const profileMap = new Map((profilesLookup.data || []).map((p) => [p.id, p.full_name]));
      const subjectMap = new Map((subjectsLookup.data || []).map((s) => [s.id, s]));
      const studentMap = new Map(
        (studentsLookup.data || []).map((s) => [
          s.id,
          {
            roll_number: s.roll_number,
            registration_number: s.registration_number || '',
            student_name: (s.profile_id ? profileMap.get(s.profile_id) : undefined) || `Roll ${s.roll_number}`,
          },
        ]),
      );
      const teacherMap = new Map(
        (teachersLookup.data || []).map((t) => [t.id, profileMap.get(t.profile_id) || 'Faculty']),
      );

      const bandsByReg = new Map<string, GradingRegulationBand[]>();
      for (const b of bandRes.data || []) {
        const list = bandsByReg.get(b.regulation_id) || [];
        list.push({
          id: b.id,
          regulation_id: b.regulation_id,
          grade_letter: b.grade_letter,
          grade_point: Number(b.grade_point),
          min_percentage: Number(b.min_percentage),
          max_percentage: Number(b.max_percentage),
          is_passing: Boolean(b.is_passing),
          sort_order: b.sort_order,
        });
        bandsByReg.set(b.regulation_id, list);
      }

      const regs: GradingRegulation[] = (regRes.data || []).map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        gpa_scale: Number(r.gpa_scale),
        pass_percentage: Number(r.pass_percentage),
        separate_theory_practical_pass: Boolean(r.separate_theory_practical_pass),
        theory_pass_percentage: Number(r.theory_pass_percentage),
        practical_pass_percentage: Number(r.practical_pass_percentage),
        max_referred_subjects: r.max_referred_subjects,
        exclude_failed_from_cgpa: Boolean(r.exclude_failed_from_cgpa),
        is_regulation_verified: Boolean(r.is_regulation_verified),
        verified_by: r.verified_by,
        verified_at: r.verified_at,
        verification_notes: r.verification_notes,
        is_active: Boolean(r.is_active),
        bands: bandsByReg.get(r.id) || [],
      }));

      const sessions: ExamSessionRecord[] = (sessRes.data || []).map((s) => ({
        id: s.id,
        session_id: s.session_id,
        regulation_id: s.regulation_id,
        name: s.name,
        exam_type: s.exam_type as ExamType,
        result_origin: s.result_origin as ResultOrigin,
        technology_code: s.technology_code,
        semester: s.semester,
        start_date: s.start_date,
        end_date: s.end_date,
        status: s.status as ExamSessionStatus,
        require_attendance_clearance: Boolean(s.require_attendance_clearance),
        min_attendance_override: s.min_attendance_override !== null ? Number(s.min_attendance_override) : null,
        require_fee_clearance: Boolean(s.require_fee_clearance),
        board_reference: s.board_reference,
        board_published_date: s.board_published_date,
        notes: s.notes,
        created_at: s.created_at,
      }));

      const sessionMap = new Map(sessions.map((s) => [s.id, s]));
      const regMap = new Map(regs.map((r) => [r.id, r]));

      const routines: ExamRoutineRecord[] = (routRes.data || []).map((r) => {
        const sub = subjectMap.get(r.subject_id);
        return {
          id: r.id,
          exam_session_id: r.exam_session_id,
          subject_id: r.subject_id,
          subject_code: sub?.code || 'SUB',
          subject_name: sub?.name || 'Subject',
          technology_code: r.technology_code,
          semester: r.semester,
          batch_id: r.batch_id,
          section_id: r.section_id,
          exam_date: r.exam_date,
          start_time: r.start_time,
          end_time: r.end_time,
          exam_type: r.exam_type as 'theory' | 'practical' | 'viva',
          room_number: r.room_number,
          invigilator_teacher_id: r.invigilator_teacher_id,
          invigilator_name: r.invigilator_teacher_id ? teacherMap.get(r.invigilator_teacher_id) || null : null,
          max_marks: Number(r.max_marks),
          status: r.status as 'scheduled' | 'postponed' | 'cancelled' | 'completed',
          instructions: r.instructions,
        };
      });

      const elig: ExamEligibilityRecord[] = (eligRes.data || []).map((e) => {
        const stu = studentMap.get(e.student_id);
        return {
          id: e.id,
          exam_session_id: e.exam_session_id,
          student_id: e.student_id,
          student_name: stu?.student_name || 'Student',
          roll_number: stu?.roll_number || '—',
          registration_number: stu?.registration_number || '—',
          technology_code: e.technology_code,
          semester: e.semester,
          attendance_percentage: e.attendance_percentage !== null ? Number(e.attendance_percentage) : null,
          min_attendance_required: Number(e.min_attendance_required),
          fee_cleared: Boolean(e.fee_cleared),
          total_due: Number(e.total_due),
          is_eligible: Boolean(e.is_eligible),
          eligibility_status: e.eligibility_status as EligibilityStatus,
          ineligibility_reasons: e.ineligibility_reasons || [],
          admit_card_number: e.admit_card_number,
          admit_card_issued_at: e.admit_card_issued_at,
          override_by: e.override_by,
          override_reason: e.override_reason,
          evaluated_at: e.evaluated_at,
        };
      });

      const batches: SemesterResultBatchRecord[] = (batchRes.data || []).map((b) => ({
        id: b.id,
        exam_session_id: b.exam_session_id,
        technology_code: b.technology_code,
        semester: b.semester,
        regulation_id: b.regulation_id,
        result_origin: b.result_origin as ResultOrigin,
        workflow_status: b.workflow_status as ResultBatchWorkflowStatus,
        is_published: Boolean(b.is_published),
        correction_notes: b.correction_notes,
        board_gazette_ref: b.board_gazette_ref,
        total_students: b.total_students,
        passed_students: b.passed_students,
        referred_students: b.referred_students,
        failed_students: b.failed_students,
        submitted_at: b.submitted_at,
        hod_verified_at: b.hod_verified_at,
        admin_approved_at: b.admin_approved_at,
        locked_at: b.locked_at,
        published_at: b.published_at,
        updated_at: b.updated_at,
      }));
      const batchMap = new Map(batches.map((b) => [b.id, b]));

      const subjectsBySemRes = new Map<string, StudentSubjectResultRecord[]>();
      for (const sr of subjResRes.data || []) {
        const sub = subjectMap.get(sr.subject_id);
        const list = subjectsBySemRes.get(sr.student_semester_result_id) || [];
        list.push({
          id: sr.id,
          student_semester_result_id: sr.student_semester_result_id,
          result_batch_id: sr.result_batch_id,
          student_id: sr.student_id,
          subject_id: sr.subject_id,
          subject_code: sub?.code || 'SUB',
          subject_name: sub?.name || 'Subject',
          subject_type: sub?.subject_type || 'theory',
          assessment_mark_id: sr.assessment_mark_id,
          blueprint_id: sr.blueprint_id,
          is_blueprint_verified: Boolean(sr.is_blueprint_verified),
          credits: Number(sr.credits),
          tc_obtained: Number(sr.tc_obtained),
          tc_max: Number(sr.tc_max),
          pc_obtained: Number(sr.pc_obtained),
          pc_max: Number(sr.pc_max),
          theory_exam_obtained: Number(sr.theory_exam_obtained),
          theory_exam_max: Number(sr.theory_exam_max),
          practical_exam_obtained: Number(sr.practical_exam_obtained),
          practical_exam_max: Number(sr.practical_exam_max),
          total_obtained: Number(sr.total_obtained),
          total_max: Number(sr.total_max),
          percentage: Number(sr.percentage),
          grade_letter: sr.grade_letter,
          grade_point: Number(sr.grade_point),
          is_passed: Boolean(sr.is_passed),
          is_referred: Boolean(sr.is_referred),
          failure_reasons: sr.failure_reasons || [],
        });
        subjectsBySemRes.set(sr.student_semester_result_id, list);
      }

      const semResults: StudentSemesterResultRecord[] = (stuResRes.data || []).map((r) => {
        const stu = studentMap.get(r.student_id);
        const sess = sessionMap.get(r.exam_session_id);
        const reg = regMap.get(r.regulation_id);
        const batch = batchMap.get(r.result_batch_id);
        return {
          id: r.id,
          result_batch_id: r.result_batch_id,
          exam_session_id: r.exam_session_id,
          exam_session_name: sess?.name || `Semester ${r.semester} Exam`,
          student_id: r.student_id,
          student_name: stu?.student_name || 'Student',
          roll_number: stu?.roll_number || '—',
          registration_number: stu?.registration_number || '—',
          technology_code: r.technology_code,
          semester: r.semester,
          regulation_id: r.regulation_id,
          regulation_name: reg?.name || 'Regulation',
          result_origin: r.result_origin as ResultOrigin,
          result_status: r.result_status as StudentResultStatus,
          gpa: Number(r.gpa),
          cumulative_cgpa: Number(r.cumulative_cgpa),
          total_credits: Number(r.total_credits),
          earned_credits: Number(r.earned_credits),
          total_obtained_marks: Number(r.total_obtained_marks),
          total_max_marks: Number(r.total_max_marks),
          overall_percentage: Number(r.overall_percentage),
          referred_subjects: parseReferredSubjects(r.referred_subjects),
          is_published: Boolean(r.is_published),
          published_at: r.published_at,
          board_gazette_ref: batch?.board_gazette_ref || sess?.board_reference || null,
          subjects: (subjectsBySemRes.get(r.id) || []).sort((a, b) =>
            a.subject_code.localeCompare(b.subject_code),
          ),
        };
      });

      setRegulations(regs);
      setExamSessions(sessions);
      setExamRoutines(routines);
      setEligibilityRows(elig);
      setResultBatches(batches);
      setStudentResults(semResults);
      setCorrectionLogs(
        (logRes.data || []).map((l) => ({
          id: l.id,
          result_batch_id: l.result_batch_id,
          exam_session_id: l.exam_session_id,
          action: l.action,
          previous_status: l.previous_status,
          new_status: l.new_status,
          notes: l.notes,
          actor_name: l.actor_name,
          actor_role: l.actor_role,
          created_at: l.created_at,
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load examination data');
    } finally {
      setLoading(false);
    }
  }, [enabled, studentIdFilter]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useLiveSync(['exams', 'marks', 'attendance', 'fees', 'students'], fetchAll, { enabled });

  const createExamSession = useCallback(
    async (payload: {
      name: string;
      session_id?: string | null;
      regulation_id: string;
      exam_type: ExamType;
      result_origin: ResultOrigin;
      technology_code?: string | null;
      semester?: number | null;
      start_date: string;
      end_date: string;
      require_attendance_clearance?: boolean;
      min_attendance_override?: number | null;
      require_fee_clearance?: boolean;
      board_reference?: string | null;
      notes?: string | null;
    }) => {
      const { data, error: err } = await supabase
        .from('exam_sessions')
        .insert({
          name: payload.name,
          session_id: payload.session_id || null,
          regulation_id: payload.regulation_id,
          exam_type: payload.exam_type,
          result_origin: payload.result_origin,
          technology_code: payload.technology_code || null,
          semester: payload.semester ?? null,
          start_date: payload.start_date,
          end_date: payload.end_date,
          status: 'scheduled',
          require_attendance_clearance: payload.require_attendance_clearance ?? true,
          min_attendance_override: payload.min_attendance_override ?? null,
          require_fee_clearance: payload.require_fee_clearance ?? true,
          board_reference: payload.board_reference || null,
          notes: payload.notes || null,
        })
        .select('*')
        .single();
      if (err) throw new Error(err.message);
      await fetchAll();
      return data;
    },
    [fetchAll],
  );

  const updateExamSessionStatus = useCallback(
    async (sessionId: string, status: ExamSessionStatus) => {
      const { error: err } = await supabase
        .from('exam_sessions')
        .update({ status })
        .eq('id', sessionId);
      if (err) throw new Error(err.message);
      await fetchAll();
    },
    [fetchAll],
  );

  const createExamRoutine = useCallback(
    async (payload: {
      exam_session_id: string;
      subject_id: string;
      technology_code: string;
      semester: number;
      exam_date: string;
      start_time: string;
      end_time: string;
      exam_type: 'theory' | 'practical' | 'viva';
      room_number?: string | null;
      invigilator_teacher_id?: string | null;
      max_marks: number;
      instructions?: string | null;
    }) => {
      const { data, error: err } = await supabase
        .from('exam_routines')
        .insert({
          exam_session_id: payload.exam_session_id,
          subject_id: payload.subject_id,
          technology_code: payload.technology_code,
          semester: payload.semester,
          exam_date: payload.exam_date,
          start_time: payload.start_time,
          end_time: payload.end_time,
          exam_type: payload.exam_type,
          room_number: payload.room_number || null,
          invigilator_teacher_id: payload.invigilator_teacher_id || null,
          max_marks: payload.max_marks,
          instructions: payload.instructions || null,
          status: 'scheduled',
        })
        .select('*')
        .single();
      if (err) throw new Error(err.message);
      await fetchAll();
      return data;
    },
    [fetchAll],
  );

  const updateExamRoutineStatus = useCallback(
    async (routineId: string, status: 'scheduled' | 'postponed' | 'cancelled' | 'completed') => {
      const { error: err } = await supabase
        .from('exam_routines')
        .update({ status })
        .eq('id', routineId);
      if (err) throw new Error(err.message);
      await fetchAll();
    },
    [fetchAll],
  );

  const deleteExamRoutine = useCallback(
    async (routineId: string) => {
      const { error: err } = await supabase.from('exam_routines').delete().eq('id', routineId);
      if (err) throw new Error(err.message);
      await fetchAll();
    },
    [fetchAll],
  );

  const evaluateEligibility = useCallback(
    async (examSessionId: string, technologyCode?: string | null, semester?: number | null) => {
      const { data, error: err } = await callRpc('evaluate_exam_session_eligibility', {
        _exam_session_id: examSessionId,
        _technology_code: technologyCode || null,
        _semester: semester ?? null,
      });
      if (err) throw new Error(err.message || 'Eligibility evaluation failed');
      await fetchAll();
      return data as { evaluated: number; eligible: number; provisional: number; ineligible: number };
    },
    [callRpc, fetchAll],
  );

  const overrideEligibility = useCallback(
    async (eligibilityId: string, isEligible: boolean, reason: string) => {
      const { data, error: err } = await callRpc('override_exam_eligibility', {
        _eligibility_id: eligibilityId,
        _is_eligible: isEligible,
        _reason: reason,
      });
      if (err) throw new Error(err.message || 'Override failed');
      await fetchAll();
      return data;
    },
    [callRpc, fetchAll],
  );

  const saveRegulation = useCallback(
    async (payload: {
      id?: string;
      code: string;
      name: string;
      description?: string | null;
      gpa_scale: number;
      pass_percentage: number;
      separate_theory_practical_pass: boolean;
      theory_pass_percentage: number;
      practical_pass_percentage: number;
      max_referred_subjects: number;
      exclude_failed_from_cgpa: boolean;
      bands: GradingRegulationBand[];
    }) => {
      let regId = payload.id;
      if (regId) {
        const { error: updErr } = await supabase
          .from('grading_regulations')
          .update({
            code: payload.code,
            name: payload.name,
            description: payload.description || null,
            gpa_scale: payload.gpa_scale,
            pass_percentage: payload.pass_percentage,
            separate_theory_practical_pass: payload.separate_theory_practical_pass,
            theory_pass_percentage: payload.theory_pass_percentage,
            practical_pass_percentage: payload.practical_pass_percentage,
            max_referred_subjects: payload.max_referred_subjects,
            exclude_failed_from_cgpa: payload.exclude_failed_from_cgpa,
            // Editing rules resets verification until reviewed again
            is_regulation_verified: false,
            verified_at: null,
            verified_by: null,
          })
          .eq('id', regId);
        if (updErr) throw new Error(updErr.message);

        const { error: delBandsErr } = await supabase
          .from('grading_regulation_bands')
          .delete()
          .eq('regulation_id', regId);
        if (delBandsErr) throw new Error(delBandsErr.message);
      } else {
        const { data: created, error: insErr } = await supabase
          .from('grading_regulations')
          .insert({
            code: payload.code,
            name: payload.name,
            description: payload.description || null,
            gpa_scale: payload.gpa_scale,
            pass_percentage: payload.pass_percentage,
            separate_theory_practical_pass: payload.separate_theory_practical_pass,
            theory_pass_percentage: payload.theory_pass_percentage,
            practical_pass_percentage: payload.practical_pass_percentage,
            max_referred_subjects: payload.max_referred_subjects,
            exclude_failed_from_cgpa: payload.exclude_failed_from_cgpa,
            is_regulation_verified: false,
            is_active: true,
          })
          .select('*')
          .single();
        if (insErr) throw new Error(insErr.message);
        regId = created.id;
      }

      if (payload.bands.length > 0 && regId) {
        const { error: bandErr } = await supabase.from('grading_regulation_bands').insert(
          payload.bands.map((b, idx) => ({
            regulation_id: regId as string,
            grade_letter: b.grade_letter,
            grade_point: b.grade_point,
            min_percentage: b.min_percentage,
            max_percentage: b.max_percentage,
            is_passing: b.is_passing,
            sort_order: b.sort_order ?? idx + 1,
          })),
        );
        if (bandErr) throw new Error(bandErr.message);
      }

      await fetchAll();
      return regId;
    },
    [fetchAll],
  );

  const verifyRegulation = useCallback(
    async (regulationId: string, verified: boolean, notes?: string) => {
      const { data, error: err } = await callRpc('verify_grading_regulation', {
        _regulation_id: regulationId,
        _verified: verified,
        _notes: notes || null,
      });
      if (err) throw new Error(err.message || 'Verification failed');
      await fetchAll();
      return data;
    },
    [callRpc, fetchAll],
  );

  const generateResultBatch = useCallback(
    async (examSessionId: string, technologyCode: string, semester: number) => {
      const { data, error: err } = await callRpc('generate_semester_result_batch', {
        _exam_session_id: examSessionId,
        _technology_code: technologyCode,
        _semester: semester,
      });
      if (err) throw new Error(err.message || 'Failed to generate semester result batch');
      await fetchAll();
      return data as SemesterResultBatchRecord;
    },
    [callRpc, fetchAll],
  );

  const transitionResultBatch = useCallback(
    async (
      batchId: string,
      action:
        | 'submit'
        | 'hod_verify'
        | 'request_correction'
        | 'admin_approve'
        | 'lock'
        | 'unlock'
        | 'publish'
        | 'unpublish',
      notes?: string,
      boardGazetteRef?: string,
    ) => {
      const { data, error: err } = await callRpc('transition_semester_result_batch', {
        _batch_id: batchId,
        _action: action,
        _notes: notes || null,
        _board_gazette_ref: boardGazetteRef || null,
      });
      if (err) throw new Error(err.message || `Result workflow action ${action} failed`);
      await fetchAll();
      return data as SemesterResultBatchRecord;
    },
    [callRpc, fetchAll],
  );

  return {
    regulations,
    examSessions,
    examRoutines,
    eligibilityRows,
    resultBatches,
    studentResults,
    correctionLogs,
    loading,
    error,
    refetch: fetchAll,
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
  };
}
