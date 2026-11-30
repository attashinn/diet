import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface Scholarship {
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

interface TechnologyFeeStructure {
  id: string;
  technology_code: string;
  fee_group: FeeGroup;
  admission_fee: number;
  lab_dev_fee: number;
  semester_fee: number;
  monthly_fee: number;
  total_package: number;
}

interface FeeHead {
  id: string;
  name: string;
  name_bn: string;
  category: string | null;
  display_order: number;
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
        supabase.from('scholarships').select('*').eq('is_active', true).order('min_gpa'),
        supabase.from('technology_fee_structure').select('*').eq('is_active', true),
        supabase.from('fee_heads').select('*').eq('is_active', true).order('display_order')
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

  // Calculate waiver based on GPA
  const calculateWaiver = (gpa: number) => {
    const scholarship = scholarships.find(
      s => gpa >= s.min_gpa && gpa <= s.max_gpa
    );
    return scholarship ? scholarship.waiver_percentage : 0;
  };

  // Get fee structure for a technology
  const getFeeStructure = (technologyCode: string) => {
    return feeStructures.find(f => f.technology_code === technologyCode);
  };

  // Calculate total fee after waiver
  const calculateTotalFee = (technologyCode: string, gpa: number) => {
    const structure = getFeeStructure(technologyCode);
    if (!structure) return null;

    const waiverPercentage = calculateWaiver(gpa);
    const totalBeforeWaiver = structure.total_package;
    const waiverAmount = (totalBeforeWaiver * waiverPercentage) / 100;
    const totalAfterWaiver = totalBeforeWaiver - waiverAmount;

    return {
      totalBeforeWaiver,
      waiverPercentage,
      waiverAmount,
      totalAfterWaiver,
      structure
    };
  };

  // Get scholarship tier name
  const getScholarshipName = (gpa: number) => {
    const scholarship = scholarships.find(
      s => gpa >= s.min_gpa && gpa <= s.max_gpa
    );
    return scholarship?.name_en || scholarship?.name_bn || 'No Waiver';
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
    refetch: fetchData
  };
};
