import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';

if (fs.existsSync('.env')) {
  const raw = fs.readFileSync('.env', 'utf8');
  for (const line of raw.split('\n')) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const pgUrl = process.env.VERIFY_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const authUrl = process.env.VERIFY_NEON_AUTH_BASE_URL || process.env.NEON_AUTH_BASE_URL || process.env.VITE_NEON_AUTH_BASE_URL;
const dataApiUrl = process.env.VERIFY_NEON_DATA_API_URL || process.env.NEON_DATA_API_URL || process.env.VITE_NEON_DATA_API_URL;
const baseUrl = dataApiUrl.replace(/\/rest\/v1\/?$/, '');

async function getAuthSession(email, password) {
  const signinRes = await fetch(authUrl + '/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
    body: JSON.stringify({ email, password }),
  });
  if (!signinRes.ok) {
    throw new Error(`Sign-in failed for ${email}: ${signinRes.status} ${await signinRes.text()}`);
  }
  const cookies = signinRes.headers.getSetCookie
    ? signinRes.headers.getSetCookie()
    : [signinRes.headers.get('set-cookie')].filter(Boolean);
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');
  const tokRes = await fetch(authUrl + '/token', {
    headers: { Cookie: cookieHeader, Origin: 'http://localhost:8080' },
  });
  const { token } = await tokRes.json();
  if (!token) throw new Error(`Missing JWT for ${email}`);

  const client = createClient(baseUrl, token, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + token } },
  });
  return { token, client };
}

