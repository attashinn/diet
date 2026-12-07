import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import {
  getCourseMaterialSignedUrl,
  uploadCourseMaterialFileToNeonStorage,
} from '@/lib/neon-admin';
import type { CourseMaterialStatus, CourseMaterialType } from '@/lib/course-materials-utils';

export interface CourseMaterial {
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
  description: string | null;
  material_type: CourseMaterialType;
  chapter: string;
  topic: string;
  external_url: string | null;
  attachment_key: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  status: CourseMaterialStatus;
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

export interface CreateCourseMaterialInput {
  teacher_assignment_id: string;
  title: string;
  description?: string;
  material_type: CourseMaterialType;
  chapter: string;
  topic: string;
  external_url?: string | null;
  status: 'draft' | 'published';
  file?: File | null;
}

export const useCourseMaterials = () => {
  const [materials, setMaterials] = useState<CourseMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMaterials = useCallback(async () => {
    try {
      setLoading((prev) => (materials.length === 0 ? true : prev));

      const { data, error: fetchErr } = await supabase
        .from('course_materials')
        .select(`
          *,
          subject:subjects(id, code, name, subject_type),
          teacher:teachers(id, employee_id, profile:profiles!teachers_profile_id_fkey(full_name)),
          batch_ref:academic_batches(id, batch_code, name),
          section:academic_sections(id, section_code, name),
          session:academic_sessions(id, code, name)
        `)
        .order('updated_at', { ascending: false });

      if (fetchErr) throw fetchErr;
      setMaterials((data || []) as unknown as CourseMaterial[]);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load course materials');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchMaterials();
  }, [fetchMaterials]);

  useLiveSync(['materials', 'assignments', 'students'], fetchMaterials, {
    intervalMs: 12000,
  });

  const createMaterial = async (input: CreateCourseMaterialInput) => {
    try {
      let attachmentMeta: { key: string; name: string; mime: string; size: number } | null = null;
      if (input.file) {
        attachmentMeta = await uploadCourseMaterialFileToNeonStorage({
          file: input.file,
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
        .from('course_materials')
        .insert([
          {
            teacher_assignment_id: input.teacher_assignment_id,
            teacher_id: tsaRow.teacher_id,
            subject_id: tsaRow.subject_id,
            subject_offering_id: tsaRow.subject_offering_id,
            session_id: tsaRow.session_id,
            technology_code: tsaRow.technology_code,
            semester: tsaRow.semester,
            batch_id: tsaRow.batch_id,
            section_id: tsaRow.section_id,
            title: input.title,
            description: input.description || null,
            material_type: input.material_type,
            chapter: input.chapter,
            topic: input.topic,
            external_url: input.external_url?.trim() || null,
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
      emitSync(['materials', 'notifications']);
      await fetchMaterials();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err?.message || 'Failed to upload course material' };
    }
  };

  const updateMaterial = async (
    id: string,
    updates: Partial<{
      title: string;
      description: string | null;
      material_type: CourseMaterialType;
      chapter: string;
      topic: string;
      external_url: string | null;
      status: CourseMaterialStatus;
      file: File | null;
      removeAttachment: boolean;
    }>
  ) => {
    try {
      const target = materials.find((m) => m.id === id);
      const payload: Record<string, any> = {};

      if (updates.title !== undefined) payload.title = updates.title;
      if (updates.description !== undefined) payload.description = updates.description;
      if (updates.material_type !== undefined) payload.material_type = updates.material_type;
      if (updates.chapter !== undefined) payload.chapter = updates.chapter;
      if (updates.topic !== undefined) payload.topic = updates.topic;
      if (updates.external_url !== undefined) payload.external_url = updates.external_url?.trim() || null;
      if (updates.status !== undefined) payload.status = updates.status;

      if (updates.file) {
        const attachmentMeta = await uploadCourseMaterialFileToNeonStorage({
          file: updates.file,
          materialId: id,
          teacherAssignmentId: target?.teacher_assignment_id,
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
        .from('course_materials')
        .update(payload)
        .eq('id', id)
        .select()
        .single();

      if (updErr) throw updErr;
      emitSync(['materials', 'notifications']);
      await fetchMaterials();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err?.message || 'Failed to update course material' };
    }
  };

  const deleteMaterial = async (id: string) => {
    try {
      const { error: delErr } = await supabase.from('course_materials').delete().eq('id', id);
      if (delErr) throw delErr;
      emitSync('materials');
      await fetchMaterials();
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Failed to delete course material' };
    }
  };

  const openMaterialAttachment = async (key: string) => {
    const signedUrl = await getCourseMaterialSignedUrl(key);
    window.open(signedUrl, '_blank', 'noopener,noreferrer');
    return signedUrl;
  };

  return {
    materials,
    loading,
    error,
    refetch: fetchMaterials,
    createMaterial,
    updateMaterial,
    deleteMaterial,
    openMaterialAttachment,
  };
};
