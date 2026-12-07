import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';

function loadEnv() {
  if (fs.existsSync('.env')) {
    const raw = fs.readFileSync('.env', 'utf8');
    for (const line of raw.split('\n')) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
}

loadEnv();

const pgUrl = process.env.VERIFY_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const authUrl = process.env.VERIFY_NEON_AUTH_BASE_URL || process.env.NEON_AUTH_BASE_URL || process.env.VITE_NEON_AUTH_BASE_URL;
const dataApiUrl = process.env.VERIFY_NEON_DATA_API_URL || process.env.NEON_DATA_API_URL || process.env.VITE_NEON_DATA_API_URL;
const baseUrl = dataApiUrl.replace(/\/rest\/v1\/?$/, '');

async function getAuthSession(email, password) {
  const signinRes = await fetch(authUrl + '/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost:8080' },
    body: JSON.stringify({ email, password }),
  });
  if (!signinRes.ok) {
    throw new Error(`Login failed for ${email}: ${signinRes.status} ${await signinRes.text()}`);
  }

  const cookies = signinRes.headers.getSetCookie
    ? signinRes.headers.getSetCookie()
    : [signinRes.headers.get('set-cookie')].filter(Boolean);
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');

  const tokenRes = await fetch(authUrl + '/token', {
    headers: { Cookie: cookieHeader, Origin: 'http://localhost:8080' },
  });
  const tokenBody = await tokenRes.json();
  const jwt = tokenBody?.token;
  if (!jwt) throw new Error(`Failed to obtain JWT for ${email}`);

  const client = createClient(baseUrl, jwt, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + jwt } },
  });

  return { jwt, client };
}

