import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface Subject {
  id: string;
  code: string;
  name: string;
  name_bn: string | null;
  semester: number;
  credit_theory: number;
  credit_practical: number;
  credit_total: number;
  subject_type: 'theory' | 'practical' | 'both';
  technology: string;
  is_active: boolean;
}

export const normalizeTechnologyCode = (tech?: string | null): string => {
  if (!tech) return '';
  const trimmed = tech.trim().toLowerCase();
  if (trimmed === '85' || trimmed.includes('computer') || trimmed.includes('কম্পিউটার') || trimmed === 'cst') return '85';
  if (trimmed === '64' || trimmed.includes('civil') || trimmed.includes('সিভিল') || trimmed === 'ct') return '64';
  if (trimmed === '67' || trimmed.includes('electrical') || trimmed.includes('ইলেকট্রিক্যাল') || trimmed === 'et') return '67';
  if (trimmed === '70' || trimmed.includes('mechanical') || trimmed.includes('মেকানিক্যাল') || trimmed === 'mt') return '70';
  if (trimmed === '62' || trimmed.includes('automobile') || trimmed.includes('অটোমোবাইল') || trimmed === 'at') return '62';
  if (trimmed === '11' || trimmed.includes('yarn')) return '11';
  if (trimmed === '12' || trimmed.includes('fabric')) return '12';
  if (trimmed === '13' || trimmed.includes('wet')) return '13';
  return tech;
};

export const DEFAULT_SUBJECTS: Subject[] = [
  // Computer Science & Technology (CST - 85)
  { id: 'sub-1', code: '66611', name: 'Computer Application', name_bn: 'Computer Application', semester: 1, credit_theory: 0, credit_practical: 3, credit_total: 3, subject_type: 'practical', technology: '85', is_active: true },
  { id: 'sub-2', code: '65911', name: 'Mathematics-1', name_bn: 'Mathematics-1', semester: 1, credit_theory: 3, credit_practical: 3, credit_total: 4, subject_type: 'both', technology: '85', is_active: true },
  { id: 'sub-3', code: '65913', name: 'Chemistry', name_bn: 'Chemistry', semester: 1, credit_theory: 3, credit_practical: 3, credit_total: 4, subject_type: 'both', technology: '85', is_active: true },
  { id: 'sub-4', code: '65712', name: 'English-1', name_bn: 'English-1', semester: 1, credit_theory: 2, credit_practical: 0, credit_total: 2, subject_type: 'theory', technology: '85', is_active: true },
  { id: 'sub-5', code: '61011', name: 'Engineering Drawing', name_bn: 'Engineering Drawing', semester: 1, credit_theory: 0, credit_practical: 3, credit_total: 3, subject_type: 'practical', technology: '85', is_active: true },
  { id: 'sub-6', code: '65812', name: 'Physical Education & Life Skills', name_bn: 'Physical Education', semester: 1, credit_theory: 0, credit_practical: 2, credit_total: 2, subject_type: 'practical', technology: '85', is_active: true },
  { id: 'sub-7', code: '66621', name: 'Database Management', name_bn: 'Database Management', semester: 2, credit_theory: 3, credit_practical: 3, credit_total: 4, subject_type: 'both', technology: '85', is_active: true },
  { id: 'sub-8', code: '66622', name: 'Data Structures & Algorithms', name_bn: 'Data Structures', semester: 2, credit_theory: 3, credit_practical: 3, credit_total: 4, subject_type: 'both', technology: '85', is_active: true },
  { id: 'sub-9', code: '66623', name: 'Object Oriented Programming', name_bn: 'OOP with Java', semester: 2, credit_theory: 2, credit_practical: 3, credit_total: 3, subject_type: 'both', technology: '85', is_active: true },
  
  // Civil Technology (CT - 64)
  { id: 'sub-ct-1', code: '66411', name: 'Civil Engineering Materials', name_bn: 'Civil Engineering Materials', semester: 1, credit_theory: 2, credit_practical: 3, credit_total: 3, subject_type: 'both', technology: '64', is_active: true },
  { id: 'sub-ct-2', code: '65911', name: 'Mathematics-1', name_bn: 'Mathematics-1', semester: 1, credit_theory: 3, credit_practical: 3, credit_total: 4, subject_type: 'both', technology: '64', is_active: true },
  { id: 'sub-ct-3', code: '66412', name: 'Civil Drafting-1', name_bn: 'Civil Drafting-1', semester: 1, credit_theory: 1, credit_practical: 3, credit_total: 2, subject_type: 'both', technology: '64', is_active: true },
  
  // Electrical Technology (ET - 67)
  { id: 'sub-et-1', code: '66711', name: 'Basic Electricity', name_bn: 'Basic Electricity', semester: 1, credit_theory: 3, credit_practical: 3, credit_total: 4, subject_type: 'both', technology: '67', is_active: true },
  { id: 'sub-et-2', code: '66712', name: 'Electrical Engineering Materials', name_bn: 'Electrical Materials', semester: 1, credit_theory: 2, credit_practical: 0, credit_total: 2, subject_type: 'theory', technology: '67', is_active: true },

  // Mechanical Technology (MT - 70)
  { id: 'sub-mt-1', code: '67011', name: 'Mechanical Engineering Materials', name_bn: 'Mechanical Materials', semester: 1, credit_theory: 2, credit_practical: 3, credit_total: 3, subject_type: 'both', technology: '70', is_active: true },
  { id: 'sub-mt-2', code: '67012', name: 'Machine Shop Practice-1', name_bn: 'Machine Shop Practice', semester: 1, credit_theory: 1, credit_practical: 6, credit_total: 3, subject_type: 'practical', technology: '70', is_active: true }
];

