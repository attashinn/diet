import { describe, expect, it } from 'vitest';
import {
  buildContiguousPeriodBlocks,
  generateTimetable,
  validateTimetableSlots,
  type AllocationInput,
  type ClassPeriodInput,
  type ClassroomRecord,
  type CohortTarget,
  type SubjectRequirementInput,
  type TeacherAvailabilityRecord,
  type WorkingDayInput,
} from './timetable-generator';

const workingDays: WorkingDayInput[] = [
  { day_of_week: 0, day_name: 'Sunday', is_working_day: true, sort_order: 0 },
  { day_of_week: 1, day_name: 'Monday', is_working_day: true, sort_order: 1 },
  { day_of_week: 2, day_name: 'Tuesday', is_working_day: true, sort_order: 2 },
  { day_of_week: 3, day_name: 'Wednesday', is_working_day: true, sort_order: 3 },
  { day_of_week: 4, day_name: 'Thursday', is_working_day: true, sort_order: 4 },
  { day_of_week: 5, day_name: 'Friday', is_working_day: false, sort_order: 5 },
  { day_of_week: 6, day_name: 'Saturday', is_working_day: false, sort_order: 6 },
];

const periods: ClassPeriodInput[] = [
  { id: 'p1', period_number: 1, name: '1st Period', start_time: '09:00:00', end_time: '09:45:00', is_break: false, is_active: true },
  { id: 'p2', period_number: 2, name: '2nd Period', start_time: '09:45:00', end_time: '10:30:00', is_break: false, is_active: true },
  { id: 'p3', period_number: 3, name: '3rd Period', start_time: '10:30:00', end_time: '11:15:00', is_break: false, is_active: true },
  { id: 'p4', period_number: 4, name: '4th Period', start_time: '11:30:00', end_time: '12:15:00', is_break: false, is_active: true },
  { id: 'p5', period_number: 5, name: '5th Period', start_time: '12:15:00', end_time: '13:00:00', is_break: false, is_active: true },
  { id: 'p6', period_number: 6, name: '6th Period', start_time: '13:00:00', end_time: '13:45:00', is_break: false, is_active: true },
];

const classrooms: ClassroomRecord[] = [
  { id: 'r-cst-1', room_code: 'Room-301', name: 'CST Lecture 301', room_type: 'classroom', technology_code: '85', capacity: 60, is_active: true },
  { id: 'r-cst-2', room_code: 'Room-302', name: 'CST Lecture 302', room_type: 'classroom', technology_code: '85', capacity: 60, is_active: true },
  { id: 'r-lab-1', room_code: 'CST-Lab-1', name: 'Computer Lab 1', room_type: 'laboratory', technology_code: '85', capacity: 45, is_active: true },
  { id: 'r-lab-2', room_code: 'CST-Lab-2', name: 'Drawing & Hardware Lab', room_type: 'laboratory', technology_code: '85', capacity: 45, is_active: true },
  { id: 'r-shared', room_code: 'Hall-101', name: 'General Lecture Hall', room_type: 'shared', technology_code: null, capacity: 80, is_active: true },
];