async function runSqlIntegrityTests() {
  console.log('\n=== PART 1: POSTGRES SCHEMA, NORMALIZATION & CONSTRAINT TESTS ===');
  const client = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    // 1. Subject normalization & record preservation
    const subjSummary = await client.query(`
      SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE is_active = true)::int AS active_cnt,
        count(*) FILTER (WHERE is_active = false)::int AS inactive_cnt,
        count(*) FILTER (WHERE canonical_subject_id IS NOT NULL)::int AS linked_duplicates,
        count(*) FILTER (WHERE technology_id IS NULL)::int AS missing_tech_id,
        count(*) FILTER (WHERE technology NOT IN (SELECT code FROM public.technologies))::int AS invalid_tech_codes
      FROM public.subjects
    `);
    const s = subjSummary.rows[0];
    console.log('Subjects summary:', s);
    assert.equal(s.total, 469, 'Expected all 469 subject rows preserved');
    assert.equal(s.active_cnt, 418, 'Expected 418 active subjects');
    assert.equal(s.inactive_cnt, 51, 'Expected 51 inactive subjects (1 pre-existing + 50 Electrical duplicates)');
    assert.equal(s.linked_duplicates, 50, 'Expected 50 duplicate Electrical subjects linked via canonical_subject_id');
    assert.equal(s.missing_tech_id, 0, 'Expected 0 subjects missing technology_id');
    assert.equal(s.invalid_tech_codes, 0, 'Expected 0 subjects with non-normalized technology code');

    // 2. Backfill & non-invention checks
    const counts = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.semesters) AS semesters,
        (SELECT count(*)::int FROM public.academic_sessions) AS sessions,
        (SELECT count(*)::int FROM public.academic_batches) AS batches,
        (SELECT count(*)::int FROM public.academic_sections) AS sections,
        (SELECT count(*)::int FROM public.subject_offerings) AS offerings,
        (SELECT count(*)::int FROM public.student_term_enrollments) AS term_enrollments,
        (SELECT count(*)::int FROM public.student_subject_enrollments) AS subject_enrollments,
        (SELECT count(*)::int FROM public.students WHERE session_id IS NOT NULL AND batch_id IS NOT NULL AND technology_id IS NOT NULL) AS linked_students,
        (SELECT count(*)::int FROM public.teachers WHERE department_code IS NOT NULL AND technology_id IS NOT NULL) AS linked_teachers,
        (SELECT count(*)::int FROM public.teacher_subject_assignments WHERE session_id IS NOT NULL AND subject_offering_id IS NOT NULL) AS linked_tsa,
        (SELECT count(*)::int FROM public.assessment_marks WHERE session_id IS NOT NULL AND subject_offering_id IS NOT NULL) AS linked_marks
    `);
    const c = counts.rows[0];
    console.log('Entity counts:', c);
    assert.equal(c.semesters, 8);
    assert.equal(c.sessions, 1);
    assert.equal(c.batches, 2);
    assert.equal(c.sections, 0, 'Must not invent fake sections');
    assert.ok(c.offerings >= 1, 'Must have observed subject offerings');
    assert.equal(c.term_enrollments, 2);
    assert.equal(c.subject_enrollments, 1, 'Must only backfill verified subject enrollments');
    assert.equal(c.linked_students, 2);
    assert.equal(c.linked_teachers, 2);
    assert.equal(c.linked_tsa, 1);
    assert.equal(c.linked_marks, 1);

    // 3. Review entries logged
    const reviews = await client.query(`
      SELECT entity_type, issue_code, count(*)::int AS cnt
      FROM public.academic_mapping_reviews
      GROUP BY entity_type, issue_code
      ORDER BY entity_type, issue_code
    `);
    console.log('Mapping reviews logged:', reviews.rows);
    assert.ok(reviews.rows.length >= 5, 'Expected mapping review entries logged');

    // 4. Transactional constraint, trigger, and SQL RLS isolation tests (rolled back!)
    await client.query('BEGIN');
    try {
      // 4a. FK rejection on invalid technology
      let failed = false;
      try {
        await client.query(`SAVEPOINT sp1`);
        await client.query(`INSERT INTO public.subjects (code, name, semester, subject_type, technology) VALUES ('99999', 'Bad Tech', 1, 'theory', 'INVALID_TECH')`);
      } catch (e) {
        failed = true;
        await client.query(`ROLLBACK TO SAVEPOINT sp1`);
      }
      assert.ok(failed, 'Invalid subject technology must fail FK constraint');

      // 4b. FK rejection on invalid semester
      failed = false;
      try {
        await client.query(`SAVEPOINT sp2`);
        await client.query(`INSERT INTO public.students (roll_number, technology, semester) VALUES ('9999', '85', 9)`);
      } catch (e) {
        failed = true;
        await client.query(`ROLLBACK TO SAVEPOINT sp2`);
      }
      assert.ok(failed, 'Invalid student semester=9 must fail FK constraint');

      // 4c. Null-safe unique constraint on teacher_subject_assignments
      failed = false;
      try {
        await client.query(`SAVEPOINT sp3`);
        await client.query(`
          INSERT INTO public.teacher_subject_assignments (teacher_id, subject_id, technology_code, semester, batch, is_active)
          SELECT teacher_id, subject_id, technology_code, semester, NULL, true
          FROM public.teacher_subject_assignments
          LIMIT 1
        `);
      } catch (e) {
        failed = true;
        await client.query(`ROLLBACK TO SAVEPOINT sp3`);
      }
      assert.ok(failed, 'Duplicate active NULL-batch teacher_subject_assignments must fail unique index');

      // 4d. Subject-technology mismatch rejection on teacher_subject_assignments
      failed = false;
      try {
        await client.query(`SAVEPOINT sp4`);
        await client.query(`
          INSERT INTO public.teacher_subject_assignments (teacher_id, subject_id, technology_code, semester, is_active)
          SELECT (SELECT id FROM public.teachers LIMIT 1), id, '64', 1, true
          FROM public.subjects WHERE technology = '85' AND semester = 1 LIMIT 1
        `);
      } catch (e) {
        failed = true;
        await client.query(`ROLLBACK TO SAVEPOINT sp4`);
      }
      assert.ok(failed, 'Assigning Tech 85 subject under Tech 64 must fail sync_tsa_academic_refs trigger');

      // 4e. Legacy compatibility normalization trigger on subjects insert
      const legacySub = await client.query(`
        INSERT INTO public.subjects (code, name, semester, subject_type, technology)
        VALUES ('99887', 'Legacy Trigger Test', 1, 'theory', 'Computer Science and Technology')
        RETURNING technology, technology_id
      `);
      assert.equal(legacySub.rows[0].technology, '85', 'Trigger must normalize English technology name to code 85');
      assert.ok(legacySub.rows[0].technology_id, 'Trigger must populate technology_id');

      console.log('✓ All SQL constraint & compatibility trigger checks passed (rolled back cleanly)');
    } finally {
      await client.query('ROLLBACK');
    }
  } finally {
    await client.end();
  }
}

async function runAuthenticatedDataApiTests() {
  console.log('\n=== PART 2: AUTHENTICATED NEON AUTH + DATA API ROLE TESTS ===');

  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  const accounts = await getAuthSession('accounts@daffodil.ac.bd', 'DietAccounts2026!#');
  console.log('✓ Authenticated all 5 Neon Auth test users');

  // 1. Admin checks
  const { data: adminStudents, error: adminStudErr } = await admin.client.from('students').select('id, roll_number, technology, session_id, batch_id');
  assert.ifError(adminStudErr);
  assert.equal(adminStudents.length, 2);

  const { data: etSubjects, error: etErr } = await admin.client.from('subjects').select('id, code, technology').eq('technology', '67').eq('is_active', true);
  assert.ifError(etErr);
  assert.equal(etSubjects.length, 49, 'Active Electrical (67) subjects should be 49 (50 minus 1 pre-existing inactive 21011, with 50 duplicates inactive)');

  const { data: adminReviews, error: revErr } = await admin.client.from('academic_mapping_reviews').select('id');
  assert.ifError(revErr);
  assert.ok(adminReviews.length >= 50, 'Admin must see academic_mapping_reviews');

  const { error: adminAttErr } = await admin.client.from('attendance').select('id');
  assert.ifError(adminAttErr);
  console.log('✓ Admin Data API access & 50 active ET subject query verified');

  // 2. Teacher 1 (assigned Tech 85, Sem 1, Subject 21011) checks
  const { data: t1Students, error: t1StudErr } = await teacher1.client.from('students').select('id, roll_number, technology');
  assert.ifError(t1StudErr);
  assert.deepEqual(t1Students.map((s) => s.roll_number), ['1001'], 'Teacher 1 must only see assigned Tech 85 student 1001');

  const { data: t1TermEnr, error: t1TermErr } = await teacher1.client.from('student_term_enrollments').select('student_id, technology_code, semester');
  assert.ifError(t1TermErr);
  assert.equal(t1TermEnr.length, 1);
  assert.equal(t1TermEnr[0].technology_code, '85');

  const { data: t1SubjEnr, error: t1SubjErr } = await teacher1.client.from('student_subject_enrollments').select('student_id, subject_id, semester');
  assert.ifError(t1SubjErr);
  assert.equal(t1SubjEnr.length, 1);

  const { data: t1Assignments, error: t1AssignErr } = await teacher1.client.from('teacher_subject_assignments').select('id, teacher_id, subject_id, technology_code');
  assert.ifError(t1AssignErr);
  assert.equal(t1Assignments.length, 1);

  const assignedSubjectId = t1Assignments[0].subject_id;
  const teacher1Id = t1Assignments[0].teacher_id;
  const student1Id = t1Students[0].id;
  const student2Id = adminStudents.find((s) => s.roll_number === '1002').id;

  // Teacher 1 attendance full lifecycle: INSERT 'leave', UPDATE to 'present', DELETE + re-INSERT, cleanup
  const testDate = '2026-12-06';
  await admin.client.from('attendance').delete().eq('subject_id', assignedSubjectId).eq('date', testDate);

  const { data: attIns, error: attInsErr } = await teacher1.client
    .from('attendance')
    .insert([{ student_id: student1Id, subject_id: assignedSubjectId, date: testDate, status: 'leave', recorded_by: teacher1Id }])
    .select()
    .single();
  assert.ifError(attInsErr);
  assert.equal(attIns.status, 'leave');
  assert.ok(attIns.session_id, 'Attendance trigger must populate session_id');
  assert.ok(attIns.subject_offering_id, 'Attendance trigger must populate subject_offering_id');

  const { data: attUpd, error: attUpdErr } = await teacher1.client
    .from('attendance')
    .update({ status: 'present' })
    .eq('id', attIns.id)
    .select()
    .single();
  assert.ifError(attUpdErr);
  assert.equal(attUpd.status, 'present');

  const { error: attDelErr } = await teacher1.client
    .from('attendance')
    .delete()
    .eq('subject_id', assignedSubjectId)
    .eq('date', testDate);
  assert.ifError(attDelErr);

  const { error: attReInsErr } = await teacher1.client
    .from('attendance')
    .insert([{ student_id: student1Id, subject_id: assignedSubjectId, date: testDate, status: 'late', recorded_by: teacher1Id }]);
  assert.ifError(attReInsErr);

  // Clean up test attendance row
  const { error: attCleanErr } = await teacher1.client.from('attendance').delete().eq('subject_id', assignedSubjectId).eq('date', testDate);
  assert.ifError(attCleanErr);
  console.log('✓ Teacher 1 attendance lifecycle (leave insert -> update -> delete+reinsert -> cleanup) verified');

  // Negative RLS checks for Teacher 1
  const { error: unauthAttS2 } = await teacher1.client
    .from('attendance')
    .insert([{ student_id: student2Id, subject_id: assignedSubjectId, date: testDate, status: 'present', recorded_by: teacher1Id }]);
  assert.ok(unauthAttS2, 'Teacher 1 must be blocked from inserting attendance for Tech 62 student 1002');

  const { data: otherSub85 } = await admin.client
    .from('subjects')
    .select('id')
    .eq('technology', '85')
    .eq('semester', 1)
    .neq('id', assignedSubjectId)
    .limit(1)
    .single();
  const { error: unauthAttSub } = await teacher1.client
    .from('attendance')
    .insert([{ student_id: student1Id, subject_id: otherSub85.id, date: testDate, status: 'present', recorded_by: teacher1Id }]);
  assert.ok(unauthAttSub, 'Teacher 1 must be blocked from inserting attendance for unassigned subject');

  const { error: unauthMarksS2 } = await teacher1.client
    .from('assessment_marks')
    .insert([{ student_id: student2Id, subject_id: assignedSubjectId, teacher_id: teacher1Id, semester: 1, tc_midterm: 10 }]);
  assert.ok(unauthMarksS2, 'Teacher 1 must be blocked from inserting marks for Tech 62 student 1002');
  console.log('✓ Teacher 1 negative authorization checks (cross-tech & unassigned-subject) rejected cleanly');

  // 3. Student 1 & Student 2 isolation
  const { data: s1Self } = await student1.client.from('students').select('roll_number');
  assert.deepEqual(s1Self.map((r) => r.roll_number), ['1001']);
  const { data: s1Marks } = await student1.client.from('assessment_marks').select('id, grand_total');
  assert.equal(s1Marks.length, 1);
  const { data: s1Enr } = await student1.client.from('student_subject_enrollments').select('id');
  assert.equal(s1Enr.length, 1);

  const { error: s1HackErr } = await student1.client.from('assessment_marks').update({ tc_midterm: 99 }).eq('id', s1Marks[0].id);
  const { data: checkS1Mark } = await admin.client.from('assessment_marks').select('tc_midterm').eq('id', s1Marks[0].id).single();
  assert.notEqual(Number(checkS1Mark.tc_midterm), 99, 'Student 1 must not be able to alter marks');
  if (s1HackErr) console.log('  Student mark mutation rejected with:', s1HackErr.message);

  const { data: s2Self } = await student2.client.from('students').select('roll_number');
  assert.deepEqual(s2Self.map((r) => r.roll_number), ['1002']);
  const { data: s2Marks } = await student2.client.from('assessment_marks').select('id');
  assert.equal(s2Marks.length, 0);
  const { data: s2Enr } = await student2.client.from('student_subject_enrollments').select('id');
  assert.equal(s2Enr.length, 0);
  console.log('✓ Student 1 & Student 2 isolation verified');

  // 4. Accounts check
  const { data: feeStructures, error: feeErr } = await accounts.client.from('technology_fee_structure').select('technology_code');
  assert.ifError(feeErr);
  assert.equal(feeStructures.length, 8);
  console.log('✓ Accounts role verified');

  // 5. Optional isolated-branch Data API test for batch/section scoping & unassigned teacher
  if (process.env.RUN_ISOLATED_SCOPING_TESTS === '1') {
    console.log('\n=== PART 3: ISOLATED BRANCH SECTION/BATCH & UNASSIGNED TEACHER DATA API TESTS ===');
    const sess = (await admin.client.from('academic_sessions').select('id').eq('code', '2026').single()).data;
    const batch85 = (await admin.client.from('academic_batches').select('id').eq('technology_code', '85').eq('batch_code', '2026').single()).data;

    const { data: createdSecs, error: secErr } = await admin.client
      .from('academic_sections')
      .insert([
        { batch_id: batch85.id, session_id: sess.id, technology_code: '85', semester: 1, section_code: 'SEC_TEST_A', name: 'Test Section A' },
        { batch_id: batch85.id, session_id: sess.id, technology_code: '85', semester: 1, section_code: 'SEC_TEST_B', name: 'Test Section B' },
      ])
      .select();
    assert.ifError(secErr);

    const secA = createdSecs.find((x) => x.section_code === 'SEC_TEST_A');
    const secB = createdSecs.find((x) => x.section_code === 'SEC_TEST_B');

    await admin.client.from('students').update({ section_id: secA.id }).eq('id', student1Id);
    const { data: studB, error: studBErr } = await admin.client
      .from('students')
      .insert([{ roll_number: '1099', registration_number: 'REG-TEST-1099', technology: '85', semester: 1, batch: '2026', section_id: secB.id }])
      .select()
      .single();
    assert.ifError(studBErr);

    // Scope Teacher 1 strictly to Section A & Batch 2026
    const { error: scopeErr } = await admin.client
      .from('teacher_subject_assignments')
      .update({ batch: '2026', batch_id: batch85.id, section_id: secA.id })
      .eq('id', t1Assignments[0].id);
    assert.ifError(scopeErr);

    const { data: scopedT1Students, error: scopedT1Err } = await teacher1.client.from('students').select('roll_number').order('roll_number');
    assert.ifError(scopedT1Err);
    assert.deepEqual(scopedT1Students.map((r) => r.roll_number), ['1001'], 'Section-scoped Teacher 1 must see Section A (1001) and NOT Section B (1099)');

    // Restore original student & assignment state on test branch
    const { error: restoreTsaErr } = await admin.client
      .from('teacher_subject_assignments')
      .update({ batch: null, batch_id: null, section_id: null, scope_all_batches: true, scope_all_sections: true })
      .eq('id', t1Assignments[0].id);
    assert.ifError(restoreTsaErr);
    const { error: restoreStudErr } = await admin.client.from('students').update({ section_id: null }).eq('id', student1Id);
    assert.ifError(restoreStudErr);
    const { error: delStudBErr } = await admin.client.from('students').delete().eq('id', studB.id);
    assert.ifError(delStudBErr);
    const { error: delOffErr } = await admin.client.from('subject_offerings').delete().in('section_id', [secA.id, secB.id]);
    assert.ifError(delOffErr);
    const { error: delSecErr } = await admin.client.from('academic_sections').delete().in('id', [secA.id, secB.id]);
    assert.ifError(delSecErr);

    // Unassigned teacher Data API check using a fresh test-only Neon Auth user on this isolated branch
    const testPg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
    await testPg.connect();
    try {
      const email = `unassigned.teacher.${Date.now()}@example.com`;
      const pass = 'TestUnassigned2026!#';
      const suRes = await fetch(authUrl + '/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
        body: JSON.stringify({ email, password: pass, name: 'Unassigned Teacher' }),
      });
      assert.ok(suRes.ok, 'Sign-up for ephemeral test teacher must succeed on test branch');
      const suBody = await suRes.json();
      const uid = suBody.user.id;
      const profRes = await testPg.query(
        `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Unassigned Teacher', 'teacher') RETURNING id`,
        [uid, email],
      );
      await testPg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'teacher'::app_role)`, [uid]);
      await testPg.query(
        `INSERT INTO public.teachers (profile_id, employee_id, department, designation) VALUES ($1, $2, 'Civil Technology', 'Lecturer')`,
        [profRes.rows[0].id, 'T-TEST-' + Date.now()],
      );

      const t2Session = await getAuthSession(email, pass);
      const { data: uStudents } = await t2Session.client.from('students').select('id');
      const { data: uMarks } = await t2Session.client.from('assessment_marks').select('id');
      const { data: uTermEnr } = await t2Session.client.from('student_term_enrollments').select('id');
      const { data: uSubjEnr } = await t2Session.client.from('student_subject_enrollments').select('id');
      const { data: uAssigns } = await t2Session.client.from('teacher_subject_assignments').select('id');
      assert.equal(uStudents.length, 0, 'Unassigned teacher must see 0 students via Data API');
      assert.equal(uMarks.length, 0, 'Unassigned teacher must see 0 marks via Data API');
      assert.equal(uTermEnr.length, 0, 'Unassigned teacher must see 0 term enrollments via Data API');
      assert.equal(uSubjEnr.length, 0, 'Unassigned teacher must see 0 subject enrollments via Data API');
      assert.equal(uAssigns.length, 0, 'Unassigned teacher must see 0 assignments via Data API');
      console.log('✓ Section/Batch scoping & Unassigned teacher isolation verified via live Neon Data API');

      await testPg.query(`DELETE FROM public.teachers WHERE profile_id = $1`, [profRes.rows[0].id]);
      await testPg.query(`DELETE FROM public.user_roles WHERE user_id = $1`, [uid]);
      await testPg.query(`DELETE FROM public.profiles WHERE id = $1`, [profRes.rows[0].id]);
    } finally {
      await testPg.end();
    }
  }
}

async function main() {
  await runSqlIntegrityTests();
  await runAuthenticatedDataApiTests();
  console.log('\nALL ACADEMIC FOUNDATION & RLS VERIFICATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
