import { normalizeTechnologyCode } from '@/hooks/useSubjects';

export interface TechnologyRef {
  code: string;
  name: string;
  name_bn?: string | null;
}

export function resolveDepartmentCode(
  departmentCode?: string | null,
  departmentName?: string | null,
  technologies: TechnologyRef[] = [],
): string {
  if (departmentCode) {
    const norm = normalizeTechnologyCode(departmentCode);
    if (norm) return norm;
  }
  if (!departmentName) return '';
  const exact = technologies.find(
    (t) =>
      t.code === departmentName ||
      t.name.toLowerCase() === departmentName.toLowerCase() ||
      (t.name_bn && t.name_bn === departmentName),
  );
  if (exact) return exact.code;
  const normalized = normalizeTechnologyCode(departmentName);
  return normalized !== departmentName ? normalized : '';
}

export interface FacultyLike {
  id: string;
  employee_id?: string | null;
  designation?: string | null;
  department?: string | null;
  department_code?: string | null;
  system_role?: string | null;
  is_deleted?: boolean | null;
  profile?: {
    full_name?: string | null;
    email?: string | null;
  } | null;
}

export interface AssignmentWorkloadInput {
  id: string;
  teacher_id: string;
  subject_id: string;
  technology_code: string;
  semester: number;
  batch_id?: string | null;
  batch?: string | null;
  section_id?: string | null;
  is_active: boolean;
}

export interface RoutineWorkloadInput {
  id: string;
  teacher_id: string;
  teacher_assignment_id?: string | null;
  technology_code: string;
  start_time: string;
  end_time: string;
  status?: string | null;
  is_active?: boolean | null;
}

export interface FacultyWorkloadSummary {
  teacherId: string;
  teacherName: string;
  email: string;
  employeeId: string;
  designation: string;
  systemRole: string;
  departmentCode: string;
  activeAllocations: number;
  distinctSubjects: number;
  distinctCohorts: number;
  scheduledClassesPerWeek: number;
  weeklyMinutes: number;
}

function parseMinutes(hhmm: string): number {
  const parts = hhmm.split(':');
  const h = Number(parts[0] || 0);
  const m = Number(parts[1] || 0);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
}

export function computeFacultyWorkloadSummary(
  teachers: FacultyLike[],
  assignments: AssignmentWorkloadInput[],
  routines: RoutineWorkloadInput[],
  departmentCodeFilter?: string,
  technologies: TechnologyRef[] = [],
): FacultyWorkloadSummary[] {
  const activeAssignments = assignments.filter(
    (a) =>
      a.is_active &&
      (!departmentCodeFilter || normalizeTechnologyCode(a.technology_code) === departmentCodeFilter),
  );

  const activeRoutines = routines.filter(
    (r) =>
      r.is_active !== false &&
      r.status !== 'cancelled' &&
      (!departmentCodeFilter || normalizeTechnologyCode(r.technology_code) === departmentCodeFilter),
  );

  return teachers
    .filter((t) => !t.is_deleted)
    .map((teacher) => {
      const teacherAssigns = activeAssignments.filter((a) => a.teacher_id === teacher.id);
      const teacherRoutines = activeRoutines.filter((r) => r.teacher_id === teacher.id);
      const subjectSet = new Set(teacherAssigns.map((a) => a.subject_id));
      const cohortSet = new Set(
        teacherAssigns.map(
          (a) => `${a.semester}:${a.batch_id || a.batch || 'all'}:${a.section_id || 'all'}`,
        ),
      );
      const weeklyMinutes = teacherRoutines.reduce((sum, r) => {
        const diff = parseMinutes(r.end_time) - parseMinutes(r.start_time);
        return sum + (diff > 0 ? diff : 0);
      }, 0);

      const resolvedDept = resolveDepartmentCode(
        teacher.department_code,
        teacher.department,
        technologies,
      );

      return {
        teacherId: teacher.id,
        teacherName: teacher.profile?.full_name || 'Faculty',
        email: teacher.profile?.email || '',
        employeeId: teacher.employee_id || '—',
        designation: teacher.designation || 'Faculty',
        systemRole: teacher.system_role || 'teacher',
        departmentCode: resolvedDept,
        activeAllocations: teacherAssigns.length,
        distinctSubjects: subjectSet.size,
        distinctCohorts: cohortSet.size,
        scheduledClassesPerWeek: teacherRoutines.length,
        weeklyMinutes,
      };
    })
    .filter(
      (item) =>
        !departmentCodeFilter ||
        item.departmentCode === departmentCodeFilter ||
        item.activeAllocations > 0 ||
        item.scheduledClassesPerWeek > 0,
    )
    .sort((a, b) => b.activeAllocations - a.activeAllocations || a.teacherName.localeCompare(b.teacherName));
}

export function filterDepartmentTeachers<T extends FacultyLike>(
  teachers: T[],
  departmentCode: string,
  assignments: AssignmentWorkloadInput[],
  technologies: TechnologyRef[] = [],
): T[] {
  if (!departmentCode) return teachers;
  const allocatedTeacherIds = new Set(
    assignments
      .filter(
        (a) => a.is_active && normalizeTechnologyCode(a.technology_code) === departmentCode,
      )
      .map((a) => a.teacher_id),
  );

  return teachers.filter((teacher) => {
    if (teacher.is_deleted) return false;
    const tDept = resolveDepartmentCode(teacher.department_code, teacher.department, technologies);
    return tDept === departmentCode || allocatedTeacherIds.has(teacher.id);
  });
}

export interface SheetStatusLike {
  workflow_status: string;
  is_released?: boolean | null;
}

export interface AssessmentWorkflowCounts {
  draft: number;
  submitted: number;
  reviewed: number;
  locked: number;
  released: number;
  total: number;
}

export function summarizeAssessmentSheetsStatus(sheets: SheetStatusLike[]): AssessmentWorkflowCounts {
  const counts: AssessmentWorkflowCounts = {
    draft: 0,
    submitted: 0,
    reviewed: 0,
    locked: 0,
    released: 0,
    total: sheets.length,
  };
  for (const sheet of sheets) {
    if (sheet.is_released) counts.released += 1;
    if (sheet.workflow_status === 'submitted') counts.submitted += 1;
    else if (sheet.workflow_status === 'reviewed') counts.reviewed += 1;
    else if (sheet.workflow_status === 'locked') counts.locked += 1;
    else counts.draft += 1;
  }
  return counts;
}

export interface RoutineStatusCounts {
  draft: number;
  pending_approval: number;
  revision_requested: number;
  published: number;
  cancelled: number;
  total: number;
}

export function summarizeRoutineWorkflowStatus(
  routines: Array<{ status?: string | null; is_active?: boolean | null }>,
): RoutineStatusCounts {
  const counts: RoutineStatusCounts = {
    draft: 0,
    pending_approval: 0,
    revision_requested: 0,
    published: 0,
    cancelled: 0,
    total: 0,
  };

  for (const r of routines) {
    if (r.is_active === false) continue;
    counts.total += 1;
    if (r.status === 'published') counts.published += 1;
    else if (r.status === 'pending_approval') counts.pending_approval += 1;
    else if (r.status === 'revision_requested') counts.revision_requested += 1;
    else if (r.status === 'cancelled') counts.cancelled += 1;
    else counts.draft += 1;
  }

  return counts;
}
