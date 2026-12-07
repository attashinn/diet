import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { emitSync, useLiveSync } from '@/lib/realtime-sync';
import { assignUserRoleRpc, setUserAccountStatusRpc } from '@/lib/neon-admin';
import type { AccountStatus } from '@/lib/admin-utils';

export type AppRole = 'admin' | 'teacher' | 'student' | 'accountant' | 'hod';

export interface UserRole {
  id: string;
  user_id: string;
  role: AppRole;
  created_at: string;
}

export const useUserRole = (userId?: string) => {
  const [role, setRole] = useState<AppRole | null>(null);
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('active');
  const [statusReason, setStatusReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);

  const fetchRole = useCallback(async (background = false) => {
    if (!userId) {
      loadedUserIdRef.current = null;
      setRole(null);
      setAccountStatus('active');
      setStatusReason(null);
      setLoading(false);
      return;
    }

    const isInitialForUser = loadedUserIdRef.current !== userId;
    if (!background && isInitialForUser) {
      setLoading(true);
    }

    try {
      const [roleRes, profRes] = await Promise.all([
        supabase.rpc('get_user_role', { _user_id: userId }),
        supabase
          .from('profiles')
          .select('account_status, suspension_reason, revocation_reason')
          .eq('user_id', userId)
          .maybeSingle(),
      ]);

      const nextStatus = (
        profRes.data?.account_status === 'suspended' || profRes.data?.account_status === 'revoked'
          ? profRes.data.account_status
          : 'active'
      ) as AccountStatus;

      setAccountStatus(nextStatus);
      setStatusReason(
        nextStatus === 'suspended'
          ? profRes.data?.suspension_reason ?? null
          : nextStatus === 'revoked'
            ? profRes.data?.revocation_reason ?? null
            : null,
      );

      if (nextStatus !== 'active') {
        loadedUserIdRef.current = userId;
        setRole(null);
        return;
      }

      if (roleRes.error) throw roleRes.error;
      loadedUserIdRef.current = userId;
      setRole((roleRes.data as AppRole | null) ?? null);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to resolve role');
      if (!background || isInitialForUser) {
        setRole(null);
      }
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void fetchRole(false);
  }, [fetchRole]);

  useLiveSync(['roles', 'users'], () => void fetchRole(true), { enabled: Boolean(userId) });

  const isActive = accountStatus === 'active';
  const isAdmin = isActive && role === 'admin';
  const isHod = isActive && (role === 'hod' || role === 'admin');
  const isTeacher = isActive && (role === 'teacher' || role === 'hod' || role === 'admin');
  const isAccountant = isActive && (role === 'accountant' || role === 'admin');
  const isStudent = isActive && role === 'student';

  return {
    role,
    accountStatus,
    statusReason,
    loading,
    error,
    isAdmin,
    isHod,
    isTeacher,
    isAccountant,
    isStudent,
    refetch: fetchRole,
  };
};

export const useAllUserRoles = () => {
  const [userRoles, setUserRoles] = useState<(UserRole & { profile?: { full_name: string; email: string } })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAllRoles = useCallback(async () => {
    try {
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
      setError(null);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllRoles();
  }, [fetchAllRoles]);

  useLiveSync(['roles', 'users'], fetchAllRoles);

  const assignRole = async (userId: string, role: AppRole, reason?: string | null) => {
    try {
      const data = await assignUserRoleRpc({ targetUserId: userId, newRole: role, reason });
      await fetchAllRoles();
      emitSync(['roles', 'users', 'teachers', 'activity-logs']);
      return { data, error: null };
    } catch (err: unknown) {
      return { data: null, error: err instanceof Error ? err : new Error('Failed to assign role') };
    }
  };

  const updateRole = async (id: string, role: AppRole, reason?: string | null) => {
    const existing = userRoles.find((r) => r.id === id);
    if (!existing) {
      return { data: null, error: new Error('Role record not found') };
    }
    return assignRole(existing.user_id, role, reason);
  };

  const removeRole = async (id: string, reason?: string | null) => {
    const existing = userRoles.find((r) => r.id === id);
    try {
      if (existing) {
        await setUserAccountStatusRpc({
          targetUserId: existing.user_id,
          status: 'revoked',
          reason: reason || 'Permissions revoked via Role Matrix',
        });
      } else {
        const { error } = await supabase.from('user_roles').delete().eq('id', id);
        if (error) throw error;
      }
      await fetchAllRoles();
      emitSync(['roles', 'users', 'teachers', 'activity-logs']);
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error('Failed to revoke role') };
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
