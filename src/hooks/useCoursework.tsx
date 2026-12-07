import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import {
  getAssignmentFileSignedUrl,
  uploadAssignmentFileToNeonStorage,
} from '@/lib/neon-admin';
import type { AssignmentRosterEntry } from '@/lib/coursework-utils';

export type AcademicAssignmentStatus = 'draft' | 'published' | 'closed' | 'archived';

export interface AcademicAssignment {
  id: string;
  teacher_assignment_id: string;
  teacher_id: string;
  subject_id: string;
  subject_offering_id: string | null;
  session_id: string | null;
  technology_code: string;
  semester: number;
  batch_id: string | null;
  batch_code: string | null;
  section_id: string | null;
  title: string;
  instructions: string | null;
  max_marks: number;
  due_at: string;
  allow_late_submission: boolean;
  allow_file_submission: boolean;
  allow_text_submission: boolean;
  sync_to_assessment: boolean;
  attachment_key: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  status: AcademicAssignmentStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  subject?: {
    id: string;
    code: string;
    name: string;
    subject_type: string | null;
  } | null;
  teacher?: {
    id: string;
    employee_id: string;
    profile?: {
      full_name: string | null;
    } | null;
  } | null;
  batch_ref?: {
    id: string;
    batch_code: string;
    name: string | null;
  } | null;
  section?: {
    id: string;
    section_code: string;
    name: string | null;
  } | null;
  session?: {
    id: string;
    code: string;
    name: string | null;
  } | null;
}

