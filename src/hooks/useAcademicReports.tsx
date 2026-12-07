import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useLiveSync } from '@/lib/realtime-sync';
import type {
  AssessmentBlueprint,
  AssessmentBlueprintComponent,
  AssessmentCategory,
  AssessmentSourceType,
} from '@/lib/assessment-utils';
import {
  buildStudentAttendanceReport,
  buildSubjectAttendanceReport,
  type AttendancePolicyConfig,
  type AttendanceReportInputRecord,
} from '@/lib/attendance-utils';
import type { DailyReportExportRow } from '@/lib/attendance-exports';
import {
  buildAssignmentCompletionReport,
  buildDailyAttendanceSummary,
  buildMonthlyAttendanceReport,
  buildStudentPerformanceAndRiskReport,
  buildSubjectPerformanceReport,
  buildTeachingWorkloadAndCompletionReport,
  type HolidayRule,
  type ReportAllocationInput,
  type ReportAssessmentMarkInput,
  type ReportAssessmentSheetInput,
  type ReportAssignmentInput,
  type ReportRoutineInput,
  type ReportStudentInput,
  type ReportSubjectEnrollmentInput,
  type ReportSubmissionInput,
  type ReportTeacherAttendanceInput,
  type ReportTermEnrollmentInput,
  type WorkingDayRule,
} from '@/lib/reports-analytics-utils';

export interface AcademicReportFilters {
  department: string; // 'all' or technology_code
  semester: string; // 'all' or '1'..'8'
  batch: string; // 'all' or batch_code
  subjectId: string; // 'all' or uuid
  teacherId: string; // 'all' or uuid (ignored/forced for teachers)
  dateFrom: string;
  dateTo: string;
  marksRiskThresholdPct: number;
}

interface RawAcademicReportsState {
  allocations: ReportAllocationInput[];
  routines: ReportRoutineInput[];
  students: ReportStudentInput[];
  termEnrollments: ReportTermEnrollmentInput[];
  subjectEnrollments: ReportSubjectEnrollmentInput[];
  attendance: AttendanceReportInputRecord[];
  policies: AttendancePolicyConfig[];
  assignments: ReportAssignmentInput[];
  submissions: ReportSubmissionInput[];
  marks: ReportAssessmentMarkInput[];
  sheets: ReportAssessmentSheetInput[];
  blueprints: AssessmentBlueprint[];
  teacherAttendance: ReportTeacherAttendanceInput[];
  workingDays: WorkingDayRule[];
  holidays: HolidayRule[];
}

const EMPTY_RAW: RawAcademicReportsState = {
  allocations: [],
  routines: [],
  students: [],
  termEnrollments: [],
  subjectEnrollments: [],
  attendance: [],
  policies: [],
  assignments: [],
  submissions: [],
  marks: [],
  sheets: [],
  blueprints: [],
  teacherAttendance: [],
  workingDays: [],
  holidays: [],
};

