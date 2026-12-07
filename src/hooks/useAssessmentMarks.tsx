import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import {
  parseExtraComponentMarks,
  resolveApplicableBlueprint,
  type AssessmentBlueprint,
  type AssessmentBlueprintComponent,
  type AssessmentCategory,
  type AssessmentRosterRow,
  type AssessmentSourceType,
  type AssessmentWorkflowStatus,
} from '@/lib/assessment-utils';

export type AssessmentSheetRecord = Database['public']['Tables']['assessment_sheets']['Row'];
export type AssessmentAuditLogRecord =
  Database['public']['Tables']['assessment_mark_audit_logs']['Row'];

export interface AssessmentMark {
  id: string;
  student_id: string;
  subject_id: string;
  semester: number;
  teacher_id: string | null;
  sheet_id?: string | null;
  teacher_assignment_id?: string | null;
  // Theory Component
  tc_attendance: number | null;
  tc_class_test: number | null;
  tc_quiz: number | null;
  tc_midterm: number | null;
  tc_assignment: number | null;
  tc_total: number | null;
  // Practical Component
  pc_attendance: number | null;
  pc_oral: number | null;
  pc_homework: number | null;
  pc_behavior: number | null;
  pc_job: number | null;
  pc_report: number | null;
  pc_total: number | null;
  // Exam & Extra Components
  theory_exam_marks?: number;
  practical_exam_marks?: number;
  extra_component_marks?: Json;
  assignment_synced_score?: number | null;
  assignment_synced_at?: string | null;
  assignment_manual_override?: boolean;
  workflow_status?: string | null;
  is_released?: boolean | null;
  remarks?: string | null;
  correction_reason?: string | null;
  // Grand Total
  grand_total: number | null;
  created_at: string;
  updated_at: string;
}

export interface AssessmentMarkInput {
  student_id: string;
  subject_id: string;
  semester: number;
  teacher_id?: string;
  tc_attendance?: number;
  tc_class_test?: number;
  tc_quiz?: number;
  tc_midterm?: number;
  tc_assignment?: number;
  pc_attendance?: number;
  pc_oral?: number;
  pc_homework?: number;
  pc_behavior?: number;
  pc_job?: number;
  pc_report?: number;
  theory_exam_marks?: number;
  practical_exam_marks?: number;
  extra_component_marks?: Record<string, number>;
  remarks?: string;
  correction_reason?: string;
}

