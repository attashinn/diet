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

  let teacherId = null;
  const tRes = await pgClient.query(
    `SELECT id FROM public.teachers WHERE profile_id = $1 LIMIT 1`,
    [profileId],
  );
  if (tRes.rows.length > 0) {
    teacherId = tRes.rows[0].id;
    await pgClient.query(
      `UPDATE public.teachers SET department = $1, department_code = $2, is_deleted = false WHERE id = $3`,
      [departmentName, departmentCode, teacherId],
    );
  } else {
    const insT = await pgClient.query(
      `INSERT INTO public.teachers (profile_id, employee_id, designation, department, department_code, system_role, is_deleted)
       VALUES ($1, $2, $3, $4, $5, 'teacher', false)
       RETURNING id`,
      [profileId, employeeId, designation, departmentName, departmentCode],
    );
    teacherId = insT.rows[0].id;
  }
  return { userId, profileId, teacherId };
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
  const pgClient = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await pgClient.connect();

  let viteServer = null;
  let browser = null;

  try {
    console.log('1. Setting up isolated Examination & Result Management fixtures...');

    // Clean any prior partial test run artifacts on this isolated branch
    await pgClient.query(`DELETE FROM public.exam_sessions WHERE name IN ('Spring 2026 Institutional Semester Final', 'BTEB Official Board Exam 2026')`);
    await pgClient.query(`UPDATE public.grading_regulations SET is_regulation_verified = false WHERE code = 'BTEB-CUSTOM-TEMPLATE'`);

    const adminSession = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
    const teacherSession = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
    const student1Session = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
    const student2Session = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');

    const hodAccount = await ensureAuthUserAndTeacher(pgClient, {
      email: 'hod.exam@daffodil.ac.bd',
      password: 'DietHod2026!#',
      fullName: 'Prof. Mahmudur Rahman (HOD CST)',
      employeeId: 'EMP-EXAM-HOD-85',
      designation: 'Chief Instructor',
      departmentName: 'Computer Science & Technology',
      departmentCode: '85',
    });

    // Grant HOD role for Dept 85 via Admin RPC
    const { error: appointErr } = await adminSession.client.rpc('admin_manage_department_hod', {
      _action: 'appoint',
      _technology_code: '85',
      _teacher_id: hodAccount.teacherId,
      _reason: 'Examination governance verification',
    });
    assert.equal(appointErr, null, `Failed to appoint test HOD: ${appointErr?.message}`);
    const hodSession = await getAuthSession('hod.exam@daffodil.ac.bd', 'DietHod2026!#');

    // Look up student1 (Dept 85 Sem 1), teacher1, session, batch, subjects
    const stu1Row = (
      await pgClient.query(
        `SELECT s.id, s.roll_number, ste.session_id, ste.batch_id
         FROM public.students s
         JOIN public.student_term_enrollments ste ON ste.student_id = s.id AND ste.status = 'active'
         WHERE s.roll_number = '1001' AND ste.technology_code = '85' LIMIT 1`,
      )
    ).rows[0];
    assert.ok(stu1Row, 'Expected student1 roll 1001 in Dept 85');

    const teacher1Row = (
      await pgClient.query(
        `SELECT t.id FROM public.teachers t JOIN public.profiles p ON p.id = t.profile_id WHERE p.email = 'teacher@daffodil.ac.bd' LIMIT 1`,
      )
    ).rows[0];

    const subjects85Sem1 = (
      await pgClient.query(
        `SELECT id, code, name, subject_type, credit_total FROM public.subjects
         WHERE is_active = true AND semester = 1 AND (technology = '85' OR technology ILIKE '%Computer%')
         ORDER BY code`,
      )
    ).rows;
    assert.ok(subjects85Sem1.length >= 2, 'Expected Dept 85 Sem 1 subjects');

    // Ensure student1 has a clean attendance record >= 85% and zero unpaid fees, and provision a second Dept 85 student with unpaid fee/low attendance to test Ineligible + Override
    await pgClient.query(`DELETE FROM public.student_fees WHERE student_id = $1 AND status <> 'paid'`, [
      stu1Row.id,
    ]);

    const subPractical = subjects85Sem1.find((s) => s.code === '21011') || subjects85Sem1[0];
    const subTheory = subjects85Sem1.find((s) => s.code === '25711') || subjects85Sem1[1];

    const offeringBySubjectId = new Map();
    for (const sub of subjects85Sem1) {
      let offRow = (
        await pgClient.query(
          `SELECT id FROM public.subject_offerings
           WHERE subject_id = $1 AND session_id = $2 AND technology_code = '85' AND semester = 1 AND is_active = true LIMIT 1`,
          [sub.id, stu1Row.session_id],
        )
      ).rows[0];
      if (!offRow) {
        offRow = (
          await pgClient.query(
            `INSERT INTO public.subject_offerings (subject_id, session_id, technology_code, semester, batch_id, is_active)
             VALUES ($1, $2, '85', 1, $3, true) RETURNING id`,
            [sub.id, stu1Row.session_id, stu1Row.batch_id],
          )
        ).rows[0];
      }
      offeringBySubjectId.set(sub.id, offRow.id);
    }

    // Mark remaining subjects dropped ONLY for clean GPA/Referred verification of our 2 focus subjects on this isolated branch
    for (const extraSub of subjects85Sem1) {
      if (extraSub.id !== subPractical.id && extraSub.id !== subTheory.id) {
        const offId = offeringBySubjectId.get(extraSub.id);
        await pgClient.query(
          `INSERT INTO public.student_subject_enrollments (student_id, subject_offering_id, subject_id, session_id, semester, status)
           VALUES ($1, $2, $3, $4, 1, 'dropped')
           ON CONFLICT (student_id, subject_id, session_id, semester) DO UPDATE SET status = 'dropped'`,
          [stu1Row.id, offId, extraSub.id, stu1Row.session_id],
        );
      }
    }

    // Create a second Dept 85 Sem 1 student (roll 1099) with low attendance & unpaid fee
    const ineligUser = await ensureAuthUserAndTeacher(pgClient, {
      email: 'student1099@daffodil.ac.bd',
      password: 'DietStudent2026!#',
      fullName: 'Ineligible Exam Candidate',
      employeeId: 'TMP-IGNORED',
      designation: 'Student',
      departmentName: 'Computer Science & Technology',
      departmentCode: '85',
    });
    // Clean up accidental teacher row for test student 1099 and insert as real student
    await pgClient.query(`DELETE FROM public.teachers WHERE id = $1`, [ineligUser.teacherId]);
    await pgClient.query(`UPDATE public.profiles SET role = 'student' WHERE id = $1`, [ineligUser.profileId]);
    await pgClient.query(
      `INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'student')
       ON CONFLICT (user_id, role) DO NOTHING`,
      [ineligUser.userId],
    );
    await pgClient.query(`DELETE FROM public.user_roles WHERE user_id = $1 AND role = 'teacher'`, [
      ineligUser.userId,
    ]);

    let stuInelig = (
      await pgClient.query(`SELECT id FROM public.students WHERE roll_number = '1099' LIMIT 1`)
    ).rows[0];
    if (!stuInelig) {
      stuInelig = (
        await pgClient.query(
          `INSERT INTO public.students (profile_id, roll_number, registration_number, technology, semester, session_id, batch_id, is_deleted)
           VALUES ($1, '1099', 'REG-1099', '85', 1, $2, $3, false) RETURNING id`,
          [ineligUser.profileId, stu1Row.session_id, stu1Row.batch_id],
        )
      ).rows[0];
    }
    await pgClient.query(
      `INSERT INTO public.student_term_enrollments (student_id, session_id, technology_code, semester, batch_id, status)
       VALUES ($1, $2, '85', 1, $3, 'active')
       ON CONFLICT (student_id, session_id, semester) DO UPDATE SET status = 'active'`,
      [stuInelig.id, stu1Row.session_id, stu1Row.batch_id],
    );
    for (const extraSub of subjects85Sem1) {
      if (extraSub.id !== subPractical.id && extraSub.id !== subTheory.id) {
        const offId = offeringBySubjectId.get(extraSub.id);
        await pgClient.query(
          `INSERT INTO public.student_subject_enrollments (student_id, subject_offering_id, subject_id, session_id, semester, status)
           VALUES ($1, $2, $3, $4, 1, 'dropped')
           ON CONFLICT (student_id, subject_id, session_id, semester) DO UPDATE SET status = 'dropped'`,
          [stuInelig.id, offId, extraSub.id, stu1Row.session_id],
        );
      }
    }

    // Attendance fixtures: student1 = 100% present (9/9), stuInelig = 25% present (1/4) + pending fee
    for (let i = 1; i <= 5; i++) {
      const dt = `2026-03-0${i}`;
      await pgClient.query(
        `INSERT INTO public.attendance (student_id, subject_id, date, status, semester, technology_code, session_id, batch_id)
         VALUES ($1, $2, $3, 'present', 1, '85', $4, $5)
         ON CONFLICT DO NOTHING`,
        [stu1Row.id, subTheory.id, dt, stu1Row.session_id, stu1Row.batch_id],
      );
    }
    for (let i = 1; i <= 4; i++) {
      const dt = `2026-03-0${i}`;
      await pgClient.query(
        `INSERT INTO public.attendance (student_id, subject_id, date, status, semester, technology_code, session_id, batch_id)
         VALUES ($1, $2, $3, $4, 1, '85', $5, $6)
         ON CONFLICT DO NOTHING`,
        [stuInelig.id, subTheory.id, dt, i === 1 ? 'present' : 'absent', stu1Row.session_id, stu1Row.batch_id],
      );
    }

    const feeRow = (
      await pgClient.query(
        `SELECT id FROM public.fees WHERE is_active = true LIMIT 1`,
      )
    ).rows[0] || (
      await pgClient.query(
        `INSERT INTO public.fees (technology_code, semester, fee_type, amount, is_active)
         VALUES ('85', 1, 'Exam Fee', 2000, true) RETURNING id`,
      )
    ).rows[0];

    await pgClient.query(
      `INSERT INTO public.student_fees (student_id, fee_id, amount_due, amount_paid, status, is_restricted, semester_number)
       VALUES ($1, $2, 2000, 0, 'overdue', true, 1)`,
      [stuInelig.id, feeRow.id],
    );

    // Ensure teacher allocation exists for BOTH subPractical and subTheory, and configure unverified blueprints first!
    for (const sub of [subPractical, subTheory]) {
      const offId = offeringBySubjectId.get(sub.id);
      await pgClient.query(
        `INSERT INTO public.teacher_subject_assignments (teacher_id, subject_id, subject_offering_id, technology_code, semester, session_id, batch_id, is_active)
         VALUES ($1, $2, $3, '85', 1, $4, $5, true)
         ON CONFLICT DO NOTHING`,
        [teacher1Row.id, sub.id, offId, stu1Row.session_id, stu1Row.batch_id],
      );
    }

    // Create explicit subject blueprints starting UNVERIFIED (`is_curriculum_verified = false`) with active Final Exam components
    for (const sub of [subPractical, subTheory]) {
      const bpIns = await pgClient.query(
        `INSERT INTO public.assessment_blueprints (subject_id, technology_code, semester, regulation_name, is_curriculum_verified, is_active)
         VALUES ($1, '85', 1, 'BTEB Test Curriculum (Needs Verification)', false, true)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [sub.id],
      );
      let bpId = bpIns.rows[0]?.id;
      if (!bpId) {
        const existingBp = await pgClient.query(
          `SELECT id FROM public.assessment_blueprints WHERE subject_id = $1 AND technology_code = '85' AND semester = 1 LIMIT 1`,
          [sub.id],
        );
        bpId = existingBp.rows[0].id;
        await pgClient.query(
          `UPDATE public.assessment_blueprints SET is_curriculum_verified = false WHERE id = $1`,
          [bpId],
        );
        await pgClient.query(`DELETE FROM public.assessment_blueprint_components WHERE blueprint_id = $1`, [bpId]);
      }

      if (sub.id === subPractical.id) {
        await pgClient.query(
          `INSERT INTO public.assessment_blueprint_components (blueprint_id, component_key, label, category, max_marks, weight_percentage, source_type, sort_order, is_active)
           VALUES
             ($1, 'pc_job', 'Lab Job Performance', 'practical_continuous', 25, 100, 'manual', 1, true),
             ($1, 'practical_exam_marks', 'Practical Final Exam', 'practical_exam', 25, 100, 'manual', 2, true)`,
          [bpId],
        );
      } else {
        await pgClient.query(
          `INSERT INTO public.assessment_blueprint_components (blueprint_id, component_key, label, category, max_marks, weight_percentage, source_type, sort_order, is_active)
           VALUES
             ($1, 'tc_midterm', 'Midterm', 'theory_continuous', 20, 100, 'manual', 1, true),
             ($1, 'theory_exam_marks', 'Theory Final Exam', 'theory_exam', 60, 100, 'manual', 2, true),
             ($1, 'practical_exam_marks', 'Practical Exam', 'practical_exam', 20, 100, 'manual', 3, true)`,
          [bpId],
        );
      }
    }

    // Teacher saves continuous + exam marks into single canonical `assessment_marks` sheets (zero duplication!)
    // For subPractical (max 50): student1 gets 22 PC + 22 Practical Exam = 44/50 (88%, A+ 4.0)
    // For subTheory (max 100): student1 gets 15 Midterm + 45 Theory Exam + 15 Practical Exam = 75/100 (75%, A 3.75)
    // For stuInelig (1099): fails subTheory (4 + 10 + 10 = 24/100 => REFERRED)
    const allocRows = (
      await pgClient.query(
        `SELECT id, subject_id FROM public.teacher_subject_assignments
         WHERE teacher_id = $1 AND technology_code = '85' AND semester = 1 AND is_active = true
           AND subject_id IN ($2, $3)`,
        [teacher1Row.id, subPractical.id, subTheory.id],
      )
    ).rows;

    for (const alloc of allocRows) {
      const { data: sheet, error: sheetErr } = await teacherSession.client.rpc(
        'get_or_create_assessment_sheet',
        { _teacher_assignment_id: alloc.id },
      );
      assert.equal(sheetErr, null, `Sheet init failed: ${sheetErr?.message}`);

      const entries =
        alloc.subject_id === subPractical.id
          ? [
              { student_id: stu1Row.id, pc_job: 22, practical_exam_marks: 22 },
              { student_id: stuInelig.id, pc_job: 15, practical_exam_marks: 15 },
            ]
          : [
              { student_id: stu1Row.id, tc_midterm: 15, theory_exam_marks: 45, practical_exam_marks: 15 },
              { student_id: stuInelig.id, tc_midterm: 4, theory_exam_marks: 10, practical_exam_marks: 10 },
            ];

      const { error: saveMarksErr } = await teacherSession.client.rpc('save_assessment_sheet_marks', {
        _sheet_id: sheet.id,
        _entries: entries,
      });
      assert.equal(saveMarksErr, null, `Saving assessment+exam marks failed: ${saveMarksErr?.message}`);
    }

    console.log('2. Testing DB Exam Session, Conflict Triggers, Eligibility, Regulation Guard & RLS...');

    const unverifiedReg = (
      await pgClient.query(`SELECT id, is_regulation_verified FROM public.grading_regulations LIMIT 1`)
    ).rows[0];
    assert.equal(unverifiedReg.is_regulation_verified, false, 'Starter regulation must default to unverified');

    const { data: instSession, error: sessErr } = await adminSession.client
      .from('exam_sessions')
      .insert({
        name: 'Spring 2026 Institutional Semester Final',
        session_id: stu1Row.session_id,
        regulation_id: unverifiedReg.id,
        exam_type: 'semester_final',
        result_origin: 'institutional',
        technology_code: '85',
        semester: 1,
        start_date: '2026-04-10',
        end_date: '2026-04-25',
        status: 'scheduled',
        require_attendance_clearance: true,
        require_fee_clearance: true,
      })
      .select('*')
      .single();
    assert.equal(sessErr, null, `Create exam session failed: ${sessErr?.message}`);

    // Create exam routine & verify conflict trigger rejects overlapping room/cohort
    const { error: r1Err } = await adminSession.client.from('exam_routines').insert({
      exam_session_id: instSession.id,
      subject_id: subTheory.id,
      technology_code: '85',
      semester: 1,
      exam_date: '2026-04-12',
      start_time: '10:00',
      end_time: '13:00',
      exam_type: 'theory',
      room_number: 'Room-301',
      max_marks: 60,
    });
    assert.equal(r1Err, null, `First exam routine insert failed: ${r1Err?.message}`);

    const { error: rConflictErr } = await adminSession.client.from('exam_routines').insert({
      exam_session_id: instSession.id,
      subject_id: subPractical.id,
      technology_code: '85',
      semester: 1,
      exam_date: '2026-04-12',
      start_time: '11:00',
      end_time: '13:00',
      exam_type: 'practical',
      room_number: 'Room-301',
      max_marks: 25,
    });
    assert.ok(rConflictErr, 'Overlapping room/cohort exam routine must be rejected by DB trigger');

    // Evaluate Eligibility & Admit Cards
    const { data: eligSummary, error: eligErr } = await hodSession.client.rpc(
      'evaluate_exam_session_eligibility',
      { _exam_session_id: instSession.id, _technology_code: '85', _semester: 1 },
    );
    assert.equal(eligErr, null, `Eligibility evaluation failed: ${eligErr?.message}`);
    assert.ok(eligSummary.eligible >= 1 && eligSummary.ineligible >= 1, 'Expected both eligible and ineligible students');

    const { data: stu1Elig } = await student1Session.client
      .from('exam_eligibility')
      .select('*')
      .eq('exam_session_id', instSession.id);
    assert.equal(stu1Elig?.length, 1, 'Student 1 should read own eligibility/admit card');
    assert.equal(stu1Elig[0].is_eligible, true);
    assert.ok(stu1Elig[0].admit_card_number?.startsWith('ADM-85-S1-'));

    // RLS isolation: student2 (Dept 62) must NOT see student1 eligibility or Dept 85 routines
    const { data: stu2Elig } = await student2Session.client
      .from('exam_eligibility')
      .select('*')
      .eq('exam_session_id', instSession.id);
    assert.equal(stu2Elig?.length ?? 0, 0, 'Cross-student isolation: student2 cannot view student1 eligibility');

    // Override ineligible student 1099 -> provisional Admit Card
    const { data: ineligRow } = await adminSession.client
      .from('exam_eligibility')
      .select('*')
      .eq('exam_session_id', instSession.id)
      .eq('student_id', stuInelig.id)
      .single();
    const { data: overridden, error: ovErr } = await hodSession.client.rpc('override_exam_eligibility', {
      _eligibility_id: ineligRow.id,
      _is_eligible: true,
      _reason: 'Dean permitted supplementary payment deferral',
    });
    assert.equal(ovErr, null, `Override failed: ${ovErr?.message}`);
    assert.equal(overridden.eligibility_status, 'provisional');
    assert.ok(overridden.admit_card_number);

    // Generate semester result batch & verify workflow + unverified publication blockers
    const { data: genBatch, error: genErr } = await hodSession.client.rpc(
      'generate_semester_result_batch',
      { _exam_session_id: instSession.id, _technology_code: '85', _semester: 1 },
    );
    assert.equal(genErr, null, `Result generation failed: ${genErr?.message}`);
    assert.equal(genBatch.passed_students, 1);
    assert.equal(genBatch.referred_students, 1);

    // Verify computed credits/GPA/CGPA/Referred in DB
    const { data: stu1SemRes } = await adminSession.client
      .from('student_semester_results')
      .select('*')
      .eq('result_batch_id', genBatch.id)
      .eq('student_id', stu1Row.id)
      .single();
    // subPractical: 2 cr * 4.00 = 8.0; subTheory: 2 cr * 3.75 = 7.5 => 15.5 / 4 = 3.88
    assert.equal(Number(stu1SemRes.gpa), 3.88, `Expected GPA 3.88, got ${stu1SemRes.gpa}`);
    assert.equal(stu1SemRes.result_status, 'passed');

    const { data: ineligSemRes } = await adminSession.client
      .from('student_semester_results')
      .select('*')
      .eq('result_batch_id', genBatch.id)
      .eq('student_id', stuInelig.id)
      .single();
    assert.equal(ineligSemRes.result_status, 'referred');
    assert.equal(ineligSemRes.referred_subjects.length, 1);

    // Workflow: submit -> request_correction -> recalculate -> hod_verify -> admin_approve
    await teacherSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'submit',
    });
    await hodSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'request_correction',
      _notes: 'Recheck continuous lab totals',
    });
    await hodSession.client.rpc('generate_semester_result_batch', {
      _exam_session_id: instSession.id,
      _technology_code: '85',
      _semester: 1,
    });
    await hodSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'hod_verify',
      _notes: 'Verified by Dept 85 HOD',
    });
    await adminSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'admin_approve',
      _notes: 'Approved by Admin',
    });

    // HARD BLOCK TEST #1: Unverified grading regulation MUST block publication!
    const { error: pubErr1 } = await adminSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'publish',
    });
    assert.ok(
      pubErr1 && pubErr1.message.includes('NOT verified'),
      `Expected regulation verification blocker, got: ${pubErr1?.message}`,
    );

    // Verify regulation, then HARD BLOCK TEST #2: Unverified curriculum blueprint MUST block publication!
    await adminSession.client.rpc('verify_grading_regulation', {
      _regulation_id: unverifiedReg.id,
      _verified: true,
      _notes: 'Verified for Spring 2026 examination cycle',
    });
    const { error: pubErr2 } = await adminSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'publish',
    });
    assert.ok(
      pubErr2 && pubErr2.message.includes('unverified curriculum blueprint'),
      `Expected blueprint verification blocker, got: ${pubErr2?.message}`,
    );

    // Verify curriculum blueprints, recalculate snapshot, re-approve, LOCK, test locked marks guard, then PUBLISH!
    await pgClient.query(
      `UPDATE public.assessment_blueprints SET is_curriculum_verified = true WHERE technology_code = '85' AND semester = 1`,
    );
    await hodSession.client.rpc('generate_semester_result_batch', {
      _exam_session_id: instSession.id,
      _technology_code: '85',
      _semester: 1,
    });
    await hodSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'hod_verify',
    });
    await adminSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'admin_approve',
    });
    await adminSession.client.rpc('transition_semester_result_batch', {
      _batch_id: genBatch.id,
      _action: 'lock',
    });

    // Guard check: attempting to mutate assessment_marks while result batch is locked MUST fail!
    let guardTriggered = false;
    try {
      await pgClient.query(
        `UPDATE public.assessment_marks SET tc_midterm = 1 WHERE student_id = $1 AND subject_id = $2`,
        [stu1Row.id, subTheory.id],
      );
    } catch (lockGuardErr) {
      guardTriggered = lockGuardErr.message.includes('locked or published semester result batch');
    }
    assert.ok(guardTriggered, 'Locked result batch must protect included assessment_marks from silent edits');

    // Notice BEFORE publish, student1 CANNOT see unpublished semester results via RLS
    const { data: beforePubStu } = await student1Session.client
      .from('student_semester_results')
      .select('*')
      .eq('result_batch_id', genBatch.id);
    assert.equal(beforePubStu?.length ?? 0, 0, 'Unpublished results must stay hidden from students');

    // Now publish cleanly!
    const { data: publishedBatch, error: pubErr3 } = await adminSession.client.rpc(
      'transition_semester_result_batch',
      { _batch_id: genBatch.id, _action: 'publish' },
    );
    assert.equal(pubErr3, null, `Publication failed after verification: ${pubErr3?.message}`);
    assert.equal(publishedBatch.is_published, true);
    assert.equal(publishedBatch.workflow_status, 'published');

    // Student 1 now reads published result; Student 2 still sees nothing!
    const { data: afterPubStu1 } = await student1Session.client
      .from('student_semester_results')
      .select('*')
      .eq('result_batch_id', genBatch.id);
    assert.equal(afterPubStu1?.length, 1);
    assert.equal(afterPubStu1[0].result_origin, 'institutional');

    const { data: afterPubStu2 } = await student2Session.client
      .from('student_semester_results')
      .select('*')
      .eq('result_batch_id', genBatch.id);
    assert.equal(afterPubStu2?.length ?? 0, 0, 'Student 2 must never see Student 1 results');

    console.log('3. Running authenticated Playwright E2E checks across Admin, HOD, Teacher, and Student portals...');
    viteServer = await startViteServer(4179);
    browser = await chromium.launch({
      headless: true,
      executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    // --- ADMIN PLAYWRIGHT FLOW ---
    const adminMon = { pageErrors: [], apiErrors: [] };
    const ctxAdmin = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const pageAdmin = await ctxAdmin.newPage();
    attachNetworkMonitors(pageAdmin, adminMon);

    await signInUi(pageAdmin, viteServer.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin');
    await pageAdmin.goto(`${viteServer.url}/examinations`, { waitUntil: 'domcontentloaded' });
    try {
      await pageAdmin.waitForFunction(
        () => document.body.innerText.includes('Spring 2026 Institutional Semester Final'),
        null,
        { timeout: 15000 },
      );
    } catch (waitErr) {
      const urlNow = pageAdmin.url();
      const bodyNow = await pageAdmin.locator('body').innerText();
      console.error('DEBUG timeout on Admin /examinations:', {
        urlNow,
        pageErrors: adminMon.pageErrors,
        apiErrors: adminMon.apiErrors,
        bodySnippet: bodyNow.slice(0, 600),
      });
      throw waitErr;
    }

    // Create Official BTEB Exam Session in UI to prove separation from Institutional Result
    await pageAdmin.locator('[data-testid="new-exam-session-name"]').fill('BTEB Official Board Exam 2026');
    await pageAdmin.locator('[data-testid="new-exam-session-origin"]').click();
    await pageAdmin.getByRole('option', { name: 'Official BTEB Result' }).click();
    await pageAdmin.locator('[data-testid="new-exam-session-start"]').fill('2026-05-01');
    await pageAdmin.locator('[data-testid="new-exam-session-end"]').fill('2026-05-20');
    await pageAdmin.locator('[data-testid="create-exam-session-btn"]').click();
    await pageAdmin.waitForFunction(
      () => document.body.innerText.includes('BTEB Official Board Exam 2026') && document.body.innerText.includes('Official BTEB Result'),
      null,
      { timeout: 15000 },
    );

    // Switch back to Institutional session and inspect Eligibility + Admit Card download + Results + Audit Log + Excel Export
    await pageAdmin.locator('[data-testid="exam-session-select"]').click();
    await pageAdmin.getByRole('option', { name: /Spring 2026 Institutional Semester Final/i }).click();
    await pageAdmin.locator('[data-testid="tab-exam-eligibility"]').click();
    await pageAdmin.waitForFunction(() => document.body.innerText.includes('ADM-85-S1-'), null, { timeout: 15000 });

    const [admitDownload] = await Promise.all([
      pageAdmin.waitForEvent('download'),
      pageAdmin.locator('[data-testid="download-admit-1001"]').click(),
    ]);
    assert.ok(admitDownload.suggestedFilename().endsWith('.pdf'), 'Admit card download must be a PDF');

    await pageAdmin.locator('[data-testid="tab-exam-results"]').click();
    await pageAdmin.waitForFunction(
      () =>
        document.body.innerText.includes('Published') &&
        document.body.innerText.includes('3.88') &&
        document.body.innerText.includes('Result Correction & Audit History'),
      null,
      { timeout: 15000 },
    );

    const [excelDownload] = await Promise.all([
      pageAdmin.waitForEvent('download'),
      pageAdmin.locator('[data-testid="export-result-batch-excel"]').click(),
    ]);
    assert.ok(excelDownload.suggestedFilename().endsWith('.xlsx'), 'Result batch export must be an XLSX file');
    await ctxAdmin.close();

    // --- HOD PLAYWRIGHT FLOW ---
    const hodMon = { pageErrors: [], apiErrors: [] };
    const ctxHod = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageHod = await ctxHod.newPage();
    attachNetworkMonitors(pageHod, hodMon);

    await signInUi(pageHod, viteServer.url, 'hod.exam@daffodil.ac.bd', 'DietHod2026!#', '/hod');
    await pageHod.goto(`${viteServer.url}/examinations?tab=regulations`, { waitUntil: 'domcontentloaded' });
    await pageHod.waitForFunction(
      () => document.body.innerText.includes('Verified') && document.body.innerText.includes('BTEB-CUSTOM-TEMPLATE'),
      null,
      { timeout: 15000 },
    );
    assert.equal(await pageHod.locator('[data-testid="exam-tech-select"]').isDisabled(), true, 'HOD must remain locked to Dept 85');
    await ctxHod.close();

    // --- TEACHER PLAYWRIGHT FLOW ---
    const teacherMon = { pageErrors: [], apiErrors: [] };
    const ctxTeacher = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageTeacher = await ctxTeacher.newPage();
    attachNetworkMonitors(pageTeacher, teacherMon);

    await signInUi(pageTeacher, viteServer.url, 'teacher@daffodil.ac.bd', 'DietTeacher2026!#', '/teacher');
    await pageTeacher.goto(`${viteServer.url}/examinations?tab=marks`, { waitUntil: 'domcontentloaded' });
    await pageTeacher.waitForFunction(
      () => document.body.innerText.includes('Integrated Examination Marks Entry (Zero Duplication)'),
      null,
      { timeout: 15000 },
    );
    await ctxTeacher.close();

    // --- STUDENT 1 & STUDENT 2 ISOLATION FLOW ---
    const stu1Mon = { pageErrors: [], apiErrors: [] };
    const ctxStu1 = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const pageStu1 = await ctxStu1.newPage();
    attachNetworkMonitors(pageStu1, stu1Mon);

    await signInUi(pageStu1, viteServer.url, 'student1@daffodil.ac.bd', 'DietStudent2026!#', '/student');
    await pageStu1.goto(`${viteServer.url}/examinations?tab=eligibility`, { waitUntil: 'domcontentloaded' });
    await pageStu1.waitForFunction(
      () => document.body.innerText.includes('My Examination Eligibility & Admit Card') && document.body.innerText.includes('ADM-85-S1-'),
      null,
      { timeout: 15000 },
    );

    await pageStu1.goto(`${viteServer.url}/result-sheet`, { waitUntil: 'domcontentloaded' });
    await pageStu1.waitForFunction(
      () =>
        document.body.innerText.includes('3.88') &&
        document.body.innerText.includes('Institutional Result') &&
        document.body.innerText.includes('Engineering Drawing'),
      null,
      { timeout: 15000 },
    );
    const [transcriptPdf] = await Promise.all([
      pageStu1.waitForEvent('download'),
      pageStu1.locator('[data-testid="download-transcript-pdf-btn"]').click(),
    ]);
    assert.ok(transcriptPdf.suggestedFilename().endsWith('.pdf'), 'Student transcript download must be a PDF');
    await ctxStu1.close();

    const stu2Mon = { pageErrors: [], apiErrors: [] };
    const ctxStu2 = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageStu2 = await ctxStu2.newPage();
    attachNetworkMonitors(pageStu2, stu2Mon);

    await signInUi(pageStu2, viteServer.url, 'student2@daffodil.ac.bd', 'DietStudent2026!#', '/student');
    await pageStu2.goto(`${viteServer.url}/result-sheet`, { waitUntil: 'domcontentloaded' });
    await pageStu2.waitForFunction(
      () => document.body.innerText.includes('No Examination Results Found'),
      null,
      { timeout: 15000 },
    );
    await ctxStu2.close();

    for (const [label, mon] of [
      ['Admin', adminMon],
      ['HOD', hodMon],
      ['Teacher', teacherMon],
      ['Student1', stu1Mon],
      ['Student2', stu2Mon],
    ]) {
      assert.equal(mon.pageErrors.length, 0, `${label} pageErrors: ${mon.pageErrors.join('; ')}`);
      assert.equal(mon.apiErrors.length, 0, `${label} apiErrors: ${mon.apiErrors.join('; ')}`);
    }

    console.log('✅ All Examination & Result Management DB, RLS, BTEB verification gates, exports, and Playwright E2E tests passed!');
  } finally {
    await browser?.close();
    if (viteServer) viteServer.proc.kill('SIGTERM');
    await pgClient.end();
  }
}

main().catch((err) => {
  console.error('❌ Examination & Result verification failed:', err);
  process.exit(1);
});
