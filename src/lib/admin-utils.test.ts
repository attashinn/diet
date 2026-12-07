import { describe, expect, it } from 'vitest';
import {
  detectUserRoleConflicts,
  formatAccountStatusLabel,
  getMappingIssueLabel,
  isAccountAccessBlocked,
  summarizeMappingReviews,
  validateInstitutionSettings,
} from './admin-utils';

describe('admin-utils', () => {
  it('detects admin+accountant overlaps, role drift, and missing role assignments without flagging revoked accounts', () => {
    const conflicts = detectUserRoleConflicts(
      [
        {
          id: 'p1',
          user_id: 'u1',
          full_name: 'Accounts Officer',
          email: 'accounts@daffodil.ac.bd',
          role: 'accountant',
          account_status: 'active',
        },
        {
          id: 'p2',
          user_id: 'u2',
          full_name: 'System Admin',
          email: 'admin@daffodil.ac.bd',
          role: 'admin',
          account_status: 'active',
        },
        {
          id: 'p3',
          user_id: 'u3',
          full_name: 'Drift User',
          email: 'drift@daffodil.ac.bd',
          role: 'student',
          account_status: 'active',
        },
        {
          id: 'p4',
          user_id: 'u4',
          full_name: 'Revoked User',
          email: 'revoked@daffodil.ac.bd',
          role: 'teacher',
          account_status: 'revoked',
        },
      ],
      [
        { id: 'r1', user_id: 'u1', role: 'admin' },
        { id: 'r2', user_id: 'u1', role: 'accountant' },
        { id: 'r3', user_id: 'u2', role: 'admin' },
        { id: 'r4', user_id: 'u3', role: 'teacher' },
      ],
    );

    expect(conflicts).toHaveLength(2);
    expect(conflicts[0]).toMatchObject({
      userId: 'u1',
      conflictType: 'admin_accountant_overlap',
      suggestedCanonicalRole: 'accountant',
    });
    expect(conflicts[1]).toMatchObject({
      userId: 'u3',
      conflictType: 'profile_role_drift',
      suggestedCanonicalRole: 'teacher',
    });
  });

  it('evaluates account lifecycle status blocks and labels cleanly', () => {
    expect(isAccountAccessBlocked('active')).toBe(false);
    expect(isAccountAccessBlocked('suspended')).toBe(true);
    expect(isAccountAccessBlocked('revoked')).toBe(true);
    expect(formatAccountStatusLabel('suspended')).toBe('Suspended');
    expect(formatAccountStatusLabel('revoked')).toBe('Access Revoked');
  });

  it('summarizes legacy mapping reviews and validates institution settings', () => {
    const summary = summarizeMappingReviews([
      { status: 'pending_review', issue_code: 'ELECTRICAL_EXACT_CODE_COLLISION' },
      { status: 'resolved', issue_code: 'ELECTRICAL_EXACT_CODE_COLLISION' },
      { status: 'ignored', issue_code: 'MISSING_EXPLICIT_SECTION' },
    ]);

    expect(summary.total).toBe(3);
    expect(summary.pending).toBe(1);
    expect(summary.resolved).toBe(1);
    expect(summary.ignored).toBe(1);
    expect(summary.byIssueCode['ELECTRICAL_EXACT_CODE_COLLISION']).toEqual({ total: 2, pending: 1 });
    expect(getMappingIssueLabel('MISSING_EXPLICIT_SECTION')).toBe('Student Missing Section');

    expect(
      validateInstitutionSettings({
        institute_name: '',
        short_code: 'DIET',
        email: 'bad-email',
        website: 'diet.edu.bd',
        allow_public_student_signup: true,
        allow_public_teacher_signup: false,
        require_approval_for_self_signup: false,
        enforce_single_role_per_user: true,
      }).valid,
    ).toBe(false);

    expect(
      validateInstitutionSettings({
        institute_name: 'Daffodil Institute of Engineering & Technology',
        short_code: 'DIET',
        email: 'info@diet.edu.bd',
        website: 'https://diet.edu.bd',
        allow_public_student_signup: true,
        allow_public_teacher_signup: false,
        require_approval_for_self_signup: false,
        enforce_single_role_per_user: true,
      }).valid,
    ).toBe(true);
  });
});
