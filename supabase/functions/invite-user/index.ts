import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

function sanitizeError(error: any): string {
  const msg = error?.message || '';
  if (msg.includes('already been registered')) return 'এই ইমেইল দিয়ে আগে রেজিস্ট্রেশন করা হয়েছে';
  if (msg.includes('duplicate key')) return 'এই তথ্য ইতিমধ্যে বিদ্যমান';
  if (msg.includes('not-null')) return 'প্রয়োজনীয় তথ্য অনুপস্থিত';
  if (msg.includes('foreign key')) return 'সম্পর্কিত ডেটা পাওয়া যায়নি';
  if (msg.includes('invalid input')) return 'অবৈধ ডেটা ফরম্যাট';
  console.error('Internal error:', error);
  return 'একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
}

interface InviteUserRequest {
  email: string;
  full_name: string;
  phone?: string;
  role: 'teacher' | 'student';
  duplicate_action?: 'skip' | 'update'; // default: update
  // Teacher fields
  employee_id?: string;
  designation?: string;
  department?: string;
  system_role?: string;
  user_system_role?: string;
  joining_date?: string;
  linkedin_id?: string;
  google_sites?: string;
  emergency_contact?: string;
  nid_number?: string;
  blood_group?: string;
  // Student fields
  student_id_diploma?: string;
  student_contract?: string;
  diploma_registration?: string;
  roll_number?: string;
  registration_number?: string;
  technology?: string;
  semester?: number;
  batch?: string;
  guardian_name?: string;
  guardian_phone?: string;
  address?: string;
  admission_gpa?: number;
  gender?: string;
  ssc_roll?: string;
  ssc_registration?: string;
  ssc_passing_year?: string;
  ssc_board?: string;
  ssc_group?: string;
  personal_email?: string;
  date_of_birth?: string;
  father_name?: string;
  mother_name?: string;
  permanent_address?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authorization required' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabaseUser.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid authentication' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const { data: isAdmin } = await supabaseAdmin.rpc('has_role', { _user_id: user.id, _role: 'admin' });
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: 'শুধুমাত্র অ্যাডমিন ব্যবহারকারী যোগ করতে পারবেন' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const body: InviteUserRequest = await req.json();
    console.log('Invite request:', { email: body.email, role: body.role });