export interface AssignmentSubmission {
  id: string;
  assignment_id: string;
  student_id: string;
  submission_text: string | null;
  attachment_key: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  status: 'submitted' | 'late' | 'resubmission_requested' | 'graded';
  is_late: boolean;
  attempt_number: number;
  submitted_at: string;
  marks_obtained: number | null;
  feedback: string | null;
  resubmission_reason: string | null;
  graded_by_teacher_id: string | null;
  graded_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssignmentSubmissionEvent {
  id: string;
  submission_id: string;
  assignment_id: string;
  student_id: string;
  event_type: 'submitted' | 'late_submitted' | 'resubmitted' | 'graded' | 'resubmission_requested';
  attempt_number: number;
  marks_obtained: number | null;
  note: string | null;
  actor_name: string | null;
  created_at: string;
}

export interface CreateAssignmentInput {
  teacher_assignment_id: string;
  title: string;
  instructions?: string;
  max_marks: number;
  due_at: string;
  allow_late_submission: boolean;
  allow_file_submission: boolean;
  allow_text_submission: boolean;
  sync_to_assessment: boolean;
  status: 'draft' | 'published';
  batch_id?: string | null;
  section_id?: string | null;
  file?: File | null;
}

export const useCoursework = () => {
  const [assignments, setAssignments] = useState<AcademicAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCoursework = useCallback(async () => {
    try {
      setLoading((prev) => (assignments.length === 0 ? true : prev));

      const [assignRes, subRes] = await Promise.all([
        supabase
          .from('academic_assignments')
          .select(`
            *,
            subject:subjects(id, code, name, subject_type),
            teacher:teachers(id, employee_id, profile:profiles!teachers_profile_id_fkey(full_name)),
            batch_ref:academic_batches(id, batch_code, name),
            section:academic_sections(id, section_code, name),
            session:academic_sessions(id, code, name)
          `)
          .order('due_at', { ascending: false }),
        supabase
          .from('assignment_submissions')
          .select('*')
          .order('submitted_at', { ascending: false }),
      ]);

      if (assignRes.error) throw assignRes.error;
      if (subRes.error) throw subRes.error;

      setAssignments((assignRes.data || []) as unknown as AcademicAssignment[]);
      setSubmissions((subRes.data || []) as unknown as AssignmentSubmission[]);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load assignments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCoursework();
  }, [fetchCoursework]);

  useLiveSync(['coursework', 'assignments', 'students', 'marks'], fetchCoursework, {
    intervalMs: 12000,
  });

  const createAssignment = async (input: CreateAssignmentInput) => {
    try {
      let attachmentMeta: { key: string; name: string; mime: string; size: number } | null = null;
      if (input.file) {
        attachmentMeta = await uploadAssignmentFileToNeonStorage({
          file: input.file,
          scope: 'prompt',
          teacherAssignmentId: input.teacher_assignment_id,
        });
      }

      const { data: tsaRow, error: tsaErr } = await supabase
        .from('teacher_subject_assignments')
        .select('id, teacher_id, subject_id, technology_code, semester, session_id, batch_id, section_id, subject_offering_id')
        .eq('id', input.teacher_assignment_id)
        .single();

      if (tsaErr || !tsaRow) {
        throw new Error(tsaErr?.message || 'Selected teacher allocation could not be found');
      }

      const { data, error: insErr } = await supabase
        .from('academic_assignments')
        .insert([
          {
            teacher_assignment_id: input.teacher_assignment_id,
            teacher_id: tsaRow.teacher_id,
            subject_id: tsaRow.subject_id,
            subject_offering_id: tsaRow.subject_offering_id,
            session_id: tsaRow.session_id,
            technology_code: tsaRow.technology_code,
            semester: tsaRow.semester,
            batch_id: input.batch_id !== undefined ? input.batch_id : tsaRow.batch_id,
            section_id: input.section_id !== undefined ? input.section_id : tsaRow.section_id,
            title: input.title,
            instructions: input.instructions || null,
            max_marks: input.max_marks,
            due_at: input.due_at,
            allow_late_submission: input.allow_late_submission,
            allow_file_submission: input.allow_file_submission,
            allow_text_submission: input.allow_text_submission,
            sync_to_assessment: input.sync_to_assessment,
            status: input.status,
            attachment_key: attachmentMeta?.key || null,
            attachment_name: attachmentMeta?.name || null,
            attachment_mime: attachmentMeta?.mime || null,
            attachment_size: attachmentMeta?.size || null,
          },
        ])
        .select()
        .single();

      if (insErr) throw insErr;
      emitSync(['coursework', 'notifications']);
      await fetchCoursework();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err?.message || 'Failed to create assignment' };
    }
  };

  const updateAssignment = async (
    id: string,
    updates: Partial<{
      title: string;
      instructions: string | null;
      max_marks: number;
      due_at: string;
      allow_late_submission: boolean;
      allow_file_submission: boolean;
      allow_text_submission: boolean;
      sync_to_assessment: boolean;
      status: AcademicAssignmentStatus;
      teacher_assignment_id: string;
      file: File | null;
      removeAttachment: boolean;
    }>
  ) => {
    try {
      const target = assignments.find((a) => a.id === id);
      const payload: Record<string, any> = {};

      if (updates.title !== undefined) payload.title = updates.title;
      if (updates.instructions !== undefined) payload.instructions = updates.instructions;
      if (updates.max_marks !== undefined) payload.max_marks = updates.max_marks;
      if (updates.due_at !== undefined) payload.due_at = updates.due_at;
      if (updates.allow_late_submission !== undefined) payload.allow_late_submission = updates.allow_late_submission;
      if (updates.allow_file_submission !== undefined) payload.allow_file_submission = updates.allow_file_submission;
      if (updates.allow_text_submission !== undefined) payload.allow_text_submission = updates.allow_text_submission;
      if (updates.sync_to_assessment !== undefined) payload.sync_to_assessment = updates.sync_to_assessment;
      if (updates.status !== undefined) payload.status = updates.status;

      if (updates.file) {
        const attachmentMeta = await uploadAssignmentFileToNeonStorage({
          file: updates.file,
          scope: 'prompt',
          assignmentId: id,
          teacherAssignmentId: updates.teacher_assignment_id || target?.teacher_assignment_id,
        });
        payload.attachment_key = attachmentMeta.key;
        payload.attachment_name = attachmentMeta.name;
        payload.attachment_mime = attachmentMeta.mime;
        payload.attachment_size = attachmentMeta.size;
      } else if (updates.removeAttachment) {
        payload.attachment_key = null;
        payload.attachment_name = null;
        payload.attachment_mime = null;
        payload.attachment_size = null;
      }

      const { data, error: updErr } = await supabase
        .from('academic_assignments')
        .update(payload)
        .eq('id', id)
        .select()
        .single();

      if (updErr) throw updErr;
      emitSync(['coursework', 'notifications']);
      await fetchCoursework();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err?.message || 'Failed to update assignment' };
    }
  };

