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
  const signinRes = await fetch(`${authUrl}/sign-in/email`, {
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
  const tokenRes = await fetch(`${authUrl}/token`, {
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

async function ensureAuthUserAndTeacher(pgClient, params) {
  const { email, password, fullName, employeeId, designation, departmentName, departmentCode } = params;

  // Check if user already exists in neon_auth or sign-up cleanly
  const existing = await pgClient.query(
    `SELECT user_id, id AS profile_id FROM public.profiles WHERE lower(email) = lower($1) LIMIT 1`,
    [email],
  );

  let userId = existing.rows[0]?.user_id || null;
  let profileId = existing.rows[0]?.profile_id || null;

  if (!userId) {
    const signupRes = await fetch(`${authUrl}/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify({ email, password, name: fullName }),
    });
    if (signupRes.ok) {
      const signupJson = await signupRes.json();
      userId = signupJson?.user?.id || null;
    } else {
      // Fallback: sign in if user already existed in neon_auth without profile
      const sess = await getAuthSession(email, password);
      userId = sess.user?.id || null;
    }
  }
  assert.ok(userId, `Could not resolve Neon Auth user_id for ${email}`);

  if (!profileId) {
    const profRes = await pgClient.query(
      `INSERT INTO public.profiles (user_id, full_name, email, role)
       VALUES ($1, $2, $3, 'teacher')
       ON CONFLICT (user_id) DO UPDATE SET full_name = EXCLUDED.full_name, email = EXCLUDED.email
       RETURNING id`,
      [userId, fullName, email],
    );
    profileId = profRes.rows[0].id;
  }

  await pgClient.query(
    `INSERT INTO public.user_roles (user_id, role)
     VALUES ($1, 'teacher'::app_role)
     ON CONFLICT (user_id, role) DO NOTHING`,
    [userId],
  );

  const techRes = await pgClient.query(
    `SELECT id FROM public.technologies WHERE code = $1 LIMIT 1`,
    [departmentCode],
  );
  const techId = techRes.rows[0]?.id || null;

  let teacherRes = await pgClient.query(
    `SELECT id FROM public.teachers WHERE profile_id = $1 LIMIT 1`,
    [profileId],
  );
  if (teacherRes.rows.length === 0) {
    teacherRes = await pgClient.query(
      `INSERT INTO public.teachers (profile_id, employee_id, designation, department, department_code, technology_id, system_role, is_deleted)
       VALUES ($1, $2, $3, $4, $5, $6, 'teacher', false)
       RETURNING id`,
      [profileId, employeeId, designation, departmentName, departmentCode, techId],
    );
  } else {
    await pgClient.query(
      `UPDATE public.teachers
       SET department = $1, department_code = $2, technology_id = $3, is_deleted = false
       WHERE id = $4`,
      [departmentName, departmentCode, techId, teacherRes.rows[0].id],
    );
  }

  return { userId, profileId, teacherId: teacherRes.rows[0].id };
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
  await page.waitForURL((u) => u.pathname.includes(expectedPath), { timeout: 25000 });
}

function attachNetworkMonitors(page, bucket) {
  page.on('pageerror', (err) => bucket.pageErrors.push(err.message));
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('/rest/v1/') && res.status() >= 400) {
      bucket.apiErrors.push(`${res.status()} ${res.request().method()} ${url}`);
    }
  });
}

async function main() {
  assert.ok(pgUrl && authUrl && dataApiUrl, 'Missing Neon DB / Auth / Data API env vars');
  const pgClient = new Client({ connectionString: pgUrl });
  await pgClient.connect();

  let viteServer = null;
  let browser = null;

  try {
    console.log('1. Provisioning isolated Test HOD, CST Faculty, and CST/AT academic fixtures...');

    const hodAccount = await ensureAuthUserAndTeacher(pgClient, {
      email: 'hod.cst@daffodil.ac.bd',
      password: 'DietHod2026!#',
      fullName: 'Dr. Kamrul Hasan (HOD CST)',
      employeeId: 'EMP-HOD-85',
      designation: 'Chief Instructor',
      departmentName: 'Computer Science & Technology',
      departmentCode: '85',
    });

    const regularTeacher = await pgClient.query(
      `SELECT t.id AS teacher_id, p.user_id, p.email, p.full_name
       FROM public.teachers t
       JOIN public.profiles p ON p.id = t.profile_id
       WHERE p.email = 'teacher@daffodil.ac.bd' LIMIT 1`,
    );
    assert.ok(regularTeacher.rows.length > 0, 'Expected teacher@daffodil.ac.bd fixture');
    const teacher1 = regularTeacher.rows[0];
    await pgClient.query(
      `UPDATE public.teachers
       SET department = 'Computer Science & Technology', department_code = '85', system_role = 'teacher', is_deleted = false
       WHERE id = $1`,
      [teacher1.teacher_id],
    );

    const sessionRes = await pgClient.query(
      `SELECT id, name FROM public.academic_sessions WHERE is_active = true ORDER BY is_current DESC, start_year DESC LIMIT 1`,
    );
    assert.ok(sessionRes.rows.length > 0, 'Expected active academic session');
    const session = sessionRes.rows[0];

    let batch85Res = await pgClient.query(
      `SELECT id, batch_code FROM public.academic_batches WHERE session_id = $1 AND technology_code = '85' AND is_active = true LIMIT 1`,
      [session.id],
    );
    if (batch85Res.rows.length === 0) {
      batch85Res = await pgClient.query(
        `INSERT INTO public.academic_batches (session_id, technology_code, batch_code, name, current_semester, is_active)
         VALUES ($1, '85', '2026-CST', 'Batch 2026 CST', 1, true) RETURNING id, batch_code`,
        [session.id],
      );
    }
    const batch85 = batch85Res.rows[0];

    const sub85Res = await pgClient.query(
      `SELECT id, code, name, subject_type FROM public.subjects WHERE technology = '85' AND semester = 1 AND is_active = true ORDER BY code ASC LIMIT 3`,
    );
    assert.ok(sub85Res.rows.length >= 2, 'Expected CST Sem 1 subjects');
    const subA = sub85Res.rows[0];
    const subB = sub85Res.rows[1];

    const sub62Res = await pgClient.query(
      `SELECT id, code, name FROM public.subjects WHERE technology = '62' AND semester = 1 AND is_active = true LIMIT 1`,
    );
    assert.ok(sub62Res.rows.length > 0, 'Expected Dept 62 subject for isolation check');
    const sub62 = sub62Res.rows[0];

    const stu1Res = await pgClient.query(
      `SELECT s.id AS student_id, s.roll_number, p.user_id, p.full_name
       FROM public.students s JOIN public.profiles p ON p.id = s.profile_id
       WHERE p.email = 'student1@daffodil.ac.bd' LIMIT 1`,
    );
    const stu2Res = await pgClient.query(
      `SELECT s.id AS student_id, s.roll_number, p.user_id, p.full_name
       FROM public.students s JOIN public.profiles p ON p.id = s.profile_id
       WHERE p.email = 'student2@daffodil.ac.bd' LIMIT 1`,
    );
    assert.ok(stu1Res.rows.length > 0 && stu2Res.rows.length > 0, 'Expected student1 & student2 fixtures');
    const student1 = stu1Res.rows[0];
    const student2 = stu2Res.rows[0];

    await pgClient.query(
      `UPDATE public.students SET technology = '85', semester = 1, batch = $1 WHERE id = $2`,
      [batch85.batch_code, student1.student_id],
    );
    await pgClient.query(
      `UPDATE public.students SET technology = '62', semester = 1 WHERE id = $1`,
      [student2.student_id],
    );

    // Ensure teacher1 allocation on subA so we have clean draft routine & assessment sheet in CST 85
    let allocARes = await pgClient.query(
      `SELECT id FROM public.teacher_subject_assignments
       WHERE teacher_id = $1 AND subject_id = $2 AND technology_code = '85' AND semester = 1 AND is_active = true LIMIT 1`,
      [teacher1.teacher_id, subA.id],
    );
    if (allocARes.rows.length === 0) {
      allocARes = await pgClient.query(
        `INSERT INTO public.teacher_subject_assignments (teacher_id, subject_id, technology_code, semester, batch, batch_id, session_id, scope_all_sections, is_active)
         VALUES ($1, $2, '85', 1, $3, $4, $5, true, true) RETURNING id`,
        [teacher1.teacher_id, subA.id, batch85.batch_code, batch85.id, session.id],
      );
    }
    const allocAId = allocARes.rows[0].id;

    // Seed a draft routine slot for todayDow / working day so HOD can test Request Revision -> Approve & Publish!
    const workingDayRes = await pgClient.query(
      `SELECT day_of_week FROM public.academic_working_days WHERE is_working_day = true ORDER BY day_of_week ASC LIMIT 1`,
    );
    const workingDow = workingDayRes.rows[0]?.day_of_week ?? 0;
    await pgClient.query(
      `DELETE FROM public.routines WHERE room_number LIKE 'HODV-%' OR (day_of_week = $1 AND start_time = '16:15:00')`,
      [workingDow],
    );
    const classTypeA = subA.subject_type === 'practical' ? 'practical' : 'theory';
    const rDraftRes = await pgClient.query(
      `INSERT INTO public.routines
       (batch_id, batch_uuid, session_id, teacher_assignment_id, technology_code, semester, subject_id, teacher_id, day_of_week, start_time, end_time, room_number, class_type, status)
       VALUES ($1, $2, $3, $4, '85', 1, $5, $6, $7, '16:15:00', '17:00:00', 'HODV-404', $8, 'pending_approval')
       RETURNING id`,
      [batch85.batch_code, batch85.id, session.id, allocAId, subA.id, teacher1.teacher_id, workingDow, classTypeA],
    );
    const pendingRoutineId = rDraftRes.rows[0].id;

    // Seed submitted assessment sheet in CST 85 for HOD Review -> Lock -> Release
    await pgClient.query(
      `DELETE FROM public.assessment_sheets WHERE teacher_assignment_id = $1 AND semester = 1`,
      [allocAId],
    );
    const sheetRes = await pgClient.query(
      `INSERT INTO public.assessment_sheets
       (teacher_assignment_id, teacher_id, subject_id, technology_code, semester, session_id, batch_id, workflow_status, submitted_at)
       VALUES ($1, $2, $3, '85', 1, $4, $5, 'submitted', now())
       RETURNING id`,
      [allocAId, teacher1.teacher_id, subA.id, session.id, batch85.id],
    );
    assert.ok(sheetRes.rows[0].id);

    console.log('2. Verifying Admin HOD appointment RPC & strict Neon RLS isolation...');
    const adminSession = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
    const teacherSession = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');

    // Non-admin teacher CANNOT appoint HOD
    const { error: nonAdminAppointErr } = await teacherSession.client.rpc('admin_manage_department_hod', {
      _action: 'appoint',
      _technology_code: '85',
      _teacher_id: hodAccount.teacherId,
      _reason: 'Unauthorized attempt',
    });
    assert.ok(nonAdminAppointErr, 'Regular teacher must be blocked from appointing HOD');

    // Admin appoints hod.cst as HOD of Department 85
    const { data: appointRes, error: appointErr } = await adminSession.client.rpc('admin_manage_department_hod', {
      _action: 'appoint',
      _technology_code: '85',
      _teacher_id: hodAccount.teacherId,
      _reason: 'Initial CST HOD verification appointment',
    });
    assert.equal(appointErr, null, `Admin HOD appointment failed: ${appointErr?.message}`);
    assert.equal(appointRes.technology_code, '85');

    // Sign in as HOD after appointment so JWT / RLS reflects HOD role cleanly
    const hodSession = await getAuthSession('hod.cst@daffodil.ac.bd', 'DietHod2026!#');

    // Verify HOD CANNOT mutate another department (Dept 62) allocations or send notice to Dept 62
    const { error: crossAllocErr } = await hodSession.client
      .from('teacher_subject_assignments')
      .insert({
        teacher_id: teacher1.teacher_id,
        subject_id: sub62.id,
        technology_code: '62',
        semester: 1,
        session_id: session.id,
        scope_all_batches: true,
        scope_all_sections: true,
      });
    assert.ok(crossAllocErr, 'HOD must be blocked by RLS from creating cross-department (62) allocations');

    const { error: crossNoticeErr } = await hodSession.client.rpc('send_system_notification', {
      _title: 'Illegal Cross Dept',
      _message: 'Should fail',
      _type: 'general',
      _target_type: 'role',
      _role: 'student',
      _user_id: null,
      _technology_code: '62',
    });
    assert.ok(crossNoticeErr, 'HOD must be blocked from targeting outside their department (62)');

    // Regular teacher cannot approve routines
    const { error: teacherApproveErr } = await teacherSession.client.rpc('hod_review_department_routines', {
      _routine_ids: [pendingRoutineId],
      _decision: 'approve_publish',
      _notes: null,
    });
    assert.ok(teacherApproveErr, 'Regular teacher must be blocked from approving routines');

    console.log('3. Starting Vite & running authenticated Admin + HOD Playwright verification...');
    viteServer = await startViteServer(4191);
    browser = await chromium.launch({
      executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
      headless: true,
    });

    // Browser Context A: Admin Portal verifies Department Leadership card
    const ctxAdmin = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageAdmin = await ctxAdmin.newPage();
    const adminMon = { pageErrors: [], apiErrors: [] };
    attachNetworkMonitors(pageAdmin, adminMon);

    await signInUi(pageAdmin, viteServer.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin');
    await pageAdmin.goto(`${viteServer.url}/admin?tab=teachers`, { waitUntil: 'domcontentloaded' });
    await pageAdmin.waitForFunction(
      () =>
        document.body.innerText.includes('Department Leadership') &&
        document.body.innerText.includes('Dr. Kamrul Hasan') &&
        document.body.innerText.includes('Initial CST HOD verification appointment'),
      null,
      { timeout: 15000 },
    );
    const adminBody = await pageAdmin.locator('body').innerText();
    assert.ok(adminBody.includes('Department Leadership'), 'Admin missing Department Leadership governance card');
    assert.ok(adminBody.includes('Dr. Kamrul Hasan'), 'Admin leadership table missing appointed CST HOD');
    assert.ok(adminBody.includes('Initial CST HOD verification appointment'), 'HOD audit history missing');
    await ctxAdmin.close();

    // Browser Context B: Authenticated HOD Portal full journey
    const ctxHod = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageHod = await ctxHod.newPage();
    const hodMon = { pageErrors: [], apiErrors: [] };
    attachNetworkMonitors(pageHod, hodMon);

    await signInUi(pageHod, viteServer.url, 'hod.cst@daffodil.ac.bd', 'DietHod2026!#', '/hod');
    await pageHod.waitForFunction(
      () => {
        const t = document.body.innerText.toLowerCase();
        return t.includes('head of department portal') && t.includes('department academic scope');
      },
      null,
      { timeout: 15000 },
    );
    const hodOverviewText = await pageHod.locator('body').innerText();
    assert.ok(hodOverviewText.includes('85'), 'HOD dashboard missing CST department code 85');
    assert.ok(hodOverviewText.includes('Department Faculty'), 'HOD dashboard missing faculty metric');
    assert.ok(hodOverviewText.includes('Awaiting HOD Review'), 'HOD dashboard missing submitted assessment review metric');

    // Test HOD Department Notice dialog & DB isolation delivery
    await pgClient.query(`DELETE FROM public.notifications WHERE title = 'CST Dept Seminar Notice'`);
    await pageHod.getByRole('button', { name: /Department Notice/i }).click();
    await pageHod.locator('input[placeholder*="Lab Schedule"]').fill('CST Dept Seminar Notice');
    await pageHod.locator('textarea[placeholder*="Enter notice details"]').fill('Mandatory CST student seminar at 2 PM.');
    await pageHod.getByRole('button', { name: /^Send Notice$/i }).click();
    await pageHod.waitForTimeout(1500);
    const notifDelivery = await pgClient.query(
      `SELECT user_id FROM public.notifications WHERE title = 'CST Dept Seminar Notice'`,
    );
    const notifiedUids = notifDelivery.rows.map((r) => r.user_id);
    assert.ok(notifiedUids.includes(student1.user_id), 'CST student1 should receive department notice');
    assert.ok(!notifiedUids.includes(student2.user_id), 'Dept 62 student2 must NOT receive CST department notice');

    // Test HOD Allocations & Workload page (/teacher-assignment)
    await pageHod.goto(`${viteServer.url}/teacher-assignment`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(
      () => document.body.innerText.includes('Department Allocations & Workload') && document.body.innerText.includes('Department Faculty Workload'),
      null,
      { timeout: 15000 },
    );
    const allocPageText = await pageHod.locator('body').innerText();
    assert.ok(allocPageText.includes('teacher@daffodil.ac.bd') || allocPageText.includes(teacher1.full_name), 'Workload table missing CST faculty');
    assert.ok(allocPageText.includes('HOD'), 'HOD badge missing in workload/leadership view');

    // Test HOD Routine Monitoring & Approval workflow (/routine)
    await pageHod.goto(`${viteServer.url}/routine`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(
      () => document.body.innerText.includes('HODV-404') && document.body.innerText.includes('Pending HOD Approval'),
      null,
      { timeout: 15000 },
    );
    // Request revision on HODV-404
    const slotCard = pageHod.locator('div', { hasText: 'HODV-404' }).filter({ hasText: 'Pending HOD Approval' }).first();
    await slotCard.locator('button[title="Request Revision"]').first().click();
    await pageHod.locator('input[placeholder*="Lab-2"]').fill('Need lab room verification');
    await pageHod.getByRole('button', { name: /Send Revision Request/i }).click();
    await pageHod.waitForFunction(() => document.body.innerText.includes('Revision Requested') && document.body.innerText.includes('Need lab room verification'), null, { timeout: 15000 });
    // Now Approve & Publish pending/revision slots
    await pageHod.getByRole('button', { name: /Approve & Publish/i }).first().click();
    await pageHod.waitForFunction(() => document.body.innerText.includes('Published') && !document.body.innerText.includes('Need lab room verification'), null, { timeout: 15000 });

    // Test HOD Students Directory (/student-list) -> sees student1 (CST 85), does NOT see student2 (Dept 62)
    await pageHod.goto(`${viteServer.url}/student-list`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(
      (roll) => document.body.innerText.includes('Department Students') && document.body.innerText.includes(roll),
      student1.roll_number,
      { timeout: 15000 },
    );
    const hodStudentsText = await pageHod.locator('body').innerText();
    assert.ok(hodStudentsText.includes(student1.roll_number), 'HOD must see CST department student1');
    assert.ok(!hodStudentsText.includes(student2.roll_number), 'HOD must NOT see Dept 62 student2');

    // Test HOD Faculty Directory (/teacher-list) & Subject Catalog (/subjects)
    await pageHod.goto(`${viteServer.url}/teacher-list`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(() => document.body.innerText.includes('Department Faculty'), null, { timeout: 15000 });
    await pageHod.goto(`${viteServer.url}/subjects`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction((code) => document.body.innerText.includes(code), subA.code, { timeout: 15000 });

    // Test HOD Attendance, Coursework, Materials & Assessment Marks
    await pageHod.goto(`${viteServer.url}/attendance`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(() => document.body.innerText.includes('Department Attendance Oversight'), null, { timeout: 15000 });
    await pageHod.goto(`${viteServer.url}/coursework`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(() => document.body.innerText.includes('Coursework'), null, { timeout: 15000 });
    await pageHod.goto(`${viteServer.url}/materials`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(() => document.body.innerText.includes('Materials'), null, { timeout: 15000 });
    await pageHod.goto(`${viteServer.url}/assessment-marks`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(
      () => document.body.innerText.includes('Marks Entry & Review') && document.body.innerText.includes('Mark Reviewed'),
      null,
      { timeout: 15000 },
    );
    await pageHod.getByRole('button', { name: /Mark Reviewed/i }).click();
    await pageHod.waitForFunction(
      () => document.body.innerText.includes('Reviewed') && document.body.innerText.includes('Lock'),
      null,
      { timeout: 15000 },
    );

    // Test HOD Reports & Analytics (/teacher-performance) & verify fixed Back button returns to /hod
    await pageHod.goto(`${viteServer.url}/teacher-performance`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(() => document.body.innerText.includes('Department Reports & Analytics'), null, { timeout: 15000 });
    await pageHod.getByRole('button', { name: 'Back' }).click();
    await pageHod.waitForURL((u) => u.pathname === '/hod', { timeout: 10000 });

    assert.equal(adminMon.pageErrors.length, 0, `Admin page errors: ${adminMon.pageErrors.join('; ')}`);
    assert.equal(adminMon.apiErrors.length, 0, `Admin API errors: ${adminMon.apiErrors.join('; ')}`);
    assert.equal(hodMon.pageErrors.length, 0, `HOD page errors: ${hodMon.pageErrors.join('; ')}`);
    assert.equal(hodMon.apiErrors.length, 0, `HOD API errors: ${hodMon.apiErrors.join('; ')}`);
    await ctxHod.close();

    console.log('4. Verifying Admin Reassignment & Revocation immediately enforce role boundaries...');
    // Reassign Dept 85 HOD from hodAccount to teacher1 (verifying automatic demotion of hodAccount)
    const { data: reassignRes, error: reassignErr } = await adminSession.client.rpc('admin_manage_department_hod', {
      _action: 'reassign',
      _technology_code: '85',
      _teacher_id: teacher1.teacher_id,
      _reason: 'HOD rotation reassignment check',
    });
    assert.equal(reassignErr, null, `Reassign HOD failed: ${reassignErr?.message}`);
    assert.equal(reassignRes.demoted_previous_count, 1, 'Previous HOD must be superseded back to teacher');

    // Now revoke teacher1 back to regular teacher
    const { data: revokeRes, error: revokeErr } = await adminSession.client.rpc('admin_manage_department_hod', {
      _action: 'revoke',
      _technology_code: '85',
      _teacher_id: teacher1.teacher_id,
      _reason: 'End of verification test term',
    });
    assert.equal(revokeErr, null, `Revoke HOD failed: ${revokeErr?.message}`);
    assert.equal(revokeRes.revoked_count, 1);

    // Log in again as superseded hod.cst -> should land on /teacher and ProtectedRoute redirects /hod & /teacher-assignment to /teacher
    const ctxRevoked = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageRevoked = await ctxRevoked.newPage();
    await signInUi(pageRevoked, viteServer.url, 'hod.cst@daffodil.ac.bd', 'DietHod2026!#', '/teacher');
    await pageRevoked.goto(`${viteServer.url}/teacher-assignment`, { waitUntil: 'domcontentloaded' });
    await pageRevoked.waitForURL((u) => u.pathname === '/teacher', { timeout: 15000 });
    await pageRevoked.goto(`${viteServer.url}/hod`, { waitUntil: 'domcontentloaded' });
    await pageRevoked.waitForURL((u) => u.pathname === '/teacher', { timeout: 15000 });
    await ctxRevoked.close();

    console.log('✅ All Faculty & HOD Portal Neon RLS + Admin Governance + Playwright tests passed!');
  } finally {
    await browser?.close();
    if (viteServer) viteServer.proc.kill('SIGTERM');
    await pgClient.end();
  }
}

main().catch((err) => {
  console.error('❌ Faculty & HOD Portal verification failed:', err);
  process.exit(1);
});
