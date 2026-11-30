import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';

export type AppRole = 'admin' | 'teacher' | 'student' | 'accountant';

export interface UserRole {
  id: string;
  user_id: string;
  role: AppRole;
  created_at: string;
}

export const useUserRole = (userId?: string) => {
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRole = async () => {
    if (!userId) {
      setRole(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      
      // Use security definer function to get verified user role from database
      const { data, error: fetchError } = await supabase
        .rpc('get_user_role', { _user_id: userId });

      if (fetchError) throw fetchError;
      if (data) {
        setRole(data as AppRole);
        return;
      }
      
      // Fallback: check profile role if no user_roles entry
      const { data: profileData } = await supabase
        .from('profiles')
        .select('role')
        .eq('user_id', userId)
        .single();
      
      if (profileData?.role) {
        setRole(profileData.role as AppRole);
      } else {
        setRole(null);
      }
    } catch (err: any) {
      setError(err.message);
      // Fallback to profiles table on RPC exception
      try {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('role')
          .eq('user_id', userId)
          .single();
        
        if (profileData?.role) {
          setRole(profileData.role as AppRole);
        } else {
          setRole(null);
        }
      } catch {
        setRole(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRole();
  }, [userId]);

  const isAdmin = role === 'admin';
  const isTeacher = role === 'teacher' || role === 'admin';
  const isAccountant = role === 'accountant' || role === 'admin';
  const isStudent = role === 'student';

  return {
    role,
    loading,
    error,
    isAdmin,
    isTeacher,
    isAccountant,
    isStudent,
    refetch: fetchRole
  };
};

export const useAllUserRoles = () => {
  const [userRoles, setUserRoles] = useState<(UserRole & { profile?: { full_name: string; email: string } })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAllRoles = async () => {
    try {
      setLoading(true);
      
      const { data, error: fetchError } = await supabase
        .from('user_roles')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      
      const rolesWithProfiles = await Promise.all((data || []).map(async (r) => {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('full_name, email')
          .eq('user_id', r.user_id)
          .single();
        
        return {
          ...r,
          profile: profileData || undefined
        };
      }));

      setUserRoles(rolesWithProfiles);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllRoles();
  }, []);

  const assignRole = async (userId: string, role: AppRole) => {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .insert([{ user_id: userId, role }])
        .select()
        .single();

      if (error) throw error;
      await fetchAllRoles();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const updateRole = async (id: string, role: AppRole) => {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .update({ role })
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      await fetchAllRoles();
      return { data, error: null };
    } catch (err: any) {
      return { data: null, error: err };
    }
  };

  const removeRole = async (id: string) => {
    try {
      const { error } = await supabase
        .from('user_roles')
        .delete()
        .eq('id', id);

      if (error) throw error;
      await fetchAllRoles();
      return { error: null };
    } catch (err: any) {
      return { error: err };
    }
  };

  return {
    userRoles,
    loading,
    error,
    assignRole,
    updateRole,
    removeRole,
    refetch: fetchAllRoles
  };
};
