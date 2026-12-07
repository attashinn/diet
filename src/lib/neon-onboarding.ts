import { supabase } from '@/integrations/supabase/client';
import { normalizeTechnologyCode } from '@/hooks/useSubjects';

const NEON_AUTH_BASE_URL =
  import.meta.env.VITE_NEON_AUTH_BASE_URL ||
  'https://ep-delicate-dream-bd7f4frb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';

export interface OnboardUserPayload {
  email: string;
  full_name: string;
  phone?: string | null;
  role: 'teacher' | 'student';
  duplicate_action?: 'skip' | 'update';
  // Teacher fields
  employee_id?: string | null;
  designation?: string | null;
  department?: string | null;
  system_role?: string | null;
  user_system_role?: string | null;
  joining_date?: string | null;
  linkedin_id?: string | null;
  google_sites?: string | null;
  emergency_contact?: string | null;
  nid_number?: string | null;
  blood_group?: string | null;
  // Student fields
  student_id_diploma?: string | null;
  student_contract?: string | null;
  diploma_registration?: string | null;
  roll_number?: string | null;
  registration_number?: string | null;
  technology?: string | null;
  semester?: number | null;
  batch?: string | null;
  guardian_name?: string | null;
  guardian_phone?: string | null;
  address?: string | null;
  admission_gpa?: number | null;
  is_golden_a_plus?: boolean;
  gender?: string | null;
  ssc_roll?: string | null;
  ssc_registration?: string | null;
  ssc_passing_year?: string | null;
  ssc_board?: string | null;
  ssc_group?: string | null;
  personal_email?: string | null;
  date_of_birth?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  permanent_address?: string | null;
}

export interface OnboardUserResult {
  skipped?: boolean;
  duplicate?: boolean;
  updated?: boolean;
  message: string;
  temp_password?: string;
  user_id?: string;
  profile_id?: string;
}

function generateTempPassword(): string {
  const random = Math.random().toString(36).slice(-6);
  return `Diet@${random}9!`;
}

