import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { Client } from 'pg';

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
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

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

async function signInUi(page, appUrl, email, password) {
  await page.goto(`${appUrl}/auth`, { waitUntil: 'domcontentloaded' });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((u) => u.pathname.includes('/student'), { timeout: 25000 });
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
    console.log('1. Seeding isolated Student Portal verification fixtures on branch...');

    // Locate student1, student2, and a teacher
    const studentsRes = await pgClient.query(`
      SELECT s.id AS student_id, s.profile_id, s.roll_number, s.semester, s.technology,
             s.batch, p.user_id, p.email, p.full_name
      FROM public.students s
      JOIN public.profiles p ON p.id = s.profile_id
      WHERE p.email IN ('student1@daffodil.ac.bd', 'student2@daffodil.ac.bd')
      ORDER BY p.email ASC
    `);
    assert.equal(studentsRes.rows.length, 2, 'Expected student1 and student2 fixture users');
    const s1 = studentsRes.rows.find((r) => r.email === 'student1@daffodil.ac.bd');
    const s2 = studentsRes.rows.find((r) => r.email === 'student2@daffodil.ac.bd');

    const teacherRes = await pgClient.query(`
      SELECT t.id AS teacher_id, p.full_name, p.user_id
      FROM public.teachers t
      JOIN public.profiles p ON p.id = t.profile_id
      WHERE t.is_deleted = false
      ORDER BY CASE WHEN p.email = 'teacher@daffodil.ac.bd' THEN 0 ELSE 1 END
      LIMIT 1
    `);
    assert.ok(teacherRes.rows.length > 0, 'Expected at least 1 active teacher');
    const teacher = teacherRes.rows[0];

    // Fetch current session & ensure batch/section/term enrollments for s1 and s2
    const sessionRes = await pgClient.query(`
      SELECT id, name FROM public.academic_sessions WHERE is_active = true
      ORDER BY is_current DESC, start_year DESC LIMIT 1
    `);
    assert.ok(sessionRes.rows.length > 0, 'Expected active academic session');
    const session = sessionRes.rows[0];

    const ensureTermAndCohort = async (student, techCode, sem, batchCode) => {
      let batchRes = await pgClient.query(
        `SELECT id, batch_code FROM public.academic_batches WHERE session_id = $1 AND technology_code = $2 AND batch_code = $3 LIMIT 1`,
        [session.id, techCode, batchCode],
      );
      if (batchRes.rows.length === 0) {
        batchRes = await pgClient.query(
          `INSERT INTO public.academic_batches (session_id, technology_code, batch_code, name, current_semester, is_active)
           VALUES ($1, $2, $3, $4, $5, true) RETURNING id, batch_code`,
          [session.id, techCode, batchCode, `Batch ${batchCode}`, sem],
        );
      }
      const batchId = batchRes.rows[0].id;

      let secRes = await pgClient.query(
        `SELECT id, section_code FROM public.academic_sections WHERE batch_id = $1 AND semester = $2 LIMIT 1`,
        [batchId, sem],
      );
      if (secRes.rows.length === 0) {
        secRes = await pgClient.query(
          `INSERT INTO public.academic_sections (session_id, batch_id, technology_code, semester, section_code, name, is_active)
           VALUES ($1, $2, $3, $4, 'A', 'Section A', true) RETURNING id, section_code`,
          [session.id, batchId, techCode, sem],
        );
      }
      const sectionId = secRes.rows[0].id;

      await pgClient.query(
        `UPDATE public.students SET semester = $1, technology = $2, batch = $3 WHERE id = $4`,
        [sem, techCode, batchCode, student.student_id],
      );

      let termRes = await pgClient.query(
        `SELECT id FROM public.student_term_enrollments WHERE student_id = $1 AND semester = $2 AND technology_code = $3 LIMIT 1`,
        [student.student_id, sem, techCode],
      );
      if (termRes.rows.length === 0) {
        termRes = await pgClient.query(
          `INSERT INTO public.student_term_enrollments (student_id, session_id, batch_id, section_id, technology_code, semester, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'active') RETURNING id`,
          [student.student_id, session.id, batchId, sectionId, techCode, sem],
        );
      } else {
        await pgClient.query(
          `UPDATE public.student_term_enrollments SET session_id = $1, batch_id = $2, section_id = $3, status = 'active' WHERE id = $4`,
          [session.id, batchId, sectionId, termRes.rows[0].id],
        );
      }
      return { batchId, batchCode, sectionId, termId: termRes.rows[0].id };
    };

    const s1Cohort = await ensureTermAndCohort(s1, '85', 1, s1.batch || 'Batch-2026');
    const s2Cohort = await ensureTermAndCohort(s2, '62', 1, s2.batch || 'Batch-2026-AT');

    // Get subjects for tech 85 sem 1 and tech 62 sem 1
    const s1SubjectsRes = await pgClient.query(
      `SELECT id, code, name, subject_type FROM public.subjects WHERE technology = '85' AND semester = 1 AND is_active = true ORDER BY code ASC`,
    );
    assert.ok(s1SubjectsRes.rows.length >= 2, 'Expected >=2 subjects for CST Sem 1');
    const subA = s1SubjectsRes.rows[0];
    const subB = s1SubjectsRes.rows[1];

    let s2SubjectsRes = await pgClient.query(
      `SELECT id, code, name FROM public.subjects WHERE technology = '62' AND semester = 1 AND is_active = true ORDER BY code ASC`,
    );
    if (s2SubjectsRes.rows.length === 0) {
      s2SubjectsRes = await pgClient.query(
        `INSERT INTO public.subjects (code, name, name_bn, semester, credit_theory, credit_practical, credit_total, subject_type, technology, is_active)
         VALUES ('66211', 'Automobile Fundamentals', 'Automobile Fundamentals', 1, 2, 3, 3, 'both', '62', true)
         RETURNING id, code, name`,
      );
    }
    const s2Sub = s2SubjectsRes.rows[0];

    const ensureSubjectOffering = async (subId, techCode, sem, cohort) => {
      let offRes = await pgClient.query(
        `SELECT id FROM public.subject_offerings WHERE subject_id = $1 AND session_id = $2 AND semester = $3 LIMIT 1`,
        [subId, session.id, sem],
      );
      if (offRes.rows.length === 0) {
        offRes = await pgClient.query(
          `INSERT INTO public.subject_offerings (session_id, batch_id, section_id, subject_id, technology_code, semester, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, true) RETURNING id`,
          [session.id, cohort.batchId, cohort.sectionId, subId, techCode, sem],
        );
      }
      return offRes.rows[0].id;
    };

    const offA = await ensureSubjectOffering(subA.id, '85', 1, s1Cohort);
    const offB = await ensureSubjectOffering(subB.id, '85', 1, s1Cohort);

    // Ensure student1 is enrolled in subA & subB (and 3rd subject if present is dropped)
    await pgClient.query(`DELETE FROM public.student_subject_enrollments WHERE student_id = $1`, [s1.student_id]);
    for (const [sub, offId] of [[subA, offA], [subB, offB]]) {
      await pgClient.query(
        `INSERT INTO public.student_subject_enrollments (term_enrollment_id, session_id, subject_offering_id, student_id, subject_id, semester, status)
         VALUES ($1, $2, $3, $4, $5, 1, 'enrolled') ON CONFLICT DO NOTHING`,
        [s1Cohort.termId, session.id, offId, s1.student_id, sub.id],
      );
    }
    if (s1SubjectsRes.rows[2]) {
      const offDropped = await ensureSubjectOffering(s1SubjectsRes.rows[2].id, '85', 1, s1Cohort);
      await pgClient.query(
        `INSERT INTO public.student_subject_enrollments (term_enrollment_id, session_id, subject_offering_id, student_id, subject_id, semester, status)
         VALUES ($1, $2, $3, $4, $5, 1, 'dropped') ON CONFLICT DO NOTHING`,
        [s1Cohort.termId, session.id, offDropped, s1.student_id, s1SubjectsRes.rows[2].id],
      );
    }

    // Teacher allocations for subA, subB (tech 85), and s2Sub (tech 62)
    const ensureAllocation = async (subjectId, offId, techCode, sem, cohort) => {
      let res = await pgClient.query(
        `SELECT id FROM public.teacher_subject_assignments
         WHERE teacher_id = $1 AND subject_id = $2 AND technology_code = $3 AND semester = $4 AND is_active = true LIMIT 1`,
        [teacher.teacher_id, subjectId, techCode, sem],
      );
      if (res.rows.length === 0) {
        res = await pgClient.query(
          `INSERT INTO public.teacher_subject_assignments
           (teacher_id, subject_id, subject_offering_id, technology_code, semester, batch, batch_id, section_id, session_id, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true) RETURNING id`,
          [teacher.teacher_id, subjectId, offId, techCode, sem, cohort.batchCode, cohort.batchId, cohort.sectionId, session.id],
        );
      } else {
        await pgClient.query(
          `UPDATE public.teacher_subject_assignments
           SET batch = $1, batch_id = $2, section_id = $3, session_id = $4, subject_offering_id = COALESCE(subject_offering_id, $5)
           WHERE id = $6`,
          [cohort.batchCode, cohort.batchId, cohort.sectionId, session.id, offId, res.rows[0].id],
        );
      }
      return res.rows[0].id;
    };

    const offS2 = await ensureSubjectOffering(s2Sub.id, '62', 1, s2Cohort);
    const allocA = await ensureAllocation(subA.id, offA, '85', 1, s1Cohort);
    const allocB = await ensureAllocation(subB.id, offB, '85', 1, s1Cohort);
    const allocS2 = await ensureAllocation(s2Sub.id, offS2, '62', 1, s2Cohort);

    // Clear test notifications/fees/marks/attendance/routines created freshly on the isolated branch for clean deterministic assertions
    const todayDow = new Date().getDay();
    await pgClient.query(`DELETE FROM public.notifications WHERE user_id IN ($1, $2)`, [s1.user_id, s2.user_id]);
    await pgClient.query(`DELETE FROM public.student_fees WHERE student_id = $1`, [s1.student_id]);
    await pgClient.query(`DELETE FROM public.attendance WHERE student_id IN ($1, $2)`, [s1.student_id, s2.student_id]);
    await pgClient.query(`DELETE FROM public.routines WHERE day_of_week = $1 AND (room_number LIKE 'SPV-%' OR teacher_id = $2 OR (technology_code = '85' AND semester = 1))`, [todayDow, teacher.teacher_id]);
    await pgClient.query(`DELETE FROM public.assessment_marks WHERE student_id IN ($1, $2)`, [s1.student_id, s2.student_id]);

    const classTypeFor = (sub) => (sub.subject_type === 'practical' ? 'practical' : 'theory');

    // Insert 1 published active class today & 1 cancelled class today for Student 1
    const rIns = await pgClient.query(
      `INSERT INTO public.routines
       (batch_id, batch_uuid, section_id, session_id, teacher_assignment_id, technology_code, semester, subject_id, teacher_id, day_of_week, start_time, end_time, room_number, class_type, status)
       VALUES
       ($1, $2, $3, $4, $5, '85', 1, $6, $7, $8, '15:00:00', '15:45:00', 'SPV-301', $11, 'published'),
       ($1, $2, $3, $4, $9, '85', 1, $10, $7, $8, '16:00:00', '16:45:00', 'SPV-302', $12, 'cancelled')
       RETURNING id`,
      [
        s1Cohort.batchCode, s1Cohort.batchId, s1Cohort.sectionId, session.id, allocA,
        subA.id, teacher.teacher_id, todayDow, allocB, subB.id, classTypeFor(subA), classTypeFor(subB),
      ],
    );
    const rAId = rIns.rows[0].id;

    // Seed Attendance for Student 1 using past non-holiday working dates matching todayDow:
    // subA = 4P + 1A (80%), subB = 1P + 1A (50%) -> Weighted overall = 5/7 = 71%
    const getPastMatchingDates = (dow, count) => {
      const out = [];
      const cursor = new Date();
      cursor.setDate(cursor.getDate() - 7);
      while (out.length < count) {
        if (cursor.getDay() === dow) {
          out.push(cursor.toISOString().slice(0, 10));
        }
        cursor.setDate(cursor.getDate() - 7);
      }
      return out;
    };
    const dates = getPastMatchingDates(todayDow, 5);
    for (let i = 0; i < 5; i++) {
      await pgClient.query(
        `INSERT INTO public.attendance (student_id, subject_id, date, status, recorded_by, technology_code, semester, batch_id, section_id, session_id, routine_id)
         VALUES ($1, $2, $3, $4, $5, '85', 1, $6, $7, $8, $9)`,
        [s1.student_id, subA.id, dates[i], i < 4 ? 'present' : 'absent', teacher.teacher_id, s1Cohort.batchId, s1Cohort.sectionId, session.id, rAId],
      );
    }
    for (let i = 0; i < 2; i++) {
      await pgClient.query(
        `INSERT INTO public.attendance (student_id, subject_id, date, status, recorded_by, technology_code, semester, batch_id, section_id, session_id)
         VALUES ($1, $2, $3, $4, $5, '85', 1, $6, $7, $8)`,
        [s1.student_id, subB.id, dates[i], i === 0 ? 'present' : 'absent', teacher.teacher_id, s1Cohort.batchId, s1Cohort.sectionId, session.id],
      );
    }

    // Seed Released Marks on subA (is_released = true), Unreleased on subB (is_released = false), and Isolated Marks for Student 2
    await pgClient.query(
      `INSERT INTO public.assessment_marks
       (student_id, subject_id, semester, tc_midterm, tc_class_test, tc_quiz, tc_assignment, tc_attendance,
        pc_job, pc_report, pc_oral, pc_homework, pc_attendance, pc_behavior, teacher_id, is_released, workflow_status, batch_id, section_id, session_id)
       VALUES
       ($1, $2, 1, 8, 3, 2, 2, 2, 7, 5, 4, 2, 2, 2, $3, true, 'locked', $7, $8, $9),
       ($1, $4, 1, 2, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, $3, false, 'draft', $7, $8, $9),
       ($5, $6, 1, 9, 4, 2, 2, 2, 8, 6, 4, 2, 2, 2, $3, true, 'locked', $10, $11, $9)`,
      [
        s1.student_id, subA.id, teacher.teacher_id, subB.id, s2.student_id, s2Sub.id,
        s1Cohort.batchId, s1Cohort.sectionId, session.id, s2Cohort.batchId, s2Cohort.sectionId,
      ],
    );

    // Seed Assignment & Material scoped to Tech 85 Sem 1
    await pgClient.query(`DELETE FROM public.academic_assignments WHERE title LIKE 'SPV %'`);
    await pgClient.query(
      `INSERT INTO public.academic_assignments
       (teacher_assignment_id, teacher_id, subject_id, technology_code, semester, batch_id, section_id, session_id, title, instructions, max_marks, due_at, status, published_at)
       VALUES ($1, $2, $3, '85', 1, $4, $5, $6, 'SPV Student Portal Assignment', 'Solve Lab 1 tasks', 20, NOW() + INTERVAL '5 days', 'published', NOW())`,
      [allocA, teacher.teacher_id, subA.id, s1Cohort.batchId, s1Cohort.sectionId, session.id],
    );

    await pgClient.query(`DELETE FROM public.course_materials WHERE title LIKE 'SPV %'`);
    await pgClient.query(
      `INSERT INTO public.course_materials
       (teacher_assignment_id, teacher_id, subject_id, technology_code, semester, batch_id, section_id, session_id, title, description, chapter, topic, material_type, external_url, status, published_at)
       VALUES ($1, $2, $3, '85', 1, $4, $5, $6, 'SPV Lecture Notes Week 1', 'Verified PDF link', 'Chapter 1: Basics', 'Topic 1: Overview', 'reference_link', 'https://example.com/spv-week1', 'published', NOW())`,
      [allocA, teacher.teacher_id, subA.id, s1Cohort.batchId, s1Cohort.sectionId, session.id],
    );

    // Seed initial notifications (isolated per user)
    await pgClient.query(
      `INSERT INTO public.notifications (user_id, title, message, type, is_read)
       VALUES
       ($1, 'Initial Student1 Notice', 'Welcome to Semester 1 CST classes.', 'general', false),
       ($2, 'Student2 Confidential Notice', 'Automobile department orientation tomorrow.', 'general', false)`,
      [s1.user_id, s2.user_id],
    );

    console.log('2. Starting Vite server & Playwright browser checks...');
    const port = 4189;
    viteServer = await startViteServer(port);

    browser = await chromium.launch({
      executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
      headless: true,
    });

    // Context 1: Student 1 full journey
    const ctx1 = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page1 = await ctx1.newPage();
    const s1Monitor = { pageErrors: [], apiErrors: [] };
    attachNetworkMonitors(page1, s1Monitor);

    await signInUi(page1, viteServer.url, 'student1@daffodil.ac.bd', 'DietStudent2026!#');
    await page1.waitForSelector('h1', { timeout: 15000 });
    await page1.waitForTimeout(1800);

    const overviewText = await page1.locator('body').innerText();
    assert.ok(overviewText.includes(s1.full_name), `Expected real Student 1 name (${s1.full_name})`);
    assert.ok(!overviewText.includes('612001'), 'Mock fallback 612001 must never appear');
    assert.ok(!overviewText.includes('150208901'), 'Mock fallback 150208901 must never appear');

    // Verify enrollment details & weighted attendance (71% instead of unweighted 65%)
    assert.ok(overviewText.includes(`Roll: ${s1.roll_number}`), 'Student 1 Roll missing');
    assert.ok(overviewText.includes('71%'), `Expected class-weighted attendance 71%, got:\n${overviewText}`);
    assert.ok(overviewText.includes('Initial Student1 Notice'), 'Overview notice missing');
    assert.ok(!overviewText.includes('Student2 Confidential Notice'), 'Cross-student notice leaked to Student 1');
    assert.ok(overviewText.includes('SPV-301'), 'Today active routine SPV-301 missing');
    assert.ok(overviewText.includes('1 active class'), 'Active class count should exclude cancelled slot');
    if (s1SubjectsRes.rows[2]) {
      assert.ok(!overviewText.includes(s1SubjectsRes.rows[2].name), 'Dropped subject should be excluded from Enrolled Subjects');
    }

    // Verify Routine tab via Sidebar click & /routine page
    await page1.getByRole('button', { name: 'Class Routine' }).first().click();
    await page1.waitForURL((u) => u.searchParams.get('tab') === 'routine', { timeout: 10000 });
    await page1.waitForFunction(() => document.body.innerText.includes('SPV-301'), null, { timeout: 15000 });
    const routineTabText = await page1.locator('body').innerText();
    assert.ok(routineTabText.includes('SPV-301'), 'Routine tab missing SPV-301');
    assert.ok(routineTabText.includes(teacher.full_name), 'Student routine missing teacher name');

    await page1.goto(`${viteServer.url}/routine`, { waitUntil: 'domcontentloaded' });
    await page1.waitForFunction(() => document.body.innerText.includes('SPV-301'), null, { timeout: 15000 });

    // Verify Attendance tab
    await page1.goto(`${viteServer.url}/student?tab=attendance`, { waitUntil: 'domcontentloaded' });
    await page1.waitForFunction(() => document.body.innerText.includes('Subject-wise Class Attendance') && document.body.innerText.includes('80.0%'), null, { timeout: 15000 });
    const attText = await page1.locator('body').innerText();
    assert.ok(attText.includes('71%'), 'Attendance tab missing weighted 71%');
    assert.ok(attText.includes('80.0%') && attText.includes('50.0%'), 'Attendance tab missing per-subject percentages');

    // Verify Assignments tab & /coursework route via Sidebar
    await page1.goto(`${viteServer.url}/student?tab=assignments`, { waitUntil: 'domcontentloaded' });
    await page1.waitForFunction(() => document.body.innerText.includes('SPV Student Portal Assignment'), null, { timeout: 15000 });
    await page1.getByRole('button', { name: 'Assignments' }).first().click();
    await page1.waitForURL((u) => u.pathname.includes('/coursework'), { timeout: 10000 });
    await page1.waitForFunction(() => document.body.innerText.includes('SPV Student Portal Assignment'), null, { timeout: 15000 });

    // Verify Course Materials via Sidebar & tab
    await page1.getByRole('button', { name: 'Course Materials' }).first().click();
    await page1.waitForURL((u) => u.pathname.includes('/materials'), { timeout: 10000 });
    await page1.waitForFunction(() => document.body.innerText.includes('SPV Lecture Notes Week 1'), null, { timeout: 15000 });

    // Verify Marks tab (released subA shown, unreleased subB NOT shown)
    await page1.getByRole('button', { name: 'Assessment Marks' }).first().click();
    await page1.waitForURL((u) => u.searchParams.get('tab') === 'marks', { timeout: 10000 });
    await page1.waitForFunction((code) => document.body.innerText.includes(code), subA.code, { timeout: 15000 });
    const marksText = await page1.locator('body').innerText();
    assert.ok(marksText.includes(subA.code), 'Released mark subject code missing');
    assert.ok(!marksText.includes(subB.code), 'Unreleased mark subject must NOT be visible to student');

    // Verify Printable Transcript (/result-sheet) student lockdown & navigation
    await page1.getByRole('button', { name: /Printable Transcript/i }).click();
    await page1.waitForURL((u) => u.pathname.includes('/result-sheet'), { timeout: 10000 });
    await page1.waitForFunction((code) => document.body.innerText.includes('Released Academic Transcript') && document.body.innerText.includes(code), subA.code, { timeout: 15000 });
    const transcriptText = await page1.locator('body').innerText();
    assert.ok(!transcriptText.includes('Batch Marksheet (All Students)'), 'Student must NOT see admin Batch Marksheet tab');
    assert.ok(transcriptText.includes('Released Academic Transcript'), 'Transcript title missing');
    assert.ok(transcriptText.includes(subA.code), 'Released mark missing on transcript');
    assert.ok(!transcriptText.includes(subB.code), 'Unreleased mark leaked to transcript');

    // Verify Academic Profile (/profile) via Sidebar
    await page1.getByRole('button', { name: 'Academic Profile' }).first().click();
    await page1.waitForURL((u) => u.pathname.includes('/profile'), { timeout: 10000 });
    await page1.waitForFunction((roll) => document.body.innerText.includes(roll) && document.body.innerText.includes('Student Academic Record'), s1.roll_number, { timeout: 15000 });
    const profileText = await page1.locator('body').innerText();
    assert.ok(profileText.includes(s1.roll_number), 'Profile missing roll');
    assert.ok(profileText.includes(session.name), 'Profile missing session');
    assert.ok(profileText.includes(s1Cohort.batchCode), 'Profile missing batch');

    // Verify Real-Time Live Sync on Notices tab (insert notification in DB while browser stays open)
    await page1.getByRole('button', { name: 'Notices & Alerts' }).first().click();
    await page1.waitForURL((u) => u.searchParams.get('tab') === 'notices', { timeout: 10000 });
    await page1.waitForFunction(() => document.body.innerText.includes('Initial Student1 Notice'), null, { timeout: 15000 });
    await pgClient.query(
      `INSERT INTO public.notifications (user_id, title, message, type, is_read)
       VALUES ($1, 'Live Sync Push Notice', 'Real-time notification arrived without reload.', 'assignment_alert', false)`,
      [s1.user_id],
    );
    await page1.waitForFunction(
      () => document.body.innerText.includes('Live Sync Push Notice'),
      null,
      { timeout: 15000 },
    );
    console.log('   Live sync verified: new notice appeared automatically in Student Portal.');

    // Verify Cross-Student Isolation in Context 2 (Student 2)
    const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const page2 = await ctx2.newPage();
    const s2Monitor = { pageErrors: [], apiErrors: [] };
    attachNetworkMonitors(page2, s2Monitor);

    await signInUi(page2, viteServer.url, 'student2@daffodil.ac.bd', 'DietStudent2026!#');
    await page2.waitForFunction((roll) => document.body.innerText.includes(`Roll: ${roll}`) && document.body.innerText.includes('Student2 Confidential Notice'), s2.roll_number, { timeout: 15000 });
    const s2Text = await page2.locator('body').innerText();
    assert.ok(s2Text.includes(`Roll: ${s2.roll_number}`), 'Student 2 roll missing');
    assert.ok(s2Text.includes('Student2 Confidential Notice'), 'Student 2 notice missing');
    assert.ok(!s2Text.includes('Initial Student1 Notice'), 'Student 1 notice leaked to Student 2');
    assert.ok(!s2Text.includes('Live Sync Push Notice'), 'Student 1 live notice leaked to Student 2');
    assert.ok(!s2Text.includes('SPV Student Portal Assignment'), 'Dept 85 assignment leaked to Dept 62 student');
    assert.ok(!s2Text.includes('SPV-301'), 'Dept 85 routine leaked to Dept 62 student');

    assert.equal(s1Monitor.pageErrors.length, 0, `Student 1 page errors: ${s1Monitor.pageErrors.join('; ')}`);
    assert.equal(s1Monitor.apiErrors.length, 0, `Student 1 API errors: ${s1Monitor.apiErrors.join('; ')}`);
    assert.equal(s2Monitor.pageErrors.length, 0, `Student 2 page errors: ${s2Monitor.pageErrors.join('; ')}`);
    assert.equal(s2Monitor.apiErrors.length, 0, `Student 2 API errors: ${s2Monitor.apiErrors.join('; ')}`);

    console.log('✅ All Student Portal Playwright + Neon verification checks passed!');
  } finally {
    await browser?.close();
    if (viteServer) viteServer.proc.kill('SIGTERM');
    await pgClient.end();
  }
}

main().catch((err) => {
  console.error('❌ Student Portal verification failed:', err);
  process.exit(1);
});
