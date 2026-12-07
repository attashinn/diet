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
  if (!signinRes.ok) throw new Error(`Login failed for ${email}: ${signinRes.status} ${await signinRes.text()}`);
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

async function callBranchFunction(token, path, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${fnUrl}${path}`, { ...init, headers });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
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

async function runTests() {
  console.log('=== ASSIGNMENT & SUBMISSION MANAGEMENT DB, STORAGE, RLS & PLAYWRIGHT SUITE ===');

  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, teacher1, student1, student2');

  // Non-destructive RLS check: Students cannot insert academic_assignments
  const { error: stuInsErr } = await student1.client.from('academic_assignments').insert([
    {
      teacher_assignment_id: '00000000-0000-0000-0000-000000000000',
      teacher_id: '00000000-0000-0000-0000-000000000000',
      subject_id: '00000000-0000-0000-0000-000000000000',
      technology_code: '85',
      semester: 1,
      title: 'Unauthorized Assignment',
      due_at: new Date(Date.now() + 86400000).toISOString(),
    },
  ]);
  assert.ok(stuInsErr, 'Students must be blocked from creating academic_assignments');

  const { error: stuSubErr } = await student1.client.rpc('submit_student_assignment', {
    _assignment_id: '00000000-0000-0000-0000-000000000000',
    _submission_text: 'Should fail',
  });
  assert.ok(stuSubErr, 'Submitting to nonexistent/unenrolled assignment must fail');
  console.log('✓ Core Assignment RLS checks passed for students');

  if (process.env.RUN_ISOLATED_ASSIGNMENT_TESTS !== '1') {
    console.log('\nSKIPPED isolated assignment mutations & E2E (set RUN_ISOLATED_ASSIGNMENT_TESTS=1 on isolated branch).');
    console.log('CORE ASSIGNMENT RLS CHECKS PASSED!');
    return;
  }

  const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await pg.connect();

  let vite = null;
  let browser = null;

  try {
    // Provision ephemeral CST HOD (tech '85') & Unassigned Teacher (tech '62')
    const ts = Date.now();
    const hodEmail = `hod.assign.${ts}@example.com`;
    const hodPass = 'TestHod2026!#';
    const hodSignUp = await fetch(authUrl + '/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify({ email: hodEmail, password: hodPass, name: 'Dr. CST Coursework HOD' }),
    });
    assert.ok(hodSignUp.ok);
    const { user: hodUser } = await hodSignUp.json();
    const hodProf = (
      await pg.query(
        `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Dr. CST Coursework HOD', 'hod') RETURNING id`,
        [hodUser.id, hodEmail],
      )
    ).rows[0];
    await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'hod'::app_role)`, [hodUser.id]);
    await pg.query(
      `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
       VALUES ($1, $2, 'Computer Science & Technology', '85', 'Chief Instructor', 'hod')`,
      [hodProf.id, `HOD-CW-${ts}`],
    );
    const hod = await getAuthSession(hodEmail, hodPass);

    const otherEmail = `other.assign.${ts}@example.com`;
    const otherPass = 'TestOther2026!#';
    const otherSignUp = await fetch(authUrl + '/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify({ email: otherEmail, password: otherPass, name: 'Civil Teacher' }),
    });
    assert.ok(otherSignUp.ok);
    const { user: otherUser } = await otherSignUp.json();
    const otherProf = (
      await pg.query(
        `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Civil Teacher', 'teacher') RETURNING id`,
        [otherUser.id, otherEmail],
      )
    ).rows[0];
    await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'teacher'::app_role)`, [otherUser.id]);
    await pg.query(
      `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
       VALUES ($1, $2, 'Civil Technology', '62', 'Lecturer', 'teacher')`,
      [otherProf.id, `T-CW-62-${ts}`],
    );
    const otherTeacher = await getAuthSession(otherEmail, otherPass);

    // Clear test tables cleanly on isolated branch
    await pg.query(`DELETE FROM public.assignment_submission_events`);
    await pg.query(`DELETE FROM public.assignment_submissions`);
    await pg.query(`DELETE FROM public.academic_assignments`);
    await pg.query(`DELETE FROM public.notifications WHERE type = 'assignment_alert'`);

    const t1Row = (await pg.query(`SELECT id FROM public.teachers WHERE employee_id = 'T-101' LIMIT 1`)).rows[0];
    const t1Alloc = (
      await pg.query(
        `SELECT * FROM public.teacher_subject_assignments WHERE teacher_id = $1 AND is_active = true LIMIT 1`,
        [t1Row.id],
      )
    ).rows[0];
    const stu1Row = (await pg.query(`SELECT id FROM public.students WHERE roll_number = '1001' LIMIT 1`)).rows[0];

    // 1. Ownership check: otherTeacher cannot create assignment for Teacher 1's allocation
    const { error: hijackErr } = await otherTeacher.client.from('academic_assignments').insert([
      {
        teacher_assignment_id: t1Alloc.id,
        teacher_id: t1Row.id,
        subject_id: t1Alloc.subject_id,
        technology_code: t1Alloc.technology_code,
        semester: t1Alloc.semester,
        title: 'Unauthorized Teacher Hijack',
        due_at: new Date(Date.now() + 86400000).toISOString(),
        status: 'published',
      },
    ]);
    assert.ok(hijackErr, 'Unassigned teacher must be blocked from creating assignments on another teacher allocation');

    // 2. Draft visibility, Deadline & Late Submission & Secure Storage verification
    const draftRes = await teacher1.client
      .from('academic_assignments')
      .insert([
        {
          teacher_assignment_id: t1Alloc.id,
          teacher_id: t1Row.id,
          subject_id: t1Alloc.subject_id,
          technology_code: t1Alloc.technology_code,
          semester: t1Alloc.semester,
          batch_id: t1Alloc.batch_id,
          section_id: t1Alloc.section_id,
          title: 'Strict Deadline Task',
          instructions: 'Past deadline with late disabled',
          max_marks: 5,
          due_at: new Date(Date.now() - 3600 * 1000).toISOString(),
          allow_late_submission: false,
          status: 'draft',
        },
      ])
      .select()
      .single();
    assert.ifError(draftRes.error);
    const strictAssign = draftRes.data;

    // Student 1 must NOT see draft
    const { data: stuDraftCheck } = await student1.client
      .from('academic_assignments')
      .select('id')
      .eq('id', strictAssign.id);
    assert.equal(stuDraftCheck.length, 0, 'Students must not see unpublished drafts');

    // Publish strict deadline assignment -> Student 1 sees it, Student 2 (Tech 62) does NOT
    const pubStrict = await teacher1.client
      .from('academic_assignments')
      .update({ status: 'published' })
      .eq('id', strictAssign.id);
    assert.ifError(pubStrict.error);

    const { data: s1Visible } = await student1.client.from('academic_assignments').select('id').eq('id', strictAssign.id);
    const { data: s2Visible } = await student2.client.from('academic_assignments').select('id').eq('id', strictAssign.id);
    assert.equal(s1Visible.length, 1, 'Enrolled CST student 1 must receive published assignment');
    assert.equal(s2Visible.length, 0, 'Unenrolled Tech 62 student 2 must NOT see CST assignment');

    // Past-due submission with allow_late_submission = false must fail
    const lateBlocked = await student1.client.rpc('submit_student_assignment', {
      _assignment_id: strictAssign.id,
      _submission_text: 'Too late',
    });
    assert.ok(lateBlocked.error, 'Submission past deadline when late disallowed must fail');
    assert.match(lateBlocked.error.message, /deadline/i);

    // Enable late submission -> submission succeeds as status='late', is_late=true
    await teacher1.client.from('academic_assignments').update({ allow_late_submission: true }).eq('id', strictAssign.id);
    const lateOk = await student1.client.rpc('submit_student_assignment', {
      _assignment_id: strictAssign.id,
      _submission_text: 'Late submission text',
    });
    assert.ifError(lateOk.error);
    assert.equal(lateOk.data.status, 'late');
    assert.equal(lateOk.data.is_late, true);

    // Spoof check: Student 1 cannot update marks_obtained or resubmit without resubmission_requested
    const { error: spoofResubErr } = await student1.client.rpc('submit_student_assignment', {
      _assignment_id: strictAssign.id,
      _submission_text: 'Overwrite without request',
    });
    assert.ok(spoofResubErr, 'Student cannot overwrite locked submission unless resubmission requested');

    const { error: s2SubmitErr } = await student2.client.rpc('submit_student_assignment', {
      _assignment_id: strictAssign.id,
      _submission_text: 'Unenrolled hack',
    });
    assert.ok(s2SubmitErr, 'Unenrolled student must be rejected');

    // Other teacher cannot grade or view roster of strictAssign
    const otherGradeAttempt = await otherTeacher.client.rpc('review_assignment_submission', {
      _submission_id: lateOk.data.id,
      _action: 'grade',
      _marks_obtained: 5,
    });
    assert.ok(otherGradeAttempt.error, 'Non-owning teacher must be rejected from grading');

    const otherRosterAttempt = await otherTeacher.client.rpc('get_assignment_roster', {
      _assignment_id: strictAssign.id,
    });
    assert.ok(otherRosterAttempt.error, 'Non-owning teacher must be rejected from get_assignment_roster');

    // Invalid mark (> max_marks) must fail
    const badMark = await teacher1.client.rpc('review_assignment_submission', {
      _submission_id: lateOk.data.id,
      _action: 'grade',
      _marks_obtained: 99,
    });
    assert.ok(badMark.error, 'Marks > max_marks must be rejected at DB level');

    // 3. Secure Neon Object Storage Bucket + Function Presigned URL Access Control Verification
    let healthRes = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        healthRes = await fetch(`${fnUrl}/health`, { signal: AbortSignal.timeout(20000) });
        if (healthRes.ok) break;
      } catch {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
    assert.ok(healthRes?.ok, `Function health check failed at ${fnUrl}`);

    // Teacher 1 requests prompt upload presign, PUTs real content, downloads via signed URL
    const promptPresign = await callBranchFunction(teacher1.token, '/storage/assignment-upload-url', {
      method: 'POST',
      body: JSON.stringify({
        scope: 'prompt',
        teacherAssignmentId: t1Alloc.id,
        fileName: 'lab-brief.txt',
        contentType: 'text/plain',
        fileSize: 32,
      }),
    });
    assert.equal(promptPresign.status, 200, `Prompt presign failed: ${JSON.stringify(promptPresign.data)}`);
    const promptPut = await fetch(promptPresign.data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: 'BTEB Assignment Brief Payload',
    });
    assert.ok(promptPut.ok, `Direct S3 PUT failed: ${promptPut.status}`);

    // Attach prompt key to strictAssign
    await teacher1.client
      .from('academic_assignments')
      .update({
        attachment_key: promptPresign.data.key,
        attachment_name: 'lab-brief.txt',
        attachment_mime: 'text/plain',
        attachment_size: 29,
      })
      .eq('id', strictAssign.id);

    // Enrolled Student 1 gets signed download URL (200) & content matches
    const s1PromptDl = await callBranchFunction(
      student1.token,
      `/storage/assignment-download-url?key=${encodeURIComponent(promptPresign.data.key)}`,
    );
    assert.equal(s1PromptDl.status, 200);
    const dlBody = await (await fetch(s1PromptDl.data.url)).text();
    assert.equal(dlBody, 'BTEB Assignment Brief Payload');

    // Unenrolled Student 2 gets 403 Forbidden for Student 1's prompt & submission!
    const s2PromptDl = await callBranchFunction(
      student2.token,
      `/storage/assignment-download-url?key=${encodeURIComponent(promptPresign.data.key)}`,
    );
    assert.equal(s2PromptDl.status, 403, 'Unenrolled student must receive 403 on prompt attachment download');

    const fakeSubKey = `submissions/${strictAssign.id}/${stu1Row.id}/secret.pdf`;
    const s2SubDl = await callBranchFunction(
      student2.token,
      `/storage/assignment-download-url?key=${encodeURIComponent(fakeSubKey)}`,
    );
    assert.equal(s2SubDl.status, 403, 'Other student must receive 403 on another student submission file');
    console.log('✓ DB ownership, enrollment, deadline, late submission & private Neon Object Storage ACL verified');

    // Clean test DB data before running fresh Playwright Multi-Portal E2E
    await pg.query(`DELETE FROM public.assessment_marks WHERE student_id = $1 AND subject_id = $2`, [
      stu1Row.id,
      t1Alloc.subject_id,
    ]);
    await pg.query(`DELETE FROM public.assignment_submission_events`);
    await pg.query(`DELETE FROM public.assignment_submissions`);
    await pg.query(`DELETE FROM public.academic_assignments`);
    await pg.query(`DELETE FROM public.notifications WHERE type = 'assignment_alert'`);

    // 4. Playwright 4-Portal End-to-End Flow (Teacher, Student 1, CST HOD, Admin)
    vite = await startViteServer(4180);
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

    const teacherCtx = await browser.newContext();
    const studentCtx = await browser.newContext();
    const hodCtx = await browser.newContext();
    const adminCtx = await browser.newContext();

    const teacherPage = await teacherCtx.newPage();
    const studentPage = await studentCtx.newPage();
    const hodPage = await hodCtx.newPage();
    const adminPage = await adminCtx.newPage();

    await Promise.all([
      signInUi(teacherPage, vite.url, 'teacher@daffodil.ac.bd', 'DietTeacher2026!#', '/teacher'),
      signInUi(studentPage, vite.url, 'student1@daffodil.ac.bd', 'DietStudent2026!#', '/student'),
      signInUi(hodPage, vite.url, hodEmail, hodPass, '/hod'),
      signInUi(adminPage, vite.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin'),
    ]);

    // Teacher creates & publishes assignment with prompt file via /coursework UI
    await teacherPage.goto(`${vite.url}/coursework`, { waitUntil: 'domcontentloaded' });
    const newAssignBtn = teacherPage.locator('button:has-text("New Assignment"):not([disabled])');
    await newAssignBtn.waitFor({ state: 'visible', timeout: 20000 });
    await newAssignBtn.click();
    await teacherPage.locator('#assign-title').fill('Playwright Lab 01: ER Diagram');
    await teacherPage.locator('#assign-instructions').fill('Normalize schema to 3NF and submit PDF/answer.');
    await teacherPage.locator('#assign-brief-file').setInputFiles({
      name: 'er-brief.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('ER Lab Requirements'),
    });
    await teacherPage.getByRole('button', { name: /Publish Assignment/i }).click();
    await teacherPage.getByText(/Assignment published and enrolled students notified/i).first().waitFor({
      state: 'visible',
      timeout: 15000,
    });
    console.log('✓ Playwright Teacher published assignment with private file attachment');

    // Verify notification synced in DB for Student 1
    const notifRes = await student1.client
      .from('notifications')
      .select('title, type')
      .eq('type', 'assignment_alert');
    assert.ok((notifRes.data || []).some((n) => n.title.includes('Playwright Lab 01')), 'Student must receive assignment_alert notification');

    // Student opens Assignments tab in /student -> sees Playwright Lab 01 -> submits written answer + file
    studentPage.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[studentPage console.error]', msg.text());
    });
    studentPage.on('response', async (res) => {
      if (res.status() >= 400) {
        console.error('[studentPage HTTP]', res.status(), res.url(), await res.text().catch(() => ''));
      }
    });
    await studentPage.bringToFront();
    await studentPage.getByRole('tab', { name: 'Assignments' }).click();
    await studentPage.getByRole('heading', { name: /Assigned Coursework/i }).waitFor({ state: 'visible', timeout: 20000 });
    await studentPage.getByText('Playwright Lab 01: ER Diagram').first().waitFor({ state: 'visible', timeout: 25000 });
    await studentPage.getByRole('button', { name: /Submit Assignment/i }).waitFor({ state: 'visible', timeout: 15000 });
    await studentPage.getByRole('button', { name: /Submit Assignment/i }).click();
    await studentPage.locator('#student-answer-text').fill('Initial ER normalization draft answer');
    await studentPage.locator('#student-submission-file').setInputFiles({
      name: 'student-er-v1.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Student 1 ER Draft'),
    });
    await studentPage.getByRole('button', { name: /Submit Work/i }).click();
    await studentPage.getByText(/Assignment submitted successfully/i).first().waitFor({ state: 'visible', timeout: 15000 });
    await studentPage.getByText('Submitted').first().waitFor({ state: 'visible', timeout: 15000 });
    console.log('✓ Playwright Student received published assignment and submitted text + file');

    // Teacher requests resubmission -> Student resubmits Attempt #2 -> Teacher grades 4.5 / 5
    await teacherPage.bringToFront();
    await teacherPage.getByRole('button', { name: /Resubmit/i }).first().waitFor({ state: 'visible', timeout: 25000 });
    await teacherPage.getByRole('button', { name: /Resubmit/i }).first().click();
    await teacherPage.locator('#review-reason').fill('Add cardinality annotations');
    await teacherPage.getByRole('button', { name: /Send Resubmission Request/i }).click();
    await teacherPage.getByText(/Resubmission requested/i).first().waitFor({ state: 'visible', timeout: 15000 });

    await studentPage.bringToFront();
    await studentPage.getByRole('button', { name: /Resubmit Answer/i }).first().waitFor({ state: 'visible', timeout: 25000 });
    await studentPage.getByRole('button', { name: /Resubmit Answer/i }).click();
    await studentPage.locator('#student-answer-text').fill('Revised 3NF ER model with full cardinality labels');
    await studentPage.getByRole('button', { name: /Submit Work/i }).click();
    await studentPage.getByText(/Resubmission uploaded successfully/i).first().waitFor({ state: 'visible', timeout: 15000 });

    await teacherPage.bringToFront();
    await teacherPage.getByText(/Attempt #2/i).first().waitFor({ state: 'visible', timeout: 25000 });
    await teacherPage.getByRole('button', { name: /^Grade$/i }).first().click();
    await teacherPage.locator('#review-marks').fill('4.5');
    await teacherPage.locator('#review-feedback').fill('Clean 3NF decomposition');
    await teacherPage.getByRole('button', { name: /Save Grade/i }).click();
    await teacherPage.getByText(/Graded .*4\.5/i).first().waitFor({ state: 'visible', timeout: 15000 });
    console.log('✓ Playwright Teacher resubmission request + Attempt #2 + grading verified');

    // Verify Student sees Graded score & Continuous Assessment marks synced
    await studentPage.bringToFront();
    await studentPage.getByText(/Score: 4\.5 \/ 5/i).first().waitFor({ state: 'visible', timeout: 25000 });
    const syncedMarkRes = await pg.query(
      `SELECT tc_assignment, pc_homework, grand_total FROM public.assessment_marks WHERE student_id = $1 AND subject_id = $2 LIMIT 1`,
      [stu1Row.id, t1Alloc.subject_id],
    );
    assert.ok(syncedMarkRes.rows.length === 1, 'Assessment marks row should sync automatically after grading');
    assert.equal(Number(syncedMarkRes.rows[0].tc_assignment) || Number(syncedMarkRes.rows[0].pc_homework), 4.5);

    // HOD Portal Oversight Check (read-only within Tech '85')
    await hodPage.bringToFront();
    await hodPage.getByText(/Coursework \(1 \/ 1 sub\)/i).first().waitFor({ state: 'visible', timeout: 25000 });
    await hodPage.goto(`${vite.url}/coursework`, { waitUntil: 'domcontentloaded' });
    await hodPage.getByText('Playwright Lab 01: ER Diagram').first().waitFor({ state: 'visible', timeout: 15000 });
    await hodPage.getByText('4.5 / 5').first().waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await hodPage.getByRole('button', { name: /New Assignment/i }).count(), 0, 'HOD must be read-only on /coursework');

    // Admin Portal Sync Check
    await adminPage.bringToFront();
    await adminPage.getByText(/Coursework \(1\)/i).first().waitFor({ state: 'visible', timeout: 25000 });
    await adminPage.getByRole('button', { name: /Coursework \(1\)/i }).click();
    await adminPage.waitForURL((u) => u.pathname.startsWith('/coursework'), { timeout: 15000 });
    await adminPage.getByText('Playwright Lab 01: ER Diagram').first().waitFor({ state: 'visible', timeout: 15000 });
    console.log('✓ Live assignment, notification, marks, HOD oversight & Admin KPI sync verified');

    console.log('\nALL ASSIGNMENT & SUBMISSION DB, STORAGE, RLS & PLAYWRIGHT CHECKS PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (vite?.proc) vite.proc.kill('SIGTERM');
    await pg.end();
  }
}

runTests().catch((err) => {
  console.error('\nASSIGNMENT TEST FAILED:', err);
  process.exit(1);
});