export const useAssessmentMarks = (subjectId?: string, semester?: number) => {
  const [marks, setMarks] = useState<AssessmentMark[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMarks = useCallback(async () => {
    if (!subjectId) {
      setMarks([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      let query = supabase
        .from('assessment_marks')
        .select('*')
        .eq('subject_id', subjectId);

      if (semester) {
        query = query.eq('semester', semester);
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;
      setMarks((data || []) as AssessmentMark[]);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [subjectId, semester]);

  useEffect(() => {
    void fetchMarks();
  }, [fetchMarks]);

  useLiveSync(['marks'], fetchMarks, { enabled: Boolean(subjectId) });

  const upsertMark = async (input: AssessmentMarkInput) => {
    try {
      const {
        extra_component_marks,
        ...rest
      } = input;

      // Note: tc_total, pc_total, and grand_total are Postgres generated columns and must NEVER be written directly.
      const payload: Database['public']['Tables']['assessment_marks']['Insert'] = {
        ...rest,
        ...(extra_component_marks ? { extra_component_marks: extra_component_marks as Json } : {}),
      };

      const { data: existingData } = await supabase
        .from('assessment_marks')
        .select('id')
        .eq('student_id', input.student_id)
        .eq('subject_id', input.subject_id)
        .eq('semester', input.semester)
        .maybeSingle();

      let result;
      if (existingData) {
        const updatePayload: Database['public']['Tables']['assessment_marks']['Update'] = {
          ...rest,
          ...(extra_component_marks ? { extra_component_marks: extra_component_marks as Json } : {}),
        };
        result = await supabase
          .from('assessment_marks')
          .update(updatePayload)
          .eq('id', existingData.id)
          .select()
          .single();
      } else {
        result = await supabase
          .from('assessment_marks')
          .insert([payload])
          .select()
          .single();
      }

      if (result.error) throw result.error;

      emitSync(['marks']);
      await fetchMarks();
      return { data: result.data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const bulkUpsertMarks = async (inputs: AssessmentMarkInput[]) => {
    try {
      for (const input of inputs) {
        const result = await upsertMark(input);
        if (result.error) throw result.error;
      }
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  const getMarkByStudentId = (studentId: string) => {
    return marks.find((m) => m.student_id === studentId);
  };

  return {
    marks,
    loading,
    error,
    upsertMark,
    bulkUpsertMarks,
    getMarkByStudentId,
    refetch: fetchMarks,
  };
};

export interface UpsertBlueprintInput {
  id?: string;
  subject_id?: string | null;
  technology_code?: string | null;
  semester?: number | null;
  regulation_name: string;
  is_curriculum_verified: boolean;
  notes?: string | null;
  components: Array<
    Omit<AssessmentBlueprintComponent, 'id' | 'blueprint_id'> & { id?: string }
  >;
}

export const useAssessmentBlueprints = () => {
  const [blueprints, setBlueprints] = useState<AssessmentBlueprint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBlueprints = useCallback(async () => {
    try {
      setLoading((prev) => (blueprints.length === 0 ? true : prev));
      const [bpRes, compRes] = await Promise.all([
        supabase
          .from('assessment_blueprints')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
        supabase
          .from('assessment_blueprint_components')
          .select('*')
          .order('sort_order', { ascending: true }),
      ]);

      if (bpRes.error) throw bpRes.error;
      if (compRes.error) throw compRes.error;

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

      const merged: AssessmentBlueprint[] = (bpRes.data || []).map((b) => ({
        id: b.id,
        subject_id: b.subject_id,
        technology_code: b.technology_code,
        semester: b.semester,
        regulation_name: b.regulation_name,
        is_curriculum_verified: b.is_curriculum_verified,
        notes: b.notes,
        is_active: b.is_active,
        created_at: b.created_at,
        updated_at: b.updated_at,
        components: compMap.get(b.id) || [],
      }));

      setBlueprints(merged);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBlueprints();
  }, [fetchBlueprints]);

  useLiveSync(['marks'], fetchBlueprints);

  const resolveForSubject = useCallback(
    (subjectId: string, technologyCode?: string | null, semester?: number | null) =>
      resolveApplicableBlueprint(blueprints, subjectId, technologyCode, semester),
    [blueprints],
  );

  const upsertBlueprint = async (input: UpsertBlueprintInput) => {
    try {
      let blueprintId = input.id;

      if (blueprintId) {
        const { error: upErr } = await supabase
          .from('assessment_blueprints')
          .update({
            regulation_name: input.regulation_name,
            is_curriculum_verified: input.is_curriculum_verified,
            notes: input.notes || null,
            subject_id: input.subject_id ?? null,
            technology_code: input.technology_code ?? null,
            semester: input.semester ?? null,
            is_active: true,
          })
          .eq('id', blueprintId);
        if (upErr) throw upErr;
      } else {
        let matchQuery = supabase
          .from('assessment_blueprints')
          .select('id')
          .eq('is_active', true);
        matchQuery = input.subject_id
          ? matchQuery.eq('subject_id', input.subject_id)
          : matchQuery.is('subject_id', null);
        matchQuery = input.technology_code
          ? matchQuery.eq('technology_code', input.technology_code)
          : matchQuery.is('technology_code', null);
        matchQuery = input.semester
          ? matchQuery.eq('semester', input.semester)
          : matchQuery.is('semester', null);
        const { data: existingMatch } = await matchQuery.maybeSingle();

        if (existingMatch?.id) {
          blueprintId = existingMatch.id;
          const { error: upErr } = await supabase
            .from('assessment_blueprints')
            .update({
              regulation_name: input.regulation_name,
              is_curriculum_verified: input.is_curriculum_verified,
              notes: input.notes || null,
            })
            .eq('id', blueprintId);
          if (upErr) throw upErr;
        } else {
          const { data: insBp, error: insErr } = await supabase
            .from('assessment_blueprints')
            .insert({
              subject_id: input.subject_id ?? null,
              technology_code: input.technology_code ?? null,
              semester: input.semester ?? null,
              regulation_name: input.regulation_name,
              is_curriculum_verified: input.is_curriculum_verified,
              notes: input.notes || null,
              is_active: true,
            })
            .select('id')
            .single();
          if (insErr) throw insErr;
          blueprintId = insBp.id;
        }
      }

      if (!blueprintId) {
        throw new Error('Failed to save assessment blueprint');
      }

      const compRows = input.components.map((comp, idx) => ({
        blueprint_id: blueprintId!,
        component_key: comp.component_key,
        label: comp.label,
        category: comp.category,
        max_marks: Number(comp.max_marks),
        weight_percentage: Number(comp.weight_percentage),
        source_type: comp.source_type,
        sort_order: comp.sort_order ?? (idx + 1) * 10,
        is_active: comp.is_active,
      }));

      const { error: compErr } = await supabase
        .from('assessment_blueprint_components')
        .upsert(compRows, { onConflict: 'blueprint_id,component_key' });
      if (compErr) throw compErr;

      // Link matching non-locked sheets to the updated subject-specific blueprint so server validation matches
      if (input.subject_id) {
        let linkQuery = supabase
          .from('assessment_sheets')
          .update({ blueprint_id: blueprintId })
          .eq('subject_id', input.subject_id)
          .neq('workflow_status', 'locked');
        if (input.technology_code) {
          linkQuery = linkQuery.eq('technology_code', input.technology_code);
        }
        if (input.semester) {
          linkQuery = linkQuery.eq('semester', input.semester);
        }
        await linkQuery;
      }

      emitSync(['marks']);
      await fetchBlueprints();
      return { id: blueprintId, error: null };
    } catch (err: any) {
      return { id: null, error: err };
    }
  };

  return {
    blueprints,
    loading,
    error,
    refetch: fetchBlueprints,
    resolveForSubject,
    upsertBlueprint,
  };
};

export const useAssessmentSheets = (filters?: {
  teacherId?: string;
  technologyCode?: string;
  semester?: number;
}) => {
  const [sheets, setSheets] = useState<AssessmentSheetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSheets = useCallback(async () => {
    try {
      setLoading((prev) => (sheets.length === 0 ? true : prev));
      let query = supabase
        .from('assessment_sheets')
        .select('*')
        .order('updated_at', { ascending: false });

      if (filters?.teacherId) {
        query = query.eq('teacher_id', filters.teacherId);
      }
      if (filters?.technologyCode) {
        query = query.eq('technology_code', filters.technologyCode);
      }
      if (filters?.semester) {
        query = query.eq('semester', filters.semester);
      }

      const { data, error: fetchErr } = await query;
      if (fetchErr) throw fetchErr;
      setSheets(data || []);
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters?.teacherId, filters?.technologyCode, filters?.semester]);

  useEffect(() => {
    void fetchSheets();
  }, [fetchSheets]);

  useLiveSync(['marks'], fetchSheets);

  return {
    sheets,
    loading,
    error,
    refetch: fetchSheets,
  };
};

function mapRosterRow(raw: any): AssessmentRosterRow {
  return {
    student_id: raw.student_id,
    roll_number: raw.roll_number || '',
    registration_number: raw.registration_number || '',
    student_name: raw.student_name || 'Student',
    batch_code: raw.batch_code ?? null,
    section_id: raw.section_id ?? null,
    mark_id: raw.mark_id ?? null,
    tc_attendance: Number(raw.tc_attendance || 0),
    tc_class_test: Number(raw.tc_class_test || 0),
    tc_quiz: Number(raw.tc_quiz || 0),
    tc_midterm: Number(raw.tc_midterm || 0),
    tc_assignment: Number(raw.tc_assignment || 0),
    tc_total: Number(raw.tc_total || 0),
    pc_attendance: Number(raw.pc_attendance || 0),
    pc_oral: Number(raw.pc_oral || 0),
    pc_homework: Number(raw.pc_homework || 0),
    pc_behavior: Number(raw.pc_behavior || 0),
    pc_job: Number(raw.pc_job || 0),
    pc_report: Number(raw.pc_report || 0),
    pc_total: Number(raw.pc_total || 0),
    theory_exam_marks: Number(raw.theory_exam_marks || 0),
    practical_exam_marks: Number(raw.practical_exam_marks || 0),
    extra_component_marks: parseExtraComponentMarks(raw.extra_component_marks),
    grand_total: Number(raw.grand_total || 0),
    assignment_avg_scaled:
      raw.assignment_avg_scaled === null || raw.assignment_avg_scaled === undefined
        ? null
        : Number(raw.assignment_avg_scaled),
    assignment_synced_score:
      raw.assignment_synced_score === null || raw.assignment_synced_score === undefined
        ? null
        : Number(raw.assignment_synced_score),
    assignment_manual_override: Boolean(raw.assignment_manual_override),
    attendance_classes_held: Number(raw.attendance_classes_held || 0),
    attendance_present: Number(raw.attendance_present || 0),
    attendance_percentage: Number(raw.attendance_percentage || 0),
    workflow_status: (raw.workflow_status || 'draft') as AssessmentWorkflowStatus,
    is_released: Boolean(raw.is_released),
    remarks: raw.remarks ?? null,
    correction_reason: raw.correction_reason ?? null,
  };
}

export const useAssessmentSheetWorkspace = (teacherAssignmentId?: string | null) => {
  const [sheet, setSheet] = useState<AssessmentSheetRecord | null>(null);
  const [roster, setRoster] = useState<AssessmentRosterRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AssessmentAuditLogRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSheetDetails = useCallback(async (targetSheetId: string) => {
    const [rosterRes, auditRes, sheetRes] = await Promise.all([
      supabase.rpc('get_assessment_sheet_roster', { _sheet_id: targetSheetId }),
      supabase
        .from('assessment_mark_audit_logs')
        .select('*')
        .eq('sheet_id', targetSheetId)
        .order('changed_at', { ascending: false })
        .limit(120),
      supabase.from('assessment_sheets').select('*').eq('id', targetSheetId).maybeSingle(),
    ]);

    if (rosterRes.error) throw rosterRes.error;
    if (auditRes.error) throw auditRes.error;
    if (sheetRes.error) throw sheetRes.error;

    if (sheetRes.data) {
      setSheet(sheetRes.data);
    }
    setRoster(((rosterRes.data || []) as any[]).map(mapRosterRow));
    setAuditLogs(auditRes.data || []);
  }, []);

  const initAndLoadSheet = useCallback(async () => {
    if (!teacherAssignmentId) {
      setSheet(null);
      setRoster([]);
      setAuditLogs([]);
      setError(null);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const { data: initializedSheet, error: initErr } = await supabase.rpc(
        'get_or_create_assessment_sheet',
        { _teacher_assignment_id: teacherAssignmentId },
      );

      if (initErr) throw initErr;
      if (!initializedSheet) {
        setSheet(null);
        setRoster([]);
        setAuditLogs([]);
        return;
      }

      setSheet(initializedSheet);
      await loadSheetDetails(initializedSheet.id);
    } catch (err: any) {
      setError(err.message || 'Unable to load assessment sheet');
      setSheet(null);
      setRoster([]);
      setAuditLogs([]);
    } finally {
      setLoading(false);
    }
  }, [teacherAssignmentId, loadSheetDetails]);

  useEffect(() => {
    void initAndLoadSheet();
  }, [initAndLoadSheet]);

  const refreshActiveSheet = useCallback(async () => {
    if (!sheet?.id) return;
    try {
      await loadSheetDetails(sheet.id);
    } catch {
      // ignore transient background refresh errors
    }
  }, [sheet?.id, loadSheetDetails]);

  useLiveSync(['marks', 'coursework', 'attendance'], refreshActiveSheet, {
    enabled: Boolean(sheet?.id),
  });

  const saveSheetMarks = async (
    entries: Array<Partial<AssessmentRosterRow> & { student_id: string }>,
    correctionReason?: string,
  ) => {
    if (!sheet?.id) {
      return { data: null, error: new Error('No assessment sheet is active') };
    }
    try {
      const payload = entries.map((e) => ({
        student_id: e.student_id,
        tc_attendance: e.tc_attendance ?? 0,
        tc_class_test: e.tc_class_test ?? 0,
        tc_quiz: e.tc_quiz ?? 0,
        tc_midterm: e.tc_midterm ?? 0,
        tc_assignment: e.tc_assignment ?? 0,
        pc_attendance: e.pc_attendance ?? 0,
        pc_oral: e.pc_oral ?? 0,
        pc_homework: e.pc_homework ?? 0,
        pc_behavior: e.pc_behavior ?? 0,
        pc_job: e.pc_job ?? 0,
        pc_report: e.pc_report ?? 0,
        theory_exam_marks: e.theory_exam_marks ?? 0,
        practical_exam_marks: e.practical_exam_marks ?? 0,
        extra_component_marks: e.extra_component_marks ?? {},
        remarks: e.remarks ?? null,
      }));

      const { data, error: saveErr } = await supabase.rpc('save_assessment_sheet_marks', {
        _sheet_id: sheet.id,
        _entries: payload as unknown as Json,
        _correction_reason: correctionReason || null,
      });

      if (saveErr) throw saveErr;
      emitSync(['marks']);
      await loadSheetDetails(sheet.id);
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const transitionStatus = async (
    action:
      | 'submit'
      | 'return_to_draft'
      | 'review'
      | 'lock'
      | 'unlock'
      | 'release'
      | 'unrelease',
    notes?: string,
  ) => {
    if (!sheet?.id) {
      return { data: null, error: new Error('No assessment sheet is active') };
    }
    try {
      const { data, error: trErr } = await supabase.rpc(
        'transition_assessment_sheet_status',
        {
          _sheet_id: sheet.id,
          _action: action,
          _notes: notes || null,
        },
      );
      if (trErr) throw trErr;
      emitSync(action === 'release' ? ['marks', 'notifications'] : ['marks']);
      await loadSheetDetails(sheet.id);
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const syncAssignments = async (overwriteManual = false) => {
    if (!sheet?.id) {
      return { data: null, error: new Error('No assessment sheet is active') };
    }
    try {
      const { data, error: syncErr } = await supabase.rpc('sync_sheet_assignment_marks', {
        _sheet_id: sheet.id,
        _overwrite_manual: overwriteManual,
      });
      if (syncErr) throw syncErr;
      emitSync(['marks']);
      await loadSheetDetails(sheet.id);
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  return {
    sheet,
    roster,
    auditLogs,
    loading,
    error,
    refetch: initAndLoadSheet,
    saveSheetMarks,
    transitionStatus,
    syncAssignments,
  };
};
