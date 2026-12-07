import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';

export interface AcademicSession {
  id: string;
  code: string;
  name: string;
  start_year: number;
  end_year: number | null;
  is_current: boolean;
  is_active: boolean;
}

export interface SemesterRecord {
  number: number;
  code: string;
  name: string;
  sort_order: number;
}

export interface AcademicBatch {
  id: string;
  batch_code: string;
  name: string;
  session_id: string;
  technology_code: string;
  current_semester: number;
  is_active: boolean;
}

export interface AcademicSection {
  id: string;
  batch_id: string;
  session_id: string;
  technology_code: string;
  semester: number;
  section_code: string;
  name: string;
  is_active: boolean;
}

export interface SubjectOffering {
  id: string;
  subject_id: string;
  session_id: string;
  technology_code: string;
  semester: number;
  batch_id: string | null;
  section_id: string | null;
  is_active: boolean;
}

export interface AcademicMappingReview {
  id: string;
  entity_type: string;
  entity_id: string | null;
  secondary_entity_id: string | null;
  issue_code: string;
  description: string;
  details: Record<string, unknown>;
  status: 'pending_review' | 'resolved' | 'ignored';
  created_at: string;
  resolved_at: string | null;
}

export const useAcademicStructure = (options?: { includeReviews?: boolean }) => {
  const includeReviews = options?.includeReviews ?? false;

  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [semesters, setSemesters] = useState<SemesterRecord[]>([]);
  const [batches, setBatches] = useState<AcademicBatch[]>([]);
  const [sections, setSections] = useState<AcademicSection[]>([]);
  const [offerings, setOfferings] = useState<SubjectOffering[]>([]);
  const [reviews, setReviews] = useState<AcademicMappingReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStructure = useCallback(async () => {
    try {
      setLoading(true);
      const [sessRes, semRes, batchRes, secRes, offRes, revRes] = await Promise.all([
        supabase
          .from('academic_sessions')
          .select('*')
          .eq('is_active', true)
          .order('is_current', { ascending: false })
          .order('start_year', { ascending: false }),
        supabase
          .from('semesters')
          .select('*')
          .order('sort_order', { ascending: true }),
        supabase
          .from('academic_batches')
          .select('*')
          .eq('is_active', true)
          .order('batch_code', { ascending: false }),
        supabase
          .from('academic_sections')
          .select('*')
          .eq('is_active', true)
          .order('section_code', { ascending: true }),
        supabase
          .from('subject_offerings')
          .select('*')
          .eq('is_active', true),
        includeReviews
          ? supabase
              .from('academic_mapping_reviews')
              .select('*')
              .order('status', { ascending: true })
              .order('entity_type', { ascending: true })
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (sessRes.error) throw sessRes.error;
      if (semRes.error) throw semRes.error;
      if (batchRes.error) throw batchRes.error;
      if (secRes.error) throw secRes.error;
      if (offRes.error) throw offRes.error;
      if (revRes.error) throw revRes.error;

      setSessions((sessRes.data || []) as AcademicSession[]);
      setSemesters((semRes.data || []) as SemesterRecord[]);
      setBatches((batchRes.data || []) as AcademicBatch[]);
      setSections((secRes.data || []) as AcademicSection[]);
      setOfferings((offRes.data || []) as SubjectOffering[]);
      setReviews((revRes.data || []) as AcademicMappingReview[]);
      setError(null);
    } catch (err: any) {
      setError(err.message || 'Failed to load academic structure');
    } finally {
      setLoading(false);
    }
  }, [includeReviews]);

  useEffect(() => {
    fetchStructure();
  }, [fetchStructure]);

  useLiveSync(['assignments', 'subjects', 'students'], fetchStructure);

  const updateReviewStatus = async (
    reviewId: string,
    status: 'pending_review' | 'resolved' | 'ignored',
  ) => {
    const resolvedAt = status === 'pending_review' ? null : new Date().toISOString();
    const { error: updateErr } = await supabase
      .from('academic_mapping_reviews')
      .update({ status, resolved_at: resolvedAt })
      .eq('id', reviewId);

    if (!updateErr) {
      setReviews((prev) =>
        prev.map((r) => (r.id === reviewId ? { ...r, status, resolved_at: resolvedAt } : r)),
      );
      emitSync('assignments');
    }

    return { error: updateErr };
  };

  return {
    sessions,
    semesters,
    batches,
    sections,
    offerings,
    reviews,
    loading,
    error,
    refetch: fetchStructure,
    updateReviewStatus,
  };
};