describe('timetable-generator', () => {
  it('excludes lunch break transitions when building 2-period practical blocks', () => {
    const blocks = buildContiguousPeriodBlocks(periods, 2);
    expect(blocks.map((b) => `${b.startTime}-${b.endTime}`)).toEqual([
      '09:00-10:30',
      '09:45-11:15',
      '11:30-13:00',
      '12:15-13:45',
    ]);
  });

  it('generates a complete conflict-free weekly timetable across multiple sections and subjects with teacher availability', () => {
    const cohorts: CohortTarget[] = [
      {
        cohortKey: '85:1:b1:secA',
        technologyCode: '85',
        semester: 1,
        sessionId: 's1',
        batchUuid: 'b1',
        batchCode: '2026',
        sectionId: 'secA',
        sectionCode: 'A',
        label: 'Tech 85 • Sem 1 • Batch 2026 • Sec A',
        enrolledStudentCount: 35,
      },
      {
        cohortKey: '85:1:b1:secB',
        technologyCode: '85',
        semester: 1,
        sessionId: 's1',
        batchUuid: 'b1',
        batchCode: '2026',
        sectionId: 'secB',
        sectionCode: 'B',
        label: 'Tech 85 • Sem 1 • Batch 2026 • Sec B',
        enrolledStudentCount: 35,
      },
    ];

    const subjects: SubjectRequirementInput[] = [
      { id: 'sub1', code: '25711', name: 'Bangla-I', technology: '85', semester: 1, subject_type: 'theory', credit_theory: 2, credit_practical: 0, is_active: true },
      { id: 'sub2', code: '25712', name: 'English-I', technology: '85', semester: 1, subject_type: 'theory', credit_theory: 2, credit_practical: 0, is_active: true },
      { id: 'sub3', code: '25911', name: 'Mathematics-I', technology: '85', semester: 1, subject_type: 'both', credit_theory: 3, credit_practical: 1, is_active: true },
      { id: 'sub4', code: '28511', name: 'Computer Office App', technology: '85', semester: 1, subject_type: 'practical', credit_theory: 0, credit_practical: 2, is_active: true },
    ];

    const allocations: AllocationInput[] = [
      { id: 'a1', teacher_id: 't1', teacher_name: 'Prof. Bangla', subject_id: 'sub1', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secA', is_active: true },
      { id: 'a2', teacher_id: 't1', teacher_name: 'Prof. Bangla', subject_id: 'sub1', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secB', is_active: true },
      { id: 'a3', teacher_id: 't2', teacher_name: 'Prof. English', subject_id: 'sub2', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secA', is_active: true },
      { id: 'a4', teacher_id: 't2', teacher_name: 'Prof. English', subject_id: 'sub2', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secB', is_active: true },
      { id: 'a5', teacher_id: 't3', teacher_name: 'Prof. Math', subject_id: 'sub3', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secA', is_active: true },
      { id: 'a6', teacher_id: 't3', teacher_name: 'Prof. Math', subject_id: 'sub3', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secB', is_active: true },
      { id: 'a7', teacher_id: 't4', teacher_name: 'Engr. Lab', subject_id: 'sub4', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secA', is_active: true },
      { id: 'a8', teacher_id: 't4', teacher_name: 'Engr. Lab', subject_id: 'sub4', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: 'secB', is_active: true },
    ];

    // Restrict t1 to morning windows only (09:00-11:15) on Sun/Mon/Tue
    const availability: TeacherAvailabilityRecord[] = [
      { id: 'av1', teacher_id: 't1', day_of_week: 0, start_time: '09:00', end_time: '11:15', is_available: true, is_active: true },
      { id: 'av2', teacher_id: 't1', day_of_week: 1, start_time: '09:00', end_time: '11:15', is_available: true, is_active: true },
      { id: 'av3', teacher_id: 't1', day_of_week: 2, start_time: '09:00', end_time: '11:15', is_available: true, is_active: true },
    ];

    const res = generateTimetable({
      scopeMode: 'department',
      cohorts,
      subjects,
      offerings: [],
      allocations,
      workingDays,
      periods,
      classrooms,
      teacherAvailability: availability,
      existingFixedRoutines: [],
    });

    expect(res.ok).toBe(true);
    expect(res.missingPrerequisites).toHaveLength(0);
    expect(res.unsatisfiableConstraints).toHaveLength(0);
    // Per section: (2 + 2 + 3) theory = 7 single slots, (1*2 + 2*2) = 6 practical periods = 3 two-period blocks -> 10 slots per section = 20 slots = 26 periods total
    expect(res.summary.requiredPeriods).toBe(26);
    expect(res.summary.scheduledPeriods).toBe(26);
    expect(res.slots).toHaveLength(20);

    // Every t1 slot respects morning Sun-Tue availability
    const t1Slots = res.slots.filter((s) => s.teacherId === 't1');
    expect(t1Slots).toHaveLength(4);
    for (const s of t1Slots) {
      expect([0, 1, 2]).toContain(s.dayOfWeek);
      expect(s.endTime <= '11:15').toBe(true);
    }

    // Zero hard conflicts across entire generated timetable
    const validation = validateTimetableSlots(res.slots, {
      workingDays,
      classrooms,
      teacherAvailability: availability,
      existingFixedRoutines: [],
    });
    expect(validation.valid).toBe(true);
    expect(validation.conflicts).toHaveLength(0);
  });

  it('reports missing prerequisites instead of silently skipping unallocated subjects or inventing rooms', () => {
    const cohorts: CohortTarget[] = [
      {
        cohortKey: '85:1:b1:whole',
        technologyCode: '85',
        semester: 1,
        sessionId: 's1',
        batchUuid: 'b1',
        batchCode: '2026',
        sectionId: null,
        label: 'Tech 85 • Sem 1 • Batch 2026',
        enrolledStudentCount: 30,
      },
    ];

    const subjects: SubjectRequirementInput[] = [
      { id: 'sub1', code: '25711', name: 'Bangla-I', technology: '85', semester: 1, subject_type: 'theory', credit_theory: 2, credit_practical: 0, is_active: true },
      { id: 'sub4', code: '28511', name: 'Office App', technology: '85', semester: 1, subject_type: 'practical', credit_theory: 0, credit_practical: 2, is_active: true },
    ];

    // Allocate sub1 only; leave sub4 unallocated AND omit all laboratories
    const allocations: AllocationInput[] = [
      { id: 'a1', teacher_id: 't1', teacher_name: 'Prof. Bangla', subject_id: 'sub1', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: null, is_active: true },
    ];

    const res = generateTimetable({
      scopeMode: 'single_cohort',
      cohorts,
      subjects,
      offerings: [],
      allocations,
      workingDays,
      periods,
      classrooms: [],
      teacherAvailability: [],
      existingFixedRoutines: [],
      options: { requireExplicitAvailability: true },
    });

    expect(res.ok).toBe(false);
    expect(res.slots).toHaveLength(0);
    const codes = res.missingPrerequisites.map((p) => p.code);
    expect(codes).toContain('NO_CLASSROOMS_CONFIGURED');
    expect(codes).toContain('UNALLOCATED_SUBJECT');
    expect(codes).toContain('MISSING_TEACHER_AVAILABILITY');
  });

  it('reports unsatisfiable constraints when teacher availability conflicts or group capacity is exceeded', () => {
    const cohorts: CohortTarget[] = [
      {
        cohortKey: '85:1:b1:whole',
        technologyCode: '85',
        semester: 1,
        sessionId: 's1',
        batchUuid: 'b1',
        batchCode: '2026',
        sectionId: null,
        label: 'Tech 85 • Sem 1 • Batch 2026',
        enrolledStudentCount: 25,
      },
    ];

    const subjects: SubjectRequirementInput[] = [
      { id: 'sub1', code: '25711', name: 'Bangla-I', technology: '85', semester: 1, subject_type: 'theory', credit_theory: 3, credit_practical: 0, is_active: true },
    ];

    const allocations: AllocationInput[] = [
      { id: 'a1', teacher_id: 't1', teacher_name: 'Prof. Bangla', subject_id: 'sub1', technology_code: '85', semester: 1, session_id: 's1', batch_id: 'b1', section_id: null, is_active: true },
    ];

    // Teacher is ONLY available for 1 period on Sunday, but needs 3 periods/week!
    const availability: TeacherAvailabilityRecord[] = [
      { id: 'av1', teacher_id: 't1', day_of_week: 0, start_time: '09:00', end_time: '09:45', is_available: true, is_active: true },
    ];

    const res = generateTimetable({
      scopeMode: 'single_cohort',
      cohorts,
      subjects,
      offerings: [],
      allocations,
      workingDays,
      periods,
      classrooms,
      teacherAvailability: availability,
      existingFixedRoutines: [],
    });

    expect(res.ok).toBe(false);
    expect(res.unsatisfiableConstraints.length).toBeGreaterThan(0);
    expect(res.unsatisfiableConstraints[0].code).toBe('TEACHER_WEEKLY_CAPACITY_EXCEEDED');
  });

  it('detects manual adjustment conflicts via validateTimetableSlots', () => {
    const slotA = {
      localId: '1',
      cohortKey: 'c1',
      cohortLabel: 'CST 1',
      teacherAssignmentId: 'a1',
      subjectOfferingId: null,
      sessionId: 's1',
      technologyCode: '85',
      semester: 1,
      batchUuid: 'b1',
      batchCode: '2026',
      sectionId: null,
      sectionCode: null,
      subjectId: 'sub1',
      subjectCode: '25711',
      subjectName: 'Bangla-I',
      teacherId: 't1',
      teacherName: 'Teacher 1',
      dayOfWeek: 0,
      dayName: 'Sunday',
      startTime: '09:00',
      endTime: '09:45',
      periodId: 'p1',
      periodLabel: '1st Period',
      periodIndices: [0],
      classType: 'theory' as const,
      periodSpan: 1,
      classroomId: 'r-cst-1',
      roomNumber: 'Room-301',
      roomName: 'CST Lecture 301',
    };

    const conflictingSlotB = {
      ...slotA,
      localId: '2',
      subjectId: 'sub2',
      subjectCode: '25712',
      subjectName: 'English-I',
    };

    const validation = validateTimetableSlots([slotA, conflictingSlotB], {
      workingDays,
      classrooms,
      teacherAvailability: [],
      existingFixedRoutines: [],
    });
    expect(validation.valid).toBe(false);
    expect(validation.conflicts.some((c) => c.code === 'TEACHER_CONFLICT_DRAFT')).toBe(true);
    expect(validation.conflicts.some((c) => c.code === 'ROOM_CONFLICT_DRAFT')).toBe(true);
    expect(validation.conflicts.some((c) => c.code === 'GROUP_CONFLICT_DRAFT')).toBe(true);
  });
});