async function provisionNeonAuthUser(
  email: string,
  fullName: string
): Promise<{ userId: string; tempPassword?: string }> {
  if (!NEON_AUTH_BASE_URL || email.endsWith('.dpi')) {
    return { userId: crypto.randomUUID() };
  }

  const tempPassword = generateTempPassword();
  try {
    const res = await fetch(`${NEON_AUTH_BASE_URL}/sign-up/email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: window.location.origin,
      },
      body: JSON.stringify({ email, password: tempPassword, name: fullName }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.user?.id) {
        return { userId: data.user.id, tempPassword };
      }
    }
  } catch (err) {
    console.warn('Neon Auth sign-up fallback to local UUID:', err);
  }
  return { userId: crypto.randomUUID() };
}

export async function onboardUserInNeon(
  payload: OnboardUserPayload
): Promise<OnboardUserResult> {
  const email = payload.email.trim().toLowerCase();
  const fullName = payload.full_name.trim();
  const dupAction = payload.duplicate_action || 'update';

  if (!email || !fullName || !payload.role) {
    throw new Error('Email, full name, and role are required.');
  }

  if (payload.role === 'student' && !payload.roll_number?.trim()) {
    throw new Error('Roll number is required for students.');
  }

  // 1. Check duplicate profile by email
  const { data: existingProfile, error: profLookupErr } = await supabase
    .from('profiles')
    .select('id, user_id, email')
    .ilike('email', email)
    .maybeSingle();

  if (profLookupErr) throw profLookupErr;

  let duplicateReason = existingProfile ? 'Email already exists' : '';

  // 2. Check role-specific duplicate identifiers
  if (!duplicateReason && payload.role === 'student') {
    if (payload.roll_number?.trim()) {
      const { data: rollMatch } = await supabase
        .from('students')
        .select('id, profile_id')
        .eq('roll_number', payload.roll_number.trim())
        .or('is_deleted.eq.false,is_deleted.is.null')
        .maybeSingle();
      if (rollMatch) duplicateReason = 'Roll number already exists';
    }
    if (!duplicateReason && payload.registration_number?.trim()) {
      const { data: regMatch } = await supabase
        .from('students')
        .select('id, profile_id')
        .eq('registration_number', payload.registration_number.trim())
        .or('is_deleted.eq.false,is_deleted.is.null')
        .maybeSingle();
      if (regMatch) duplicateReason = 'Registration number already exists';
    }
  }

  if (!duplicateReason && payload.role === 'teacher' && payload.employee_id?.trim()) {
    const { data: empMatch } = await supabase
      .from('teachers')
      .select('id, profile_id')
      .eq('employee_id', payload.employee_id.trim())
      .or('is_deleted.eq.false,is_deleted.is.null')
      .maybeSingle();
    if (empMatch) duplicateReason = 'Employee ID already exists';
  }

  if (duplicateReason && dupAction === 'skip') {
    return {
      skipped: true,
      duplicate: true,
      message: `Skipped: ${duplicateReason}`,
    };
  }

  let userId = existingProfile?.user_id || '';
  let tempPassword: string | undefined;

  if (!userId) {
    const authRes = await provisionNeonAuthUser(email, fullName);
    userId = authRes.userId;
    tempPassword = authRes.tempPassword;
  }

  const effectiveRole: 'admin' | 'teacher' | 'student' | 'accountant' | 'hod' =
    payload.role === 'teacher' &&
    (payload.user_system_role === 'admin' ||
      payload.user_system_role === 'accountant' ||
      payload.user_system_role === 'hod' ||
      payload.system_role === 'admin' ||
      payload.system_role === 'accountant' ||
      payload.system_role === 'hod')
      ? ((payload.user_system_role || payload.system_role) as 'admin' | 'accountant' | 'hod')
      : payload.role;

  // 3. Insert or update profile
  let profileId = existingProfile?.id || '';
  if (profileId) {
    const { error: updateProfErr } = await supabase
      .from('profiles')
      .update({
        full_name: fullName,
        phone: payload.phone?.trim() || null,
        role: effectiveRole,
      })
      .eq('id', profileId);
    if (updateProfErr) throw updateProfErr;
  } else {
    const { data: insertedProf, error: insertProfErr } = await supabase
      .from('profiles')
      .insert({
        user_id: userId,
        email,
        full_name: fullName,
        phone: payload.phone?.trim() || null,
        role: effectiveRole,
      })
      .select('id')
      .single();
    if (insertProfErr) throw insertProfErr;
    profileId = insertedProf.id;
  }

  // 4. Ensure user_role exists
  const { data: existingRole } = await supabase
    .from('user_roles')
    .select('id')
    .eq('user_id', userId)
    .eq('role', effectiveRole)
    .maybeSingle();

  if (!existingRole) {
    const { error: roleErr } = await supabase
      .from('user_roles')
      .insert({ user_id: userId, role: effectiveRole });
    if (roleErr && !roleErr.message?.toLowerCase().includes('duplicate')) {
      console.warn('Role insert notice:', roleErr.message);
    }
  }

  // 5. Upsert student or teacher record
  if (payload.role === 'student') {
    const normalizedTech = payload.technology
      ? normalizeTechnologyCode(payload.technology) || payload.technology
      : null;

    const studentRecord: Record<string, any> = {
      profile_id: profileId,
      roll_number: payload.roll_number!.trim(),
      registration_number: payload.registration_number?.trim() || null,
      technology: normalizedTech,
      semester: payload.semester || 1,
      batch: payload.batch?.trim() || null,
      guardian_name: payload.guardian_name?.trim() || null,
      guardian_phone: payload.guardian_phone?.trim() || null,
      address: payload.address?.trim() || null,
      admission_gpa: payload.admission_gpa ?? null,
      is_golden_a_plus: Boolean(payload.is_golden_a_plus && (payload.admission_gpa ?? 0) >= 5),
      is_deleted: false,
      deleted_at: null,
    };

    if (payload.student_id_diploma) studentRecord.student_id_diploma = payload.student_id_diploma;
    if (payload.student_contract) studentRecord.student_contract = payload.student_contract;
    if (payload.diploma_registration) studentRecord.diploma_registration = payload.diploma_registration;
    if (payload.gender) studentRecord.gender = payload.gender;
    if (payload.ssc_roll) studentRecord.ssc_roll = payload.ssc_roll;
    if (payload.ssc_registration) studentRecord.ssc_registration = payload.ssc_registration;
    if (payload.ssc_passing_year) studentRecord.ssc_passing_year = payload.ssc_passing_year;
    if (payload.ssc_board) studentRecord.ssc_board = payload.ssc_board;
    if (payload.ssc_group) studentRecord.ssc_group = payload.ssc_group;
    if (payload.personal_email) studentRecord.personal_email = payload.personal_email;
    if (payload.date_of_birth) studentRecord.date_of_birth = payload.date_of_birth;
    if (payload.father_name) studentRecord.father_name = payload.father_name;
    if (payload.mother_name) studentRecord.mother_name = payload.mother_name;
    if (payload.permanent_address) studentRecord.permanent_address = payload.permanent_address;

    const { data: existingStudent } = await supabase
      .from('students')
      .select('id')
      .eq('profile_id', profileId)
      .maybeSingle();

    if (existingStudent) {
      const { error: updErr } = await supabase
        .from('students')
        .update(studentRecord as any)
        .eq('id', existingStudent.id);
      if (updErr) throw updErr;
      return {
        updated: true,
        message: 'Student record updated successfully',
        user_id: userId,
        profile_id: profileId,
      };
    }

    const { error: insErr } = await supabase
      .from('students')
      .insert(studentRecord as any);
    if (insErr) throw insErr;

    return {
      message: tempPassword
        ? `Student added successfully. Temporary password: ${tempPassword}`
        : 'Student added successfully.',
      temp_password: tempPassword,
      user_id: userId,
      profile_id: profileId,
    };
  }

  // Teacher record
  const teacherRecord: Record<string, any> = {
    profile_id: profileId,
    employee_id: payload.employee_id?.trim() || null,
    designation: payload.designation?.trim() || 'Teacher',
    department: payload.department?.trim() || null,
    is_deleted: false,
    deleted_at: null,
  };

  if (payload.user_system_role || payload.system_role) {
    teacherRecord.system_role = payload.user_system_role || payload.system_role;
  }
  if (payload.joining_date) teacherRecord.joining_date = payload.joining_date;
  if (payload.linkedin_id) teacherRecord.linkedin_id = payload.linkedin_id;
  if (payload.google_sites) teacherRecord.google_sites = payload.google_sites;
  if (payload.emergency_contact) teacherRecord.emergency_contact = payload.emergency_contact;
  if (payload.nid_number) teacherRecord.nid_number = payload.nid_number;
  if (payload.blood_group) teacherRecord.blood_group = payload.blood_group;

  const { data: existingTeacher } = await supabase
    .from('teachers')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle();

  if (existingTeacher) {
    const { error: updErr } = await supabase
      .from('teachers')
      .update(teacherRecord as any)
      .eq('id', existingTeacher.id);
    if (updErr) throw updErr;
    return {
      updated: true,
      message: 'Faculty record updated successfully',
      user_id: userId,
      profile_id: profileId,
    };
  }

  const { error: insErr } = await supabase
    .from('teachers')
    .insert(teacherRecord as any);
  if (insErr) throw insErr;

  return {
    message: tempPassword
      ? `Faculty member added successfully. Temporary password: ${tempPassword}`
      : 'Faculty member added successfully.',
    temp_password: tempPassword,
    user_id: userId,
    profile_id: profileId,
  };
}
