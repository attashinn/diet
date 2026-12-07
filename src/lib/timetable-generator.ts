export type GenerationScopeMode = 'single_cohort' | 'department' | 'institution';

export interface ClassroomRecord {
  id: string;
  room_code: string;
  name: string;
  room_type: 'classroom' | 'laboratory' | 'shared';
  technology_code: string | null;
  capacity: number | null;
  building?: string | null;
  is_active: boolean;
}

export interface TeacherAvailabilityRecord {
  id: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_available: boolean;
  notes?: string | null;
  is_active: boolean;
}

export interface WorkingDayInput {
  day_of_week: number;
  day_name: string;
  is_working_day: boolean;
  sort_order: number;
}

export interface ClassPeriodInput {
  id: string;
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: boolean;
  is_active: boolean;
}

export interface CohortTarget {
  cohortKey: string;
  technologyCode: string;
  technologyName?: string;
  semester: number;
  sessionId: string | null;
  batchUuid: string | null;
  batchCode: string;
  sectionId: string | null;
  sectionCode?: string | null;
  label: string;
  enrolledStudentCount: number;
}

export interface SubjectRequirementInput {
  id: string;
  code: string;
  name: string;
  technology: string | null;
  semester: number;
  subject_type: string;
  credit_theory: number | null;
  credit_practical: number | null;
  weekly_theory_periods?: number | null;
  weekly_practical_periods?: number | null;
  practical_block_size?: number | null;
  is_active: boolean | null;
}

export interface OfferingRequirementInput {
  id: string;
  subject_id: string;
  session_id: string;
  technology_code: string;
  semester: number;
  batch_id: string | null;
  section_id: string | null;
  weekly_theory_periods?: number | null;
  weekly_practical_periods?: number | null;
  practical_block_size?: number | null;
  is_active: boolean;
}

export interface AllocationInput {
  id: string;
  teacher_id: string;
  teacher_name: string;
  subject_id: string;
  subject_offering_id?: string | null;
  technology_code: string;
  semester: number;
  session_id: string | null;
  batch_id: string | null;
  batch?: string | null;
  section_id: string | null;
  scope_all_sections?: boolean;
  is_active: boolean;
}

export interface ExistingRoutineObstacle {
  id: string;
  session_id: string | null;
  technology_code: string;
  semester: number;
  batch_id: string;
  batch_uuid: string | null;
  section_id: string | null;
  subject_id: string | null;
  teacher_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_number: string | null;
  classroom_id?: string | null;
  class_type: 'theory' | 'practical';
  status: 'draft' | 'published' | 'cancelled';
  is_active: boolean;
}

export interface DiagnosticIssue {
  code: string;
  severity: 'blocking' | 'warning';
  scopeLabel: string;
  message: string;
  details?: string;
}

export interface GeneratedSlotDraft {
  localId: string;
  cohortKey: string;
  cohortLabel: string;
  teacherAssignmentId: string;
  subjectOfferingId: string | null;
  sessionId: string | null;
  technologyCode: string;
  semester: number;
  batchUuid: string | null;
  batchCode: string;
  sectionId: string | null;
  sectionCode: string | null;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  dayOfWeek: number;
  dayName: string;
  startTime: string;
  endTime: string;
  periodId: string;
  periodLabel: string;
  periodIndices: number[];
  classType: 'theory' | 'practical';
  periodSpan: number;
  classroomId: string;
  roomNumber: string;
  roomName: string;
}

export interface TimetableGenerationSummary {
  cohortsEvaluated: number;
  subjectsEvaluated: number;
  requiredPeriods: number;
  scheduledPeriods: number;
  alreadyScheduledPeriods: number;
  totalSlotsCreated: number;
  unscheduledPeriods: number;
}

export interface TimetableGenerationResult {
  ok: boolean;
  missingPrerequisites: DiagnosticIssue[];
  unsatisfiableConstraints: DiagnosticIssue[];
  warnings: DiagnosticIssue[];
  slots: GeneratedSlotDraft[];
  summary: TimetableGenerationSummary;
}

export interface GenerateTimetableInput {
  scopeMode: GenerationScopeMode;
  cohorts: CohortTarget[];
  subjects: SubjectRequirementInput[];
  offerings: OfferingRequirementInput[];
  allocations: AllocationInput[];
  workingDays: WorkingDayInput[];
  periods: ClassPeriodInput[];
  classrooms: ClassroomRecord[];
  teacherAvailability: TeacherAvailabilityRecord[];
  existingFixedRoutines: ExistingRoutineObstacle[];
  options?: {
    requireExplicitAvailability?: boolean;
    maxSearchNodes?: number;
    seed?: number;
  };
}

interface PeriodBlockCandidate {
  startIdx: number;
  endIdx: number;
  span: number;
  periodId: string;
  periodLabel: string;
  startTime: string;
  endTime: string;
  startMin: number;
  endMin: number;
  indices: number[];
}

interface SchedulingUnit {
  unitId: string;
  unitIndex: number;
  cohort: CohortTarget;
  allocation: AllocationInput;
  offeringId: string | null;
  subject: SubjectRequirementInput;
  classType: 'theory' | 'practical';
  span: number;
  domain: PlacementCandidate[];
}

interface PlacementCandidate {
  dayOfWeek: number;
  dayName: string;
  block: PeriodBlockCandidate;
  room: ClassroomRecord;
  roomPriority: number;
}

export const toMinutes = (timeStr: string): number => {
  const parts = timeStr.slice(0, 5).split(':');
  return parseInt(parts[0] || '0', 10) * 60 + parseInt(parts[1] || '0', 10);
};

export const formatHHMM = (timeStr: string): string => timeStr.slice(0, 5);

export function cohortsConflict(
  a: { sessionId: string | null; technologyCode: string; semester: number; batchUuid: string | null; batchCode: string; sectionId: string | null },
  b: { sessionId: string | null; technologyCode: string; semester: number; batchUuid: string | null; batchCode: string; sectionId: string | null },
): boolean {
  if (a.technologyCode !== b.technologyCode || a.semester !== b.semester) return false;
  if (a.sessionId && b.sessionId && a.sessionId !== b.sessionId) return false;
  const sameBatch =
    (a.batchUuid && b.batchUuid && a.batchUuid === b.batchUuid) ||
    a.batchCode === b.batchCode;
  if (!sameBatch) return false;
  return a.sectionId === null || b.sectionId === null || a.sectionId === b.sectionId;
}

export function isRoomCompatible(
  room: ClassroomRecord,
  classType: 'theory' | 'practical',
  technologyCode: string,
  enrolledCount: number,
): boolean {
  if (!room.is_active) return false;
  if (classType === 'theory' && room.room_type === 'laboratory') return false;
  if (classType === 'practical' && room.room_type === 'classroom') return false;
  if (room.technology_code && room.technology_code !== technologyCode) return false;
  if (room.capacity !== null && enrolledCount > 0 && room.capacity < enrolledCount) return false;
  return true;
}

