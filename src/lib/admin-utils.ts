export type AccountStatus = 'active' | 'suspended' | 'revoked';
export type PortalRole = 'admin' | 'hod' | 'teacher' | 'student' | 'accountant';

export interface RoleRecordLite {
  id: string;
  user_id: string;
  role: PortalRole;
}

export interface ProfileRecordLite {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  role: string;
  account_status?: string | null;
}

export interface UserRoleConflict {
  userId: string;
  email: string;
  fullName: string;
  profileRole: string;
  assignedRoles: PortalRole[];
  accountStatus: AccountStatus;
  conflictType: 'multi_role_overlap' | 'admin_accountant_overlap' | 'profile_role_drift' | 'missing_role_assignment';
  suggestedCanonicalRole: PortalRole;
}

export interface InstitutionSettingsInput {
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
}

export interface MappingReviewSummary {
  total: number;
  pending: number;
  resolved: number;
  ignored: number;
  byIssueCode: Record<string, { total: number; pending: number }>;
}

const VALID_PORTAL_ROLES: PortalRole[] = ['admin', 'hod', 'teacher', 'student', 'accountant'];

export function normalizeAccountStatus(status?: string | null): AccountStatus {
  if (status === 'suspended' || status === 'revoked') return status;
  return 'active';
}

export function isAccountAccessBlocked(status?: string | null): boolean {
  const norm = normalizeAccountStatus(status);
  return norm === 'suspended' || norm === 'revoked';
}

export function formatAccountStatusLabel(status?: string | null): string {
  const norm = normalizeAccountStatus(status);
  if (norm === 'suspended') return 'Suspended';
  if (norm === 'revoked') return 'Access Revoked';
  return 'Active';
}

export function detectUserRoleConflicts(
  profiles: ProfileRecordLite[],
  userRoles: RoleRecordLite[],
): UserRoleConflict[] {
  const rolesByUser = new Map<string, PortalRole[]>();
  for (const ur of userRoles) {
    if (!ur.user_id) continue;
    const existing = rolesByUser.get(ur.user_id) || [];
    if (!existing.includes(ur.role)) existing.push(ur.role);
    rolesByUser.set(ur.user_id, existing);
  }

  const conflicts: UserRoleConflict[] = [];
  for (const p of profiles) {
    if (!p.user_id) continue;
    const accountStatus = normalizeAccountStatus(p.account_status);
    const assignedRoles = rolesByUser.get(p.user_id) || [];
    const profileRole = (VALID_PORTAL_ROLES.includes(p.role as PortalRole) ? p.role : 'student') as PortalRole;

    if (accountStatus === 'revoked' && assignedRoles.length === 0) {
      continue;
    }

    if (assignedRoles.length > 1) {
      const hasAdminAccountantOverlap =
        assignedRoles.includes('admin') && assignedRoles.includes('accountant');
      const suggestedCanonicalRole = hasAdminAccountantOverlap
        ? profileRole === 'accountant'
          ? 'accountant'
          : 'accountant'
        : assignedRoles.includes(profileRole)
          ? profileRole
          : assignedRoles[0];

      conflicts.push({
        userId: p.user_id,
        email: p.email,
        fullName: p.full_name,
        profileRole: p.role,
        assignedRoles,
        accountStatus,
        conflictType: hasAdminAccountantOverlap ? 'admin_accountant_overlap' : 'multi_role_overlap',
        suggestedCanonicalRole,
      });
      continue;
    }

    if (assignedRoles.length === 1 && assignedRoles[0] !== p.role) {
      conflicts.push({
        userId: p.user_id,
        email: p.email,
        fullName: p.full_name,
        profileRole: p.role,
        assignedRoles,
        accountStatus,
        conflictType: 'profile_role_drift',
        suggestedCanonicalRole: assignedRoles[0],
      });
      continue;
    }

    if (assignedRoles.length === 0 && accountStatus === 'active') {
      conflicts.push({
        userId: p.user_id,
        email: p.email,
        fullName: p.full_name,
        profileRole: p.role,
        assignedRoles: [],
        accountStatus,
        conflictType: 'missing_role_assignment',
        suggestedCanonicalRole: profileRole,
      });
    }
  }

  return conflicts;
}

export function validateInstitutionSettings(
  input: InstitutionSettingsInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.institute_name || !input.institute_name.trim()) {
    errors.push('Institute name is required.');
  }
  if (!input.short_code || !input.short_code.trim()) {
    errors.push('Short code is required.');
  }
  if (input.email && input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    errors.push('Institutional contact email format is invalid.');
  }
  if (input.website && input.website.trim() && !/^https?:\/\//i.test(input.website.trim())) {
    errors.push('Website URL must start with http:// or https://.');
  }
  return { valid: errors.length === 0, errors };
}

export function summarizeMappingReviews(
  reviews: Array<{ status: string; issue_code: string }>,
): MappingReviewSummary {
  const byIssueCode: Record<string, { total: number; pending: number }> = {};
  let pending = 0;
  let resolved = 0;
  let ignored = 0;

  for (const r of reviews) {
    if (r.status === 'pending_review') pending += 1;
    else if (r.status === 'resolved') resolved += 1;
    else if (r.status === 'ignored') ignored += 1;

    if (!byIssueCode[r.issue_code]) {
      byIssueCode[r.issue_code] = { total: 0, pending: 0 };
    }
    byIssueCode[r.issue_code].total += 1;
    if (r.status === 'pending_review') {
      byIssueCode[r.issue_code].pending += 1;
    }
  }

  return {
    total: reviews.length,
    pending,
    resolved,
    ignored,
    byIssueCode,
  };
}

export function getMappingIssueLabel(issueCode: string): string {
  switch (issueCode) {
    case 'ELECTRICAL_EXACT_CODE_COLLISION':
      return 'Subject Code Collision (Electrical)';
    case 'ELECTRICAL_SUFFIXED_DUPLICATE':
      return 'Suffixed Duplicate Subject';
    case 'PREEXISTING_INACTIVE_SUBJECT':
      return 'Pre-existing Inactive Conflict';
    case 'MISSING_EXPLICIT_SECTION':
      return 'Student Missing Section';
    case 'UNENROLLED_CURRICULUM_SUBJECTS':
      return 'Unenrolled Curriculum Subjects';
    case 'UNRESOLVED_LEGACY_SUBJECT_NAMES':
      return 'Unresolved Teacher Legacy Subjects';
    case 'UNSCOPED_BATCH_ASSIGNMENT':
      return 'Unscoped Teacher Batch Allocation';
    default:
      return issueCode;
  }
}