export const useSubjects = (semester?: number, technology?: string) => {
  const [subjects, setSubjects] = useState<Subject[]>(DEFAULT_SUBJECTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSubjects = async () => {
    try {
      const techCode = normalizeTechnologyCode(technology);
      let query = supabase
        .from('subjects')
        .select('*')
        .eq('is_active', true)
        .order('semester')
        .order('code');

      if (semester) {
        query = query.eq('semester', semester);
      }

      if (technology) {
        if (techCode && techCode !== technology) {
          query = query.or(`technology.eq.${techCode},technology.eq.${technology}`);
        } else {
          query = query.eq('technology', technology);
        }
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;
      if (data && data.length > 0) {
        setSubjects(data as Subject[]);
      } else {
        const filtered = DEFAULT_SUBJECTS.filter(s => {
          const semMatch = !semester || s.semester === semester;
          const techMatch = !techCode || normalizeTechnologyCode(s.technology) === techCode;
          return semMatch && techMatch;
        });
        setSubjects(filtered.length > 0 ? filtered : DEFAULT_SUBJECTS.filter(s => !semester || s.semester === semester));
      }
    } catch (err: any) {
      setError(err.message);
      const techCode = normalizeTechnologyCode(technology);
      const filtered = DEFAULT_SUBJECTS.filter(s => {
        const semMatch = !semester || s.semester === semester;
        const techMatch = !techCode || normalizeTechnologyCode(s.technology) === techCode;
        return semMatch && techMatch;
      });
      setSubjects(filtered.length > 0 ? filtered : DEFAULT_SUBJECTS.filter(s => !semester || s.semester === semester));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubjects();
  }, [semester, technology]);

  const addSubject = async (subject: Omit<Subject, 'id' | 'credit_total' | 'is_active'>) => {
    const { data, error } = await supabase
      .from('subjects')
      .insert([subject])
      .select()
      .single();

    if (!error && data) {
      setSubjects([...subjects, data as Subject]);
    }

    return { data, error };
  };

  const updateSubject = async (id: string, updates: Partial<Subject>) => {
    const { error } = await supabase
      .from('subjects')
      .update(updates)
      .eq('id', id);

    if (!error) {
      setSubjects(subjects.map(s => s.id === id ? { ...s, ...updates } : s));
    }

    return { error };
  };

  const deleteSubject = async (id: string) => {
    const { error } = await supabase
      .from('subjects')
      .update({ is_active: false })
      .eq('id', id);

    if (!error) {
      setSubjects(subjects.filter(s => s.id !== id));
    }

    return { error };
  };

  const getSubjectsBySemester = () => {
    const grouped: Record<number, Subject[]> = {};
    for (let i = 1; i <= 8; i++) {
      grouped[i] = subjects.filter(s => s.semester === i);
    }
    return grouped;
  };

  return {
    subjects,
    loading,
    error,
    addSubject,
    updateSubject,
    deleteSubject,
    getSubjectsBySemester,
    refetch: fetchSubjects
  };
};
