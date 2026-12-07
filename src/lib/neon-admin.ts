import { getAuthToken, isJwtExpired, refreshNeonJwt, supabase } from '@/integrations/supabase/client';
import { emitSync } from '@/lib/realtime-sync';

const NEON_AUTH_BASE_URL =
  import.meta.env.VITE_NEON_AUTH_BASE_URL ||
  'https://ep-delicate-dream-bd7f4frb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';

export const NEON_FUNCTION_URL = (
  import.meta.env.VITE_NEON_FUNCTION_URL ||
  'https://br-snowy-mountain-bdfdn4tc-api.compute.c-8.us-east-2.aws.neon.tech'
).replace(/\/$/, '');

export async function getValidBearerToken(): Promise<string> {
  let token = getAuthToken();
  if (!token || isJwtExpired(token)) {
    const refreshed = await refreshNeonJwt();
    if (refreshed) token = refreshed;
  }
  return token;
}

export async function callNeonFunction<T = any>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const token = await getValidBearerToken();
  if (!token) {
    throw new Error('Authentication required');
  }
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${NEON_FUNCTION_URL}${path}`, {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Function error (${res.status})`);
  }
  return data as T;
}

/**
 * Resolve a private Neon Object Storage avatar key into a presigned read URL.
 */
export async function getAvatarSignedUrl(key: string): Promise<string | null> {
  try {
    const data = await callNeonFunction<{ url?: string }>(
      `/storage/avatar-url?key=${encodeURIComponent(key)}`,
      { method: 'GET' }
    );
    return data?.url || null;
  } catch {
    return null;
  }
}

/**
 * Upload an avatar image to Neon Object Storage via presigned PUT URL.
 */
export async function uploadAvatarToNeonStorage(
  file: File
): Promise<{ key: string; viewUrl: string }> {
  const presign = await callNeonFunction<{
    key: string;
    uploadUrl: string;
    viewUrl: string;
  }>('/storage/avatar-upload-url', {
    method: 'POST',
    body: JSON.stringify({
      contentType: file.type,
      fileName: file.name,
    }),
  });

  const uploadRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
    body: file,
  });

  if (!uploadRes.ok) {
    throw new Error(`Storage upload failed (${uploadRes.status})`);
  }

  return { key: presign.key, viewUrl: presign.viewUrl };
}

/**
 * Upload an assignment prompt or student submission file to the private `assignments` Neon Object Storage bucket.
 */
export async function uploadAssignmentFileToNeonStorage(params: {
  file: File;
  scope: 'prompt' | 'submission';
  assignmentId?: string;
  teacherAssignmentId?: string;
}): Promise<{ key: string; name: string; mime: string; size: number }> {
  const presign = await callNeonFunction<{
    key: string;
    uploadUrl: string;
  }>('/storage/assignment-upload-url', {
    method: 'POST',
    body: JSON.stringify({
      scope: params.scope,
      assignmentId: params.assignmentId,
      teacherAssignmentId: params.teacherAssignmentId,
      fileName: params.file.name,
      contentType: params.file.type || 'application/octet-stream',
      fileSize: params.file.size,
    }),
  });

  const uploadRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': params.file.type || 'application/octet-stream',
    },
    body: params.file,
  });

  if (!uploadRes.ok) {
    throw new Error(`Assignment file upload failed (${uploadRes.status})`);
  }

  return {
    key: presign.key,
    name: params.file.name,
    mime: params.file.type || 'application/octet-stream',
    size: params.file.size,
  };
}

/**
 * Resolve a private assignment/submission file key into an authorized presigned URL.
 */
export async function getAssignmentFileSignedUrl(key: string): Promise<string> {
  const data = await callNeonFunction<{ url?: string }>(
    `/storage/assignment-download-url?key=${encodeURIComponent(key)}`,
    { method: 'GET' }
  );
  if (!data?.url) {
    throw new Error('Could not generate file download URL');
  }
  return data.url;
}

/**
 * Upload a course material file (notes, PDF, presentation, lab manual) to the private `materials` Neon Object Storage bucket.
 */
