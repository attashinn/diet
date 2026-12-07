import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import ts from 'typescript';
import { chromium } from 'playwright';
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

const pgUrl = process.env.VERIFY_DATABASE_URL || process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
const authUrl = process.env.VERIFY_NEON_AUTH_BASE_URL || process.env.NEON_AUTH_BASE_URL || process.env.VITE_NEON_AUTH_BASE_URL;
const dataApiUrl = process.env.VERIFY_NEON_DATA_API_URL || process.env.NEON_DATA_API_URL || process.env.VITE_NEON_DATA_API_URL;
const baseUrl = dataApiUrl.replace(/\/rest\/v1\/?$/, '');
const anonKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'neon-data-api';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function loadTimetableGenerator() {
  const source = fs.readFileSync('src/lib/timetable-generator.ts', 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

async function getAuthSession(email, password) {
  const signinRes = await fetch(authUrl + '/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
    body: JSON.stringify({ email, password }),
  });
  if (!signinRes.ok) {
    throw new Error(`Login failed for ${email}: ${signinRes.status} ${await signinRes.text()}`);
  }
  const cookies = signinRes.headers.getSetCookie
    ? signinRes.headers.getSetCookie()
    : [signinRes.headers.get('set-cookie')];
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');
  const tokenRes = await fetch(authUrl + '/token', {
    headers: { Cookie: cookieHeader, Origin: 'http://localhost:8080' },
  });
  if (!tokenRes.ok) throw new Error(`Token failed for ${email}`);
  const { token, user } = await tokenRes.json();
  const client = createClient(baseUrl, token || anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  return { token, user, client };
}

async function startViteServer(port) {
  const proc = spawn(
    'npx',
    ['vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      env: {
        ...process.env,
        VITE_NEON_AUTH_BASE_URL: authUrl,
        VITE_NEON_DATA_API_URL: dataApiUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const url = `http://127.0.0.1:${port}`;
  const start = Date.now();
  while (Date.now() - start < 30000) {
    try {
      const res = await fetch(url);
      if (res.ok) return { proc, url };
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  proc.kill('SIGTERM');
  throw new Error('Vite startup timeout');
}

async function runTests() {
  const { generateTimetable, validateTimetableSlots } = await loadTimetableGenerator();
  console.log('=== TIMETABLE GENERATOR DB, RLS & REALISTIC FIXTURE SUITE ===');

  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, teacher1, student1, student2');

  // 1. Verify RLS on classrooms, teacher_availability, and routine_generation_runs
  const { error: tRoomErr } = await teacher1.client
    .from('classrooms')
    .insert([{ room_code: 'HACK-101', name: 'Hack Room', room_type: 'classroom' }]);
  assert.ok(tRoomErr, 'Teacher must be blocked from creating classrooms');

  const { error: sAvailErr } = await student1.client
    .from('teacher_availability')
    .select('id')
    .then(async () =>
      student1.client.from('teacher_availability').insert([
        { teacher_id: '00000000-0000-0000-0000-000000000000', day_of_week: 0, start_time: '09:00', end_time: '10:00' },
      ]),
    );
  assert.ok(sAvailErr, 'Student must be blocked from writing teacher_availability');

  const { error: tRunErr } = await teacher1.client
    .from('routine_generation_runs')
    .insert([{ scope_mode: 'single_cohort', status: 'draft' }]);
  assert.ok(tRunErr, 'Teacher must be blocked from routine_generation_runs');
  console.log('✓ RLS enforced on classrooms, teacher_availability, and routine_generation_runs');

  if (process.env.RUN_ISOLATED_FIXTURE_TESTS !== '1') {
    console.log('\nSKIPPED realistic fixture mutations (set RUN_ISOLATED_FIXTURE_TESTS=1 on isolated branch).');
    console.log('CORE TIMETABLE GENERATOR RLS CHECKS PASSED!');
    return;
  }

  // 2. Run on isolated Neon branch with realistic multi-department, multi-section academic fixtures
  const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await pg.connect();

  let vite = null;
  let browser = null;

  try {
    // Load base academic metadata
    const sess = (await pg.query(`SELECT id FROM public.academic_sessions WHERE is_current = true LIMIT 1`)).rows[0];
    const batch85 = (await pg.query(`SELECT id, batch_code, session_id FROM public.academic_batches WHERE technology_code = '85' AND is_active = true LIMIT 1`)).rows[0];
    const batch62 = (await pg.query(`SELECT id, batch_code, session_id FROM public.academic_batches WHERE technology_code = '62' AND is_active = true LIMIT 1`)).rows[0];
    const wdList = (await pg.query(`SELECT * FROM public.academic_working_days ORDER BY sort_order`)).rows;
    const perList = (await pg.query(`SELECT * FROM public.class_periods WHERE is_active = true ORDER BY period_number`)).rows;
    const cstSubs = (await pg.query(`SELECT * FROM public.subjects WHERE technology = '85' AND semester = 1 AND is_active = true ORDER BY code`)).rows;
    const civilSubs = (await pg.query(`SELECT * FROM public.subjects WHERE technology = '62' AND semester = 1 AND is_active = true ORDER BY code`)).rows;

    // 2a. Verify missing prerequisites are explicitly caught BEFORE creating rooms/allocations
    const preCheck = generateTimetable({
      scopeMode: 'single_cohort',
      cohorts: [
        {
          cohortKey: `85:1:${batch85.id}:whole`,
          technologyCode: '85',
          semester: 1,
          sessionId: sess.id,
          batchUuid: batch85.id,
          batchCode: batch85.batch_code,
          sectionId: null,
          label: 'CST Sem 1 Batch 2026',
          enrolledStudentCount: 1,
        },
      ],
      subjects: cstSubs,
      offerings: [],
      allocations: [],
      workingDays: wdList,
      periods: perList,
      classrooms: [],
      teacherAvailability: [],
      existingFixedRoutines: [],
    });
    assert.equal(preCheck.ok, false);
    assert.ok(preCheck.missingPrerequisites.some((p) => p.code === 'NO_CLASSROOMS_CONFIGURED'));
    assert.equal(
      preCheck.missingPrerequisites.filter((p) => p.code === 'UNALLOCATED_SUBJECT').length,
      cstSubs.length,
      'Must report every unallocated curriculum subject instead of silently skipping',
    );
    console.log(`✓ Missing prerequisite reporting verified (${cstSubs.length} unallocated subjects + missing classrooms reported)`);

    // 2b. Create realistic sections, extra faculty profiles, rooms, labs, allocations, and teacher availability on isolated branch
    const secRes = await admin.client
      .from('academic_sections')
      .insert([
        { session_id: sess.id, batch_id: batch85.id, technology_code: '85', semester: 1, section_code: 'A', name: 'Section A' },
        { session_id: sess.id, batch_id: batch85.id, technology_code: '85', semester: 1, section_code: 'B', name: 'Section B' },
      ])
      .select();
    assert.ifError(secRes.error);
    const secA = secRes.data.find((s) => s.section_code === 'A');
    const secB = secRes.data.find((s) => s.section_code === 'B');

    // Enroll student1 (roll 1001) into Section A so Student Portal shows Section A published classes!
    await pg.query(
      `UPDATE public.student_term_enrollments ste SET section_id = $1
       FROM public.students s WHERE ste.student_id = s.id AND s.roll_number = '1001'`,
      [secA.id],
    );
    await pg.query(`UPDATE public.students SET section_id = $1 WHERE roll_number = '1001'`, [secA.id]);

    // Ensure a realistic pool of faculty members (reuse T-101 + 98273902384 + 4 realistic faculty)
    const existingTeachers = (
      await pg.query(
        `SELECT t.id, t.employee_id, p.full_name FROM public.teachers t JOIN public.profiles p ON p.id = t.profile_id ORDER BY t.employee_id`,
      )
    ).rows;
    const t1 = existingTeachers.find((t) => t.employee_id === 'T-101');
    const t2 = existingTeachers.find((t) => t.employee_id === '98273902384');

    const extraTeachers = [];
    for (const [idx, [empId, name, dept, deptCode]] of [
      ['T-GEN-201', 'Engr. Farhan Ahmed', 'Computer Science and Technology', '85'],
      ['T-GEN-202', 'Prof. Nusrat Jahan', 'Computer Science and Technology', '85'],
      ['T-GEN-203', 'Engr. Ayesha Siddiqua', 'Computer Science and Technology', '85'],
      ['T-GEN-204', 'Engr. Mahmudul Hasan', 'Civil Technology', '62'],
    ].entries()) {
      const uid = `11111111-1111-4111-8111-00000000010${idx + 1}`;
      const prof = (
        await pg.query(
          `INSERT INTO public.profiles (user_id, email, full_name, role)
           VALUES ($1, $2, $3, 'teacher') RETURNING id`,
          [uid, `${empId.toLowerCase()}@daffodil.ac.bd`, name],
        )
      ).rows[0];
      const tr = (
        await pg.query(
          `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation)
           VALUES ($1, $2, $3, $4, 'Lecturer') RETURNING id, employee_id`,
          [prof.id, empId, dept, deptCode],
        )
      ).rows[0];
      extraTeachers.push({ ...tr, full_name: name });
    }
    const facultyPoolCst = [t1, extraTeachers[0], extraTeachers[1], extraTeachers[2]];
    const facultyPoolCivil = [t2, extraTeachers[3]];

    // Allocate ALL CST Sem 1 curriculum subjects across Sec A & Sec B, and Civil Sem 1 curriculum subjects
    // First remove existing CST Sem 1 whole-batch allocation on this isolated branch so Sec A/B have clean section-scoped allocations
    await pg.query(`DELETE FROM public.routines WHERE status = 'cancelled' OR room_number = 'test'`);
    await pg.query(`DELETE FROM public.teacher_subject_assignments WHERE technology_code = '85' AND semester = 1`);

    const createdAllocs = [];
    for (let i = 0; i < cstSubs.length; i += 1) {
      const sub = cstSubs[i];
      const assignedT = facultyPoolCst[i % facultyPoolCst.length];
      for (const sec of [secA, secB]) {
        const res = await admin.client
          .from('teacher_subject_assignments')
          .insert([
            {
              teacher_id: assignedT.id,
              subject_id: sub.id,
              technology_code: '85',
              semester: 1,
              session_id: sess.id,
              batch_id: batch85.id,
              batch: batch85.batch_code,
              section_id: sec.id,
              scope_all_batches: false,
              scope_all_sections: false,
              is_active: true,
            },
          ])
          .select('*, teacher:teachers(id, profile:profiles(full_name))')
          .single();
        assert.ifError(res.error);
        createdAllocs.push(res.data);
      }
    }

    for (let i = 0; i < civilSubs.length; i += 1) {
      const sub = civilSubs[i];
      const assignedT = facultyPoolCivil[i % facultyPoolCivil.length];
      const res = await admin.client
        .from('teacher_subject_assignments')
        .insert([
          {
            teacher_id: assignedT.id,
            subject_id: sub.id,
            technology_code: '62',
            semester: 1,
            session_id: sess.id,
            batch_id: batch62.id,
            batch: batch62.batch_code,
            section_id: null,
            scope_all_batches: false,
            scope_all_sections: true,
            is_active: true,
          },
        ])
        .select('*, teacher:teachers(id, profile:profiles(full_name))')
        .single();
      assert.ifError(res.error);
      createdAllocs.push(res.data);
    }

    // Create realistic classrooms & laboratories
    const roomRes = await admin.client
      .from('classrooms')
      .insert([
        { room_code: 'CST-301', name: 'CST Lecture Room 301', room_type: 'classroom', technology_code: '85', capacity: 50 },
        { room_code: 'CST-302', name: 'CST Lecture Room 302', room_type: 'classroom', technology_code: '85', capacity: 50 },
        { room_code: 'CST-LAB-1', name: 'Computer Software Lab 1', room_type: 'laboratory', technology_code: '85', capacity: 45 },
        { room_code: 'CST-LAB-2', name: 'Hardware & Drawing Lab 2', room_type: 'laboratory', technology_code: '85', capacity: 45 },
        { room_code: 'CIV-601', name: 'Civil Lecture Hall 601', room_type: 'classroom', technology_code: '62', capacity: 50 },
        { room_code: 'CIV-LAB-1', name: 'Civil Surveying Lab', room_type: 'laboratory', technology_code: '62', capacity: 45 },
        { room_code: 'GEN-101', name: 'Shared Auditorium 101', room_type: 'shared', technology_code: null, capacity: 80 },
      ])
      .select();
    assert.ifError(roomRes.error);
    const rooms = roomRes.data;

    // Configure teacher availability rule: block T-101 on Thursday afternoons (11:30–13:45)
    const availRes = await admin.client
      .from('teacher_availability')
      .insert([
        {
          teacher_id: t1.id,
          day_of_week: 4,
          start_time: '11:30',
          end_time: '13:45',
          is_available: false,
          notes: 'Department meeting',
        },
      ])
      .select();
    assert.ifError(availRes.error);

    // 2c. Verify DB classroom compatibility trigger blocks booking a theory slot in laboratory-only room
    const theoryCstAlloc = createdAllocs.find(
      (a) => a.technology_code === '85' && cstSubs.find((s) => s.id === a.subject_id && s.subject_type === 'theory'),
    );
    const labOnlyRoom = rooms.find((r) => r.room_code === 'CST-LAB-1');
    const { error: badRoomErr } = await admin.client.from('routines').insert([
      {
        teacher_assignment_id: theoryCstAlloc.id,
        technology_code: '85',
        semester: 1,
        batch_id: batch85.batch_code,
        batch_uuid: batch85.id,
        section_id: theoryCstAlloc.section_id,
        session_id: sess.id,
        subject_id: theoryCstAlloc.subject_id,
        teacher_id: theoryCstAlloc.teacher_id,
        day_of_week: 0,
        start_time: '09:00',
        end_time: '09:45',
        classroom_id: labOnlyRoom.id,
        room_number: labOnlyRoom.room_code,
        class_type: 'theory',
        status: 'draft',
      },
    ]);
    assert.ok(badRoomErr, 'Booking theory class into laboratory-only classroom must fail at DB trigger');
    assert.match(badRoomErr.message, /laboratory-only/i);
    console.log('✓ Realistic fixtures populated & DB classroom type guard verified');

    const institutionCohorts = [
      {
        cohortKey: `85:1:${batch85.id}:${secA.id}`,
        technologyCode: '85',
        semester: 1,
        sessionId: sess.id,
        batchUuid: batch85.id,
        batchCode: batch85.batch_code,
        sectionId: secA.id,
        sectionCode: 'A',
        label: 'Tech 85 • Sem 1 • Batch 2026 • Sec A',
        enrolledStudentCount: 1,
      },
      {
        cohortKey: `85:1:${batch85.id}:${secB.id}`,
        technologyCode: '85',
        semester: 1,
        sessionId: sess.id,
        batchUuid: batch85.id,
        batchCode: batch85.batch_code,
        sectionId: secB.id,
        sectionCode: 'B',
        label: 'Tech 85 • Sem 1 • Batch 2026 • Sec B',
        enrolledStudentCount: 0,
      },
      {
        cohortKey: `62:1:${batch62.id}:whole`,
        technologyCode: '62',
        semester: 1,
        sessionId: sess.id,
        batchUuid: batch62.id,
        batchCode: batch62.batch_code,
        sectionId: null,
        sectionCode: null,
        label: 'Tech 62 • Sem 1 • Batch 2026',
        enrolledStudentCount: 1,
      },
    ];

    // Verify unsatisfiable constraint reporting if a single teacher is overloaded beyond available lab half-days
    const impossibleAllocs = cstSubs.flatMap((sub) => [
      {
        id: `overload-a-${sub.id}`,
        teacher_id: t1.id,
        teacher_name: t1.full_name,
        subject_id: sub.id,
        technology_code: '85',
        semester: 1,
        session_id: sess.id,
        batch_id: batch85.id,
        batch: batch85.batch_code,
        section_id: secA.id,
        is_active: true,
      },
      {
        id: `overload-b-${sub.id}`,
        teacher_id: t1.id,
        teacher_name: t1.full_name,
        subject_id: sub.id,
        technology_code: '85',
        semester: 1,
        session_id: sess.id,
        batch_id: batch85.id,
        batch: batch85.batch_code,
        section_id: secB.id,
        is_active: true,
      },
    ]);
    const impossibleRes = generateTimetable({
      scopeMode: 'department',
      cohorts: institutionCohorts.slice(0, 2),
      subjects: cstSubs,
      offerings: [],
      allocations: impossibleAllocs,
      workingDays: wdList,
      periods: perList,
      classrooms: rooms,
      teacherAvailability: availRes.data,
      existingFixedRoutines: [],
    });
    assert.equal(impossibleRes.ok, false);
    assert.ok(
      impossibleRes.unsatisfiableConstraints.some((u) =>
        u.code === 'TEACHER_WEEKLY_CAPACITY_EXCEEDED' || u.code === 'TEACHER_PRACTICAL_BLOCK_CAPACITY_EXCEEDED',
      ),
      'Overloaded teacher must immediately report unsatisfiable capacity constraint',
    );
    console.log('✓ Unsatisfiable teacher capacity constraint detected:', impossibleRes.unsatisfiableConstraints[0].message);

    // 2d. Run Full Institution CSP Solver across ALL 3 cohorts (CST Sec A + CST Sec B + Civil Sem 1)

    const fullResult = generateTimetable({
      scopeMode: 'institution',
      cohorts: institutionCohorts,
      subjects: [...cstSubs, ...civilSubs],
      offerings: [],
      allocations: createdAllocs.map((a) => ({
        id: a.id,
        teacher_id: a.teacher_id,
        teacher_name: a.teacher?.profile?.full_name || 'Instructor',
        subject_id: a.subject_id,
        subject_offering_id: a.subject_offering_id,
        technology_code: a.technology_code,
        semester: a.semester,
        session_id: a.session_id,
        batch_id: a.batch_id,
        batch: a.batch,
        section_id: a.section_id,
        scope_all_sections: a.scope_all_sections,
        is_active: a.is_active,
      })),
      workingDays: wdList,
      periods: perList,
      classrooms: rooms,
      teacherAvailability: availRes.data,
      existingFixedRoutines: [],
    });

    assert.equal(fullResult.ok, true, `Expected institution schedule solve to succeed cleanly: ${JSON.stringify(fullResult.unsatisfiableConstraints)}`);
    assert.equal(fullResult.missingPrerequisites.length, 0);
    assert.equal(fullResult.unsatisfiableConstraints.length, 0);
    assert.equal(fullResult.summary.unscheduledPeriods, 0);

    // Ensure T-101 has zero Thursday 11:30-13:45 slots
    for (const s of fullResult.slots.filter((x) => x.teacherId === t1.id)) {
      if (s.dayOfWeek === 4) {
        assert.ok(s.endTime <= '11:30', `T-101 must not be scheduled on blocked Thursday afternoon (${s.startTime}-${s.endTime})`);
      }
    }

    const val = validateTimetableSlots(fullResult.slots, {
      workingDays: wdList,
      classrooms: rooms,
      teacherAvailability: availRes.data,
      existingFixedRoutines: [],
    });
    assert.equal(val.valid, true, 'Full institution generated schedule must pass zero-conflict validation');
    console.log(
      `✓ CSP solved entire institution: ${fullResult.summary.cohortsEvaluated} cohorts, ${fullResult.summary.scheduledPeriods} periods across ${fullResult.slots.length} slots with 0 conflicts`,
    );

    // Persist directly via Neon Data API as draft then publish to verify Postgres trigger accepts every generated slot!
    const runRow = (
      await admin.client
        .from('routine_generation_runs')
        .insert([
          {
            session_id: sess.id,
            scope_mode: 'institution',
            status: 'draft',
            total_required_slots: fullResult.summary.requiredPeriods,
            scheduled_slots: fullResult.summary.scheduledPeriods,
            unscheduled_slots: 0,
          },
        ])
        .select('id')
        .single()
    ).data;

    const draftInsert = await admin.client
      .from('routines')
      .insert(
        fullResult.slots.map((s) => ({
          batch_id: s.batchCode,
          batch_uuid: s.batchUuid,
          section_id: s.sectionId,
          session_id: s.sessionId,
          subject_offering_id: s.subjectOfferingId,
          teacher_assignment_id: s.teacherAssignmentId,
          technology_code: s.technologyCode,
          semester: s.semester,
          subject_id: s.subjectId,
          teacher_id: s.teacherId,
          day_of_week: s.dayOfWeek,
          start_time: s.startTime,
          end_time: s.endTime,
          room_number: s.roomNumber,
          classroom_id: s.classroomId,
          generation_run_id: runRow.id,
          class_type: s.classType,
          period_id: s.periodId,
          status: 'draft',
        })),
      )
      .select('id');
    assert.ifError(draftInsert.error);
    assert.equal(draftInsert.data.length, fullResult.slots.length);
    console.log(`✓ Postgres trigger validated & persisted all ${draftInsert.data.length} generated draft slots in Neon`);

    // 3. Playwright Browser Test: Draft Preview -> Inline Validation -> Regeneration -> Save Drafts -> Publish -> Student Check
    vite = await startViteServer(4178);
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

    const adminCtx = await browser.newContext();
    const studentCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    const studentPage = await studentCtx.newPage();

    // Sign in as Admin
    await adminPage.goto(`${vite.url}/auth`, { waitUntil: 'networkidle' });
    await adminPage.locator('#login-email').fill('admin@daffodil.ac.bd');
    await adminPage.locator('#login-password').fill('DietAdmin2026!#');
    await adminPage.locator('form button[type="submit"]').click();
    await adminPage.waitForURL((u) => u.pathname.startsWith('/admin'), { timeout: 20000 });

    await adminPage.goto(`${vite.url}/routine`, { waitUntil: 'networkidle' });
    await adminPage.getByRole('button', { name: /Generate Routine/i }).click();

    const genDialog = adminPage.getByRole('dialog');
    await genDialog.waitFor({ state: 'visible', timeout: 10000 });

    // Switch scope to Entire Department (CST Sec A & B) and Run Generator (replacing existing drafts)
    await genDialog.locator('button[role="combobox"]').first().click();
    await adminPage.locator('[role="option"]').filter({ hasText: /Entire Department/i }).first().click();
    await genDialog.getByRole('button', { name: /Run Generator/i }).click();

    await genDialog.getByText('Conflict-Free').waitFor({ state: 'visible', timeout: 20000 });
    await genDialog.getByText(/Draft Timetable Preview/i).waitFor({ state: 'visible' });

    // Regenerate cleanly via UI button
    await genDialog.getByRole('button', { name: /Regenerate/i }).click();
    await genDialog.getByText('Conflict-Free').waitFor({ state: 'visible', timeout: 20000 });

    // Validate adjustments & Save as Drafts
    await genDialog.getByRole('button', { name: /Validate Adjustments/i }).click();
    await genDialog.getByText('Validated').waitFor({ state: 'visible' });
    await genDialog.getByRole('button', { name: /Save as Drafts/i }).click();
    await genDialog.waitFor({ state: 'hidden', timeout: 20000 });
    console.log('✓ Playwright Generate Routine -> Preview -> Regenerate -> Validate -> Save as Drafts passed');

    // Publish all generated CST drafts via existing Publish Drafts button on /routine
    await adminPage.getByRole('button', { name: /Publish Drafts/i }).waitFor({ state: 'visible', timeout: 10000 });
    await adminPage.getByRole('button', { name: /Publish Drafts/i }).click();
    await adminPage.getByText(/published to teachers and students/i).first().waitFor({ state: 'visible', timeout: 15000 });

    // Student 1 opens /student -> Routine tab and sees Section A's complete generated timetable + assigned teacher names
    await studentPage.goto(`${vite.url}/auth`, { waitUntil: 'networkidle' });
    await studentPage.locator('#login-email').fill('student1@daffodil.ac.bd');
    await studentPage.locator('#login-password').fill('DietStudent2026!#');
    await studentPage.locator('form button[type="submit"]').click();
    await studentPage.waitForURL((u) => u.pathname.startsWith('/student'), { timeout: 20000 });
    await studentPage.getByRole('tab', { name: 'Routine' }).click();
    await studentPage.getByRole('tab', { name: 'Full Week' }).click();
    await studentPage.getByText('Engineering Drawing').first().waitFor({ state: 'visible', timeout: 15000 });
    await studentPage.getByText('Engr. Tashin Khan (Teacher)').first().waitFor({ state: 'visible', timeout: 10000 });
    console.log('✓ Playwright Publish Drafts -> Enrolled Student 1 sees complete generated weekly schedule with teacher names');

    console.log('\nALL TIMETABLE GENERATOR DB, SOLVER, RLS & PLAYWRIGHT CHECKS PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (vite?.proc) vite.proc.kill('SIGTERM');
    await pg.end();
  }
}

runTests().catch((err) => {
  console.error('\nTIMETABLE GENERATOR TEST FAILED:', err);
  process.exit(1);
});
