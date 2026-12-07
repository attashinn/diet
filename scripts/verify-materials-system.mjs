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
  console.log('=== COURSE MATERIALS MANAGEMENT DB, STORAGE, RLS & PLAYWRIGHT SUITE ===');

  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, teacher1, student1, student2');

  // Non-destructive RLS check: Student cannot insert course_materials
  const { error: stuInsErr } = await student1.client.from('course_materials').insert([
    {
      teacher_assignment_id: '00000000-0000-0000-0000-000000000000',
      teacher_id: '00000000-0000-0000-0000-000000000000',
      subject_id: '00000000-0000-0000-0000-000000000000',
      technology_code: '85',
      semester: 1,
      title: 'Unauthorized Material',
      material_type: 'reference_link',
      external_url: 'https://example.com',
    },
  ]);
  assert.ok(stuInsErr, 'Students must be blocked from inserting course_materials');
  console.log('✓ Core Course Materials RLS checks passed for students');

  if (process.env.RUN_ISOLATED_MATERIALS_TESTS !== '1') {
    console.log('\nSKIPPED isolated material mutations & E2E (set RUN_ISOLATED_MATERIALS_TESTS=1 on isolated branch).');
    console.log('CORE COURSE MATERIALS RLS CHECKS PASSED!');
    return;
  }

  const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await pg.connect();

  let vite = null;
  let browser = null;

  try {
    const ts = Date.now();
    const hodEmail = `hod.mat.${ts}@example.com`;
    const hodPass = 'TestHod2026!#';
    const hodSignUp = await fetch(authUrl + '/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify({ email: hodEmail, password: hodPass, name: 'Dr. CST Materials HOD' }),
    });
    assert.ok(hodSignUp.ok);
    const { user: hodUser } = await hodSignUp.json();
    const hodProf = (
      await pg.query(
        `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Dr. CST Materials HOD', 'hod') RETURNING id`,
        [hodUser.id, hodEmail],
      )
    ).rows[0];
    await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'hod'::app_role)`, [hodUser.id]);
    await pg.query(
      `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
       VALUES ($1, $2, 'Computer Science & Technology', '85', 'Chief Instructor', 'hod')`,
      [hodProf.id, `HOD-MAT-${ts}`],
    );
    const hod = await getAuthSession(hodEmail, hodPass);

    const otherEmail = `other.mat.${ts}@example.com`;
    const otherPass = 'TestOther2026!#';
    const otherSignUp = await fetch(authUrl + '/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify({ email: otherEmail, password: otherPass, name: 'Civil Material Teacher' }),
    });
    assert.ok(otherSignUp.ok);
    const { user: otherUser } = await otherSignUp.json();
    const otherProf = (
      await pg.query(
        `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Civil Material Teacher', 'teacher') RETURNING id`,
        [otherUser.id, otherEmail],
      )
    ).rows[0];
    await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'teacher'::app_role)`, [otherUser.id]);
    await pg.query(
      `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
       VALUES ($1, $2, 'Civil Technology', '62', 'Lecturer', 'teacher')`,
      [otherProf.id, `T-MAT-62-${ts}`],
    );
    const otherTeacher = await getAuthSession(otherEmail, otherPass);

    await pg.query(`DELETE FROM public.course_materials`);
    await pg.query(`DELETE FROM public.notifications WHERE type = 'material_published'`);

    const t1Row = (await pg.query(`SELECT id FROM public.teachers WHERE employee_id = 'T-101' LIMIT 1`)).rows[0];
    const t1Alloc = (
      await pg.query(
        `SELECT * FROM public.teacher_subject_assignments WHERE teacher_id = $1 AND is_active = true LIMIT 1`,
        [t1Row.id],
      )
    ).rows[0];

    // 1. Ownership & URL validation checks
    const { error: hijackErr } = await otherTeacher.client.from('course_materials').insert([
      {
        teacher_assignment_id: t1Alloc.id,
        teacher_id: t1Row.id,
        subject_id: t1Alloc.subject_id,
        technology_code: t1Alloc.technology_code,
        semester: t1Alloc.semester,
        title: 'Unauthorized Hijack Note',
        material_type: 'reference_link',
        external_url: 'https://example.com',
        status: 'published',
      },
    ]);
    assert.ok(hijackErr, 'Unassigned teacher must be blocked from uploading to another allocation');

    const { error: badUrlErr } = await teacher1.client.from('course_materials').insert([
      {
        teacher_assignment_id: t1Alloc.id,
        teacher_id: t1Row.id,
        subject_id: t1Alloc.subject_id,
        technology_code: t1Alloc.technology_code,
        semester: t1Alloc.semester,
        title: 'Unsafe Script Link',
        material_type: 'reference_link',
        external_url: 'javascript:alert(1)',
        status: 'published',
      },
    ]);
    assert.ok(badUrlErr, 'Non-http(s) external URL must be rejected by DB');

    // 2. Wake Neon Function & test private Neon Object Storage ACL across Draft -> Published -> Archived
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

    // Unassigned otherTeacher blocked from requesting upload presign for t1Alloc
    const otherPresign = await callBranchFunction(otherTeacher.token, '/storage/material-upload-url', {
      method: 'POST',
      body: JSON.stringify({
        teacherAssignmentId: t1Alloc.id,
        fileName: 'stolen.pdf',
        contentType: 'application/pdf',
        fileSize: 100,
      }),
    });
    assert.equal(otherPresign.status, 403, 'Non-owning teacher must receive 403 on material upload presign');

    // Teacher 1 uploads real file to private `materials` bucket
    const uploadPresign = await callBranchFunction(teacher1.token, '/storage/material-upload-url', {
      method: 'POST',
      body: JSON.stringify({
        teacherAssignmentId: t1Alloc.id,
        fileName: 'lecture-01.txt',
        contentType: 'text/plain',
        fileSize: 32,
      }),
    });
    assert.equal(uploadPresign.status, 200, `Material upload presign failed: ${JSON.stringify(uploadPresign.data)}`);
    const putRes = await fetch(uploadPresign.data.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: 'BTEB Lecture 01 Notes',
    });
    assert.ok(putRes.ok);

    // Save as draft first
    const draftMatRes = await teacher1.client
      .from('course_materials')
      .insert([
        {
          teacher_assignment_id: t1Alloc.id,
          teacher_id: t1Row.id,
          subject_id: t1Alloc.subject_id,
          technology_code: t1Alloc.technology_code,
          semester: t1Alloc.semester,
          batch_id: t1Alloc.batch_id,
          section_id: t1Alloc.section_id,
          title: 'Lecture 01 Draft Notes',
          material_type: 'lecture_note',
          chapter: 'Chapter 1: Foundations',
          topic: 'Overview',
          attachment_key: uploadPresign.data.key,
          attachment_name: 'lecture-01.txt',
          attachment_mime: 'text/plain',
          attachment_size: 21,
          status: 'draft',
        },
      ])
      .select()
      .single();
    assert.ifError(draftMatRes.error);
    const matId = draftMatRes.data.id;

    // While draft: Student 1 sees 0 rows & gets 403 on download URL!
    assert.equal((await student1.client.from('course_materials').select('id').eq('id', matId)).data.length, 0);
    const draftDl = await callBranchFunction(
      student1.token,
      `/storage/material-download-url?key=${encodeURIComponent(uploadPresign.data.key)}`,
    );
    assert.equal(draftDl.status, 403, 'Student must not download draft course materials');

    // Publish: Student 1 sees row, gets notification & downloads file (200); Student 2 gets 0 rows & 403!
    await teacher1.client.from('course_materials').update({ status: 'published' }).eq('id', matId);
    assert.equal((await student1.client.from('course_materials').select('id').eq('id', matId)).data.length, 1);
    assert.equal((await student2.client.from('course_materials').select('id').eq('id', matId)).data.length, 0);

    const s1Notifs = await student1.client.from('notifications').select('title').eq('type', 'material_published');
    assert.ok((s1Notifs.data || []).some((n) => n.title.includes('Lecture 01 Draft Notes')));

    const pubDlS1 = await callBranchFunction(
      student1.token,
      `/storage/material-download-url?key=${encodeURIComponent(uploadPresign.data.key)}`,
    );
    assert.equal(pubDlS1.status, 200);
    assert.equal(await (await fetch(pubDlS1.data.url)).text(), 'BTEB Lecture 01 Notes');

    const pubDlS2 = await callBranchFunction(
      student2.token,
      `/storage/material-download-url?key=${encodeURIComponent(uploadPresign.data.key)}`,
    );
    assert.equal(pubDlS2.status, 403, 'Unenrolled Tech 62 student must receive 403 on Tech 85 material');

    // Archive: Student 1 loses access (0 rows & 403 download), while HOD & Teacher still see archived record!
    await teacher1.client.from('course_materials').update({ status: 'archived' }).eq('id', matId);
    assert.equal((await student1.client.from('course_materials').select('id').eq('id', matId)).data.length, 0);
    const archDlS1 = await callBranchFunction(
      student1.token,
      `/storage/material-download-url?key=${encodeURIComponent(uploadPresign.data.key)}`,
    );
    assert.equal(archDlS1.status, 403, 'Student must not download archived course materials');
    assert.equal((await hod.client.from('course_materials').select('id').eq('id', matId)).data.length, 1);
    console.log('✓ DB ownership, enrollment, draft/published/archived lifecycle & private Storage ACL verified');

    // Clear cleanly before Playwright Multi-Portal E2E
    await pg.query(`DELETE FROM public.course_materials`);
    await pg.query(`DELETE FROM public.notifications WHERE type = 'material_published'`);

    // 3. Playwright 4-Portal End-to-End Flow
    vite = await startViteServer(4181);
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

    // Teacher navigates to /materials, uploads & publishes a Lecture Note file under Chapter 1 / ER Modeling
    await teacherPage.goto(`${vite.url}/materials`, { waitUntil: 'domcontentloaded' });
    const uploadBtn = teacherPage.locator('button:has-text("Upload Material"):not([disabled])');
    await uploadBtn.waitFor({ state: 'visible', timeout: 20000 });
    await uploadBtn.click();
    await teacherPage.locator('#material-title').fill('Relational Algebra Lecture Notes');
    await teacherPage.locator('#material-chapter').fill('Chapter 1: Relational Model');
    await teacherPage.locator('#material-topic').fill('Selection & Projection');
    await teacherPage.locator('#material-description').fill('Core lecture notes and solved examples');
    await teacherPage.locator('#material-file').setInputFiles({
      name: 'relational-algebra.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Relational Algebra Notes Content'),
    });
    await teacherPage.getByRole('button', { name: /Publish Material/i }).click();
    await teacherPage.getByText(/Course material published and enrolled students notified/i).first().waitFor({
      state: 'visible',
      timeout: 15000,
    });
    console.log('✓ Playwright Teacher uploaded & published lecture notes to private Neon Object Storage');

    // Student opens Materials tab on /student -> sees Chapter/Topic hierarchy & downloads signed file
    await studentPage.bringToFront();
    await studentPage.getByRole('tab', { name: 'Materials' }).click();
    await studentPage.getByText('Chapter 1: Relational Model').first().waitFor({ state: 'visible', timeout: 20000 });
    await studentPage.getByText('Topic: Selection & Projection').first().waitFor({ state: 'visible', timeout: 10000 });
    await studentPage.getByText('Relational Algebra Lecture Notes').first().waitFor({ state: 'visible', timeout: 10000 });
    console.log('✓ Playwright Student automatically received material organized by subject, chapter & topic');

    // Teacher archives the material -> Student live view drops it!
    await teacherPage.bringToFront();
    await teacherPage.getByRole('button', { name: /Archive/i }).first().click();
    await teacherPage.getByText(/Material archived/i).first().waitFor({ state: 'visible', timeout: 15000 });

    await studentPage.bringToFront();
    await studentPage.getByText(/No study materials found/i).first().waitFor({ state: 'visible', timeout: 25000 });

    // Teacher restores it back to Published -> HOD & Admin see live counts!
    await teacherPage.bringToFront();
    await teacherPage.getByRole('button', { name: /Restore/i }).first().click();
    await teacherPage.getByText(/Material published to enrolled students/i).first().waitFor({ state: 'visible', timeout: 15000 });

    await hodPage.bringToFront();
    await hodPage.getByText(/Materials \(1\)/i).first().waitFor({ state: 'visible', timeout: 25000 });
    await hodPage.goto(`${vite.url}/materials`, { waitUntil: 'domcontentloaded' });
    await hodPage.getByText('Relational Algebra Lecture Notes').first().waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await hodPage.getByRole('button', { name: /Upload Material/i }).count(), 0, 'HOD must be read-only on /materials');

    await adminPage.bringToFront();
    await adminPage.getByText(/Materials \(1\)/i).first().waitFor({ state: 'visible', timeout: 25000 });
    await adminPage.getByRole('button', { name: /Materials \(1\)/i }).click();
    await adminPage.waitForURL((u) => u.pathname.startsWith('/materials'), { timeout: 15000 });
    await adminPage.getByText('Relational Algebra Lecture Notes').first().waitFor({ state: 'visible', timeout: 15000 });
    console.log('✓ Live archive/restore sync, HOD oversight & Admin KPI sync verified');

    console.log('\nALL COURSE MATERIALS DB, STORAGE, RLS & PLAYWRIGHT CHECKS PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (vite?.proc) vite.proc.kill('SIGTERM');
    await pg.end();
  }
}

runTests().catch((err) => {
  console.error('\nMATERIALS TEST FAILED:', err);
  process.exit(1);
});