export async function uploadCourseMaterialFileToNeonStorage(params: {
  file: File;
  teacherAssignmentId?: string;
  materialId?: string;
}): Promise<{ key: string; name: string; mime: string; size: number }> {
  const presign = await callNeonFunction<{
    key: string;
    uploadUrl: string;
  }>('/storage/material-upload-url', {
    method: 'POST',
    body: JSON.stringify({
      teacherAssignmentId: params.teacherAssignmentId,
      materialId: params.materialId,
      fileName: params.file.name,
      contentType: params.file.type || 'application/octet-stream',
      fileSize: params.file.size,
    }),
  });

  const uploadRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': params.file.type || 'application/octet-stream',
    },
    body: params.file,
  });

  if (!uploadRes.ok) {
    throw new Error(`Course material upload failed (${uploadRes.status})`);
  }

  return {
    key: presign.key,
    name: params.file.name,
    mime: params.file.type || 'application/octet-stream',
    size: params.file.size,
  };
}

/**
 * Resolve a private course material file key into an authorized presigned download URL.
 */
export async function getCourseMaterialSignedUrl(key: string): Promise<string> {
  const data = await callNeonFunction<{ url?: string }>(
    `/storage/material-download-url?key=${encodeURIComponent(key)}`,
    { method: 'GET' }
  );
  if (!data?.url) {
    throw new Error('Could not generate course material download URL');
  }
  return data.url;
}

/**
 * Permanently delete a user from public tables AND neon_auth via Neon Function.
 */
export async function deleteUserCompletely(targetUserId: string): Promise<void> {
  try {
    await callNeonFunction('/admin/delete-user', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    });
  } catch (fnErr) {
    // Fallback to DB RPC if function is temporarily unreachable
    const { error } = await supabase.rpc('admin_delete_user' as any, {
      _target_user_id: targetUserId,
    });
    if (error) throw fnErr;
  }
}

export interface TempPasswordResult {
  userId: string;
  email: string;
  fullName: string;
  role: string;
  tempPassword: string;
}

/**
 * Generate or set a temporary login password for any existing or new user via Neon Function.
 */
export async function setUserTemporaryPassword(params: {
  userId?: string;
  email?: string;
  password?: string;
}): Promise<TempPasswordResult> {
  const data = await callNeonFunction<TempPasswordResult>('/admin/set-temp-password', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  emitSync('activity-logs');
  return data;
}

/**
 * Record an auditable action in PostgreSQL activity_logs and notify live listeners.
 */
export async function logActivity(
  action: string,
  targetType?: string | null,
  targetId?: string | null,
  details?: Record<string, unknown> | null
): Promise<void> {
  try {
    await supabase.rpc('log_activity' as any, {
      _action: action,
      _target_type: targetType ?? null,
      _target_id: targetId ?? null,
      _details: details ?? null,
    });
    emitSync('activity-logs');
  } catch (err) {
    console.warn('Activity log skipped:', err);
  }
}

/**
 * Request a password reset email directly through Neon Auth (Better Auth).
 */
export async function requestNeonPasswordReset(
  email: string,
  redirectTo?: string
): Promise<void> {
  const res = await fetch(`${NEON_AUTH_BASE_URL}/request-password-reset`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: window.location.origin,
    },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      redirectTo: redirectTo || `${window.location.origin}/auth`,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message || data?.error || 'Failed to send password reset email');
  }
}

export interface SendSystemNotificationInput {
  title: string;
  message: string;
  type: string;
  targetType: 'all' | 'role' | 'user';
  role?: string;
  userId?: string;
  technologyCode?: string | null;
}

type RpcCaller = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string } | null }>;

/**
 * Send system notifications via Neon PostgreSQL RPC (no Supabase Edge Functions required).
 */
export async function sendNeonNotification(
  input: SendSystemNotificationInput,
): Promise<number> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('send_system_notification', {
    _title: input.title.trim(),
    _message: input.message.trim(),
    _type: input.type,
    _target_type: input.targetType,
    _role: input.targetType === 'role' ? input.role || 'student' : null,
    _user_id: input.targetType === 'user' ? input.userId?.trim() || null : null,
    _technology_code: input.technologyCode?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'Failed to send notification');
  }

  emitSync(['notifications', 'activity-logs']);
  return Number(data ?? 0);
}

export interface ManageDepartmentHodResult {
  action: 'appoint' | 'reassign' | 'revoke';
  technology_code: string;
  teacher_id?: string;
  teacher_name?: string;
  demoted_previous_count?: number;
  revoked_count?: number;
}