    if (!body.email || !body.full_name || !body.role) {
      return new Response(JSON.stringify({ error: 'Email, full name, and role are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (body.role === 'student' && !body.roll_number) {
      return new Response(JSON.stringify({ error: 'Roll number is required for students' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const dupAction = body.duplicate_action || 'update';

    // Pre-check duplicates by unique keys
    let duplicateFound = false;
    let duplicateReason = '';

    // Check email (auth.users) — for both teacher & student
    const { data: existingByEmail } = await supabaseAdmin.auth.admin.listUsers();
    const emailMatch = existingByEmail?.users?.find(u => u.email?.toLowerCase() === body.email.toLowerCase());
    if (emailMatch) {
      duplicateFound = true;
      duplicateReason = 'ইমেইল ইতিমধ্যে নিবন্ধিত';
    }

    // Student: also check roll_number & registration_number
    if (body.role === 'student' && !duplicateFound) {
      if (body.roll_number) {
        const { data: rollMatch } = await supabaseAdmin
          .from('students').select('id').eq('roll_number', body.roll_number)
          .or('is_deleted.eq.false,is_deleted.is.null').maybeSingle();
        if (rollMatch) { duplicateFound = true; duplicateReason = 'রোল নম্বর ইতিমধ্যে বিদ্যমান'; }
      }
      if (!duplicateFound && body.registration_number) {
        const { data: regMatch } = await supabaseAdmin
          .from('students').select('id').eq('registration_number', body.registration_number)
          .or('is_deleted.eq.false,is_deleted.is.null').maybeSingle();
        if (regMatch) { duplicateFound = true; duplicateReason = 'রেজিস্ট্রেশন নম্বর ইতিমধ্যে বিদ্যমান'; }
      }
    }

    // Teacher: also check employee_id
    if (body.role === 'teacher' && !duplicateFound && body.employee_id) {
      const { data: empMatch } = await supabaseAdmin
        .from('teachers').select('id').eq('employee_id', body.employee_id)
        .or('is_deleted.eq.false,is_deleted.is.null').maybeSingle();
      if (empMatch) { duplicateFound = true; duplicateReason = 'এমপ্লয়ী আইডি ইতিমধ্যে বিদ্যমান'; }
    }

    if (duplicateFound && dupAction === 'skip') {
      return new Response(JSON.stringify({
        skipped: true,
        duplicate: true,
        message: `স্কিপ করা হয়েছে: ${duplicateReason}`
      }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const tempPassword = crypto.randomUUID().replace(/-/g, '').substring(0, 16) + 'Aa1!';
    let newUserId: string;
    let isExistingUser = false;

    const { data: authData, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: body.email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: body.full_name, phone: body.phone || null }
    });

    if (createError) {
      if (createError.message?.includes('already been registered')) {
        const { data: existingUsers, error: listError } = await supabaseAdmin.auth.admin.listUsers();
        if (listError) {
          return new Response(JSON.stringify({ error: 'ব্যবহারকারী খুঁজে পেতে সমস্যা হয়েছে' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
        const existingUser = existingUsers.users.find(u => u.email === body.email);
        if (!existingUser) {
          return new Response(JSON.stringify({ error: 'ব্যবহারকারী খুঁজে পাওয়া যায়নি' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
        newUserId = existingUser.id;
        isExistingUser = true;
        await supabaseAdmin.auth.admin.updateUserById(newUserId, {
          password: tempPassword, email_confirm: true,
          user_metadata: { full_name: body.full_name, phone: body.phone || null }
        });
        console.log('Re-enrolling existing auth user:', newUserId);
      } else {
        return new Response(JSON.stringify({ error: sanitizeError(createError) }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    } else {
      newUserId = authData.user.id;
      console.log('Auth user created:', newUserId);
    }

    const loginUrl = req.headers.get('origin') || 'https://bteb-buddy.lovable.app';
    const { data: resetLinkData } = await supabaseAdmin.auth.admin.generateLink({
      type: 'recovery', email: body.email,
      options: { redirectTo: `${loginUrl}/auth` }
    });

    let resetLink = '';
    if (resetLinkData?.properties?.action_link) {
      resetLink = resetLinkData.properties.action_link;
    }

    if (!isExistingUser) await new Promise(resolve => setTimeout(resolve, 500));

    // Upsert profile
    const { data: existingProfile } = await supabaseAdmin.from('profiles').select('id').eq('user_id', newUserId).maybeSingle();
    if (existingProfile) {
      await supabaseAdmin.from('profiles').update({ full_name: body.full_name, phone: body.phone || null, role: body.role }).eq('user_id', newUserId);
    } else {
      await supabaseAdmin.from('profiles').insert({ user_id: newUserId, email: body.email, full_name: body.full_name, phone: body.phone || null, role: body.role });
    }

    const { data: profile } = await supabaseAdmin.from('profiles').select('id').eq('user_id', newUserId).single();
    if (!profile) {
      return new Response(JSON.stringify({ error: 'প্রোফাইল তৈরিতে সমস্যা হয়েছে' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (body.role === 'teacher') {
      const { data: existingTeacher } = await supabaseAdmin.from('teachers').select('id').eq('profile_id', profile.id).maybeSingle();
      const teacherData: Record<string, any> = {
        employee_id: body.employee_id || null,
        designation: body.designation || 'শিক্ষক',
        department: body.department || null,
        system_role: body.system_role || null,
        joining_date: body.joining_date || null,
        linkedin_id: body.linkedin_id || null,
        google_sites: body.google_sites || null,
        emergency_contact: body.emergency_contact || null,
        nid_number: body.nid_number || null,
        blood_group: body.blood_group || null,
        is_deleted: false,
        deleted_at: null,
      };

      if (existingTeacher) {
        await supabaseAdmin.from('teachers').update(teacherData).eq('id', existingTeacher.id);
      } else {
        await supabaseAdmin.from('teachers').insert({ ...teacherData, profile_id: profile.id });
      }

      const assignedRole = body.user_system_role || 'teacher';
      await supabaseAdmin.from('user_roles').delete().eq('user_id', newUserId);
      await supabaseAdmin.from('user_roles').insert({ user_id: newUserId, role: assignedRole });

    } else if (body.role === 'student') {
      const { data: existingStudent } = await supabaseAdmin.from('students').select('id').eq('profile_id', profile.id).maybeSingle();
      const studentData: Record<string, any> = {
        roll_number: body.roll_number!,
        registration_number: body.registration_number || null,
        technology: body.technology || null,
        semester: body.semester || 1,
        batch: body.batch || null,
        guardian_name: body.guardian_name || body.father_name || null,
        guardian_phone: body.guardian_phone || null,
        address: body.address || null,
        admission_gpa: body.admission_gpa || null,
        student_id_diploma: body.student_id_diploma || null,
        student_contract: body.student_contract || null,
        diploma_registration: body.diploma_registration || null,
        gender: body.gender || null,
        ssc_roll: body.ssc_roll || null,
        ssc_registration: body.ssc_registration || null,
        ssc_passing_year: body.ssc_passing_year || null,
        ssc_board: body.ssc_board || null,
        ssc_group: body.ssc_group || null,
        personal_email: body.personal_email || body.email,
        date_of_birth: body.date_of_birth || null,
        father_name: body.father_name || null,
        mother_name: body.mother_name || null,
        permanent_address: body.permanent_address || null,
        is_deleted: false,
        deleted_at: null,
      };

      let studentRowId: string | null = null;
      if (existingStudent) {
        await supabaseAdmin.from('students').update(studentData).eq('id', existingStudent.id);
        studentRowId = existingStudent.id;
      } else {
        const { data: inserted } = await supabaseAdmin.from('students').insert({ ...studentData, profile_id: profile.id }).select('id').single();
        studentRowId = inserted?.id ?? null;
      }

      await supabaseAdmin.from('user_roles').delete().eq('user_id', newUserId);
      await supabaseAdmin.from('user_roles').insert({ user_id: newUserId, role: 'student' });

      // Auto-generate admission fees + current-semester fees (RPCs are idempotent).
      // Use the user-scoped client so auth.uid() resolves for the RPC's admin/accountant check.
      if (studentRowId) {
        // Compact summary of the inviter's input payload — useful for forensic audit
        const payloadSummary = {
          email: body.email,
          full_name: body.full_name,
          roll_number: body.roll_number,
          registration_number: body.registration_number ?? null,
          technology: body.technology ?? null,
          semester: body.semester ?? 1,
          batch: body.batch ?? null,
          duplicate_action: body.duplicate_action ?? 'update',
          is_existing_user: isExistingUser,
        };

        const logFeeEvent = async (
          event_name: string,
          extra: Record<string, any>,
        ) => {
          try {
            await supabaseAdmin.from('activity_logs').insert({
              user_id: user.id,
              user_name: user.user_metadata?.full_name || user.email,
              user_role: 'admin',
              action: event_name,
              target_type: 'student_fee',
              target_id: studentRowId,
              details: {
                event_name,
                student_id: studentRowId,
                semester_id: body.semester ?? 1,
                payload_summary: payloadSummary,
                ...extra,
              },
            });
          } catch (logErr) {
            console.error('activity_logs insert failed:', logErr);
          }
        };

        // Fetch the student_fee row IDs created since `since` for a given category — used as a "batch id" set
        const fetchBatchIds = async (since: string, category: string): Promise<string[]> => {
          const { data } = await supabaseAdmin
            .from('student_fees')
            .select('id')
            .eq('student_id', studentRowId)
            .eq('fee_category', category)
            .gte('created_at', since);
          return (data ?? []).map((r: any) => r.id);
        };

        try {
          const admStartedAt = new Date().toISOString();
          const { data: admData, error: admErr } = await supabaseUser.rpc(
            'generate_admission_fees',
            { _student_id: studentRowId },
          );
          if (admErr) {
            console.error('generate_admission_fees failed:', admErr);
            await logFeeEvent('admission_fee_generation_failed', {
              error: admErr.message,
              code: admErr.code,
            });
          } else {
            const admissionBatchIds = await fetchBatchIds(admStartedAt, 'admission');
            await logFeeEvent('admission_fee_generated', {
              rows_created: admData ?? 0,
              admission_fee_batch_ids: admissionBatchIds,
            });
          }

          const sem = Number(body.semester || 1);
          if (sem >= 1 && sem <= 8) {
            const semStartedAt = new Date().toISOString();
            const { data: semData, error: semErr } = await supabaseUser.rpc(
              'generate_semester_fees',
              { _student_id: studentRowId, _semester: sem },
            );
            if (semErr) {
              console.error('generate_semester_fees failed:', semErr);
              await logFeeEvent('semester_fee_generation_failed', {
                semester: sem,
                error: semErr.message,
                code: semErr.code,
              });
            } else {
              const { data: semRows } = await supabaseAdmin
                .from('student_fees')
                .select('id, fee_category')
                .eq('student_id', studentRowId)
                .eq('semester_number', sem)
                .gte('created_at', semStartedAt);
              const semesterBatchIds = (semRows ?? []).map((r: any) => r.id);
              const byCategory = (semRows ?? []).reduce<Record<string, number>>((acc, r: any) => {
                acc[r.fee_category] = (acc[r.fee_category] ?? 0) + 1;
                return acc;
              }, {});
              await logFeeEvent('semester_fee_generated', {
                semester: sem,
                rows_created: semData ?? 0,
                semester_fee_batch_ids: semesterBatchIds,
                by_category: byCategory,
              });
            }
          }
        } catch (e: any) {
          console.error('Auto fee generation error:', e);
          await logFeeEvent('auto_fee_generation_exception', {
            error: e?.message ?? String(e),
          });
        }
      }
    }
    }

    // Log activity
    await supabaseAdmin.from('activity_logs').insert({
      user_id: user.id,
      user_name: user.user_metadata?.full_name || user.email,
      user_role: 'admin',
      action: isExistingUser ? 're-enroll' : 'create',
      target_type: body.role,
      target_id: body.email,
      details: { name: body.full_name, role: body.role }
    });

    console.log('User created/updated successfully:', { email: body.email, role: body.role, userId: newUserId });

    // Send welcome email
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (supabaseUrl && supabaseAnonKey) {
      fetch(`${supabaseUrl}/functions/v1/send-welcome-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${supabaseAnonKey}`, 'origin': req.headers.get('origin') || '' },
        body: JSON.stringify({ name: body.full_name, email: body.email, role: body.role, resetLink })
      }).catch(err => console.error('Failed to send welcome email:', err));
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `${body.role === 'teacher' ? 'শিক্ষক' : 'শিক্ষার্থী'} সফলভাবে ${isExistingUser ? 'পুনরায় এনরোল' : 'যোগ'} করা হয়েছে।`,
        user_id: newUserId
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Unexpected error:', error);
    return new Response(
      JSON.stringify({ error: 'একটি অপ্রত্যাশিত সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