export function isTeacherAvailableForInterval(
  teacherId: string,
  dayOfWeek: number,
  startMin: number,
  endMin: number,
  availabilityRows: TeacherAvailabilityRecord[],
): boolean {
  const teacherRows = availabilityRows.filter((r) => r.is_active && r.teacher_id === teacherId);
  if (teacherRows.length === 0) return true;

  const allowWindows = teacherRows.filter((r) => r.is_available);
  const blockWindows = teacherRows.filter((r) => !r.is_available);

  for (const b of blockWindows) {
    if (b.day_of_week !== dayOfWeek) continue;
    const bStart = toMinutes(b.start_time);
    const bEnd = toMinutes(b.end_time);
    if (bStart < endMin && bEnd > startMin) {
      return false;
    }
  }

  if (allowWindows.length > 0) {
    const insideAllowed = allowWindows.some(
      (w) => w.day_of_week === dayOfWeek && toMinutes(w.start_time) <= startMin && endMin <= toMinutes(w.end_time),
    );
    if (!insideAllowed) return false;
  }

  return true;
}

export function buildContiguousPeriodBlocks(periods: ClassPeriodInput[], span: number): PeriodBlockCandidate[] {
  const sorted = periods
    .filter((p) => p.is_active)
    .sort((a, b) => a.period_number - b.period_number || toMinutes(a.start_time) - toMinutes(b.start_time));

  const instructional = sorted.filter((p) => !p.is_break);
  const breaks = sorted.filter((p) => p.is_break);
  const blocks: PeriodBlockCandidate[] = [];

  for (let i = 0; i <= instructional.length - span; i += 1) {
    const slice = instructional.slice(i, i + span);
    let contiguous = true;
    for (let j = 0; j < slice.length - 1; j += 1) {
      const curEnd = toMinutes(slice[j].end_time);
      const nextStart = toMinutes(slice[j + 1].start_time);
      // Break or large gap (> 5 min) breaks period contiguity
      if (nextStart - curEnd > 5) {
        contiguous = false;
        break;
      }
      const crossesBreak = breaks.some(
        (br) => toMinutes(br.start_time) >= curEnd && toMinutes(br.end_time) <= nextStart,
      );
      if (crossesBreak) {
        contiguous = false;
        break;
      }
    }

    if (!contiguous) continue;
    const first = slice[0];
    const last = slice[slice.length - 1];
    blocks.push({
      startIdx: i,
      endIdx: i + span - 1,
      span,
      periodId: first.id,
      periodLabel: span === 1 ? first.name : `${first.name}–${last.name}`,
      startTime: formatHHMM(first.start_time),
      endTime: formatHHMM(last.end_time),
      startMin: toMinutes(first.start_time),
      endMin: toMinutes(last.end_time),
      indices: slice.map((_, idx) => i + idx),
    });
  }

  return blocks;
}

export function computeCurriculumRequirement(
  subject: SubjectRequirementInput,
  offering?: OfferingRequirementInput | null,
): { theoryPeriods: number; practicalPeriods: number; blockSize: number } {
  const blockSize = offering?.practical_block_size ?? subject.practical_block_size ?? 2;
  const subType = (subject.subject_type || 'theory').toLowerCase();

  const rawTheory = offering?.weekly_theory_periods ?? subject.weekly_theory_periods ?? subject.credit_theory ?? 0;
  const theoryPeriods = subType === 'practical' ? 0 : Math.max(0, rawTheory);

  let practicalPeriods = 0;
  if (subType !== 'theory') {
    const explicitPractical = offering?.weekly_practical_periods ?? subject.weekly_practical_periods;
    if (explicitPractical !== undefined && explicitPractical !== null) {
      practicalPeriods = Math.max(0, explicitPractical);
    } else {
      const creditPractical = Math.max(0, subject.credit_practical ?? 0);
      practicalPeriods = creditPractical > 0 ? creditPractical * blockSize : 0;
    }
  }

  return { theoryPeriods, practicalPeriods, blockSize: Math.max(1, blockSize) };
}

function findAllocationForCohortSubject(
  cohort: CohortTarget,
  subjectId: string,
  allocations: AllocationInput[],
): AllocationInput | null {
  const candidates = allocations.filter((a) => {
    if (!a.is_active) return false;
    if (a.subject_id !== subjectId) return false;
    if (a.technology_code !== cohort.technologyCode || a.semester !== cohort.semester) return false;
    if (a.session_id && cohort.sessionId && a.session_id !== cohort.sessionId) return false;
    if (a.batch_id && cohort.batchUuid && a.batch_id !== cohort.batchUuid) return false;
    if (!a.batch_id && a.batch && cohort.batchCode && a.batch !== cohort.batchCode) return false;
    if (cohort.sectionId) {
      return a.section_id === cohort.sectionId || (a.section_id === null && a.scope_all_sections !== false);
    }
    return a.section_id === null;
  });

  if (candidates.length === 0) return null;
  // Prefer most-specific allocation (section-matched, then batch-matched, then session-matched)
  candidates.sort((a, b) => {
    const scoreA = (a.section_id ? 4 : 0) + (a.batch_id ? 2 : 0) + (a.session_id ? 1 : 0);
    const scoreB = (b.section_id ? 4 : 0) + (b.batch_id ? 2 : 0) + (b.session_id ? 1 : 0);
    return scoreB - scoreA;
  });
  return candidates[0];
}

function findOfferingForCohortSubject(
  cohort: CohortTarget,
  subjectId: string,
  offerings: OfferingRequirementInput[],
): OfferingRequirementInput | null {
  const candidates = offerings.filter((o) => {
    if (!o.is_active) return false;
    if (o.subject_id !== subjectId) return false;
    if (o.technology_code !== cohort.technologyCode || o.semester !== cohort.semester) return false;
    if (cohort.sessionId && o.session_id !== cohort.sessionId) return false;
    if (o.batch_id && cohort.batchUuid && o.batch_id !== cohort.batchUuid) return false;
    if (o.section_id && cohort.sectionId && o.section_id !== cohort.sectionId) return false;
    return true;
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const scoreA = (a.section_id ? 2 : 0) + (a.batch_id ? 1 : 0);
    const scoreB = (b.section_id ? 2 : 0) + (b.batch_id ? 1 : 0);
    return scoreB - scoreA;
  });
  return candidates[0];
}