async function runTests() {
  console.log('=== ALLOCATION WORKFLOW & RLS TEST SUITE ===');
  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const assignedTeacher = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, assigned teacher, student 1, student 2');

  // Lookup live reference records as admin
  const { data: sess } = await admin.client.from('academic_sessions').select('*').eq('is_current', true).single();
  const { data: batches } = await admin.client.from('academic_batches').select('*').eq('is_active', true);
  const { data: teachers } = await admin.client.from('teachers').select('id, employee_id, department_code');
  const { data: activeSub85 } = await admin.client
    .from('subjects')
    .select('id, code, name, technology, semester')
    .eq('technology', '85')
    .eq('semester', 1)
    .eq('is_active', true)
    .neq('code', '21011')
    .limit(1)
    .single();
  const { data: inactiveSub67 } = await admin.client
    .from('subjects')
    .select('id, code, technology, semester, is_active')
    .eq('technology', '67')
    .eq('is_active', false)
    .limit(1)
    .single();

  const batch85 = batches.find((b) => b.technology_code === '85');
  const batch62 = batches.find((b) => b.technology_code === '62');
  const teacher1 = teachers.find((t) => t.employee_id === 'T-101');
  const teacher2 = teachers.find((t) => t.employee_id === '98273902384');
  assert.ok(sess && batch85 && batch62 && teacher1 && teacher2 && activeSub85 && inactiveSub67);

  // 1. Admin allocation validation / rejection tests
  // 1a. Reject unintentionally unscoped allocation (missing batch_id and scope_all_batches = false)
  const { error: unscopedErr } = await admin.client.from('teacher_subject_assignments').insert([
    {
      teacher_id: teacher1.id,
      subject_id: activeSub85.id,
      technology_code: '85',
      semester: 1,
      session_id: sess.id,
      is_active: true,
    },
  ]);
  assert.ok(unscopedErr, 'Unintentionally unscoped allocation (batch_id NULL, scope_all_batches false) must be rejected');
  console.log('✓ Rejects unintentionally unscoped allocation:', unscopedErr.message);

  // 1b. Reject inactive subject allocation
  const { error: inactiveErr } = await admin.client.from('teacher_subject_assignments').insert([
    {
      teacher_id: teacher1.id,
      subject_id: inactiveSub67.id,
      technology_code: '67',
      semester: inactiveSub67.semester,
      session_id: sess.id,
      scope_all_batches: true,
      is_active: true,
    },
  ]);
  assert.ok(inactiveErr, 'Allocating an inactive/duplicate subject must be rejected');
  console.log('✓ Rejects inactive subject allocation:', inactiveErr.message);

  // 1c. Reject cross-technology / semester subject mismatch
  const { error: mismatchErr } = await admin.client.from('teacher_subject_assignments').insert([
    {
      teacher_id: teacher1.id,
      subject_id: activeSub85.id,
      technology_code: '62',
      semester: 1,
      session_id: sess.id,
      batch_id: batch62.id,
      batch: batch62.batch_code,
      is_active: true,
    },
  ]);
  assert.ok(mismatchErr, 'Allocating Tech 85 subject under Tech 62 must be rejected');
  console.log('✓ Rejects cross-technology mismatch:', mismatchErr.message);

  // 2. Admin Create -> Duplicate Rejection -> Edit -> Deactivate -> Reactivate -> Cleanup
  const { data: createdAlloc, error: createErr } = await admin.client
    .from('teacher_subject_assignments')
    .insert([
      {
        teacher_id: teacher1.id,
        subject_id: activeSub85.id,
        technology_code: '85',
        semester: 1,
        session_id: sess.id,
        batch_id: batch85.id,
        batch: batch85.batch_code,
        scope_all_batches: false,
        scope_all_sections: true,
        is_active: true,
      },
    ])
    .select()
    .single();
  assert.ifError(createErr);
  assert.ok(createdAlloc.subject_offering_id, 'Created allocation must auto-link subject_offering_id');
  assert.equal(createdAlloc.batch, '2026');
  console.log('✓ Admin created scoped allocation + linked subject_offering:', createdAlloc.id);

  // 2b. Prevent duplicate active allocation
  const { error: dupErr } = await admin.client.from('teacher_subject_assignments').insert([
    {
      teacher_id: teacher1.id,
      subject_id: activeSub85.id,
      technology_code: '85',
      semester: 1,
      session_id: sess.id,
      batch_id: batch85.id,
      batch: batch85.batch_code,
      scope_all_batches: false,
      scope_all_sections: true,
      is_active: true,
    },
  ]);
  assert.ok(dupErr, 'Duplicate active allocation must be rejected by unique index');
  assert.match(dupErr.message, /duplicate key|unique constraint/i);
  console.log('✓ Rejects duplicate active allocation:', dupErr.message);

  // 2c. Edit allocation (reassign to teacher2, verify update)
  const { data: updatedAlloc, error: updErr } = await admin.client
    .from('teacher_subject_assignments')
    .update({ teacher_id: teacher2.id })
    .eq('id', createdAlloc.id)
    .select()
    .single();
  assert.ifError(updErr);
  assert.equal(updatedAlloc.teacher_id, teacher2.id);
  console.log('✓ Admin edited allocation teacher_id successfully');

  // 2d. Deactivate and reactivate allocation
  const { data: deactivated, error: deactErr } = await admin.client
    .from('teacher_subject_assignments')
    .update({ is_active: false })
    .eq('id', createdAlloc.id)
    .select()
    .single();
  assert.ifError(deactErr);
  assert.equal(deactivated.is_active, false);

  const { data: reactivated, error: reactErr } = await admin.client
    .from('teacher_subject_assignments')
    .update({ is_active: true })
    .eq('id', createdAlloc.id)
    .select()
    .single();
  assert.ifError(reactErr);
  assert.equal(reactivated.is_active, true);
  console.log('✓ Admin deactivate & reactivate workflow verified');

  // Clean up test allocation & auto-created offering if isolated test mode
  await admin.client.from('teacher_subject_assignments').delete().eq('id', createdAlloc.id);
  if (createdAlloc.subject_offering_id) {
    await admin.client.from('subject_offerings').delete().eq('id', createdAlloc.subject_offering_id);
  }

  // 3. Verify Admin can read academic_mapping_reviews, while Teacher & Student CANNOT
  const { data: adminRev, error: adminRevErr } = await admin.client
    .from('academic_mapping_reviews')
    .select('id, status')
    .limit(5);
  assert.ifError(adminRevErr);
  assert.ok(adminRev.length > 0, 'Admin must see academic_mapping_reviews');

  const { data: teacherRev } = await assignedTeacher.client.from('academic_mapping_reviews').select('id');
  assert.equal(teacherRev.length, 0, 'Teacher must not see admin mapping review queue');

  const { data: studRev } = await student1.client.from('academic_mapping_reviews').select('id');
  assert.equal(studRev.length, 0, 'Student must not see admin mapping review queue');
  console.log('✓ academic_mapping_reviews strictly scoped to admin role');

  // 4. Verify Teacher & Student CANNOT create/edit/deactivate teacher_subject_assignments via Data API
  const { error: tWriteErr } = await assignedTeacher.client.from('teacher_subject_assignments').insert([
    {
      teacher_id: teacher1.id,
      subject_id: activeSub85.id,
      technology_code: '85',
      semester: 1,
      session_id: sess.id,
      batch_id: batch85.id,
      is_active: true,
    },
  ]);
  assert.ok(tWriteErr, 'Teacher must be blocked by RLS from creating teacher_subject_assignments');

  const { error: sWriteErr } = await student1.client.from('teacher_subject_assignments').insert([
    {
      teacher_id: teacher1.id,
      subject_id: activeSub85.id,
      technology_code: '85',
      semester: 1,
      session_id: sess.id,
      batch_id: batch85.id,
      is_active: true,
    },
  ]);
  assert.ok(sWriteErr, 'Student must be blocked by RLS from creating teacher_subject_assignments');
  console.log('✓ Teacher and student write attempts on teacher_subject_assignments rejected by RLS');

  // 5. Verify Assigned Teacher vs Student 1 vs Student 2 Data Scoping
  const { data: t1Assigns } = await assignedTeacher.client.from('teacher_subject_assignments').select('id, subject_id, technology_code');
  assert.equal(t1Assigns.length, 1);

  const { data: t1Students } = await assignedTeacher.client.from('students').select('roll_number');
  assert.deepEqual(t1Students.map((s) => s.roll_number), ['1001']);

  const { data: s1Marks } = await student1.client.from('assessment_marks').select('id, grand_total');
  assert.equal(s1Marks.length, 1);

  const { data: s2Marks } = await student2.client.from('assessment_marks').select('id');
  assert.equal(s2Marks.length, 0);
  console.log('✓ Assigned teacher, Student 1, and Student 2 scoping verified');

  // 6. Optional isolated-branch test for unassigned teacher account via Neon Auth + Data API
  if (process.env.RUN_ISOLATED_SCOPING_TESTS === '1') {
    const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
    await pg.connect();
    try {
      const email = `unassigned.alloc.${Date.now()}@example.com`;
      const pass = 'TestUnassigned2026!#';
      const su = await fetch(authUrl + '/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
        body: JSON.stringify({ email, password: pass, name: 'Unassigned Faculty Test' }),
      });
      assert.ok(su.ok);
      const { user: newUser } = await su.json();
      const prof = (
        await pg.query(
          `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Unassigned Faculty Test', 'teacher') RETURNING id`,
          [newUser.id, email],
        )
      ).rows[0];
      await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'teacher'::app_role)`, [newUser.id]);
      await pg.query(
        `INSERT INTO public.teachers (profile_id, employee_id, department, designation) VALUES ($1, $2, 'Civil Technology', 'Lecturer')`,
        [prof.id, 'T-UNASSIGN-' + Date.now()],
      );

      const unassigned = await getAuthSession(email, pass);
      const { data: uAssigns } = await unassigned.client.from('teacher_subject_assignments').select('id');
      const { data: uStudents } = await unassigned.client.from('students').select('id');
      const { data: uMarks } = await unassigned.client.from('assessment_marks').select('id');
      const { data: uRev } = await unassigned.client.from('academic_mapping_reviews').select('id');
      assert.equal(uAssigns.length, 0);
      assert.equal(uStudents.length, 0);
      assert.equal(uMarks.length, 0);
      assert.equal(uRev.length, 0);
      console.log('✓ Unassigned teacher verified: 0 allocations, 0 students, 0 marks, 0 reviews');

      await pg.query(`DELETE FROM public.teachers WHERE profile_id = $1`, [prof.id]);
      await pg.query(`DELETE FROM public.user_roles WHERE user_id = $1`, [newUser.id]);
      await pg.query(`DELETE FROM public.profiles WHERE id = $1`, [prof.id]);
    } finally {
      await pg.end();
    }
  }

  console.log('\nALL ALLOCATION WORKFLOW & RLS CHECKS PASSED!');
}

runTests().catch((err) => {
  console.error('\nALLOCATION TEST FAILED:', err);
  process.exit(1);
});
