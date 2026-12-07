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
  console.log('=== MARKS & ACADEMIC ASSESSMENT DB, RLS & PLAYWRIGHT SUITE ===');

  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, teacher1, student1, student2');

  // Non-destructive RLS check: Students cannot insert into assessment tables or invoke write RPCs
  const { error: stuBpErr } = await student1.client.from('assessment_blueprints').insert([
    {
      regulation_name: 'Unauthorized Student Blueprint',
      is_curriculum_verified: true,
    },
  ]);
  assert.ok(stuBpErr, 'Students must be blocked from creating assessment_blueprints');

  const { error: stuSheetErr } = await student1.client.from('assessment_sheets').insert([
    {
      teacher_assignment_id: '00000000-0000-0000-0000-000000000000',
      teacher_id: '00000000-0000-0000-0000-000000000000',
      subject_id: '00000000-0000-0000-0000-000000000000',
      technology_code: '85',
      semester: 1,
    },
  ]);
  assert.ok(stuSheetErr, 'Students must be blocked from creating assessment_sheets');

  const { error: stuRpcErr } = await student1.client.rpc('transition_assessment_sheet_status', {
    _sheet_id: '00000000-0000-0000-0000-000000000000',
    _action: 'release',
  });
  assert.ok(stuRpcErr, 'Students must be blocked from assessment status transition RPCs');

  const { data: bpData, error: bpReadErr } = await teacher1.client
    .from('assessment_blueprints')
    .select('id, regulation_name, is_curriculum_verified')
    .eq('is_active', true);
  assert.ifError(bpReadErr);
  assert.ok(bpData && bpData.length >= 1, 'Default editable assessment blueprint should be readable');
  console.log('✓ Core Assessment RLS & Blueprint read checks passed');

  if (process.env.RUN_ISOLATED_ASSESSMENT_TESTS !== '1') {
    console.log('\nSKIPPED isolated assessment mutations & E2E (set RUN_ISOLATED_ASSESSMENT_TESTS=1 on isolated branch).');
    console.log('CORE ASSESSMENT RLS CHECKS PASSED!');
    return;
  }

  const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await pg.connect();

  let vite = null;
  let browser = null;

  try {
    const ts = Date.now();
    // Provision CST HOD (85), Civil HOD (62), and Unassigned Civil Teacher (62)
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
      await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2::app_role)`, [user.id, role]);
      await pg.query(
        `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [prof.id, empId, deptName, deptCode, role === 'hod' ? 'Chief Instructor' : 'Lecturer', role],
      );
      return getAuthSession(email, password);
    };

    const hodEmail = `hod.assm.${ts}@example.com`;
    const hodPass = 'TestHod2026!#';
    const cstHod = await createAccount(
      hodEmail,
      hodPass,
      'Dr. CST Assessment HOD',
      'hod',
      'Computer Science & Technology',
      '85',
      `HOD-ASSM-${ts}`,
    );
    const civilHod = await createAccount(
      `civilhod.assm.${ts}@example.com`,
      'CivilHod2026!#',
      'Civil Dept HOD',
      'hod',
      'Civil Technology',
      '62',
      `HOD-CIV-${ts}`,
    );
    const otherTeacher = await createAccount(
      `other.assm.${ts}@example.com`,
      'OtherTeach2026!#',
      'Civil Instructor',
      'teacher',
      'Civil Technology',
      '62',
      `T-CIV-${ts}`,
    );

    const t1Row = (await pg.query(`SELECT id FROM public.teachers WHERE employee_id = 'T-101' LIMIT 1`)).rows[0];
    const t1Alloc = (
      await pg.query(
        `SELECT tsa.*, sub.code AS subject_code, sub.name AS subject_name, sub.subject_type
         FROM public.teacher_subject_assignments tsa
         JOIN public.subjects sub ON sub.id = tsa.subject_id
         WHERE tsa.teacher_id = $1 AND tsa.is_active = true
         ORDER BY tsa.semester ASC
         LIMIT 1`,
        [t1Row.id],
      )
    ).rows[0];
    assert.ok(t1Alloc, 'Expected T-101 to have an active CST subject allocation');

    const stu1Row = (
      await pg.query(
        `SELECT st.id, st.roll_number, st.technology, st.semester, p.user_id
         FROM public.students st
         JOIN public.profiles p ON p.id = st.profile_id
         WHERE p.email = 'student1@daffodil.ac.bd'
         LIMIT 1`,
      )
    ).rows[0];
    assert.ok(stu1Row, 'Expected student1 row');

    // Clean any test marks for this subject/semester so workflow & release assertions start fresh
    await pg.query(
      `DELETE FROM public.assessment_marks WHERE subject_id = $1 AND semester = $2`,
      [t1Alloc.subject_id, t1Alloc.semester],
    );
    await pg.query(
      `DELETE FROM public.assessment_sheets WHERE teacher_assignment_id = $1`,
      [t1Alloc.id],
    );
    await pg.query(`DELETE FROM public.notifications WHERE reference_type = 'assessment_sheet'`);

    // Ensure a graded coursework assignment exists for assignment-sync verification
    await pg.query(`DELETE FROM public.academic_assignments WHERE title LIKE 'Assessment Sync Test%'`);
    const cwIns = (
      await pg.query(
        `INSERT INTO public.academic_assignments (
           teacher_assignment_id, teacher_id, subject_id, subject_offering_id, session_id,
           technology_code, semester, batch_id, batch_code, section_id,
           title, instructions, max_marks, due_at, status, allow_late_submission, sync_to_assessment
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
           'Assessment Sync Test CW', 'Submit code', 20, now() + interval '3 days', 'published', true, true
         ) RETURNING id`,
        [
          t1Alloc.id,
          t1Alloc.teacher_id,
          t1Alloc.subject_id,
          t1Alloc.subject_offering_id,
          t1Alloc.session_id,
          t1Alloc.technology_code,
          t1Alloc.semester,
          t1Alloc.batch_id,
          t1Alloc.batch,
          t1Alloc.section_id,
        ],
      )
    ).rows[0];

    const { data: subIns, error: subInsErr } = await student1.client
      .from('assignment_submissions')
      .insert([{ assignment_id: cwIns.id, student_id: stu1Row.id, submission_text: 'Completed task' }])
      .select('id')
      .single();
    assert.ifError(subInsErr);

    const { error: gradeErr } = await teacher1.client
      .from('assignment_submissions')
      .update({
        status: 'graded',
        marks_obtained: 16,
        feedback: 'Good work',
        graded_by_teacher_id: t1Row.id,
      })
      .eq('id', subIns.id);
    assert.ifError(gradeErr);

    // Ensure student1 has some logged attendance? No need, left optional (0 logs = 0%).
    console.log(`✓ Prepared allocation ${t1Alloc.subject_code} (${t1Alloc.technology_code} Sem ${t1Alloc.semester}) & graded CW`);

    // 1. DB / RPC Authorization & Constraint Tests
    const { error: otherInitErr } = await otherTeacher.client.rpc('get_or_create_assessment_sheet', {
      _teacher_assignment_id: t1Alloc.id,
    });
    assert.ok(otherInitErr, 'Unassigned teacher must be rejected from initializing another teacher assessment sheet');

    const { error: civilHodErr } = await civilHod.client.rpc('get_or_create_assessment_sheet', {
      _teacher_assignment_id: t1Alloc.id,
    });
    assert.ok(civilHodErr, 'Cross-department HOD (Civil 62) must be rejected from CST (85) sheets');

    const { data: sheetInit, error: t1InitErr } = await teacher1.client.rpc('get_or_create_assessment_sheet', {
      _teacher_assignment_id: t1Alloc.id,
    });
    assert.ifError(t1InitErr);
    assert.equal(sheetInit.workflow_status, 'draft');
    assert.equal(sheetInit.is_released, false);

    // Roster check includes student1
    const { data: rosterData, error: rosterErr } = await teacher1.client.rpc('get_assessment_sheet_roster', {
      _sheet_id: sheetInit.id,
    });
    assert.ifError(rosterErr);
    assert.ok(
      rosterData.some((r) => r.student_id === stu1Row.id),
      'Enrolled student1 must be retrieved automatically in get_assessment_sheet_roster',
    );

    // Reject mark exceeding blueprint max_marks
    const { error: overMaxErr } = await teacher1.client.rpc('save_assessment_sheet_marks', {
      _sheet_id: sheetInit.id,
      _entries: [{ student_id: stu1Row.id, tc_midterm: 999 }],
    });
    assert.ok(overMaxErr, 'Marks exceeding blueprint max_marks must be rejected by DB trigger');

    // Sync graded assignment score (16/20 -> scaled out of default 10 = 8.00)
    const { data: sync1Res, error: sync1Err } = await teacher1.client.rpc('sync_sheet_assignment_marks', {
      _sheet_id: sheetInit.id,
      _overwrite_manual: false,
    });
    assert.ifError(sync1Err);
    assert.ok((sync1Res?.synced_count ?? 0) >= 1, 'Expected at least 1 assignment score synced');

    // Manual override on student1 assignment field must be preserved when overwrite_manual = false
    const assignKey = t1Alloc.subject_type === 'practical' ? 'pc_homework' : 'tc_assignment';
    const { error: overrideErr } = await teacher1.client.rpc('save_assessment_sheet_marks', {
      _sheet_id: sheetInit.id,
      _entries: [{ student_id: stu1Row.id, [assignKey]: 9.5, tc_class_test: 15 }],
    });
    assert.ifError(overrideErr);

    const { data: sync2Res, error: sync2Err } = await teacher1.client.rpc('sync_sheet_assignment_marks', {
      _sheet_id: sheetInit.id,
      _overwrite_manual: false,
    });
    assert.ifError(sync2Err);
    assert.ok(
      (sync2Res?.skipped_manual_overrides ?? 0) >= 1,
      'Manual assignment override must be preserved on sync when overwrite_manual=false',
    );

    // Draft / Unreleased marks must NOT be visible to student1
    const { data: stuDraftMarks } = await student1.client
      .from('assessment_marks')
      .select('id')
      .eq('student_id', stu1Row.id)
      .eq('subject_id', t1Alloc.subject_id)
      .eq('semester', t1Alloc.semester);
    assert.equal((stuDraftMarks || []).length, 0, 'Students must NOT see unreleased assessment marks');

    // Teacher cannot self-review, lock, or release
    for (const action of ['review', 'lock', 'release']) {
      const { error: forbidErr } = await teacher1.client.rpc('transition_assessment_sheet_status', {
        _sheet_id: sheetInit.id,
        _action: action,
      });
      assert.ok(forbidErr, `Teacher must NOT be allowed to execute '${action}'`);
    }
    console.log('✓ DB authorization, cohort enrollment, max-marks validation, assignment sync override protection & release gating passed');

    // 2. Start Vite & run 4-portal Playwright E2E
    vite = await startViteServer(4179);
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ['--no-sandbox'],
    });
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('PAGEERROR:', err.message));

    const selectAllocationUi = async () => {
      const trigger = page.getByTestId('assessment-allocation-select');
      await trigger.waitFor({ timeout: 15000 });
      const currentText = await trigger.innerText();
      if (!currentText.includes(t1Alloc.subject_code)) {
        await trigger.click();
        await page.getByRole('option', { name: new RegExp(t1Alloc.subject_code) }).first().click();
      }
    };

    // A) Admin Portal: navigate via Admin Panel -> Assessments button, configure subject blueprint as Verified
    await signInUi(page, vite.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin');
    await page.getByRole('button', { name: /Assessments/i }).click();
    await page.waitForURL((u) => u.pathname === '/assessment-marks', { timeout: 15000 });
    await selectAllocationUi();
    await page.getByRole('tab', { name: /Curriculum Blueprint/i }).click();
    const regInput = page.locator('input[placeholder*="BTEB 2022"]');
    await regInput.fill('BTEB 2022 Curriculum (Verified Test)');
    await page.locator('#bp-verified').click();
    // Add custom component custom_viva max 10
    await page.locator('input[placeholder="custom_viva"]').fill('custom_viva');
    await page.locator('input[placeholder="Board Viva"]').fill('Board Oral Quiz');
    await page.getByRole('button', { name: /^Add$/i }).click();
    await page.getByRole('button', { name: /Save Blueprint/i }).click();
    await page.getByText(/Curriculum assessment blueprint saved/i).waitFor({ timeout: 10000 });
    console.log('✓ Playwright Admin: navigated to /assessment-marks & saved verified Curriculum Blueprint with custom component');

    await signOutUi(page);

    // B) Teacher 1 Portal: enter marks (preserving override or editing), save, export PDF & Excel, submit for review, save correction with reason
    await signInUi(page, vite.url, 'teacher@daffodil.ac.bd', 'DietTeacher2026!#', '/teacher');
    await page.goto(`${vite.url}/assessment-marks`, { waitUntil: 'domcontentloaded' });
    await selectAllocationUi();
    await page.getByText(/BTEB 2022 Curriculum \(Verified Test\)/i).first().waitFor({ timeout: 15000 });
    await page.getByText(/Manual \(Sync:/).first().waitFor({ timeout: 10000 });

    const midtermInput = page.locator(`input[aria-label="${stu1Row.roll_number}-tc_midterm"]`);
    await midtermInput.fill('24');
    const customInput = page.locator(`input[aria-label="${stu1Row.roll_number}-custom_viva"]`);
    await customInput.fill('8');
    await page.getByRole('button', { name: /Save Marks/i }).click();
    await page.getByText(/Assessment marks saved/i).first().waitFor({ timeout: 10000 });

    // Real PDF & Excel downloads
    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export PDF/i }).click(),
    ]);
    assert.ok(pdfDownload.suggestedFilename().endsWith('.pdf'), 'Expected .pdf download');
    const pdfPath = await pdfDownload.path();
    assert.ok(pdfPath && fs.statSync(pdfPath).size > 500, 'Expected non-empty PDF file');

    const [xlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export Excel/i }).click(),
    ]);
    assert.ok(xlsxDownload.suggestedFilename().endsWith('.xlsx'), 'Expected .xlsx download');
    const xlsxPath = await xlsxDownload.path();
    assert.ok(xlsxPath && fs.statSync(xlsxPath).size > 1000, 'Expected non-empty Excel file');

    // Submit for review
    await page.getByRole('button', { name: /Submit for Review/i }).click();
    await page.getByText(/Submitted for Review/i).first().waitFor({ timeout: 10000 });

    // Correction requires reason when submitted: test editing midterm -> 25 with reason
    await midtermInput.fill('25');
    await page.getByTestId('assessment-correction-reason').fill('Updated script check after scrutiny');
    await page.getByRole('button', { name: /Save Marks/i }).click();
    await page.getByText(/Assessment marks saved/i).first().waitFor({ timeout: 10000 });

    // Audit History check
    await page.getByRole('tab', { name: /Audit History/i }).click();
    await page.getByText(/Updated script check after scrutiny/i).first().waitFor({ timeout: 10000 });
    console.log('✓ Playwright Teacher: entered marks, preserved manual override, exported PDF & XLSX, submitted, saved correction, verified Audit History');

    await signOutUi(page);

    // C) CST HOD Portal: sees pending review button on HOD dashboard, reviews, locks, verifies lock block, releases marks
    await signInUi(page, vite.url, hodEmail, hodPass, '/hod');
    await page.getByRole('button', { name: /Assessments \(1 review\)/i }).click();
    await page.waitForURL((u) => u.pathname === '/assessment-marks', { timeout: 15000 });
    await selectAllocationUi();
    await page.getByRole('button', { name: /Mark Reviewed/i }).click();
    await page.getByText(/Assessment sheet marked as Reviewed/i).waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: /Lock Sheet/i }).click();
    await page.getByText(/Assessment sheet is now Locked/i).waitFor({ timeout: 10000 });

    // DB check: even Admin/Teacher cannot overwrite locked marks without unlock
    const { error: lockedEditErr } = await admin.client.rpc('save_assessment_sheet_marks', {
      _sheet_id: sheetInit.id,
      _entries: [{ student_id: stu1Row.id, tc_midterm: 10 }],
      _correction_reason: 'Should fail while locked',
    });
    assert.ok(lockedEditErr, 'Locked assessment sheet must reject saves until explicitly unlocked');

    await page.getByRole('button', { name: /Release to Students/i }).click();
    await page.getByText(/Visible to Students/i).waitFor({ timeout: 10000 });
    console.log('✓ Playwright CST HOD: reviewed, locked (enforced DB lock), and released sheet to students');

    await signOutUi(page);

    // D) Student 1 Portal: sees released marks on Marks tab with configured custom component & real score
    await signInUi(page, vite.url, 'student1@daffodil.ac.bd', 'DietStudent2026!#', '/student');
    await page.getByRole('tab', { name: /Marks/i }).click();
    await page.getByText(new RegExp(t1Alloc.subject_code, 'i')).first().waitFor({ timeout: 15000 });
    await page.getByText(/Board Oral Quiz/i).first().waitFor({ timeout: 10000 });
    await page.getByText(/Locked • Released/i).first().waitFor({ timeout: 10000 });

    // Verify notification delivered to student1
    const { data: notifRows } = await student1.client
      .from('notifications')
      .select('id, title, reference_type')
      .eq('reference_type', 'assessment_sheet');
    assert.ok(notifRows && notifRows.length >= 1, 'Expected assessment release notification for student1');
    console.log('✓ Playwright Student 1: viewed released marks with custom blueprint component & confirmed notification');

    console.log('\nALL ASSESSMENT SYSTEM DB, RLS & 4-PORTAL PLAYWRIGHT TESTS PASSED!');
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