export function generateTimetable(input: GenerateTimetableInput): TimetableGenerationResult {
  const missingPrerequisites: DiagnosticIssue[] = [];
  const unsatisfiableConstraints: DiagnosticIssue[] = [];
  const warnings: DiagnosticIssue[] = [];

  const activeWorkingDays = input.workingDays
    .filter((d) => d.is_working_day)
    .sort((a, b) => a.sort_order - b.sort_order);

  const instructionalPeriods = input.periods
    .filter((p) => p.is_active && !p.is_break)
    .sort((a, b) => a.period_number - b.period_number || toMinutes(a.start_time) - toMinutes(b.start_time));

  const activeClassrooms = input.classrooms.filter((r) => r.is_active);
  const fixedObstacles = input.existingFixedRoutines.filter(
    (r) => r.is_active !== false && r.status !== 'cancelled',
  );

  // 1. Institutional prerequisites
  if (activeWorkingDays.length === 0) {
    missingPrerequisites.push({
      code: 'NO_WORKING_DAYS',
      severity: 'blocking',
      scopeLabel: 'Institution Schedule',
      message: 'No working days are enabled in institutional configuration.',
    });
  }

  if (instructionalPeriods.length === 0) {
    missingPrerequisites.push({
      code: 'NO_INSTRUCTIONAL_PERIODS',
      severity: 'blocking',
      scopeLabel: 'Institution Schedule',
      message: 'No active instructional class periods are configured.',
    });
  }

  if (input.cohorts.length === 0) {
    missingPrerequisites.push({
      code: 'NO_ACTIVE_COHORTS',
      severity: 'blocking',
      scopeLabel: 'Target Scope',
      message: 'No active batches or sections exist for the selected scope.',
    });
  }

  if (activeClassrooms.length === 0) {
    missingPrerequisites.push({
      code: 'NO_CLASSROOMS_CONFIGURED',
      severity: 'blocking',
      scopeLabel: 'Classrooms & Labs',
      message: 'No active classrooms or laboratories are configured in Neon.',
    });
  }

  const singleBlocks = instructionalPeriods.length > 0 ? buildContiguousPeriodBlocks(input.periods, 1) : [];
  const contiguousBlockCache = new Map<number, PeriodBlockCandidate[]>();
  const getBlocksForSpan = (span: number) => {
    if (span === 1) return singleBlocks;
    if (!contiguousBlockCache.has(span)) {
      contiguousBlockCache.set(span, buildContiguousPeriodBlocks(input.periods, span));
    }
    return contiguousBlockCache.get(span)!;
  };

  // Pre-build units & check cohort/subject/room/availability prerequisites without silent skipping
  const units: SchedulingUnit[] = [];
  let unitCounter = 0;
  let subjectsEvaluated = 0;
  let requiredPeriods = 0;
  let alreadyScheduledPeriods = 0;
  const teachersChecked = new Set<string>();
  const weeklySlotCapacityPerCohort = activeWorkingDays.length * instructionalPeriods.length;

  for (const cohort of input.cohorts) {
    // Active curriculum subjects matching (technology, semester) OR explicit cohort offerings
    const curriculumSubs = input.subjects.filter(
      (s) =>
        s.is_active !== false &&
        (s.technology || '') === cohort.technologyCode &&
        s.semester === cohort.semester,
    );
    const cohortOfferings = input.offerings.filter(
      (o) =>
        o.is_active &&
        o.technology_code === cohort.technologyCode &&
        o.semester === cohort.semester &&
        (!cohort.sessionId || o.session_id === cohort.sessionId) &&
        (!o.batch_id || o.batch_id === cohort.batchUuid) &&
        (!o.section_id || !cohort.sectionId || o.section_id === cohort.sectionId),
    );

    const subjectMap = new Map<string, SubjectRequirementInput>();
    for (const s of curriculumSubs) subjectMap.set(s.id, s);
    for (const off of cohortOfferings) {
      if (!subjectMap.has(off.subject_id)) {
        const sub = input.subjects.find((s) => s.id === off.subject_id && s.is_active !== false);
        if (sub) subjectMap.set(sub.id, sub);
      }
    }

    if (subjectMap.size === 0) {
      missingPrerequisites.push({
        code: 'NO_CURRICULUM_SUBJECTS',
        severity: 'blocking',
        scopeLabel: cohort.label,
        message: `No active curriculum subjects found for ${cohort.label}.`,
      });
      continue;
    }

    let cohortRemainingPeriods = 0;
    let cohortNeedsTheoryRoom = false;
    let cohortNeedsPracticalRoom = false;

    for (const subject of subjectMap.values()) {
      subjectsEvaluated += 1;
      const offering = findOfferingForCohortSubject(cohort, subject.id, input.offerings);
      const alloc = findAllocationForCohortSubject(cohort, subject.id, input.allocations);

      if (!alloc) {
        missingPrerequisites.push({
          code: 'UNALLOCATED_SUBJECT',
          severity: 'blocking',
          scopeLabel: cohort.label,
          message: `Missing teacher allocation for ${subject.code} (${subject.name}) in ${cohort.label}.`,
        });
        continue;
      }

      const { theoryPeriods, practicalPeriods, blockSize } = computeCurriculumRequirement(subject, offering);
      if (theoryPeriods === 0 && practicalPeriods === 0) {
        missingPrerequisites.push({
          code: 'MISSING_CURRICULUM_REQUIREMENTS',
          severity: 'blocking',
          scopeLabel: cohort.label,
          message: `Subject ${subject.code} (${subject.name}) has 0 theory and 0 practical periods configured.`,
        });
        continue;
      }

      requiredPeriods += theoryPeriods + practicalPeriods;

      // Instructor availability prerequisites check (once per teacher)
      if (!teachersChecked.has(alloc.teacher_id)) {
        teachersChecked.add(alloc.teacher_id);
        const teacherAvailRows = input.teacherAvailability.filter(
          (a) => a.is_active && a.teacher_id === alloc.teacher_id,
        );
        if (teacherAvailRows.length === 0) {
          if (input.options?.requireExplicitAvailability) {
            missingPrerequisites.push({
              code: 'MISSING_TEACHER_AVAILABILITY',
              severity: 'blocking',
              scopeLabel: alloc.teacher_name,
              message: `Missing availability schedule for instructor ${alloc.teacher_name}.`,
            });
          } else {
            warnings.push({
              code: 'DEFAULT_TEACHER_AVAILABILITY',
              severity: 'warning',
              scopeLabel: alloc.teacher_name,
              message: `Using working-day default availability for ${alloc.teacher_name} (no custom windows set).`,
            });
          }
        } else if (activeWorkingDays.length > 0 && instructionalPeriods.length > 0) {
          const anySlotAvailable = activeWorkingDays.some((d) =>
            singleBlocks.some((b) =>
              isTeacherAvailableForInterval(
                alloc.teacher_id,
                d.day_of_week,
                b.startMin,
                b.endMin,
                teacherAvailRows,
              ),
            ),
          );
          if (!anySlotAvailable) {
            unsatisfiableConstraints.push({
              code: 'NO_AVAILABLE_TEACHER_WINDOWS',
              severity: 'blocking',
              scopeLabel: alloc.teacher_name,
              message: `Instructor ${alloc.teacher_name} has zero available periods overlapping working days and institutional periods.`,
            });
          }
        }
      }

      // Count fixed already-scheduled published/preserved slots for this cohort + subject
      const matchingFixed = fixedObstacles.filter(
        (obs) =>
          obs.subject_id === subject.id &&
          cohortsConflict(
            {
              sessionId: cohort.sessionId,
              technologyCode: cohort.technologyCode,
              semester: cohort.semester,
              batchUuid: cohort.batchUuid,
              batchCode: cohort.batchCode,
              sectionId: cohort.sectionId,
            },
            {
              sessionId: obs.session_id,
              technologyCode: obs.technology_code,
              semester: obs.semester,
              batchUuid: obs.batch_uuid,
              batchCode: obs.batch_id,
              sectionId: obs.section_id,
            },
          ),
      );

      let fixedTheoryPeriods = 0;
      let fixedPracticalPeriods = 0;
      for (const f of matchingFixed) {
        const coveredPeriods = instructionalPeriods.filter(
          (p) => toMinutes(p.start_time) < toMinutes(f.end_time) && toMinutes(p.end_time) > toMinutes(f.start_time),
        ).length || 1;
        if (f.class_type === 'practical') fixedPracticalPeriods += coveredPeriods;
        else fixedTheoryPeriods += coveredPeriods;
      }

      const remainingTheory = Math.max(0, theoryPeriods - fixedTheoryPeriods);
      const remainingPractical = Math.max(0, practicalPeriods - fixedPracticalPeriods);
      alreadyScheduledPeriods +=
        Math.min(theoryPeriods, fixedTheoryPeriods) + Math.min(practicalPeriods, fixedPracticalPeriods);

      if (remainingTheory > 0) cohortNeedsTheoryRoom = true;
      if (remainingPractical > 0) cohortNeedsPracticalRoom = true;
      cohortRemainingPeriods += remainingTheory + remainingPractical;

      for (let t = 0; t < remainingTheory; t += 1) {
        unitCounter += 1;
        units.push({
          unitId: `${cohort.cohortKey}:${subject.id}:theory:${t + 1}`,
          unitIndex: unitCounter - 1,
          cohort,
          allocation: alloc,
          offeringId: offering?.id || alloc.subject_offering_id || null,
          subject,
          classType: 'theory',
          span: 1,
          domain: [],
        });
      }

      if (remainingPractical > 0) {
        let left = remainingPractical;
        let idx = 1;
        while (left > 0) {
          const sessionSpan = left >= blockSize ? blockSize : left;
          unitCounter += 1;
          units.push({
            unitId: `${cohort.cohortKey}:${subject.id}:practical:${idx}`,
            unitIndex: unitCounter - 1,
            cohort,
            allocation: alloc,
            offeringId: offering?.id || alloc.subject_offering_id || null,
            subject,
            classType: 'practical',
            span: sessionSpan,
            domain: [],
          });
          left -= sessionSpan;
          idx += 1;
        }
      }
    }

    if (cohortNeedsTheoryRoom && activeClassrooms.length > 0) {
      const compatibleTheoryRooms = activeClassrooms.filter((r) =>
        isRoomCompatible(r, 'theory', cohort.technologyCode, cohort.enrolledStudentCount),
      );
      if (compatibleTheoryRooms.length === 0) {
        missingPrerequisites.push({
          code: 'MISSING_THEORY_CLASSROOM',
          severity: 'blocking',
          scopeLabel: cohort.label,
          message: `No compatible active theory classroom available for ${cohort.label}${
            cohort.enrolledStudentCount > 0 ? ` (capacity >= ${cohort.enrolledStudentCount})` : ''
          }.`,
        });
      }
    }

    if (cohortNeedsPracticalRoom && activeClassrooms.length > 0) {
      const compatibleLabRooms = activeClassrooms.filter((r) =>
        isRoomCompatible(r, 'practical', cohort.technologyCode, cohort.enrolledStudentCount),
      );
      if (compatibleLabRooms.length === 0) {
        missingPrerequisites.push({
          code: 'MISSING_PRACTICAL_LABORATORY',
          severity: 'blocking',
          scopeLabel: cohort.label,
          message: `No compatible active practical laboratory available for ${cohort.label}${
            cohort.enrolledStudentCount > 0 ? ` (capacity >= ${cohort.enrolledStudentCount})` : ''
          }.`,
        });
      }
    }

    // Cohort weekly period capacity check (fixed occupied + remaining required <= weekly slots)
    if (weeklySlotCapacityPerCohort > 0) {
      const fixedBusyIndices = new Set<string>();
      for (const wd of activeWorkingDays) {
        for (let pi = 0; pi < instructionalPeriods.length; pi += 1) {
          const p = instructionalPeriods[pi];
          const pStart = toMinutes(p.start_time);
          const pEnd = toMinutes(p.end_time);
          const blocked = fixedObstacles.some(
            (obs) =>
              obs.day_of_week === wd.day_of_week &&
              toMinutes(obs.start_time) < pEnd &&
              toMinutes(obs.end_time) > pStart &&
              cohortsConflict(
                {
                  sessionId: cohort.sessionId,
                  technologyCode: cohort.technologyCode,
                  semester: cohort.semester,
                  batchUuid: cohort.batchUuid,
                  batchCode: cohort.batchCode,
                  sectionId: cohort.sectionId,
                },
                {
                  sessionId: obs.session_id,
                  technologyCode: obs.technology_code,
                  semester: obs.semester,
                  batchUuid: obs.batch_uuid,
                  batchCode: obs.batch_id,
                  sectionId: obs.section_id,
                },
              ),
          );
          if (blocked) fixedBusyIndices.add(`${wd.day_of_week}:${pi}`);
        }
      }

      const freeCohortPeriods = weeklySlotCapacityPerCohort - fixedBusyIndices.size;
      if (cohortRemainingPeriods > freeCohortPeriods) {
        unsatisfiableConstraints.push({
          code: 'COHORT_WEEKLY_CAPACITY_EXCEEDED',
          severity: 'blocking',
          scopeLabel: cohort.label,
          message: `${cohort.label} requires ${cohortRemainingPeriods} period(s) per week, but only ${freeCohortPeriods} free period slot(s) remain.`,
        });
      }
    }
  }

  // Per-instructor weekly period & contiguous practical block packing capacity check
  if (units.length > 0 && activeWorkingDays.length > 0 && instructionalPeriods.length > 0) {
    const unitsByTeacher = new Map<string, SchedulingUnit[]>();
    for (const u of units) {
      if (!unitsByTeacher.has(u.allocation.teacher_id)) unitsByTeacher.set(u.allocation.teacher_id, []);
      unitsByTeacher.get(u.allocation.teacher_id)!.push(u);
    }

    for (const [teacherId, teacherUnits] of unitsByTeacher.entries()) {
      const teacherName = teacherUnits[0].allocation.teacher_name;
      const totalNeeded = teacherUnits.reduce((s, u) => s + u.span, 0);
      const freeMaskByDay = new Map<number, number>();
      let totalFreeSlots = 0;

      for (const wd of activeWorkingDays) {
        let dayMask = 0;
        for (let pi = 0; pi < instructionalPeriods.length; pi += 1) {
          const p = instructionalPeriods[pi];
          const pStart = toMinutes(p.start_time);
          const pEnd = toMinutes(p.end_time);
          const avail = isTeacherAvailableForInterval(
            teacherId,
            wd.day_of_week,
            pStart,
            pEnd,
            input.teacherAvailability,
          );
          if (!avail) continue;

          const blockedByFixed = fixedObstacles.some(
            (obs) =>
              obs.teacher_id === teacherId &&
              obs.day_of_week === wd.day_of_week &&
              toMinutes(obs.start_time) < pEnd &&
              toMinutes(obs.end_time) > pStart,
          );
          if (!blockedByFixed) {
            dayMask |= 1 << pi;
            totalFreeSlots += 1;
          }
        }
        freeMaskByDay.set(wd.day_of_week, dayMask);
      }

      if (totalNeeded > totalFreeSlots) {
        unsatisfiableConstraints.push({
          code: 'TEACHER_WEEKLY_CAPACITY_EXCEEDED',
          severity: 'blocking',
          scopeLabel: teacherName,
          message: `Instructor ${teacherName} is assigned ${totalNeeded} weekly period(s), exceeding their ${totalFreeSlots} available period slot(s).`,
        });
        continue;
      }

      // Check maximum non-overlapping contiguous multi-period practical blocks packable across free days
      const multiPeriodUnits = teacherUnits.filter((u) => u.span > 1);
      if (multiPeriodUnits.length > 0) {
        const spanNeeded = multiPeriodUnits[0].span;
        const spanBlocks = getBlocksForSpan(spanNeeded);
        let maxPackableBlocks = 0;
        for (const wd of activeWorkingDays) {
          let dayMask = freeMaskByDay.get(wd.day_of_week) ?? 0;
          for (const blk of spanBlocks) {
            let blkMask = 0;
            for (const idx of blk.indices) blkMask |= 1 << idx;
            if ((dayMask & blkMask) === blkMask) {
              maxPackableBlocks += 1;
              dayMask &= ~blkMask;
            }
          }
        }
        if (multiPeriodUnits.length > maxPackableBlocks) {
          unsatisfiableConstraints.push({
            code: 'TEACHER_PRACTICAL_BLOCK_CAPACITY_EXCEEDED',
            severity: 'blocking',
            scopeLabel: teacherName,
            message: `Instructor ${teacherName} requires ${multiPeriodUnits.length} contiguous ${spanNeeded}-period practical session(s), but at most ${maxPackableBlocks} fit within available non-break windows.`,
          });
        }
      }
    }
  }

  if (missingPrerequisites.length > 0 || unsatisfiableConstraints.length > 0) {
    return {
      ok: false,
      missingPrerequisites,
      unsatisfiableConstraints,
      warnings,
      slots: [],
      summary: {
        cohortsEvaluated: input.cohorts.length,
        subjectsEvaluated,
        requiredPeriods,
        scheduledPeriods: alreadyScheduledPeriods,
        alreadyScheduledPeriods,
        totalSlotsCreated: 0,
        unscheduledPeriods: Math.max(0, requiredPeriods - alreadyScheduledPeriods),
      },
    };
  }

  // Edge case: everything already scheduled by existing published routines
  if (units.length === 0) {
    return {
      ok: true,
      missingPrerequisites,
      unsatisfiableConstraints,
      warnings,
      slots: [],
      summary: {
        cohortsEvaluated: input.cohorts.length,
        subjectsEvaluated,
        requiredPeriods,
        scheduledPeriods: alreadyScheduledPeriods,
        alreadyScheduledPeriods,
        totalSlotsCreated: 0,
        unscheduledPeriods: 0,
      },
    };
  }

  // 2. Build static candidate domain per SchedulingUnit (checking obstacles, availability, contiguous blocks, rooms)
  const blocksConflictFixed = (
    dayOfWeek: number,
    block: PeriodBlockCandidate,
    unit: SchedulingUnit,
    room: ClassroomRecord,
  ): boolean => {
    const roomCodeNorm = room.room_code.trim().toLowerCase();
    for (const obs of fixedObstacles) {
      if (obs.day_of_week !== dayOfWeek) continue;
      if (unit.cohort.sessionId && obs.session_id && obs.session_id !== unit.cohort.sessionId) continue;
      const obsStart = toMinutes(obs.start_time);
      const obsEnd = toMinutes(obs.end_time);
      if (!(obsStart < block.endMin && obsEnd > block.startMin)) continue;

      if (obs.teacher_id === unit.allocation.teacher_id) return true;
      if (obs.classroom_id === room.id || (obs.room_number && obs.room_number.trim().toLowerCase() === roomCodeNorm)) {
        return true;
      }
      if (
        cohortsConflict(
          {
            sessionId: unit.cohort.sessionId,
            technologyCode: unit.cohort.technologyCode,
            semester: unit.cohort.semester,
            batchUuid: unit.cohort.batchUuid,
            batchCode: unit.cohort.batchCode,
            sectionId: unit.cohort.sectionId,
          },
          {
            sessionId: obs.session_id,
            technologyCode: obs.technology_code,
            semester: obs.semester,
            batchUuid: obs.batch_uuid,
            batchCode: obs.batch_id,
            sectionId: obs.section_id,
          },
        )
      ) {
        return true;
      }
    }
    return false;
  };

  for (const unit of units) {
    const spanBlocks = getBlocksForSpan(unit.span);
    if (spanBlocks.length === 0) {
      unsatisfiableConstraints.push({
        code: 'NO_CONTIGUOUS_PERIOD_BLOCK',
        severity: 'blocking',
        scopeLabel: `${unit.cohort.label} • ${unit.subject.code}`,
        message: `Cannot find ${unit.span} contiguous non-break period(s) in class_periods for practical session of ${unit.subject.code} (${unit.subject.name}).`,
      });
      continue;
    }

    const compatibleRooms = activeClassrooms
      .filter((r) =>
        isRoomCompatible(r, unit.classType, unit.cohort.technologyCode, unit.cohort.enrolledStudentCount),
      )
      .sort((a, b) => {
        // Prefer department-specific rooms before general shared rooms
        const deptA = a.technology_code === unit.cohort.technologyCode ? 0 : 1;
        const deptB = b.technology_code === unit.cohort.technologyCode ? 0 : 1;
        if (deptA !== deptB) return deptA - deptB;
        const specA = a.room_type === 'shared' ? 1 : 0;
        const specB = b.room_type === 'shared' ? 1 : 0;
        return specA - specB || a.room_code.localeCompare(b.room_code);
      });

    for (const wd of activeWorkingDays) {
      for (const block of spanBlocks) {
        if (
          !isTeacherAvailableForInterval(
            unit.allocation.teacher_id,
            wd.day_of_week,
            block.startMin,
            block.endMin,
            input.teacherAvailability,
          )
        ) {
          continue;
        }
        for (const room of compatibleRooms) {
          if (blocksConflictFixed(wd.day_of_week, block, unit, room)) continue;
          const roomPriority =
            (room.technology_code === unit.cohort.technologyCode ? 0 : 10) +
            (room.room_type === 'shared' ? 5 : 0);
          unit.domain.push({
            dayOfWeek: wd.day_of_week,
            dayName: wd.day_name,
            block,
            room,
            roomPriority,
          });
        }
      }
    }

    if (unit.domain.length === 0) {
      unsatisfiableConstraints.push({
        code: 'EMPTY_UNIT_DOMAIN',
        severity: 'blocking',
        scopeLabel: `${unit.cohort.label} • ${unit.subject.code}`,
        message: `No conflict-free (Day, Period, Room) slot satisfies availability and constraints for ${unit.subject.code} (${unit.classType}, instructor ${unit.allocation.teacher_name}) in ${unit.cohort.label}.`,
      });
    }
  }

  if (unsatisfiableConstraints.length > 0) {
    return {
      ok: false,
      missingPrerequisites,
      unsatisfiableConstraints,
      warnings,
      slots: [],
      summary: {
        cohortsEvaluated: input.cohorts.length,
        subjectsEvaluated,
        requiredPeriods,
        scheduledPeriods: alreadyScheduledPeriods,
        alreadyScheduledPeriods,
        totalSlotsCreated: 0,
        unscheduledPeriods: units.reduce((s, u) => s + u.span, 0),
      },
    };
  }

  // 3. CSP Backtracking Solver (MRV + Forward Checking + Soft Scoring)
  const cohortConflictMatrix = new Map<string, Set<string>>();
  for (let i = 0; i < input.cohorts.length; i += 1) {
    const c1 = input.cohorts[i];
    const set = new Set<string>();
    for (let j = 0; j < input.cohorts.length; j += 1) {
      const c2 = input.cohorts[j];
      if (
        cohortsConflict(
          {
            sessionId: c1.sessionId,
            technologyCode: c1.technologyCode,
            semester: c1.semester,
            batchUuid: c1.batchUuid,
            batchCode: c1.batchCode,
            sectionId: c1.sectionId,
          },
          {
            sessionId: c2.sessionId,
            technologyCode: c2.technologyCode,
            semester: c2.semester,
            batchUuid: c2.batchUuid,
            batchCode: c2.batchCode,
            sectionId: c2.sectionId,
          },
        )
      ) {
        set.add(c2.cohortKey);
      }
    }
    cohortConflictMatrix.set(c1.cohortKey, set);
  }

  const maxSearchNodes = input.options?.maxSearchNodes ?? 35000;
  let searchNodes = 0;

  const teacherBusy = new Map<string, Map<number, number>>();
  const roomBusy = new Map<string, Map<number, number>>();
  const cohortBusy = new Map<string, Map<number, number>>();
  const cohortDayCount = new Map<string, Map<number, number>>();
  const teacherDayCount = new Map<string, Map<number, number>>();
  const subjectDayTheory = new Map<string, Map<number, number>>();

  const getMask = (map: Map<string, Map<number, number>>, key: string, day: number): number => {
    return map.get(key)?.get(day) ?? 0;
  };
  const setMask = (map: Map<string, Map<number, number>>, key: string, day: number, mask: number) => {
    if (!map.has(key)) map.set(key, new Map());
    map.get(key)!.set(day, mask);
  };
  const incCount = (map: Map<string, Map<number, number>>, key: string, day: number, delta: number) => {
    if (!map.has(key)) map.set(key, new Map());
    const inner = map.get(key)!;
    inner.set(day, (inner.get(day) ?? 0) + delta);
  };

  const blockToBitmask = (block: PeriodBlockCandidate): number => {
    let m = 0;
    for (const idx of block.indices) m |= 1 << idx;
    return m;
  };

  const domainMasks = units.map((u) => u.domain.map((cand) => blockToBitmask(cand.block)));

  const isCandidateLegal = (unit: SchedulingUnit, cand: PlacementCandidate, bitmask: number): boolean => {
    if ((getMask(teacherBusy, unit.allocation.teacher_id, cand.dayOfWeek) & bitmask) !== 0) return false;
    if ((getMask(roomBusy, cand.room.id, cand.dayOfWeek) & bitmask) !== 0) return false;

    const conflictingCohorts = cohortConflictMatrix.get(unit.cohort.cohortKey);
    if (conflictingCohorts) {
      for (const cKey of conflictingCohorts) {
        if ((getMask(cohortBusy, cKey, cand.dayOfWeek) & bitmask) !== 0) return false;
      }
    }
    return true;
  };

  const scoreCandidate = (unit: SchedulingUnit, cand: PlacementCandidate, seedOffset: number): number => {
    let penalty = cand.roomPriority * 10;
    if (unit.classType === 'theory') {
      const sameDayTheory = getMask(subjectDayTheory, `${unit.cohort.cohortKey}:${unit.subject.id}`, cand.dayOfWeek);
      if (sameDayTheory > 0) penalty += 120 * sameDayTheory;
    }
    const cDayLoad = getMask(cohortDayCount, unit.cohort.cohortKey, cand.dayOfWeek);
    const tDayLoad = getMask(teacherDayCount, unit.allocation.teacher_id, cand.dayOfWeek);
    penalty += cDayLoad * 12 + tDayLoad * 8;
    // Slight preference toward earlier periods + deterministic tie-break
    penalty += cand.block.startIdx * 2;
    if (seedOffset > 0) {
      penalty += ((cand.dayOfWeek * 31 + cand.block.startIdx * 17 + seedOffset) % 7);
    }
    return penalty;
  };

  const assignments: Array<PlacementCandidate | null> = new Array(units.length).fill(null);
  let bestDepth = 0;
  let bestAssignments: Array<PlacementCandidate | null> = new Array(units.length).fill(null);
  let unassignedRemaining = units.length;

  const placeUnit = (uIdx: number, cand: PlacementCandidate, bitmask: number) => {
    const unit = units[uIdx];
    assignments[uIdx] = cand;
    unassignedRemaining -= 1;
    setMask(
      teacherBusy,
      unit.allocation.teacher_id,
      cand.dayOfWeek,
      getMask(teacherBusy, unit.allocation.teacher_id, cand.dayOfWeek) | bitmask,
    );
    setMask(roomBusy, cand.room.id, cand.dayOfWeek, getMask(roomBusy, cand.room.id, cand.dayOfWeek) | bitmask);
    setMask(
      cohortBusy,
      unit.cohort.cohortKey,
      cand.dayOfWeek,
      getMask(cohortBusy, unit.cohort.cohortKey, cand.dayOfWeek) | bitmask,
    );
    incCount(cohortDayCount, unit.cohort.cohortKey, cand.dayOfWeek, unit.span);
    incCount(teacherDayCount, unit.allocation.teacher_id, cand.dayOfWeek, unit.span);
    if (unit.classType === 'theory') {
      incCount(subjectDayTheory, `${unit.cohort.cohortKey}:${unit.subject.id}`, cand.dayOfWeek, 1);
    }
  };

  const unplaceUnit = (uIdx: number, cand: PlacementCandidate, bitmask: number) => {
    const unit = units[uIdx];
    assignments[uIdx] = null;
    unassignedRemaining += 1;
    setMask(
      teacherBusy,
      unit.allocation.teacher_id,
      cand.dayOfWeek,
      getMask(teacherBusy, unit.allocation.teacher_id, cand.dayOfWeek) & ~bitmask,
    );
    setMask(roomBusy, cand.room.id, cand.dayOfWeek, getMask(roomBusy, cand.room.id, cand.dayOfWeek) & ~bitmask);
    setMask(
      cohortBusy,
      unit.cohort.cohortKey,
      cand.dayOfWeek,
      getMask(cohortBusy, unit.cohort.cohortKey, cand.dayOfWeek) & ~bitmask,
    );
    incCount(cohortDayCount, unit.cohort.cohortKey, cand.dayOfWeek, -unit.span);
    incCount(teacherDayCount, unit.allocation.teacher_id, cand.dayOfWeek, -unit.span);
    if (unit.classType === 'theory') {
      incCount(subjectDayTheory, `${unit.cohort.cohortKey}:${unit.subject.id}`, cand.dayOfWeek, -1);
    }
  };

  const pickNextMrvUnit = (): { idx: number; legal: number[] } | null => {
    let bestIdx = -1;
    let bestLegal: number[] = [];
    let bestCount = Infinity;

    for (let i = 0; i < units.length; i += 1) {
      if (assignments[i] !== null) continue;
      const u = units[i];
      const masks = domainMasks[i];
      const legal: number[] = [];
      for (let d = 0; d < u.domain.length; d += 1) {
        if (isCandidateLegal(u, u.domain[d], masks[d])) {
          legal.push(d);
        }
      }
      if (legal.length === 0) {
        // Immediate forward-checking wipeout
        return { idx: i, legal: [] };
      }
      // Break ties by practical blocks first (larger span = harder to pack)
      if (
        legal.length < bestCount ||
        (legal.length === bestCount && u.span > units[bestIdx].span)
      ) {
        bestCount = legal.length;
        bestIdx = i;
        bestLegal = legal;
      }
    }
    return bestIdx === -1 ? null : { idx: bestIdx, legal: bestLegal };
  };

  const seed = input.options?.seed ?? 0;

  const backtrack = (depth: number): boolean => {
    if (depth > bestDepth) {
      bestDepth = depth;
      bestAssignments = assignments.slice();
    }
    if (unassignedRemaining === 0) return true;
    if (searchNodes >= maxSearchNodes) return false;
    searchNodes += 1;

    const picked = pickNextMrvUnit();
    if (!picked) return true;
    if (picked.legal.length === 0) return false;

    const unit = units[picked.idx];
    const masks = domainMasks[picked.idx];
    const ordered = picked.legal.slice().sort((aIdx, bIdx) => {
      return (
        scoreCandidate(unit, unit.domain[aIdx], seed) -
        scoreCandidate(unit, unit.domain[bIdx], seed)
      );
    });

    for (const dIdx of ordered) {
      const cand = unit.domain[dIdx];
      placeUnit(picked.idx, cand, masks[dIdx]);
      if (backtrack(depth + 1)) return true;
      unplaceUnit(picked.idx, cand, masks[dIdx]);
      if (searchNodes >= maxSearchNodes) return false;
    }

    return false;
  };

  const solved = backtrack(0);

  if (!solved) {
    const failedUnits = units.filter((_, i) => bestAssignments[i] === null);
    const seenReasons = new Set<string>();
    for (const fu of failedUnits) {
      const reasonKey = `${fu.cohort.cohortKey}:${fu.subject.id}:${fu.classType}`;
      if (seenReasons.has(reasonKey)) continue;
      seenReasons.add(reasonKey);

      const totalRoomMatch = activeClassrooms.filter((r) =>
        isRoomCompatible(r, fu.classType, fu.cohort.technologyCode, fu.cohort.enrolledStudentCount),
      ).length;
      const distinctDayPeriodPairs = new Set(fu.domain.map((d) => `${d.dayOfWeek}:${d.block.periodId}`)).size;

      unsatisfiableConstraints.push({
        code: 'UNSATISFIABLE_SCHEDULE_CONTENTION',
        severity: 'blocking',
        scopeLabel: `${fu.cohort.label} • ${fu.subject.code}`,
        message: `Could not satisfy all ${fu.classType} slots for ${fu.subject.code} (${fu.subject.name}) without violating teacher (${fu.allocation.teacher_name}), room (${totalRoomMatch} compatible space(s)), or student-group constraints (${distinctDayPeriodPairs} feasible period window(s)).`,
      });
    }

    const scheduledBestPeriods = bestAssignments.reduce(
      (sum, cand, i) => sum + (cand ? units[i].span : 0),
      alreadyScheduledPeriods,
    );

    return {
      ok: false,
      missingPrerequisites,
      unsatisfiableConstraints,
      warnings,
      slots: [],
      summary: {
        cohortsEvaluated: input.cohorts.length,
        subjectsEvaluated,
        requiredPeriods,
        scheduledPeriods: scheduledBestPeriods,
        alreadyScheduledPeriods,
        totalSlotsCreated: 0,
        unscheduledPeriods: Math.max(0, requiredPeriods - scheduledBestPeriods),
      },
    };
  }

  const generatedSlots: GeneratedSlotDraft[] = units
    .map((u, i) => {
      const cand = assignments[i]!;
      return {
        localId: u.unitId,
        cohortKey: u.cohort.cohortKey,
        cohortLabel: u.cohort.label,
        teacherAssignmentId: u.allocation.id,
        subjectOfferingId: u.offeringId,
        sessionId: u.cohort.sessionId,
        technologyCode: u.cohort.technologyCode,
        semester: u.cohort.semester,
        batchUuid: u.cohort.batchUuid,
        batchCode: u.cohort.batchCode,
        sectionId: u.cohort.sectionId,
        sectionCode: u.cohort.sectionCode ?? null,
        subjectId: u.subject.id,
        subjectCode: u.subject.code,
        subjectName: u.subject.name,
        teacherId: u.allocation.teacher_id,
        teacherName: u.allocation.teacher_name,
        dayOfWeek: cand.dayOfWeek,
        dayName: cand.dayName,
        startTime: cand.block.startTime,
        endTime: cand.block.endTime,
        periodId: cand.block.periodId,
        periodLabel: cand.block.periodLabel,
        periodIndices: cand.block.indices,
        classType: u.classType,
        periodSpan: u.span,
        classroomId: cand.room.id,
        roomNumber: cand.room.room_code,
        roomName: cand.room.name,
      };
    })
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime) || a.cohortLabel.localeCompare(b.cohortLabel));

  const scheduledPeriods =
    alreadyScheduledPeriods + generatedSlots.reduce((sum, s) => sum + s.periodSpan, 0);

  return {
    ok: true,
    missingPrerequisites,
    unsatisfiableConstraints,
    warnings,
    slots: generatedSlots,
    summary: {
      cohortsEvaluated: input.cohorts.length,
      subjectsEvaluated,
      requiredPeriods,
      scheduledPeriods,
      alreadyScheduledPeriods,
      totalSlotsCreated: generatedSlots.length,
      unscheduledPeriods: 0,
    },
  };
}

