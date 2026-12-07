import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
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

const pgUrl =
  process.env.VERIFY_DATABASE_URL ||
  process.env.MIGRATION_DATABASE_URL ||
  process.env.DATABASE_URL ||
  process.env.DATABASE_URL_UNPOOLED;
const authUrl =
  process.env.VERIFY_NEON_AUTH_BASE_URL ||
  process.env.NEON_AUTH_BASE_URL ||
  process.env.VITE_NEON_AUTH_BASE_URL;
const dataApiUrl =
  process.env.VERIFY_NEON_DATA_API_URL ||
  process.env.NEON_DATA_API_URL ||
  process.env.VITE_NEON_DATA_API_URL;
const fnUrl = (
  process.env.VERIFY_NEON_FUNCTION_URL ||
  process.env.VITE_NEON_FUNCTION_URL ||
  'https://br-snowy-mountain-bdfdn4tc-api.compute.c-8.us-east-2.aws.neon.tech'
).replace(/\/$/, '');
const baseUrl = dataApiUrl.replace(/\/rest\/v1\/?$/, '');
const anonKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'neon-data-api';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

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
        VITE_NEON_FUNCTION_URL: fnUrl,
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

async function signInUi(page, appUrl, email, password, expectedPath) {
  await page.goto(`${appUrl}/auth`, { waitUntil: 'domcontentloaded' });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((u) => u.pathname.startsWith(expectedPath), { timeout: 25000 });
}

async function signOutUi(page) {
  await page.evaluate(() => {
    localStorage.removeItem('neon_auth_jwt');
    localStorage.removeItem('neon_auth_user');
  });
}