export const useAcademicReports = (options: {
  role: string | null;
  teacherId?: string;
  hodDepartmentCode?: string;
  filters: AcademicReportFilters;
}) => {
  const { role, teacherId, hodDepartmentCode, filters } = options;
  const [raw, setRaw] = useState<RawAcademicReportsState>(EMPTY_RAW);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = role === 'admin';
  const isHod = role === 'hod';
  const isTeacher = role === 'teacher';

  const fetchAllData = useCallback(async () => {
    if (!role || (isTeacher && !teacherId) || (isHod && !hodDepartmentCode)) {
      setRaw(EMPTY_RAW);
      setLoading(false);
      return;
    }

    try {
      setLoading((prev) => (raw.allocations.length === 0 ? true : prev));

      let allocQ = supabase
        .from('teacher_subject_assignments')
        .select(`
          id, teacher_id, subject_id, technology_code, semester, batch, batch_id, section_id, is_active,
          subject:subjects!teacher_subject_assignments_subject_id_fkey(id, code, name),
          teacher:teachers!teacher_subject_assignments_teacher_id_fkey(
            id, employee_id, department, department_code,
            profile:profiles!teachers_profile_id_fkey(full_name)
          ),
          batch_ref:academic_batches!teacher_subject_assignments_batch_id_fkey(id, batch_code, name)
        `)
        .eq('is_active', true);

      let routinesQ = supabase
        .from('routines')
        .select(`
          id, teacher_id, subject_id, technology_code, semester, batch_id, batch_uuid,
          day_of_week, start_time, end_time, room_number, class_type, status, is_active,
          subject:subjects(id, code, name),
          teacher:teachers(id, employee_id, department, department_code, profile:profiles!teachers_profile_id_fkey(full_name))
        `)
        .eq('is_active', true);

      let studentsQ = supabase
        .from('students')
        .select(`
          id, roll_number, registration_number, semester, technology, batch, batch_id, section_id, session_id,
          profile:profiles!students_profile_id_fkey(full_name, email)
        `)
        .or('is_deleted.eq.false,is_deleted.is.null');

      let termEnrQ = supabase
        .from('student_term_enrollments')
        .select('student_id, technology_code, semester, session_id, batch_id, section_id, status')
        .eq('status', 'active');

      const subjEnrQ = supabase
        .from('student_subject_enrollments')
        .select('student_id, subject_id, semester, status');

      let attQ = supabase
        .from('attendance')
        .select(`
          id, student_id, subject_id, routine_id, technology_code, semester, date, status, remarks,
          student:students(id, roll_number, semester, technology, profile:profiles!students_profile_id_fkey(full_name)),
          subject:subjects(id, code, name)
        `);

      let asgQ = supabase
        .from('academic_assignments')
        .select(`
          id, teacher_assignment_id, teacher_id, subject_id, technology_code, semester,
          session_id, batch_id, batch_code, section_id, title, max_marks, due_at, published_at, created_at, status,
          subject:subjects(id, code, name)
        `)
        .in('status', ['published', 'closed']);

      const subQ = supabase
        .from('assignment_submissions')
        .select('id, assignment_id, student_id, status, is_late, marks_obtained, submitted_at');

      let marksQ = supabase
        .from('assessment_marks')
        .select(`
          id, student_id, subject_id, semester, teacher_id, sheet_id,
          tc_attendance, tc_class_test, tc_quiz, tc_midterm, tc_assignment,
          pc_attendance, pc_oral, pc_homework, pc_behavior, pc_job, pc_report,
          theory_exam_marks, practical_exam_marks, extra_component_marks, workflow_status, is_released,
          subject:subjects(id, code, name, technology),
          student:students(id, technology, semester)
        `);

      let sheetsQ = supabase
        .from('assessment_sheets')
        .select('id, teacher_assignment_id, teacher_id, subject_id, technology_code, semester, blueprint_id, workflow_status, is_released');

      let taQ = supabase
        .from('teacher_attendance')
        .select('id, teacher_id, routine_id, date, punctuality_score, status');

      if (isTeacher && teacherId) {
        allocQ = allocQ.eq('teacher_id', teacherId);
        routinesQ = routinesQ.eq('teacher_id', teacherId);
        asgQ = asgQ.eq('teacher_id', teacherId);
        sheetsQ = sheetsQ.eq('teacher_id', teacherId);
        taQ = taQ.eq('teacher_id', teacherId);
      } else if (isHod && hodDepartmentCode) {
        allocQ = allocQ.eq('technology_code', hodDepartmentCode);
        routinesQ = routinesQ.eq('technology_code', hodDepartmentCode);
        studentsQ = studentsQ.eq('technology', hodDepartmentCode);
        termEnrQ = termEnrQ.eq('technology_code', hodDepartmentCode);
        attQ = attQ.eq('technology_code', hodDepartmentCode);
        asgQ = asgQ.eq('technology_code', hodDepartmentCode);
        sheetsQ = sheetsQ.eq('technology_code', hodDepartmentCode);
      }

      // Execute queries in compact batches to avoid saturating Neon Data API connection pooling
      const [allocRes, routinesRes, studentsRes, termEnrRes, subjEnrRes, attRes] =
        await Promise.all([allocQ, routinesQ, studentsQ, termEnrQ, subjEnrQ, attQ]);

      const [polRes, asgRes, subRes, marksRes, sheetsRes] = await Promise.all([
        supabase.from('attendance_policies').select('*').eq('is_active', true),
        asgQ,
        subQ,
        marksQ,
        sheetsQ,
      ]);

      const [bpRes, compRes, taRes, wdRes, holRes] = await Promise.all([
        supabase.from('assessment_blueprints').select('*').eq('is_active', true),
        supabase.from('assessment_blueprint_components').select('*').order('sort_order'),
        taQ,
        supabase.from('academic_working_days').select('day_of_week, day_name, is_working_day'),
        supabase.from('academic_holidays').select('holiday_date, title, is_active').eq('is_active', true),
      ]);

      const errs = [
        allocRes.error,
        routinesRes.error,
        studentsRes.error,
        termEnrRes.error,
        subjEnrRes.error,
        attRes.error,
        polRes.error,
        asgRes.error,
        subRes.error,
        marksRes.error,
        sheetsRes.error,
        bpRes.error,
        compRes.error,
        taRes.error,
        wdRes.error,
        holRes.error,
      ].filter(Boolean);
      if (errs.length > 0) {
        throw errs[0];
      }

      const compMap = new Map<string, AssessmentBlueprintComponent[]>();
      for (const c of compRes.data || []) {
        const list = compMap.get(c.blueprint_id) || [];
        list.push({
          id: c.id,
          blueprint_id: c.blueprint_id,
          component_key: c.component_key,
          label: c.label,
          category: c.category as AssessmentCategory,
          max_marks: Number(c.max_marks),
          weight_percentage: Number(c.weight_percentage),
          source_type: c.source_type as AssessmentSourceType,
          sort_order: Number(c.sort_order),
          is_active: Boolean(c.is_active),
        });
        compMap.set(c.blueprint_id, list);
      }

      const blueprints: AssessmentBlueprint[] = (bpRes.data || []).map((b) => ({
        id: b.id,
        subject_id: b.subject_id,
        technology_code: b.technology_code,
        semester: b.semester,
        regulation_name: b.regulation_name,
        is_curriculum_verified: b.is_curriculum_verified,
        notes: b.notes,
        is_active: b.is_active,
        components: compMap.get(b.id) || [],
      }));

      setRaw({
        allocations: (allocRes.data || []) as unknown as ReportAllocationInput[],
        routines: (routinesRes.data || []) as unknown as ReportRoutineInput[],
        students: (studentsRes.data || []) as unknown as ReportStudentInput[],
        termEnrollments: (termEnrRes.data || []) as unknown as ReportTermEnrollmentInput[],
        subjectEnrollments: (subjEnrRes.data || []) as unknown as ReportSubjectEnrollmentInput[],
        attendance: (attRes.data || []) as unknown as AttendanceReportInputRecord[],
        policies: (polRes.data || []) as unknown as AttendancePolicyConfig[],
        assignments: (asgRes.data || []) as unknown as ReportAssignmentInput[],
        submissions: (subRes.data || []) as unknown as ReportSubmissionInput[],
        marks: (marksRes.data || []) as unknown as ReportAssessmentMarkInput[],
        sheets: (sheetsRes.data || []) as unknown as ReportAssessmentSheetInput[],
        blueprints,
        teacherAttendance: (taRes.data || []) as unknown as ReportTeacherAttendanceInput[],
        workingDays: wdRes.data || [],
        holidays: holRes.data || [],
      });
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load academic analytics');
    } finally {
      setLoading(false);
    }
  }, [role, teacherId, hodDepartmentCode, isTeacher, isHod]);

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  useLiveSync(
    ['marks', 'attendance', 'coursework', 'routines', 'assignments', 'students', 'teachers'],
    fetchAllData,
    { enabled: Boolean(role) && (isAdmin || Boolean(teacherId) || Boolean(hodDepartmentCode)) },
  );

  const filterOptions = useMemo(() => {
    const batches = new Set<string>();
    for (const s of raw.students) {
      if (s.batch) batches.add(s.batch);
    }
    for (const a of raw.allocations) {
      const code = a.batch_ref?.batch_code || a.batch;
      if (code) batches.add(code);
    }

    const subjectsMap = new Map<string, { id: string; code: string; name: string }>();
    for (const a of raw.allocations) {
      if (a.subject) subjectsMap.set(a.subject.id, a.subject);
    }
    for (const r of raw.routines) {
      if (r.subject) subjectsMap.set(r.subject.id, r.subject);
    }

    const teachersMap = new Map<string, { id: string; name: string }>();
    for (const a of raw.allocations) {
      if (a.teacher) {
        teachersMap.set(a.teacher.id, {
          id: a.teacher.id,
          name: a.teacher.profile?.full_name || a.teacher.employee_id || 'Teacher',
        });
      }
    }
    for (const r of raw.routines) {
      if (r.teacher) {
        teachersMap.set(r.teacher.id, {
          id: r.teacher.id,
          name: r.teacher.profile?.full_name || r.teacher.employee_id || 'Teacher',
        });
      }
    }

    return {
      batches: Array.from(batches).sort(),
      subjects: Array.from(subjectsMap.values()).sort((a, b) => a.code.localeCompare(b.code)),
      teachers: Array.from(teachersMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }, [raw]);

  const computed = useMemo(() => {
    const activeTeacherFilter = isTeacher ? teacherId || 'all' : filters.teacherId;
    const semFilter = filters.semester !== 'all' ? Number(filters.semester) : null;
    const deptFilter =
      isHod && hodDepartmentCode
        ? hodDepartmentCode
        : filters.department !== 'all'
          ? filters.department
          : null;
    const batchFilter = filters.batch !== 'all' ? filters.batch : null;
    const subjFilter = filters.subjectId !== 'all' ? filters.subjectId : null;

    const filteredAllocations = raw.allocations.filter((a) => {
      if (deptFilter && a.technology_code !== deptFilter) return false;
      if (semFilter !== null && a.semester !== semFilter) return false;
      if (subjFilter && a.subject_id !== subjFilter) return false;
      if (activeTeacherFilter !== 'all' && a.teacher_id !== activeTeacherFilter) return false;
      const allocBatch = a.batch_ref?.batch_code || a.batch;
      if (batchFilter && allocBatch && allocBatch !== batchFilter) return false;
      return true;
    });

    const filteredRoutines = raw.routines.filter((r) => {
      if (deptFilter && r.technology_code !== deptFilter) return false;
      if (semFilter !== null && r.semester !== semFilter) return false;
      if (subjFilter && r.subject_id !== subjFilter) return false;
      if (activeTeacherFilter !== 'all' && r.teacher_id !== activeTeacherFilter) return false;
      if (batchFilter && r.batch_id && r.batch_id !== batchFilter) return false;
      return true;
    });

    // Determine eligible studentIds if filtered by subject/teacher cohort
    const filteredStudents = raw.students.filter((st) => {
      if (deptFilter && st.technology !== deptFilter) return false;
      if (semFilter !== null && Number(st.semester) !== semFilter) return false;
      if (batchFilter && st.batch !== batchFilter) return false;
      if (subjFilter || (activeTeacherFilter !== 'all' && !isTeacher)) {
        const matchesCohort = filteredAllocations.some(
          (a) =>
            a.technology_code === st.technology &&
            a.semester === Number(st.semester) &&
            (!a.batch_id || !st.batch_id || a.batch_id === st.batch_id) &&
            (!a.section_id || !st.section_id || a.section_id === st.section_id),
        );
        if (!matchesCohort && filteredAllocations.length > 0) return false;
      }
      return true;
    });
    const studentIdSet = new Set(filteredStudents.map((s) => s.id));

    const filteredAttendance = raw.attendance.filter((att) => {
      const tech = att.technology_code || att.student?.technology || null;
      const sem = att.semester ?? att.student?.semester ?? null;
      if (deptFilter && tech !== deptFilter) return false;
      if (semFilter !== null && sem !== semFilter) return false;
      if (subjFilter && att.subject_id !== subjFilter) return false;
      if (filters.dateFrom && att.date < filters.dateFrom) return false;
      if (filters.dateTo && att.date > filters.dateTo) return false;
      if (batchFilter && !studentIdSet.has(att.student_id)) return false;
      if (activeTeacherFilter !== 'all' && !isTeacher) {
        const subjectIdsForTeacher = new Set(filteredAllocations.map((a) => a.subject_id));
        if (subjectIdsForTeacher.size > 0 && !subjectIdsForTeacher.has(att.subject_id)) return false;
      }
      return true;
    });

    const filteredAssignments = raw.assignments.filter((asg) => {
      if (deptFilter && asg.technology_code !== deptFilter) return false;
      if (semFilter !== null && asg.semester !== semFilter) return false;
      if (batchFilter && asg.batch_code && asg.batch_code !== batchFilter) return false;
      if (subjFilter && asg.subject_id !== subjFilter) return false;
      if (activeTeacherFilter !== 'all' && asg.teacher_id !== activeTeacherFilter) return false;
      const dueDate = (asg.due_at || '').slice(0, 10);
      const activeFrom = (asg.published_at || asg.created_at || asg.due_at || '').slice(0, 10);
      if (filters.dateFrom && dueDate && dueDate < filters.dateFrom) return false;
      if (filters.dateTo && activeFrom && activeFrom > filters.dateTo) return false;
      return true;
    });
    const asgIdSet = new Set(filteredAssignments.map((a) => a.id));
    const filteredSubmissions = raw.submissions.filter(
      (s) => asgIdSet.has(s.assignment_id) && (!batchFilter || studentIdSet.has(s.student_id)),
    );

    const filteredSheets = raw.sheets.filter((sh) => {
      if (deptFilter && sh.technology_code !== deptFilter) return false;
      if (semFilter !== null && sh.semester !== semFilter) return false;
      if (subjFilter && sh.subject_id !== subjFilter) return false;
      if (activeTeacherFilter !== 'all' && sh.teacher_id !== activeTeacherFilter) return false;
      return true;
    });

    const filteredMarks = raw.marks.filter((m) => {
      const tech = m.subject?.technology || m.student?.technology || null;
      if (deptFilter && tech && tech !== deptFilter) return false;
      if (semFilter !== null && m.semester !== semFilter) return false;
      if (subjFilter && m.subject_id !== subjFilter) return false;
      if (batchFilter && !studentIdSet.has(m.student_id)) return false;
      if (activeTeacherFilter !== 'all' && m.teacher_id && m.teacher_id !== activeTeacherFilter) return false;
      return true;
    });

    const dailyAttendanceSummary = buildDailyAttendanceSummary(filteredAttendance, raw.policies);
    const monthlyAttendanceSummary = buildMonthlyAttendanceReport(filteredAttendance, raw.policies);
    const studentAttendanceSummary = buildStudentAttendanceReport(filteredAttendance, raw.policies);
    const subjectAttendanceSummary = buildSubjectAttendanceReport(filteredAttendance, raw.policies);
    const dailyExportRows: DailyReportExportRow[] = filteredAttendance.map((r) => ({
      rollNumber: r.student?.roll_number || '—',
      studentName: r.student?.profile?.full_name || 'Student',
      subjectCode: r.subject?.code || '',
      subjectName: r.subject?.name || 'Subject',
      status: r.status,
      remarks: r.remarks || '',
    }));

    const assignmentCompletionRows = buildAssignmentCompletionReport(
      filteredAssignments,
      filteredSubmissions,
      raw.termEnrollments,
      raw.subjectEnrollments,
    );

    const studentPerformanceRows = buildStudentPerformanceAndRiskReport({
      students: filteredStudents,
      attendanceRecords: filteredAttendance,
      policies: raw.policies,
      assignments: filteredAssignments,
      submissions: filteredSubmissions,
      termEnrollments: raw.termEnrollments,
      subjectEnrollments: raw.subjectEnrollments,
      assessmentMarks: filteredMarks,
      sheets: filteredSheets,
      blueprints: raw.blueprints,
      marksRiskThresholdPct: filters.marksRiskThresholdPct,
    });

    const subjectPerformanceRows = buildSubjectPerformanceReport({
      allocations: filteredAllocations,
      attendanceRecords: filteredAttendance,
      policies: raw.policies,
      assignmentRows: assignmentCompletionRows,
      assessmentMarks: filteredMarks,
      sheets: filteredSheets,
      blueprints: raw.blueprints,
    });

    const workloadRows = buildTeachingWorkloadAndCompletionReport({
      allocations: filteredAllocations,
      routines: filteredRoutines,
      teacherAttendanceRecords: raw.teacherAttendance.filter((ta) =>
        activeTeacherFilter !== 'all' ? ta.teacher_id === activeTeacherFilter : true,
      ),
      studentAttendanceRecords: filteredAttendance,
      workingDays: raw.workingDays,
      holidays: raw.holidays,
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
    });

    const strugglingStudents = studentPerformanceRows.filter((s) => s.isStruggling);

    return {
      filteredAllocations,
      filteredRoutines,
      dailyAttendanceSummary,
      monthlyAttendanceSummary,
      studentAttendanceSummary,
      subjectAttendanceSummary,
      dailyExportRows,
      assignmentCompletionRows,
      studentPerformanceRows,
      strugglingStudents,
      subjectPerformanceRows,
      workloadRows,
      filteredAttendanceCount: filteredAttendance.length,
    };
  }, [raw, filters, isAdmin, isHod, isTeacher, teacherId, hodDepartmentCode]);

  return {
    loading,
    error,
    filterOptions,
    ...computed,
    refetch: fetchAllData,
  };
};