export function validateTimetableSlots(
  draftSlots: GeneratedSlotDraft[],
  input: Pick<
    GenerateTimetableInput,
    'workingDays' | 'classrooms' | 'teacherAvailability' | 'existingFixedRoutines'
  >,
): { valid: boolean; conflicts: DiagnosticIssue[] } {
  const conflicts: DiagnosticIssue[] = [];
  const workingDaySet = new Set(input.workingDays.filter((d) => d.is_working_day).map((d) => d.day_of_week));
  const classroomMap = new Map(input.classrooms.map((r) => [r.id, r]));
  const fixedActive = input.existingFixedRoutines.filter((r) => r.is_active !== false && r.status !== 'cancelled');

  for (let i = 0; i < draftSlots.length; i += 1) {
    const a = draftSlots[i];
    const aStart = toMinutes(a.startTime);
    const aEnd = toMinutes(a.endTime);

    if (aEnd <= aStart) {
      conflicts.push({
        code: 'INVALID_TIME_RANGE',
        severity: 'blocking',
        scopeLabel: `${a.cohortLabel} • ${a.subjectCode}`,
        message: `End time (${a.endTime}) must be after start time (${a.startTime}).`,
      });
    }

    if (!workingDaySet.has(a.dayOfWeek)) {
      conflicts.push({
        code: 'NON_WORKING_DAY',
        severity: 'blocking',
        scopeLabel: `${a.cohortLabel} • ${a.subjectCode}`,
        message: `${a.dayName} is not an active instructional working day.`,
      });
    }

    const room = a.classroomId ? classroomMap.get(a.classroomId) : null;
    if (room && !isRoomCompatible(room, a.classType, a.technologyCode, 0)) {
      conflicts.push({
        code: 'INCOMPATIBLE_CLASSROOM',
        severity: 'blocking',
        scopeLabel: `${a.cohortLabel} • ${a.subjectCode}`,
        message: `Room ${room.room_code} (${room.room_type}) is incompatible with ${a.classType} slot for Tech ${a.technologyCode}.`,
      });
    }

    if (!isTeacherAvailableForInterval(a.teacherId, a.dayOfWeek, aStart, aEnd, input.teacherAvailability)) {
      conflicts.push({
        code: 'TEACHER_UNAVAILABLE',
        severity: 'blocking',
        scopeLabel: `${a.cohortLabel} • ${a.subjectCode}`,
        message: `${a.teacherName} is unavailable on ${a.dayName} (${a.startTime}–${a.endTime}).`,
      });
    }

    // Cross-check against fixed obstacles
    for (const obs of fixedActive) {
      if (obs.day_of_week !== a.dayOfWeek) continue;
      if (obs.session_id && a.sessionId && obs.session_id !== a.sessionId) continue;
      const oStart = toMinutes(obs.start_time);
      const oEnd = toMinutes(obs.end_time);
      if (!(oStart < aEnd && oEnd > aStart)) continue;

      if (obs.teacher_id === a.teacherId) {
        conflicts.push({
          code: 'TEACHER_CONFLICT_FIXED',
          severity: 'blocking',
          scopeLabel: `${a.cohortLabel} • ${a.subjectCode}`,
          message: `Teacher conflict with existing routine at ${a.dayName} ${a.startTime}–${a.endTime}.`,
        });
      }
      if (
        obs.classroom_id === a.classroomId ||
        (obs.room_number && obs.room_number.trim().toLowerCase() === a.roomNumber.trim().toLowerCase())
      ) {
        conflicts.push({
          code: 'ROOM_CONFLICT_FIXED',
          severity: 'blocking',
          scopeLabel: `${a.cohortLabel} • ${a.subjectCode}`,
          message: `Room "${a.roomNumber}" is already occupied at ${a.dayName} ${a.startTime}–${a.endTime}.`,
        });
      }
      if (
        cohortsConflict(
          {
            sessionId: a.sessionId,
            technologyCode: a.technologyCode,
            semester: a.semester,
            batchUuid: a.batchUuid,
            batchCode: a.batchCode,
            sectionId: a.sectionId,
          },
          {
            sessionId: obs.session_id,
            technologyCode: obs.technology_code,
            semester: obs.semester,
            batchUuid: obs.batch_uuid,
            batchCode: obs.batch_id,
            sectionId: obs.section_id,
          },
        )
      ) {
        conflicts.push({
          code: 'GROUP_CONFLICT_FIXED',
          severity: 'blocking',
          scopeLabel: `${a.cohortLabel} • ${a.subjectCode}`,
          message: `Student group ${a.cohortLabel} already has a scheduled slot at ${a.dayName} ${a.startTime}–${a.endTime}.`,
        });
      }
    }

    // Pairwise check among draftSlots
    for (let j = i + 1; j < draftSlots.length; j += 1) {
      const b = draftSlots[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (a.sessionId && b.sessionId && a.sessionId !== b.sessionId) continue;
      const bStart = toMinutes(b.startTime);
      const bEnd = toMinutes(b.endTime);
      if (!(aStart < bEnd && bStart < aEnd)) continue;

      if (a.teacherId === b.teacherId) {
        conflicts.push({
          code: 'TEACHER_CONFLICT_DRAFT',
          severity: 'blocking',
          scopeLabel: `${a.subjectCode} vs ${b.subjectCode}`,
          message: `Teacher ${a.teacherName} double-booked on ${a.dayName} (${a.startTime}–${a.endTime} & ${b.startTime}–${b.endTime}).`,
        });
      }
      if (a.roomNumber.trim().toLowerCase() === b.roomNumber.trim().toLowerCase()) {
        conflicts.push({
          code: 'ROOM_CONFLICT_DRAFT',
          severity: 'blocking',
          scopeLabel: `${a.subjectCode} vs ${b.subjectCode}`,
          message: `Room ${a.roomNumber} double-booked on ${a.dayName} (${a.startTime}–${a.endTime}).`,
        });
      }
      if (
        cohortsConflict(
          {
            sessionId: a.sessionId,
            technologyCode: a.technologyCode,
            semester: a.semester,
            batchUuid: a.batchUuid,
            batchCode: a.batchCode,
            sectionId: a.sectionId,
          },
          {
            sessionId: b.sessionId,
            technologyCode: b.technologyCode,
            semester: b.semester,
            batchUuid: b.batchUuid,
            batchCode: b.batchCode,
            sectionId: b.sectionId,
          },
        )
      ) {
        conflicts.push({
          code: 'GROUP_CONFLICT_DRAFT',
          severity: 'blocking',
          scopeLabel: `${a.cohortLabel} vs ${b.cohortLabel}`,
          message: `Student group overlap between ${a.subjectCode} and ${b.subjectCode} on ${a.dayName} (${a.startTime}–${a.endTime}).`,
        });
      }
    }
  }

  return { valid: conflicts.length === 0, conflicts };
}
