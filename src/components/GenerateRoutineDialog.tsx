import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import {
  buildContiguousPeriodBlocks,
  generateTimetable,
  isRoomCompatible,
  validateTimetableSlots,
  type AllocationInput,
  type ClassPeriodInput,
  type ClassroomRecord,
  type CohortTarget,
  type DiagnosticIssue,
  type ExistingRoutineObstacle,
  type GeneratedSlotDraft,
  type GenerationScopeMode,
  type OfferingRequirementInput,
  type SubjectRequirementInput,
  type TeacherAvailabilityRecord,
  type TimetableGenerationResult,
  type WorkingDayInput,
} from '@/lib/timetable-generator';
import type { WorkingDayConfig, ClassPeriod } from '@/hooks/useRoutines';

interface GenerateRoutineDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedTechnology: string;
  selectedTechnologyName?: string;
  selectedSessionId: string;
  selectedSemester: number;
  selectedBatchId: string;
  selectedBatchCode?: string;
  selectedSectionId: string;
  workingDays: WorkingDayConfig[];
  periods: ClassPeriod[];
  classrooms: ClassroomRecord[];
  teacherAvailability: TeacherAvailabilityRecord[];
  onCommit: (params: {
    scopeMode: GenerationScopeMode;
    sessionId: string | null;
    technologyCode?: string | null;
    semester?: number | null;
    batchId?: string | null;
    sectionId?: string | null;
    result: TimetableGenerationResult;
    slots: GeneratedSlotDraft[];
    publishImmediately: boolean;
    replaceExistingDrafts: boolean;
    existingDraftIds: string[];
  }) => Promise<{ ok: boolean }>;
  formatTime: (time: string) => string;
}

