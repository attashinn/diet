import { describe, expect, it } from 'vitest';
import {
  computeFacultyWorkloadSummary,
  filterDepartmentTeachers,
  resolveDepartmentCode,
  summarizeAssessmentSheetsStatus,
  summarizeRoutineWorkflowStatus,
} from './hod-portal-utils';

describe('hod-portal-utils', () => {
  const techs = [
    { code: '85', name: 'Computer Science & Technology' },
    { code: '64', name: 'Civil Technology' },
  ];

  it('resolves department code cleanly from code or name', () => {
    expect(resolveDepartmentCode('85', 'Civil Technology', techs)).toBe('85');
    expect(resolveDepartmentCode(null, 'Computer Science & Technology', techs)).toBe('85');
    expect(resolveDepartmentCode(null, 'Civil Technology', techs)).toBe('64');
  });

  it('computes department faculty workload excluding cancelled routines', () => {
    const teachers = [
      {
        id: 't1',
        department_code: '85',
        designation: 'Instructor',
        system_role: 'hod',
        profile: { full_name: 'HOD One', email: 'hod@diet.edu' },
      },
      {
        id: 't2',
        department_code: '64',
        designation: 'Lecturer',
        system_role: 'teacher',
        profile: { full_name: 'Civil Faculty', email: 'civil@diet.edu' },
      },
    ];
    const assignments = [
      { id: 'a1', teacher_id: 't1', subject_id: 's1', technology_code: '85', semester: 1, is_active: true },
      { id: 'a2', teacher_id: 't1', subject_id: 's2', technology_code: '85', semester: 2, is_active: true },
      { id: 'a3', teacher_id: 't2', subject_id: 's3', technology_code: '64', semester: 1, is_active: true },
    ];
    const routines = [
      { id: 'r1', teacher_id: 't1', technology_code: '85', start_time: '09:00:00', end_time: '09:45:00', status: 'published' },
      { id: 'r2', teacher_id: 't1', technology_code: '85', start_time: '10:30:00', end_time: '11:15:00', status: 'cancelled' },
    ];

    const summary = computeFacultyWorkloadSummary(teachers, assignments, routines, '85', techs);
    expect(summary).toHaveLength(1);
    expect(summary[0]).toMatchObject({
      teacherId: 't1',
      activeAllocations: 2,
      distinctSubjects: 2,
      scheduledClassesPerWeek: 1,
      weeklyMinutes: 45,
    });
  });

  it('filters department teachers by department or cross-department active allocations', () => {
    const teachers = [
      { id: 't1', department_code: '85' },
      { id: 't2', department_code: '64' },
      { id: 't3', department_code: '67' },
    ];
    const assignments = [
      { id: 'a1', teacher_id: 't2', subject_id: 's1', technology_code: '85', semester: 1, is_active: true },
    ];
    const filtered = filterDepartmentTeachers(teachers, '85', assignments, techs);
    expect(filtered.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('summarizes assessment sheets and routine workflow states accurately', () => {
    expect(
      summarizeAssessmentSheetsStatus([
        { workflow_status: 'draft', is_released: false },
        { workflow_status: 'submitted', is_released: false },
        { workflow_status: 'reviewed', is_released: false },
        { workflow_status: 'locked', is_released: true },
      ]),
    ).toEqual({
      draft: 1,
      submitted: 1,
      reviewed: 1,
      locked: 1,
      released: 1,
      total: 4,
    });

    expect(
      summarizeRoutineWorkflowStatus([
        { status: 'draft', is_active: true },
        { status: 'pending_approval', is_active: true },
        { status: 'revision_requested', is_active: true },
        { status: 'published', is_active: true },
        { status: 'cancelled', is_active: true },
        { status: 'published', is_active: false },
      ]),
    ).toEqual({
      draft: 1,
      pending_approval: 1,
      revision_requested: 1,
      published: 1,
      cancelled: 1,
      total: 5,
    });
  });
});
