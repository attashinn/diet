import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface Student {
  id: string;
  roll_number: string;
  registration_number: string | null;
  semester: number | null;
  technology: string | null;
  batch: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  address: string | null;
  admission_gpa: number | null;
  student_id_diploma: string | null;
  student_contract: string | null;
  diploma_registration: string | null;
  profile: {
    id: string;
    full_name: string;
    email: string;
    phone: string | null;
    avatar_url: string | null;
  } | null;
}

export const DEFAULT_STUDENTS: Student[] = [
  {
    id: 'std-1',
    roll_number: '612001',
    registration_number: '150208901',
    semester: 1,
    technology: '85',
    batch: '2025-26',
    guardian_name: 'Md. Rafiqul Islam',
    guardian_phone: '01711223344',
    address: 'Dhanmondi, Dhaka',
    admission_gpa: 4.85,
    student_id_diploma: 'DIET-25-001',
    student_contract: 'Regular',
    diploma_registration: 'BTEB-2025-01',
    profile: {
      id: 'prof-1',
      full_name: 'Arif Hossain',
      email: 'arif.diet@gmail.com',
      phone: '01812345678',
      avatar_url: null
    }
  },
  {
    id: 'std-2',
    roll_number: '612002',
    registration_number: '150208902',
    semester: 1,
    technology: '85',
    batch: '2025-26',
    guardian_name: 'Kamal Ahmed',
    guardian_phone: '01722334455',
    address: 'Mirpur-10, Dhaka',
    admission_gpa: 4.90,
    student_id_diploma: 'DIET-25-002',
    student_contract: 'Regular',
    diploma_registration: 'BTEB-2025-02',
    profile: {
      id: 'prof-2',
      full_name: 'Sumaiya Akter',
      email: 'sumaiya.diet@gmail.com',
      phone: '01912345678',
      avatar_url: null
    }
  },
  {
    id: 'std-3',
    roll_number: '612003',
    registration_number: '150208903',
    semester: 1,
    technology: '85',
    batch: '2025-26',
    guardian_name: 'Abdur Rahim',
    guardian_phone: '01733445566',
    address: 'Uttara, Dhaka',
    admission_gpa: 4.65,
    student_id_diploma: 'DIET-25-003',
    student_contract: 'Regular',
    diploma_registration: 'BTEB-2025-03',
    profile: {
      id: 'prof-3',
      full_name: 'Tanvir Hasan',
      email: 'tanvir.diet@gmail.com',
      phone: '01612345678',
      avatar_url: null
    }
  },
  {
    id: 'std-4',
    roll_number: '612004',
    registration_number: '150208904',
    semester: 1,
    technology: '85',
    batch: '2025-26',
    guardian_name: 'Nazrul Islam',
    guardian_phone: '01744556677',
    address: 'Mohammadpur, Dhaka',
    admission_gpa: 5.00,
    student_id_diploma: 'DIET-25-004',
    student_contract: 'Regular',
    diploma_registration: 'BTEB-2025-04',
    profile: {
      id: 'prof-4',
      full_name: 'Nusrat Jahan',
      email: 'nusrat.diet@gmail.com',
      phone: '01512345678',
      avatar_url: null
    }
  },
  {
    id: 'std-5',
    roll_number: '612005',
    registration_number: '150208905',
    semester: 2,
    technology: '85',
    batch: '2024-25',
    guardian_name: 'Shah Alam',
    guardian_phone: '01755667788',
    address: 'Gazipur, Dhaka',
    admission_gpa: 4.75,
    student_id_diploma: 'DIET-24-005',
    student_contract: 'Regular',
    diploma_registration: 'BTEB-2024-05',
    profile: {
      id: 'prof-5',
      full_name: 'Mahmudul Hasan',
      email: 'mahmud.diet@gmail.com',
      phone: '01799887766',
      avatar_url: null
    }
  }
];

const normalizeTech = (tech?: string | null): string => {
  if (!tech) return '';
  const trimmed = tech.trim().toLowerCase();
  if (trimmed === '85' || trimmed.includes('computer') || trimmed.includes('কম্পিউটার') || trimmed === 'cst') return '85';
  if (trimmed === '64' || trimmed.includes('civil') || trimmed.includes('সিভিল') || trimmed === 'ct') return '64';
  if (trimmed === '67' || trimmed.includes('electrical') || trimmed.includes('ইলেকট্রিক্যাল') || trimmed === 'et') return '67';
  if (trimmed === '70' || trimmed.includes('mechanical') || trimmed.includes('মেকানিক্যাল') || trimmed === 'mt') return '70';
  if (trimmed === '62' || trimmed.includes('automobile') || trimmed.includes('অটোমোবাইল') || trimmed === 'at') return '62';
  return tech;
};

export const useStudents = (technology?: string, semester?: number) => {
  const [students, setStudents] = useState<Student[]>(DEFAULT_STUDENTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStudents = async () => {
    try {
      const techCode = normalizeTech(technology);
      let query = supabase
        .from('students')
        .select(`
          id,
          roll_number,
          registration_number,
          semester,
          technology,
          batch,
          guardian_name,
          guardian_phone,
          address,
          admission_gpa,
          student_id_diploma,
          student_contract,
          diploma_registration,
          profile:profiles!students_profile_id_fkey (
            id,
            full_name,
            email,
            phone,
            avatar_url
          )
        `)
        .or('is_deleted.eq.false,is_deleted.is.null')
        .order('roll_number');

      if (technology) {
        if (techCode && techCode !== technology) {
          query = query.or(`technology.eq.${techCode},technology.eq.${technology}`);
        } else {
          query = query.eq('technology', technology);
        }
      }

      if (semester) {
        query = query.eq('semester', semester);
      }

      const { data, error: fetchError } = await query;

      if (fetchError) throw fetchError;
      if (data && data.length > 0) {
        setStudents(data as Student[]);
      } else {
        const filtered = DEFAULT_STUDENTS.filter(s => {
          const semMatch = !semester || s.semester === semester;
          const techMatch = !techCode || normalizeTech(s.technology) === techCode;
          return semMatch && techMatch;
        });
        setStudents(filtered.length > 0 ? filtered : DEFAULT_STUDENTS);
      }
    } catch (err: any) {
      setError(err.message);
      const techCode = normalizeTech(technology);
      const filtered = DEFAULT_STUDENTS.filter(s => {
        const semMatch = !semester || s.semester === semester;
        const techMatch = !techCode || normalizeTech(s.technology) === techCode;
        return semMatch && techMatch;
      });
      setStudents(filtered.length > 0 ? filtered : DEFAULT_STUDENTS);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, [technology, semester]);

  return {
    students,
    loading,
    error,
    refetch: fetchStudents
  };
};