const GenerateRoutineDialog = ({
  open,
  onOpenChange,
  selectedTechnology,
  selectedTechnologyName,
  selectedSessionId,
  selectedSemester,
  selectedBatchId,
  selectedSectionId,
  workingDays,
  periods,
  classrooms,
  teacherAvailability,
  onCommit,
  formatTime,
}: GenerateRoutineDialogProps) => {
  const [scopeMode, setScopeMode] = useState<GenerationScopeMode>('single_cohort');
  const [replaceExistingDrafts, setReplaceExistingDrafts] = useState(true);
  const [requireExplicitAvailability, setRequireExplicitAvailability] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seed, setSeed] = useState(0);

  const [result, setResult] = useState<TimetableGenerationResult | null>(null);
  const [previewSlots, setPreviewSlots] = useState<GeneratedSlotDraft[]>([]);
  const [fixedObstacles, setFixedObstacles] = useState<ExistingRoutineObstacle[]>([]);
  const [replaceableDraftIds, setReplaceableDraftIds] = useState<string[]>([]);
  const [validationConflicts, setValidationConflicts] = useState<DiagnosticIssue[]>([]);
  const [hasValidatedAdjustments, setHasValidatedAdjustments] = useState(false);

  useEffect(() => {
    if (!open) {
      setResult(null);
      setPreviewSlots([]);
      setValidationConflicts([]);
      setReplaceableDraftIds([]);
      setFixedObstacles([]);
      setHasValidatedAdjustments(false);
      setSeed(0);
    }
  }, [open]);

  const activeWorkingDays = useMemo(
    () => workingDays.filter((d) => d.is_working_day).sort((a, b) => a.sort_order - b.sort_order),
    [workingDays],
  );

  const runGenerator = async (nextSeed = seed) => {
    setGenerating(true);
    setHasValidatedAdjustments(false);
    try {
      // Load live Neon structure, curriculum, allocations, student headcounts & existing routines
      let batchQ = supabase.from('academic_batches').select('*').eq('is_active', true);
      if (selectedSessionId) batchQ = batchQ.eq('session_id', selectedSessionId);
      if (scopeMode === 'department' && selectedTechnology) {
        batchQ = batchQ.eq('technology_code', selectedTechnology);
      } else if (scopeMode === 'single_cohort' && selectedBatchId) {
        batchQ = batchQ.eq('id', selectedBatchId);
      }

      let secQ = supabase.from('academic_sections').select('*').eq('is_active', true);
      if (scopeMode === 'single_cohort' && selectedBatchId) {
        secQ = secQ.eq('batch_id', selectedBatchId).eq('semester', selectedSemester);
      } else if (scopeMode === 'department' && selectedTechnology) {
        secQ = secQ.eq('technology_code', selectedTechnology);
      }

      let subQ = supabase.from('subjects').select('*').eq('is_active', true);
      if (scopeMode !== 'institution' && selectedTechnology) {
        subQ = subQ.eq('technology', selectedTechnology);
      }
      if (scopeMode === 'single_cohort') {
        subQ = subQ.eq('semester', selectedSemester);
      }

      let offQ = supabase.from('subject_offerings').select('*').eq('is_active', true);
      if (selectedSessionId) offQ = offQ.eq('session_id', selectedSessionId);
      if (scopeMode !== 'institution' && selectedTechnology) offQ = offQ.eq('technology_code', selectedTechnology);
      if (scopeMode === 'single_cohort') offQ = offQ.eq('semester', selectedSemester);

      let allocQ = supabase
        .from('teacher_subject_assignments')
        .select('*, teacher:teachers(id, profile:profiles(full_name))')
        .eq('is_active', true);
      if (selectedSessionId) allocQ = allocQ.eq('session_id', selectedSessionId);
      if (scopeMode !== 'institution' && selectedTechnology) allocQ = allocQ.eq('technology_code', selectedTechnology);
      if (scopeMode === 'single_cohort') allocQ = allocQ.eq('semester', selectedSemester);

      let enrQ = supabase.from('student_term_enrollments').select('technology_code, semester, batch_id, section_id, session_id').eq('status', 'active');
      if (selectedSessionId) enrQ = enrQ.eq('session_id', selectedSessionId);

      const routineQ = supabase.from('routines').select('*').eq('is_active', true).neq('status', 'cancelled');

      const [batchRes, secRes, subRes, offRes, allocRes, enrRes, routineRes, roomRes, availRes, wdRes, perRes] =
        await Promise.all([
          batchQ,
          secQ,
          subQ,
          offQ,
          allocQ,
          enrQ,
          routineQ,
          supabase.from('classrooms').select('*').eq('is_active', true).order('room_code'),
          supabase.from('teacher_availability').select('*').eq('is_active', true),
          supabase.from('academic_working_days').select('*').order('sort_order'),
          supabase.from('class_periods').select('*').eq('is_active', true).order('period_number'),
        ]);

      if (batchRes.error) throw batchRes.error;
      if (secRes.error) throw secRes.error;
      if (subRes.error) throw subRes.error;
      if (offRes.error) throw offRes.error;
      if (allocRes.error) throw allocRes.error;
      if (routineRes.error) throw routineRes.error;

      const batchesData = batchRes.data || [];
      const sectionsData = secRes.data || [];
      const enrollData = enrRes.data || [];
      const liveWorkingDays = (wdRes.data || workingDays) as WorkingDayInput[];
      const livePeriods = (perRes.data || periods) as ClassPeriodInput[];
      const liveRooms = (roomRes.data || classrooms) as ClassroomRecord[];
      const liveAvail = (availRes.data || teacherAvailability) as TeacherAvailabilityRecord[];

      const countEnrolled = (
        tech: string,
        sem: number,
        batchUuid: string,
        sectionUuid: string | null,
      ) =>
        enrollData.filter(
          (e) =>
            e.technology_code === tech &&
            e.semester === sem &&
            e.batch_id === batchUuid &&
            (!sectionUuid || e.section_id === sectionUuid),
        ).length;

      // Resolve cohorts from actual active batches & sections
      const cohorts: CohortTarget[] = [];
      for (const b of batchesData) {
        const sem = scopeMode === 'single_cohort' ? selectedSemester : b.current_semester;
        const matchingSections = sectionsData.filter(
          (sec) => sec.batch_id === b.id && sec.technology_code === b.technology_code && sec.semester === sem,
        );

        if (scopeMode === 'single_cohort' && selectedSectionId) {
          const chosen = matchingSections.find((s) => s.id === selectedSectionId);
          if (chosen) {
            cohorts.push({
              cohortKey: `${b.technology_code}:${sem}:${b.id}:${chosen.id}`,
              technologyCode: b.technology_code,
              semester: sem,
              sessionId: b.session_id,
              batchUuid: b.id,
              batchCode: b.batch_code,
              sectionId: chosen.id,
              sectionCode: chosen.section_code,
              label: `Tech ${b.technology_code} • Sem ${sem} • Batch ${b.batch_code} • Sec ${chosen.section_code}`,
              enrolledStudentCount: countEnrolled(b.technology_code, sem, b.id, chosen.id),
            });
          }
        } else if (matchingSections.length > 0) {
          for (const sec of matchingSections) {
            cohorts.push({
              cohortKey: `${b.technology_code}:${sem}:${b.id}:${sec.id}`,
              technologyCode: b.technology_code,
              semester: sem,
              sessionId: b.session_id,
              batchUuid: b.id,
              batchCode: b.batch_code,
              sectionId: sec.id,
              sectionCode: sec.section_code,
              label: `Tech ${b.technology_code} • Sem ${sem} • Batch ${b.batch_code} • Sec ${sec.section_code}`,
              enrolledStudentCount: countEnrolled(b.technology_code, sem, b.id, sec.id),
            });
          }
        } else {
          cohorts.push({
            cohortKey: `${b.technology_code}:${sem}:${b.id}:whole`,
            technologyCode: b.technology_code,
            semester: sem,
            sessionId: b.session_id,
            batchUuid: b.id,
            batchCode: b.batch_code,
            sectionId: null,
            sectionCode: null,
            label: `Tech ${b.technology_code} • Sem ${sem} • Batch ${b.batch_code}`,
            enrolledStudentCount: countEnrolled(b.technology_code, sem, b.id, null),
          });
        }
      }

      const cohortScopeSet = new Set(cohorts.map((c) => `${c.technologyCode}:${c.semester}:${c.batchUuid || c.batchCode}:${c.sectionId || 'all'}`));
      const allRoutines = (routineRes.data || []) as ExistingRoutineObstacle[];

      const isRoutineInScope = (r: ExistingRoutineObstacle) => {
        if (selectedSessionId && r.session_id && r.session_id !== selectedSessionId) return false;
        return cohorts.some(
          (c) =>
            c.technologyCode === r.technology_code &&
            c.semester === r.semester &&
            ((c.batchUuid && r.batch_uuid && c.batchUuid === r.batch_uuid) || c.batchCode === r.batch_id) &&
            (!c.sectionId || !r.section_id || c.sectionId === r.section_id),
        );
      };

      const draftIds = replaceExistingDrafts
        ? allRoutines.filter((r) => r.status === 'draft' && isRoutineInScope(r)).map((r) => r.id)
        : [];
      const draftIdSet = new Set(draftIds);
      const obstacles = allRoutines.filter((r) => !draftIdSet.has(r.id));

      const mappedAllocations: AllocationInput[] = (allocRes.data || []).map((a: any) => ({
        id: a.id,
        teacher_id: a.teacher_id,
        teacher_name: a.teacher?.profile?.full_name || 'Instructor',
        subject_id: a.subject_id,
        subject_offering_id: a.subject_offering_id,
        technology_code: a.technology_code,
        semester: a.semester,
        session_id: a.session_id,
        batch_id: a.batch_id,
        batch: a.batch,
        section_id: a.section_id,
        scope_all_sections: a.scope_all_sections ?? true,
        is_active: a.is_active,
      }));

      void cohortScopeSet;

      const generated = generateTimetable({
        scopeMode,
        cohorts,
        subjects: (subRes.data || []) as SubjectRequirementInput[],
        offerings: (offRes.data || []) as OfferingRequirementInput[],
        allocations: mappedAllocations,
        workingDays: liveWorkingDays,
        periods: livePeriods,
        classrooms: liveRooms,
        teacherAvailability: liveAvail,
        existingFixedRoutines: obstacles,
        options: {
          requireExplicitAvailability,
          seed: nextSeed,
        },
      });

      setResult(generated);
      setPreviewSlots(generated.slots);
      setFixedObstacles(obstacles);
      setReplaceableDraftIds(draftIds);
      setValidationConflicts([]);
      if (generated.ok && generated.slots.length > 0) {
        const val = validateTimetableSlots(generated.slots, {
          workingDays: liveWorkingDays,
          classrooms: liveRooms,
          teacherAvailability: liveAvail,
          existingFixedRoutines: obstacles,
        });
        setValidationConflicts(val.conflicts);
        setHasValidatedAdjustments(true);
      }
    } finally {
      setGenerating(false);
    }
  };

  const runValidation = (slotsToCheck = previewSlots) => {
    const val = validateTimetableSlots(slotsToCheck, {
      workingDays,
      classrooms,
      teacherAvailability,
      existingFixedRoutines: fixedObstacles,
    });
    setValidationConflicts(val.conflicts);
    setHasValidatedAdjustments(true);
    return val.valid;
  };

  const adjustSlot = (
    localId: string,
    patch: { dayOfWeek?: number; periodBlockKey?: string; classroomId?: string },
  ) => {
    const updated = previewSlots.map((slot) => {
      if (slot.localId !== localId) return slot;
      const next = { ...slot };

      if (patch.dayOfWeek !== undefined) {
        const wd = activeWorkingDays.find((d) => d.day_of_week === patch.dayOfWeek);
        next.dayOfWeek = patch.dayOfWeek;
        next.dayName = wd?.day_name || slot.dayName;
      }

      if (patch.periodBlockKey) {
        const blocks = buildContiguousPeriodBlocks(periods, slot.periodSpan);
        const chosen = blocks.find((b) => `${b.periodId}:${b.startTime}` === patch.periodBlockKey);
        if (chosen) {
          next.periodId = chosen.periodId;
          next.periodLabel = chosen.periodLabel;
          next.startTime = chosen.startTime;
          next.endTime = chosen.endTime;
          next.periodIndices = chosen.indices;
        }
      }

      if (patch.classroomId) {
        const room = classrooms.find((r) => r.id === patch.classroomId);
        if (room) {
          next.classroomId = room.id;
          next.roomNumber = room.room_code;
          next.roomName = room.name;
        }
      }

      return next;
    });

    setPreviewSlots(updated);
    runValidation(updated);
  };

  const handleRegenerate = () => {
    const nextSeed = seed + 1;
    setSeed(nextSeed);
    void runGenerator(nextSeed);
  };

  const handleSave = async (publishImmediately: boolean) => {
    if (!result || !result.ok || previewSlots.length === 0) return;
    if (!runValidation(previewSlots)) return;
    setSaving(true);
    try {
      const res = await onCommit({
        scopeMode,
        sessionId: selectedSessionId || null,
        technologyCode: scopeMode === 'institution' ? null : selectedTechnology,
        semester: scopeMode === 'single_cohort' ? selectedSemester : null,
        batchId: scopeMode === 'single_cohort' ? selectedBatchId || null : null,
        sectionId: scopeMode === 'single_cohort' ? selectedSectionId || null : null,
        result,
        slots: previewSlots,
        publishImmediately,
        replaceExistingDrafts,
        existingDraftIds: replaceableDraftIds,
      });
      if (res.ok) {
        onOpenChange(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const canSave =
    Boolean(result?.ok) &&
    previewSlots.length > 0 &&
    validationConflicts.length === 0 &&
    !generating &&
    !saving;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            Automatic Timetable Generation Engine
          </DialogTitle>
          <DialogDescription>
            Constraint-based solver using Neon curriculum credits, active teacher allocations, faculty availability, classrooms/labs, and institutional periods
          </DialogDescription>
        </DialogHeader>

        {/* Configuration Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-lg bg-muted/40 border border-border/60">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Generation Scope</Label>
            <Select value={scopeMode} onValueChange={(v) => setScopeMode(v as GenerationScopeMode)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="single_cohort">
                  Selected Cohort (Tech {selectedTechnology} • Sem {selectedSemester})
                </SelectItem>
                <SelectItem value="department">
                  Entire Department ({selectedTechnologyName || `Tech ${selectedTechnology}`})
                </SelectItem>
                <SelectItem value="institution">
                  Full Institution (All Departments in Session)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col justify-center gap-2.5">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox
                checked={replaceExistingDrafts}
                onCheckedChange={(v) => setReplaceExistingDrafts(Boolean(v))}
              />
              <span>Replace existing unpublished drafts in scope</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <Checkbox
                checked={requireExplicitAvailability}
                onCheckedChange={(v) => setRequireExplicitAvailability(Boolean(v))}
              />
              <span>Require explicit instructor availability records</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2">
            {result && (
              <Button variant="outline" onClick={handleRegenerate} disabled={generating || saving}>
                <RefreshCw className={`w-4 h-4 mr-1.5 ${generating ? 'animate-spin' : ''}`} />
                Regenerate
              </Button>
            )}
            <Button onClick={() => runGenerator(seed)} disabled={generating || saving} className="gradient-primary">
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Solving Constraints...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 mr-1.5" />
                  {result ? 'Re-Run Engine' : 'Run Generator'}
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Summary Metrics */}
        {result && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-lg border bg-card">
              <p className="text-[11px] text-muted-foreground">Cohorts Evaluated</p>
              <p className="text-lg font-bold">{result.summary.cohortsEvaluated}</p>
            </div>
            <div className="p-3 rounded-lg border bg-card">
              <p className="text-[11px] text-muted-foreground">Required Periods</p>
              <p className="text-lg font-bold">{result.summary.requiredPeriods}</p>
            </div>
            <div className="p-3 rounded-lg border bg-card">
              <p className="text-[11px] text-muted-foreground">Scheduled Periods</p>
              <p className="text-lg font-bold text-primary">{result.summary.scheduledPeriods}</p>
            </div>
            <div className="p-3 rounded-lg border bg-card">
              <p className="text-[11px] text-muted-foreground">Generated Slots</p>
              <p className="text-lg font-bold">{previewSlots.length}</p>
            </div>
            <div className="p-3 rounded-lg border bg-card">
              <p className="text-[11px] text-muted-foreground">Constraint Status</p>
              {result.ok && validationConflicts.length === 0 ? (
                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 mt-1">
                  Conflict-Free
                </Badge>
              ) : (
                <Badge variant="destructive" className="mt-1">
                  {result.missingPrerequisites.length + result.unsatisfiableConstraints.length + validationConflicts.length} Issue(s)
                </Badge>
              )}
            </div>
          </div>
        )}

        {/* Missing Prerequisites & Unsatisfiable Constraints Report */}
        {result && result.missingPrerequisites.length > 0 && (
          <div className="p-4 rounded-lg border border-destructive/30 bg-destructive/5 space-y-2">
            <h4 className="text-sm font-semibold text-destructive flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4" />
              Missing Prerequisites ({result.missingPrerequisites.length})
            </h4>
            <p className="text-xs text-muted-foreground">
              The generator will not invent rooms, faculty, or skip unallocated curriculum subjects. Resolve the following in Neon before generating:
            </p>
            <ul className="space-y-1 text-xs">
              {result.missingPrerequisites.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`} className="flex items-start gap-2">
                  <Badge variant="outline" className="text-[10px] shrink-0">{issue.scopeLabel}</Badge>
                  <span>{issue.message}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {result && result.unsatisfiableConstraints.length > 0 && (
          <div className="p-4 rounded-lg border border-destructive/30 bg-destructive/5 space-y-2">
            <h4 className="text-sm font-semibold text-destructive flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4" />
              Unsatisfiable Constraints ({result.unsatisfiableConstraints.length})
            </h4>
            <ul className="space-y-1 text-xs">
              {result.unsatisfiableConstraints.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`} className="flex items-start gap-2">
                  <Badge variant="outline" className="text-[10px] shrink-0">{issue.scopeLabel}</Badge>
                  <span>{issue.message}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {result && result.warnings.length > 0 && (
          <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 space-y-1">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
              Availability Notices ({result.warnings.length})
            </p>
            <ul className="text-xs text-amber-900/90 dark:text-amber-100/90 space-y-0.5">
              {result.warnings.slice(0, 6).map((w, idx) => (
                <li key={`${w.code}-${idx}`}>• {w.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Validation Conflict Alert after Manual Preview Edits */}
        {validationConflicts.length > 0 && (
          <div className="p-4 rounded-lg border border-destructive/40 bg-destructive/10 space-y-1.5">
            <h4 className="text-sm font-semibold text-destructive flex items-center gap-1.5">
              <Wrench className="w-4 h-4" />
              Manual Adjustment Validation Conflicts ({validationConflicts.length})
            </h4>
            <ul className="text-xs space-y-1">
              {validationConflicts.map((c, idx) => (
                <li key={`${c.code}-${idx}`}>• [{c.scopeLabel}] {c.message}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Draft Preview & Inline Manual Adjustment List */}
        {previewSlots.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold flex items-center gap-2">
                Draft Timetable Preview ({previewSlots.length} slot{previewSlots.length === 1 ? '' : 's'})
                {hasValidatedAdjustments && validationConflicts.length === 0 && (
                  <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-500/40">
                    <CheckCircle2 className="w-3 h-3 mr-1" /> Validated
                  </Badge>
                )}
              </h4>
              <Button variant="outline" size="sm" onClick={() => runValidation(previewSlots)}>
                <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                Validate Adjustments
              </Button>
            </div>

            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {previewSlots.map((slot) => {
                const spanBlocks = buildContiguousPeriodBlocks(periods, slot.periodSpan);
                const compatRooms = classrooms.filter((r) =>
                  isRoomCompatible(r, slot.classType, slot.technologyCode, 0),
                );
                const periodVal = `${slot.periodId}:${slot.startTime}`;

                return (
                  <div
                    key={slot.localId}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center p-2.5 rounded-lg border bg-card text-xs"
                  >
                    <div className="lg:col-span-5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-semibold text-primary">{slot.subjectCode}</span>
                        <span className="font-medium truncate">{slot.subjectName}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {slot.classType} ({slot.periodSpan}p)
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                        {slot.cohortLabel} • {slot.teacherName}
                      </p>
                    </div>

                    <div className="lg:col-span-2">
                      <Select
                        value={String(slot.dayOfWeek)}
                        onValueChange={(v) => adjustSlot(slot.localId, { dayOfWeek: Number(v) })}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {activeWorkingDays.map((d) => (
                            <SelectItem key={d.day_of_week} value={String(d.day_of_week)}>
                              {d.day_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="lg:col-span-3">
                      <Select
                        value={periodVal}
                        onValueChange={(v) => adjustSlot(slot.localId, { periodBlockKey: v })}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {spanBlocks.map((b) => (
                            <SelectItem key={`${b.periodId}:${b.startTime}`} value={`${b.periodId}:${b.startTime}`}>
                              {formatTime(b.startTime)}–{formatTime(b.endTime)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="lg:col-span-2">
                      <Select
                        value={slot.classroomId}
                        onValueChange={(v) => adjustSlot(slot.localId, { classroomId: v })}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {compatRooms.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.room_code}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Close
          </Button>
          <Button
            variant="outline"
            onClick={() => handleSave(false)}
            disabled={!canSave}
          >
            {saving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
            Save as Drafts ({previewSlots.length})
          </Button>
          <Button
            onClick={() => handleSave(true)}
            disabled={!canSave}
            className="gradient-primary"
          >
            <Send className="w-4 h-4 mr-1.5" />
            Save & Publish ({previewSlots.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GenerateRoutineDialog;