export async function manageDepartmentHod(params: {
  action: 'appoint' | 'reassign' | 'revoke';
  technologyCode: string;
  teacherId?: string | null;
  reason?: string | null;
}): Promise<ManageDepartmentHodResult> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_manage_department_hod', {
    _action: params.action,
    _technology_code: params.technologyCode,
    _teacher_id: params.teacherId || null,
    _reason: params.reason?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'Failed to update department HOD');
  }

  emitSync(['teachers', 'users', 'roles', 'notifications', 'activity-logs']);
  return (data || { action: params.action, technology_code: params.technologyCode }) as ManageDepartmentHodResult;
}

export async function reviewDepartmentRoutinesRpc(params: {
  routineIds: string[];
  decision: 'submit_for_approval' | 'approve_publish' | 'request_revision' | 'cancel';
  notes?: string | null;
}): Promise<number> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('hod_review_department_routines', {
    _routine_ids: params.routineIds,
    _decision: params.decision,
    _notes: params.notes?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'Failed to update routine workflow');
  }

  emitSync(['routines', 'notifications', 'activity-logs']);
  return Number(data ?? 0);
}

/**
 * Provision an Admin or Accountant account directly in Neon Auth + profiles + user_roles.
 */
export async function provisionStaffAccount(params: {
  email: string;
  fullName: string;
  phone?: string | null;
  role: 'admin' | 'accountant';
}): Promise<{ userId: string; profileId: string; tempPassword?: string }> {
  const email = params.email.trim().toLowerCase();
  const fullName = params.fullName.trim();
  if (!email || !fullName) {
    throw new Error('Full name and email are required.');
  }

  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('id, user_id')
    .ilike('email', email)
    .maybeSingle();

  let userId = existingProfile?.user_id || '';
  let tempPassword: string | undefined;

  if (!userId) {
    const generated = `Diet@${Math.random().toString(36).slice(-6)}9!`;
    const res = await fetch(`${NEON_AUTH_BASE_URL}/sign-up/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: window.location.origin,
      },
      body: JSON.stringify({ email, password: generated, name: fullName }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.user?.id) {
      userId = data.user.id;
      tempPassword = generated;
    } else {
      userId = crypto.randomUUID();
    }
  }

  let profileId = existingProfile?.id || '';
  if (profileId) {
    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: fullName,
        phone: params.phone?.trim() || null,
        role: params.role,
      })
      .eq('id', profileId);
    if (error) throw error;
  } else {
    const { data, error } = await supabase
      .from('profiles')
      .insert({
        user_id: userId,
        email,
        full_name: fullName,
        phone: params.phone?.trim() || null,
        role: params.role,
      })
      .select('id')
      .single();
    if (error) throw error;
    profileId = data.id;
  }

  await assignUserRoleRpc({
    targetUserId: userId,
    newRole: params.role,
    reason: 'Staff account provisioned via Admin Console',
  });

  await logActivity('create', 'role', userId, {
    name: fullName,
    email,
    role: params.role,
  });
  emitSync(['users', 'roles']);

  return { userId, profileId, tempPassword };
}

export async function assignUserRoleRpc(params: {
  targetUserId: string;
  newRole: 'admin' | 'hod' | 'teacher' | 'student' | 'accountant';
  reason?: string | null;
}): Promise<{ user_id: string; previous_role: string; role: string; account_status: string }> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_assign_user_role', {
    _target_user_id: params.targetUserId,
    _new_role: params.newRole,
    _reason: params.reason?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'Failed to assign user role');
  }

  emitSync(['users', 'roles', 'teachers', 'activity-logs']);
  return data as { user_id: string; previous_role: string; role: string; account_status: string };
}

export async function setUserAccountStatusRpc(params: {
  targetUserId: string;
  status: 'active' | 'suspended' | 'revoked';
  reason?: string | null;
}): Promise<{ user_id: string; account_status: string; removed_role?: string | null }> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_set_account_status', {
    _target_user_id: params.targetUserId,
    _status: params.status,
    _reason: params.reason?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'Failed to update account status');
  }

  emitSync(['users', 'roles', 'teachers', 'activity-logs']);
  return data as { user_id: string; account_status: string; removed_role?: string | null };
}

export async function resolveRoleConflictRpc(params: {
  targetUserId: string;
  keepRole: 'admin' | 'hod' | 'teacher' | 'student' | 'accountant';
  reason?: string | null;
}): Promise<{ user_id: string; previous_role: string; role: string; account_status: string }> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_resolve_role_conflict', {
    _target_user_id: params.targetUserId,
    _keep_role: params.keepRole,
    _reason: params.reason?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'Failed to resolve role conflict');
  }

  emitSync(['users', 'roles', 'teachers', 'activity-logs']);
  return data as { user_id: string; previous_role: string; role: string; account_status: string };
}

export async function enrollStudentTermRpc(params: {
  studentId: string;
  technologyCode: string;
  semester: number;
  sessionId?: string | null;
  batchId?: string | null;
  sectionId?: string | null;
  generateFees?: boolean;
}): Promise<Record<string, unknown>> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_enroll_student', {
    _student_id: params.studentId,
    _technology_code: params.technologyCode,
    _semester: params.semester,
    _session_id: params.sessionId || null,
    _batch_id: params.batchId || null,
    _section_id: params.sectionId || null,
    _generate_fees: Boolean(params.generateFees),
  });

  if (error) {
    throw new Error(error.message || 'Failed to update student enrollment');
  }

  emitSync(['students', 'assignments', 'fees', 'activity-logs']);
  return (data || {}) as Record<string, unknown>;
}

export async function reviewAcademicMappingRpc(params: {
  reviewId: string;
  decision: 'pending_review' | 'resolved' | 'ignored';
  notes?: string | null;
}): Promise<{ id: string; status: string; resolved_at: string | null }> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_review_academic_mapping', {
    _review_id: params.reviewId,
    _decision: params.decision,
    _notes: params.notes?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'Failed to save mapping review decision');
  }

  emitSync(['assignments', 'subjects', 'students', 'activity-logs']);
  return data as { id: string; status: string; resolved_at: string | null };
}

export async function updateInstitutionSettingsRpc(params: {
  institute_name: string;
  short_code: string;
  bteb_code?: string | null;
  eiin_number?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  current_academic_year?: string | null;
  principal_name?: string | null;
  registrar_name?: string | null;
  allow_public_student_signup: boolean;
  allow_public_teacher_signup: boolean;
  require_approval_for_self_signup: boolean;
  enforce_single_role_per_user: boolean;
}): Promise<Record<string, unknown>> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_update_institution_settings', {
    _institute_name: params.institute_name.trim(),
    _short_code: params.short_code.trim(),
    _bteb_code: params.bteb_code?.trim() || null,
    _eiin_number: params.eiin_number?.trim() || null,
    _email: params.email?.trim() || null,
    _phone: params.phone?.trim() || null,
    _website: params.website?.trim() || null,
    _address: params.address?.trim() || null,
    _current_academic_year: params.current_academic_year?.trim() || null,
    _principal_name: params.principal_name?.trim() || null,
    _registrar_name: params.registrar_name?.trim() || null,
    _allow_public_student_signup: params.allow_public_student_signup,
    _allow_public_teacher_signup: params.allow_public_teacher_signup,
    _require_approval_for_self_signup: params.require_approval_for_self_signup,
    _enforce_single_role_per_user: params.enforce_single_role_per_user,
  });

  if (error) {
    throw new Error(error.message || 'Failed to update institutional settings');
  }

  emitSync(['settings', 'activity-logs']);
  return (data || {}) as Record<string, unknown>;
}

export async function updateAttendancePolicyRpc(params: {
  min_attendance_percentage: number;
  warning_threshold_percentage: number;
  count_late_as_present: boolean;
  late_weight: number;
  count_excused_as_present: boolean;
  exclude_excused_from_total: boolean;
}): Promise<Record<string, unknown>> {
  const rpc = supabase.rpc.bind(supabase) as unknown as RpcCaller;
  const { data, error } = await rpc('admin_update_attendance_policy', {
    _min_attendance_percentage: params.min_attendance_percentage,
    _warning_threshold_percentage: params.warning_threshold_percentage,
    _count_late_as_present: params.count_late_as_present,
    _late_weight: params.late_weight,
    _count_excused_as_present: params.count_excused_as_present,
    _exclude_excused_from_total: params.exclude_excused_from_total,
  });

  if (error) {
    throw new Error(error.message || 'Failed to update attendance policy');
  }

  emitSync(['attendance', 'settings', 'activity-logs']);
  return (data || {}) as Record<string, unknown>;
}