async function runTests() {
  console.log('=== TEACHER REPORTS & ACADEMIC ANALYTICS DB, RLS & PLAYWRIGHT SUITE ===');

  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, teacher1, student1, student2');

  // Non-destructive RLS check: Students cannot view or insert teacher_attendance / teacher_performance
  const { data: stuTa } = await student1.client.from('teacher_attendance').select('id');
  assert.equal((stuTa || []).length, 0, 'Students must not see teacher_attendance');

  const { data: stuTp } = await student2.client.from('teacher_performance').select('id');
  assert.equal((stuTp || []).length, 0, 'Students must not see teacher_performance');

  const { error: stuTaInsErr } = await student1.client.from('teacher_attendance').insert([
    {
      teacher_id: '00000000-0000-0000-0000-000000000000',
      routine_id: '00000000-0000-0000-0000-000000000000',
      date: '2026-12-06',
      scheduled_start: '09:00',
      scheduled_end: '10:00',
      status: 'checked_out',
    },
  ]);
  assert.ok(stuTaInsErr, 'Students must be blocked from inserting teacher_attendance');
  console.log('✓ Core Reports RLS checks passed for students');

  if (process.env.RUN_ISOLATED_REPORTS_TESTS !== '1') {
    console.log('\nSKIPPED isolated analytics mutations & E2E (set RUN_ISOLATED_REPORTS_TESTS=1 on isolated branch).');
    console.log('CORE TEACHER REPORTS RLS CHECKS PASSED!');
    return;
  }

  const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await pg.connect();

  let vite = null;
  let browser = null;

  try {
    const ts = Date.now();
    const createAccount = async (email, password, fullName, role, deptName, deptCode, empId) => {
      const su = await fetch(authUrl + '/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
        body: JSON.stringify({ email, password, name: fullName }),
      });
      assert.ok(su.ok, `Signup failed for ${email}`);
      const { user } = await su.json();
      const prof = (
        await pg.query(
          `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, $3, $4) RETURNING id`,
          [user.id, email, fullName, role],
        )
      ).rows[0];
      await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2::app_role)`, [
        user.id,
        role,
      ]);
      const tRow = (
        await pg.query(
          `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [prof.id, empId, deptName, deptCode, role === 'hod' ? 'Chief Instructor' : 'Lecturer', role],
        )
      ).rows[0];
      const session = await getAuthSession(email, password);
      return { ...session, teacherId: tRow.id, empId };
    };

    const hodEmail = `hod.rep.${ts}@example.com`;
    const hodPass = 'TestHod2026!#';
    const cstHod = await createAccount(
      hodEmail,
      hodPass,
      'Dr. CST Reports HOD',
      'hod',
      'Computer Science & Technology',
      '85',
      `HOD-REP-85-${ts}`,
    );
    const civilHod = await createAccount(
      `hod62.rep.${ts}@example.com`,
      'Hod62Rep2026!#',
      'Auto Dept HOD',
      'hod',
      'Automobile Technology',
      '62',
      `HOD-REP-62-${ts}`,
    );
    const otherTeacher = await createAccount(
      `other62.rep.${ts}@example.com`,
      'Other62Rep2026!#',
      'Auto Instructor',
      'teacher',
      'Automobile Technology',
      '62',
      `T-REP-62-${ts}`,
    );

    const t1Row = (await pg.query(`SELECT id FROM public.teachers WHERE employee_id = 'T-101' LIMIT 1`))
      .rows[0];
    const t1Alloc = (
      await pg.query(
        `SELECT tsa.*, sub.code AS subject_code, sub.name AS subject_name, sub.subject_type
         FROM public.teacher_subject_assignments tsa
         JOIN public.subjects sub ON sub.id = tsa.subject_id
         WHERE tsa.teacher_id = $1 AND tsa.is_active = true
         ORDER BY tsa.semester ASC LIMIT 1`,
        [t1Row.id],
      )
    ).rows[0];
    assert.ok(t1Alloc, 'Expected T-101 to have active CST allocation');
    const t1ClassType = t1Alloc.subject_type === 'practical' ? 'practical' : 'theory';

    const stu1Row = (
      await pg.query(
        `SELECT st.id, st.roll_number FROM public.students st
         JOIN public.profiles p ON p.id = st.profile_id
         WHERE p.email = 'student1@daffodil.ac.bd' LIMIT 1`,
      )
    ).rows[0];
    const stu2Row = (
      await pg.query(
        `SELECT st.id, st.roll_number FROM public.students st
         JOIN public.profiles p ON p.id = st.profile_id
         WHERE p.email = 'student2@daffodil.ac.bd' LIMIT 1`,
      )
    ).rows[0];
    assert.ok(stu1Row && stu2Row, 'Expected student1 and student2');

    // Create a department 62 active allocation & routine for otherTeacher (cross-department isolation test)
    const subj62 = (
      await pg.query(
        `SELECT id, code, subject_type FROM public.subjects WHERE technology = '62' AND semester = 1 AND is_active = true LIMIT 1`,
      )
    ).rows[0];
    const otherClassType = subj62.subject_type === 'practical' ? 'practical' : 'theory';
    const batch62 = (
      await pg.query(
        `SELECT id, batch_code, session_id FROM public.academic_batches WHERE technology_code = '62' LIMIT 1`,
      )
    ).rows[0];
    const sessRow = { id: batch62.session_id };

    const otherAlloc = (
      await pg.query(
        `INSERT INTO public.teacher_subject_assignments (
           teacher_id, subject_id, technology_code, semester, session_id, batch_id, batch, is_active
         ) VALUES ($1, $2, '62', 1, $3, $4, $5, true) RETURNING id`,
        [otherTeacher.teacherId, subj62.id, sessRow.id, batch62.id, batch62.batch_code],
      )
    ).rows[0];

    const todayDate = new Date().toISOString().slice(0, 10);
    const todayDow = new Date().getDay();
    const validDow = todayDow === 5 ? 0 : todayDow; // ensure working day (not Friday)

    await pg.query(`DELETE FROM public.teacher_attendance`);
    await pg.query(`DELETE FROM public.attendance WHERE remarks = 'REP_VERIFY' OR routine_id IN (SELECT id FROM public.routines WHERE room_number LIKE 'REP-%')`);
    // Ensure a published routine on validDow for T-101 AND one cancelled routine + one holiday
    await pg.query(
      `DELETE FROM public.routines WHERE technology_code IN ('85', '62') AND room_number LIKE 'REP-%'`,
    );
    const t1Routine = (
      await pg.query(
        `INSERT INTO public.routines (
           teacher_assignment_id, teacher_id, subject_id, technology_code, semester,
           session_id, batch_uuid, day_of_week, start_time, end_time, room_number, class_type, status, is_active
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '16:30', '17:30', 'REP-101', $9, 'published', true)
         RETURNING id`,
        [
          t1Alloc.id,
          t1Alloc.teacher_id,
          t1Alloc.subject_id,
          t1Alloc.technology_code,
          t1Alloc.semester,
          t1Alloc.session_id,
          t1Alloc.batch_id,
          validDow,
          t1ClassType,
        ],
      )
    ).rows[0];

    const cancelledRoutine = (
      await pg.query(
        `INSERT INTO public.routines (
           teacher_assignment_id, teacher_id, subject_id, technology_code, semester,
           session_id, batch_uuid, day_of_week, start_time, end_time, room_number, class_type, status, is_active
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '17:45', '18:45', 'REP-CANC', $9, 'cancelled', true)
         RETURNING id`,
        [
          t1Alloc.id,
          t1Alloc.teacher_id,
          t1Alloc.subject_id,
          t1Alloc.technology_code,
          t1Alloc.semester,
          t1Alloc.session_id,
          t1Alloc.batch_id,
          validDow,
          t1ClassType,
        ],
      )
    ).rows[0];

    const otherRoutine = (
      await pg.query(
        `INSERT INTO public.routines (
           teacher_assignment_id, teacher_id, subject_id, technology_code, semester,
           session_id, batch_uuid, day_of_week, start_time, end_time, room_number, class_type, status, is_active
         ) VALUES ($1, $2, $3, '62', 1, $4, $5, $6, '16:30', '17:30', 'REP-202', $7, 'published', true)
         RETURNING id`,
        [otherAlloc.id, otherTeacher.teacherId, subj62.id, sessRow.id, batch62.id, validDow, otherClassType],
      )
    ).rows[0];

    // Seed teacher_attendance completion for teacher1 & otherTeacher
    const { error: t1TaErr } = await teacher1.client.from('teacher_attendance').insert([
      {
        teacher_id: t1Row.id,
        routine_id: t1Routine.id,
        date: todayDate,
        scheduled_start: '09:00',
        scheduled_end: '10:30',
        punctuality_score: 4,
        status: 'checked_out',
      },
    ]);
    assert.ifError(t1TaErr);

    const { error: otherTaErr } = await otherTeacher.client.from('teacher_attendance').insert([
      {
        teacher_id: otherTeacher.teacherId,
        routine_id: otherRoutine.id,
        date: todayDate,
        scheduled_start: '11:00',
        scheduled_end: '12:00',
        punctuality_score: -5,
        status: 'checked_out',
      },
    ]);
    assert.ifError(otherTaErr);

    // 1. Trigger & RLS security checks on teacher_attendance
    const { error: hijackErr } = await otherTeacher.client.from('teacher_attendance').insert([
      {
        teacher_id: t1Row.id,
        routine_id: t1Routine.id,
        date: '2026-12-03',
        scheduled_start: '09:00',
        scheduled_end: '10:30',
        status: 'checked_out',
      },
    ]);
    assert.ok(hijackErr, 'Other teacher must be blocked from recording attendance for T-101');

    const { error: cancelTaErr } = await teacher1.client.from('teacher_attendance').insert([
      {
        teacher_id: t1Row.id,
        routine_id: cancelledRoutine.id,
        date: '2026-12-03',
        scheduled_start: '14:00',
        scheduled_end: '15:00',
        status: 'checked_out',
      },
    ]);
    assert.ok(cancelTaErr, 'Teacher must be blocked from completing a cancelled class routine');

    // Holiday completion block
    await pg.query(
      `INSERT INTO public.academic_holidays (holiday_date, title, holiday_type, is_active)
       VALUES ('2026-12-25', 'Test Winter Holiday', 'public', true)
       ON CONFLICT DO NOTHING`,
    );
    const { error: holTaErr } = await teacher1.client.from('teacher_attendance').insert([
      {
        teacher_id: t1Row.id,
        routine_id: t1Routine.id,
        date: '2026-12-25',
        scheduled_start: '09:00',
        scheduled_end: '10:30',
        status: 'checked_out',
      },
    ]);
    assert.ok(holTaErr, 'Teacher must be blocked from logging class completion on declared holidays');

    // HOD department isolation on teacher_attendance
    const { data: cstHodTa, error: cstHodTaErr } = await cstHod.client
      .from('teacher_attendance')
      .select('id, teacher_id');
    assert.ifError(cstHodTaErr);
    assert.ok(
      cstHodTa.some((r) => r.teacher_id === t1Row.id),
      'CST HOD must see CST teacher_attendance completion records',
    );
    assert.ok(
      !cstHodTa.some((r) => r.teacher_id === otherTeacher.teacherId),
      'CST HOD must NOT see Dept 62 teacher_attendance records',
    );

    const { data: civilHodTa } = await civilHod.client.from('teacher_attendance').select('id, teacher_id');
    assert.ok(
      !civilHodTa.some((r) => r.teacher_id === t1Row.id),
      'Dept 62 HOD must NOT see CST T-101 teacher_attendance',
    );

    // 2. Seed student attendance & overdue missing assignment so struggling student triggers
    await pg.query(
      `DELETE FROM public.attendance WHERE remarks = 'REP_VERIFY' OR (student_id = $1 AND date = $2)`,
      [stu1Row.id, todayDate],
    );
    await pg.query(
      `INSERT INTO public.attendance (student_id, subject_id, routine_id, technology_code, semester, date, status, recorded_by, remarks)
       VALUES ($1, $2, $3, $4, $5, $6, 'absent', $7, 'REP_VERIFY')`,
      [stu1Row.id, t1Alloc.subject_id, t1Routine.id, t1Alloc.technology_code, t1Alloc.semester, todayDate, t1Row.id],
    );

    await pg.query(`DELETE FROM public.academic_assignments WHERE title LIKE 'Report Verify Missing%'`);
    await pg.query(
      `INSERT INTO public.academic_assignments (
         teacher_assignment_id, teacher_id, subject_id, technology_code, semester,
         session_id, batch_id, batch_code, section_id,
         title, instructions, max_marks, due_at, status, allow_late_submission, sync_to_assessment
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9,
         'Report Verify Missing Task', 'Submit analysis', 20, now() - interval '2 days', 'published', true, false
       )`,
      [
        t1Alloc.id,
        t1Alloc.teacher_id,
        t1Alloc.subject_id,
        t1Alloc.technology_code,
        t1Alloc.semester,
        t1Alloc.session_id,
        t1Alloc.batch_id,
        t1Alloc.batch,
        t1Alloc.section_id,
      ],
    );

    console.log('✓ DB & RLS tests passed: HOD scoping, cancelled/holiday completion guards, cross-dept isolation');

    // 3. Playwright 3-portal E2E tests
    vite = await startViteServer(4183);
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ['--no-sandbox'],
    });
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const pageErrors = [];
    const apiErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('response', (res) => {
      if (res.url().includes('apirest') && res.status() >= 400) {
        apiErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // A) Teacher Portal: Teacher Reports & Analytics
    await signInUi(page, vite.url, 'teacher@daffodil.ac.bd', 'DietTeacher2026!#', '/teacher');
    await page.getByRole('button', { name: /Reports & Analytics/i }).first().click();
    await page.waitForURL((u) => u.pathname === '/teacher-performance', { timeout: 15000 });
    await page.getByText(new RegExp(t1Alloc.subject_code)).first().waitFor({ timeout: 15000 });

    // Teacher must NOT see Civil/Auto dept instructor otherTeacher
    const pageTextTeacher = await page.locator('body').innerText();
    assert.ok(!pageTextTeacher.includes('Auto Instructor'), 'Teacher view must not leak unassigned teachers');

    // Tab: Students & At-Risk (student1 flagged with missing assignment & absent)
    await page.getByRole('tab', { name: /Students & At-Risk/i }).click();
    await page.getByTestId(`student-report-row-${stu1Row.roll_number}`).waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: /Struggling Only/i }).click();
    await page.getByTestId(`student-report-row-${stu1Row.roll_number}`).waitFor({ timeout: 10000 });

    // Export PDF & Excel on Students tab
    const [stuPdf] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export PDF/i }).click(),
    ]);
    assert.ok(stuPdf.suggestedFilename().endsWith('.pdf'));
    assert.ok(fs.statSync(await stuPdf.path()).size > 500);

    const [stuXlsx] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export Excel/i }).click(),
    ]);
    assert.ok(stuXlsx.suggestedFilename().endsWith('.xlsx'));
    assert.ok(fs.statSync(await stuXlsx.path()).size > 1000);

    // Tab: Attendance Reports (Daily + Monthly)
    await page.getByRole('tab', { name: /Attendance Reports/i }).click();
    await page.getByText(todayDate).first().waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: /Monthly Summary/i }).click();
    await page.getByText(todayDate.slice(0, 7)).first().waitFor({ timeout: 10000 });

    // Tab: Assignments
    await page.getByRole('tab', { name: /^Assignments$/i }).click();
    await page.getByText(/Report Verify Missing Task/i).waitFor({ timeout: 10000 });

    // Tab: Workload & Completion
    await page.getByRole('tab', { name: /Workload & Completion/i }).click();
    await page.getByTestId('workload-row-T-101').waitFor({ timeout: 10000 });
    const [wkPdf] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export PDF/i }).click(),
    ]);
    assert.ok(wkPdf.suggestedFilename().includes('Teaching_Workload'));
    console.log('✓ Playwright Teacher: verified Overview/Subjects, Struggling Students, Daily/Monthly Attendance, Assignments, Workload & PDF/Excel exports');

    await signOutUi(page);

    // B) CST HOD Portal: Department-scoped Reports & Analytics
    await signInUi(page, vite.url, hodEmail, hodPass, '/hod');
    await page.getByRole('button', { name: /Reports & Analytics/i }).first().click();
    await page.waitForURL((u) => u.pathname === '/teacher-performance', { timeout: 15000 });
    await page.getByText(/Department Reports & Analytics \(85\)/i).waitFor({ timeout: 15000 });
    await page.getByRole('tab', { name: /Workload & Completion/i }).click();
    await page.getByTestId('workload-row-T-101').waitFor({ timeout: 10000 });
    const hodBody = await page.locator('body').innerText();
    assert.ok(!hodBody.includes('Auto Instructor'), 'CST HOD must not see Automobile (62) instructor');
    console.log('✓ Playwright CST HOD: verified department-locked (85) analytics & teacher isolation');

    await signOutUi(page);

    // C) Admin Portal: Institution-wide Reports & Analytics across departments (85 and 62)
    await signInUi(page, vite.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin');
    await page.getByRole('button', { name: /Reports & Analytics/i }).first().click();
    await page.waitForURL((u) => u.pathname === '/teacher-performance', { timeout: 15000 });
    await page.getByText(/Institution Reports & Academic Analytics/i).waitFor({ timeout: 15000 });
    await page.getByRole('tab', { name: /Workload & Completion/i }).click();
    await page.getByTestId('workload-row-T-101').waitFor({ timeout: 15000 });
    await page.getByTestId(`workload-row-${otherTeacher.empId}`).waitFor({ timeout: 15000 });

    const [adminWkXlsx] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export Excel/i }).click(),
    ]);
    assert.ok(fs.statSync(await adminWkXlsx.path()).size > 1000);
    console.log('✓ Playwright Admin: verified multi-department institution analytics & Excel export');

    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);
    assert.equal(apiErrors.length, 0, `Unexpected Data API 4xx/5xx errors: ${apiErrors.join('; ')}`);
    console.log('\nALL TEACHER REPORTS & ANALYTICS DB, RLS & 3-PORTAL PLAYWRIGHT TESTS PASSED!');
  } finally {
    if (browser) await browser.close();
    if (vite) vite.proc.kill('SIGTERM');
    await pg.end();
  }
}

runTests().catch((err) => {
  console.error('\n❌ TEST SUITE FAILED:', err);
  process.exit(1);
});
