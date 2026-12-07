import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

export interface Scholarship {
  id: string;
  name: string;
  name_bn: string;
  min_gpa: number;
  max_gpa: number;
  waiver_percentage: number;
  description: string | null;
  is_active: boolean;
}

type FeeGroup = 'A' | 'B';

export interface TechnologyFeeStructure {
  id: string;
  technology_code: string;
  fee_group: FeeGroup;
  admission_fee: number;
  lab_dev_fee: number;
  board_registration_fee?: number;
  semester_fee: number;
  monthly_fee: number;
  midterm_fee?: number;
  special_course_total?: number;
  special_course_installments?: number;
  total_package: number;
}

export interface FeeHead {
  id: string;
  name: string;
  name_bn: string;
  category: string | null;
  display_order: number;
  is_active?: boolean;
}

export const useScholarships = () => {
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [feeStructures, setFeeStructures] = useState<TechnologyFeeStructure[]>([]);
  const [feeHeads, setFeeHeads] = useState<FeeHead[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchData = async () => {
    try {
      setLoading(true);

      const [scholarshipsRes, feeStructuresRes, feeHeadsRes] = await Promise.all([
        supabase.from('scholarships').select('*').eq('is_active', true).order('waiver_percentage'),
        supabase.from('technology_fee_structure').select('*').eq('is_active', true),
        supabase.from('fee_heads').select('*').eq('is_active', true).order('display_order'),
      ]);

      if (scholarshipsRes.error) throw scholarshipsRes.error;
      if (feeStructuresRes.error) throw feeStructuresRes.error;
      if (feeHeadsRes.error) throw feeHeadsRes.error;

      setScholarships(scholarshipsRes.data || []);
      setFeeStructures((feeStructuresRes.data || []) as TechnologyFeeStructure[]);
      setFeeHeads(feeHeadsRes.data || []);
    } catch (error: any) {
      console.error('Error fetching scholarship data:', error);
      toast({
        title: "Error",
        description: "Failed to load scholarship data",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const findMatchingScholarship = (gpa: number, isGolden = false): Scholarship | undefined => {
    if (isNaN(gpa) || gpa <= 0) return undefined;
    if (isGolden && gpa >= 5.0) {
      return (
        scholarships.find(
          (s) => s.name.toLowerCase().includes('golden') || s.waiver_percentage === 100
        ) || scholarships.find((s) => gpa >= s.min_gpa && gpa <= s.max_gpa)
      );
    }
    // Match non-golden tier first, ordered highest waiver within range
    const nonGolden = scholarships.filter(
      (s) => !s.name.toLowerCase().includes('golden') && gpa >= s.min_gpa && gpa <= s.max_gpa
    );
    if (nonGolden.length > 0) {
      return nonGolden.sort((a, b) => b.waiver_percentage - a.waiver_percentage)[0];
    }
    return scholarships.find((s) => gpa >= s.min_gpa && gpa <= s.max_gpa);
  };

  // Calculate waiver percentage based on GPA & optional Golden A+ flag
  const calculateWaiver = (gpa: number, isGolden = false) => {
    const scholarship = findMatchingScholarship(gpa, isGolden);
    return scholarship ? scholarship.waiver_percentage : 0;
  };

  // Get fee structure for a technology
  const getFeeStructure = (technologyCode: string) => {
    return feeStructures.find((f) => f.technology_code === technologyCode);
  };

  // Calculate total fee after tuition waiver (DIET Merit Scholarship applies to monthly tuition)
  const calculateTotalFee = (technologyCode: string, gpa: number, isGolden = false) => {
    const structure = getFeeStructure(technologyCode);
    if (!structure) return null;

    const waiverPercentage = calculateWaiver(gpa, isGolden);
    const totalBeforeWaiver = Number(structure.total_package);
    const tuitionBeforeWaiver = Number(structure.monthly_fee) * 48;
    const waiverAmount = Math.round((tuitionBeforeWaiver * waiverPercentage) / 100);
    const totalAfterWaiver = totalBeforeWaiver - waiverAmount;

    return {
      totalBeforeWaiver,
      tuitionBeforeWaiver,
      waiverPercentage,
      waiverAmount,
      totalAfterWaiver,
      structure,
    };
  };

  // Get scholarship tier name
  const getScholarshipName = (gpa: number, isGolden = false) => {
    const scholarship = findMatchingScholarship(gpa, isGolden);
    return scholarship?.name || scholarship?.name_bn || 'No Waiver';
  };

  return {
    scholarships,
    feeStructures,
    feeHeads,
    loading,
    calculateWaiver,
    getFeeStructure,
    calculateTotalFee,
    getScholarshipName,
    findMatchingScholarship,
    refetch: fetchData,
  };
};