  const deleteAssignment = async (id: string) => {
    try {
      const { error: delErr } = await supabase.from('academic_assignments').delete().eq('id', id);
      if (delErr) throw delErr;
      emitSync('coursework');
      await fetchCoursework();
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Failed to delete assignment' };
    }
  };

  const fetchAssignmentRoster = useCallback(async (assignmentId: string) => {
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_assignment_roster', {
        _assignment_id: assignmentId,
      });
      if (rpcErr) throw rpcErr;
      return { roster: (data || []) as AssignmentRosterEntry[], error: null };
    } catch (err: any) {
      return { roster: [], error: err?.message || 'Failed to load assignment roster' };
    }
  }, []);

  const fetchSubmissionEvents = useCallback(async (assignmentId: string) => {
    try {
      const { data, error: evErr } = await supabase
        .from('assignment_submission_events')
        .select('*')
        .eq('assignment_id', assignmentId)
        .order('created_at', { ascending: false });
      if (evErr) throw evErr;
      return { events: (data || []) as AssignmentSubmissionEvent[], error: null };
    } catch (err: any) {
      return { events: [], error: err?.message || 'Failed to load submission events' };
    }
  }, []);

  const submitStudentAnswer = async (params: {
    assignmentId: string;
    submissionText?: string | null;
    file?: File | null;
    existingAttachment?: {
      key: string | null;
      name: string | null;
      mime: string | null;
      size: number | null;
    };
  }) => {
    try {
      let key = params.existingAttachment?.key || null;
      let name = params.existingAttachment?.name || null;
      let mime = params.existingAttachment?.mime || null;
      let size = params.existingAttachment?.size || null;

      if (params.file) {
        const uploaded = await uploadAssignmentFileToNeonStorage({
          file: params.file,
          scope: 'submission',
          assignmentId: params.assignmentId,
        });
        key = uploaded.key;
        name = uploaded.name;
        mime = uploaded.mime;
        size = uploaded.size;
      }

      const { data, error: rpcErr } = await supabase.rpc('submit_student_assignment', {
        _assignment_id: params.assignmentId,
        _submission_text: params.submissionText?.trim() || null,
        _attachment_key: key,
        _attachment_name: name,
        _attachment_mime: mime,
        _attachment_size: size,
      });

      if (rpcErr) throw rpcErr;
      emitSync(['coursework', 'notifications']);
      await fetchCoursework();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err?.message || 'Submission failed' };
    }
  };

  const reviewSubmission = async (params: {
    submissionId: string;
    action: 'grade' | 'request_resubmission';
    marksObtained?: number | null;
    feedback?: string | null;
    resubmissionReason?: string | null;
  }) => {
    try {
      const { data, error: rpcErr } = await supabase.rpc('review_assignment_submission', {
        _submission_id: params.submissionId,
        _action: params.action,
        _marks_obtained: params.action === 'grade' ? (params.marksObtained ?? null) : null,
        _feedback: params.feedback?.trim() || null,
        _resubmission_reason: params.resubmissionReason?.trim() || null,
      });

      if (rpcErr) throw rpcErr;
      emitSync(['coursework', 'marks', 'notifications']);
      await fetchCoursework();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err?.message || 'Failed to review submission' };
    }
  };

  const openAttachment = async (key: string) => {
    const signedUrl = await getAssignmentFileSignedUrl(key);
    window.open(signedUrl, '_blank', 'noopener,noreferrer');
    return signedUrl;
  };

  return {
    assignments,
    submissions,
    loading,
    error,
    refetch: fetchCoursework,
    createAssignment,
    updateAssignment,
    deleteAssignment,
    fetchAssignmentRoster,
    fetchSubmissionEvents,
    submitStudentAnswer,
    reviewSubmission,
    openAttachment,
  };
};
