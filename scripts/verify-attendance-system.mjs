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

const pgUrl = process.env.VERIFY_DATABASE_URL || process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
const authUrl = process.env.VERIFY_NEON_AUTH_BASE_URL || process.env.NEON_AUTH_BASE_URL || process.env.VITE_NEON_AUTH_BASE_URL;
const dataApiUrl = process.env.VERIFY_NEON_DATA_API_URL || process.env.NEON_DATA_API_URL || process.env.VITE_NEON_DATA_API_URL;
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

async function signInUi(page, appUrl, email, password, expectedPath) {
  await page.goto(`${appUrl}/auth`, { waitUntil: 'networkidle' });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((u) => u.pathname.startsWith(expectedPath), { timeout: 20000 });
}

function getDateForDayOfWeek(targetDow, weekOffset = 0) {
  const d = new Date();
  const diff = (targetDow - d.getDay() + 7) % 7 + weekOffset * 7;
  d.setDate(d.getDate() + diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function runTests() {
  console.log('=== ATTENDANCE MANAGEMENT DB, RLS, HOD & PLAYWRIGHT SUITE ===');

  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, teacher1, student1, student2');

  // Policy RLS: Student & regular teacher must NOT modify attendance_policies
  const { error: tPolErr } = await teacher1.client
    .from('attendance_policies')
    .insert([{ technology_code: '85', min_attendance_percentage: 10 }]);
  assert.ok(tPolErr, 'Regular teacher must be blocked from creating attendance_policies');

  const { error: sPolErr } = await student1.client
    .from('attendance_policies')
    .insert([{ technology_code: '85', min_attendance_percentage: 10 }]);
  assert.ok(sPolErr, 'Student must be blocked from creating attendance_policies');
  console.log('✓ Attendance policy RLS verified for non-admin/non-HOD users');

  if (process.env.RUN_ISOLATED_ATTENDANCE_TESTS !== '1') {
    console.log('\nSKIPPED isolated routine/attendance mutations (set RUN_ISOLATED_ATTENDANCE_TESTS=1 on isolated branch).');
    console.log('CORE ATTENDANCE RLS CHECKS PASSED!');
    return;
  }

  const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
  await pg.connect();

  let vite = null;
  let browser = null;

  try {
    const todayDateStr = getDateForDayOfWeek(new Date().getDay(), 0);
    const todayDow = new Date().getDay();
    const altDow = (todayDow + 1) % 7;
    const altDateStr = getDateForDayOfWeek(altDow, 0);
    const holidayDateStr = getDateForDayOfWeek((todayDow + 2) % 7, 0);
    const holidayDow = (todayDow + 2) % 7;

    // Ensure todayDow, altDow, holidayDow are temporarily working days for date validation tests
    await pg.query(
      `UPDATE public.academic_working_days SET is_working_day = true WHERE day_of_week IN ($1, $2, $3)`,
      [todayDow, altDow, holidayDow],
    );

    // Provision an ephemeral CST HOD user (tech '85') & an unassigned Teacher user
    const hodEmail = `hod.cst.${Date.now()}@example.com`;
    const hodPass = 'TestHod2026!#';
    const hodSignUp = await fetch(authUrl + '/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify({ email: hodEmail, password: hodPass, name: 'Dr. CST HOD' }),
    });
    assert.ok(hodSignUp.ok);
    const { user: hodUser } = await hodSignUp.json();
    const hodProf = (
      await pg.query(
        `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Dr. CST HOD', 'hod') RETURNING id`,
        [hodUser.id, hodEmail],
      )
    ).rows[0];
    await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'hod'::app_role)`, [hodUser.id]);
    await pg.query(
      `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
       VALUES ($1, $2, 'Computer Science & Technology', '85', 'Chief Instructor', 'hod')`,
      [hodProf.id, `HOD-85-${Date.now()}`],
    );
    const hod = await getAuthSession(hodEmail, hodPass);

    const otherEmail = `other.teacher.${Date.now()}@example.com`;
    const otherPass = 'TestOther2026!#';
    const otherSignUp = await fetch(authUrl + '/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
      body: JSON.stringify({ email: otherEmail, password: otherPass, name: 'Other Faculty' }),
    });
    assert.ok(otherSignUp.ok);
    const { user: otherUser } = await otherSignUp.json();
    const otherProf = (
      await pg.query(
        `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Other Faculty', 'teacher') RETURNING id`,
        [otherUser.id, otherEmail],
      )
    ).rows[0];
    await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'teacher'::app_role)`, [otherUser.id]);
    await pg.query(
      `INSERT INTO public.teachers (profile_id, employee_id, department, department_code, designation, system_role)
       VALUES ($1, $2, 'Civil Technology', '62', 'Lecturer', 'teacher')`,
      [otherProf.id, `T-OTHER-62-${Date.now()}`],
    );
    const otherTeacher = await getAuthSession(otherEmail, otherPass);

    // Fetch existing CST fixture entities (T-101, allocation 21011, Student 1001, Student 1002)
    const t1Row = (await pg.query(`SELECT id FROM public.teachers WHERE employee_id = 'T-101' LIMIT 1`)).rows[0];
    const t1Alloc = (
      await pg.query(
        `SELECT * FROM public.teacher_subject_assignments WHERE teacher_id = $1 AND is_active = true LIMIT 1`,
        [t1Row.id],
      )
    ).rows[0];
    const stu1Row = (await pg.query(`SELECT id FROM public.students WHERE roll_number = '1001' LIMIT 1`)).rows[0];
    const stu2Row = (await pg.query(`SELECT id FROM public.students WHERE roll_number = '1002' LIMIT 1`)).rows[0];

    // Clear pre-existing attendance/routines on isolated test branch cleanly
    await pg.query(`DELETE FROM public.attendance_audit_logs`);
    await pg.query(`DELETE FROM public.attendance`);
    await pg.query(`DELETE FROM public.routines`);

    // Create 2 published routines of the SAME subject on todayDow (Slot 1 & Slot 2),
    // 1 cancelled routine on altDow, and 1 routine on holidayDate + holiday row!
    const { data: routinesCreated, error: rCreateErr } = await admin.client
      .from('routines')
      .insert([
        {
          teacher_assignment_id: t1Alloc.id,
          technology_code: '85',
          semester: 1,
          batch_id: '2026',
          batch_uuid: t1Alloc.batch_id,
          session_id: t1Alloc.session_id,
          subject_id: t1Alloc.subject_id,
          teacher_id: t1Row.id,
          day_of_week: todayDow,
          start_time: '09:00',
          end_time: '09:45',
          room_number: 'CST-Lab-A',
          class_type: 'practical',
          status: 'published',
        },
        {
          teacher_assignment_id: t1Alloc.id,
          technology_code: '85',
          semester: 1,
          batch_id: '2026',
          batch_uuid: t1Alloc.batch_id,
          session_id: t1Alloc.session_id,
          subject_id: t1Alloc.subject_id,
          teacher_id: t1Row.id,
          day_of_week: todayDow,
          start_time: '11:30',
          end_time: '12:15',
          room_number: 'CST-Lab-A',
          class_type: 'practical',
          status: 'published',
        },
        {
          teacher_assignment_id: t1Alloc.id,
          technology_code: '85',
          semester: 1,
          batch_id: '2026',
          batch_uuid: t1Alloc.batch_id,
          session_id: t1Alloc.session_id,
          subject_id: t1Alloc.subject_id,
          teacher_id: t1Row.id,
          day_of_week: altDow,
          start_time: '09:00',
          end_time: '09:45',
          room_number: 'CST-Lab-Cancelled',
          class_type: 'practical',
          status: 'cancelled',
          cancellation_reason: 'Faculty workshop',
        },
        {
          teacher_assignment_id: t1Alloc.id,
          technology_code: '85',
          semester: 1,
          batch_id: '2026',
          batch_uuid: t1Alloc.batch_id,
          session_id: t1Alloc.session_id,
          subject_id: t1Alloc.subject_id,
          teacher_id: t1Row.id,
          day_of_week: holidayDow,
          start_time: '09:00',
          end_time: '09:45',
          room_number: 'CST-Lab-Hol',
          class_type: 'practical',
          status: 'published',
        },
      ])
      .select();
    assert.ifError(rCreateErr);
    const [slot1, slot2, cancelledSlot, holidaySlot] = routinesCreated;

    await admin.client
      .from('academic_holidays')
      .insert([{ holiday_date: holidayDateStr, title: 'National Holiday Test', holiday_type: 'public' }]);
    console.log('✓ Test routines (2 same-day slots, 1 cancelled, 1 holiday) provisioned');

    // 1. DB Validation Checks: cancelled class, holiday, wrong day, unenrolled student, unauthorized user
    const cancelRpc = await teacher1.client.rpc('submit_class_attendance', {
      _routine_id: cancelledSlot.id,
      _date: altDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'present' }],
      _allow_update: false,
    });
    assert.ok(cancelRpc.error, 'Attendance on cancelled class must fail');
    assert.match(cancelRpc.error.message, /cancelled class/i);

    const holidayRpc = await teacher1.client.rpc('submit_class_attendance', {
      _routine_id: holidaySlot.id,
      _date: holidayDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'present' }],
      _allow_update: false,
    });
    assert.ok(holidayRpc.error, 'Attendance on academic holiday must fail');
    assert.match(holidayRpc.error.message, /holiday/i);

    const wrongDayRpc = await teacher1.client.rpc('submit_class_attendance', {
      _routine_id: slot1.id,
      _date: altDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'present' }],
      _allow_update: false,
    });
    assert.ok(wrongDayRpc.error, 'Attendance on wrong day-of-week must fail');
    assert.match(wrongDayRpc.error.message, /does not match scheduled class day/i);

    const unenrolledRpc = await admin.client.rpc('submit_class_attendance', {
      _routine_id: slot1.id,
      _date: todayDateStr,
      _entries: [{ student_id: stu2Row.id, status: 'present' }],
      _allow_update: false,
    });
    assert.ok(unenrolledRpc.error, 'Non-enrolled Student 2 (Tech 62) must be rejected from Tech 85 routine attendance');
    assert.match(unenrolledRpc.error.message, /not actively enrolled/i);

    const unauthTeacherRpc = await otherTeacher.client.rpc('submit_class_attendance', {
      _routine_id: slot1.id,
      _date: todayDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'present' }],
      _allow_update: false,
    });
    assert.ok(unauthTeacherRpc.error, 'Unassigned teacher must be rejected by submit_class_attendance');

    const studentRpc = await student1.client.rpc('submit_class_attendance', {
      _routine_id: slot1.id,
      _date: todayDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'present' }],
      _allow_update: false,
    });
    assert.ok(studentRpc.error, 'Student must be rejected by submit_class_attendance');
    console.log('✓ Cancelled class, holiday, wrong-day, unenrolled-student & unauthorized RPC blocks verified');

    // 2. Duplicate prevention + Multi-class same day + Correction + Audit history check via RPC
    const firstSubmit = await teacher1.client.rpc('submit_class_attendance', {
      _routine_id: slot1.id,
      _date: todayDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'present', remarks: 'On time' }],
      _correction_reason: 'Initial attendance',
      _allow_update: false,
    });
    assert.ifError(firstSubmit.error);
    assert.equal(firstSubmit.data.created_count, 1);

    // Duplicate non-correction attempt must fail
    const dupAttempt = await teacher1.client.rpc('submit_class_attendance', {
      _routine_id: slot1.id,
      _date: todayDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'absent' }],
      _allow_update: false,
    });
    assert.ok(dupAttempt.error, 'Duplicate attendance submission without correction mode must fail');
    assert.match(dupAttempt.error.message, /already submitted/i);

    // Second routine of the SAME subject on the SAME day succeeds!
    const secondSlotSubmit = await teacher1.client.rpc('submit_class_attendance', {
      _routine_id: slot2.id,
      _date: todayDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'absent' }],
      _allow_update: false,
    });
    assert.ifError(secondSlotSubmit.error);
    assert.equal(secondSlotSubmit.data.created_count, 1);

    // Correction on Slot 2 -> updates status to 'excused' & creates 'corrected' audit entry!
    const correctRpc = await teacher1.client.rpc('submit_class_attendance', {
      _routine_id: slot2.id,
      _date: todayDateStr,
      _entries: [{ student_id: stu1Row.id, status: 'excused', remarks: 'Medical leave' }],
      _correction_reason: 'Doctor note verified',
      _allow_update: true,
    });
    assert.ifError(correctRpc.error);
    assert.equal(correctRpc.data.corrected_count, 1);

    // HOD scoping check: sees Tech 85 attendance & audit logs, sees 0 Tech 62 students
    const { data: hodStudents } = await hod.client.from('students').select('roll_number');
    assert.deepEqual(hodStudents.map((s) => s.roll_number), ['1001']);

    const { data: hodAudits } = await hod.client
      .from('attendance_audit_logs')
      .select('action, previous_status, new_status, reason')
      .order('changed_at', { ascending: true });
    assert.ok(hodAudits.some((l) => l.action === 'created' && l.new_status === 'present'));
    assert.ok(
      hodAudits.some(
        (l) => l.action === 'corrected' && l.previous_status === 'absent' && l.new_status === 'excused' && l.reason === 'Doctor note verified',
      ),
    );
    console.log('✓ Multi-slot same-day attendance, duplicate rejection, atomic corrections, audit trail & HOD RLS verified');

    // Clear test attendance before Playwright E2E so Teacher tests fresh UI submission!
    await pg.query(`DELETE FROM public.attendance`);
    await pg.query(`DELETE FROM public.attendance_audit_logs`);

    // 3. Playwright E2E Multi-Portal Verification (Teacher, Student 1, HOD, Admin)
    vite = await startViteServer(4179);
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

    const teacherCtx = await browser.newContext({ acceptDownloads: true });
    const studentCtx = await browser.newContext();
    const hodCtx = await browser.newContext();
    const adminCtx = await browser.newContext();

    const teacherPage = await teacherCtx.newPage();
    const studentPage = await studentCtx.newPage();
    const hodPage = await hodCtx.newPage();
    const adminPage = await adminCtx.newPage();

    // Sign in all 4 portals concurrently
    await Promise.all([
      signInUi(teacherPage, vite.url, 'teacher@daffodil.ac.bd', 'DietTeacher2026!#', '/teacher'),
      signInUi(studentPage, vite.url, 'student1@daffodil.ac.bd', 'DietStudent2026!#', '/student'),
      signInUi(hodPage, vite.url, hodEmail, hodPass, '/hod'),
      signInUi(adminPage, vite.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin'),
    ]);

    // Teacher opens /attendance, submits Slot 1 as Present, then Slot 2 (same day!) as Absent, then corrects Slot 2 to Late
    await teacherPage.goto(`${vite.url}/attendance`, { waitUntil: 'networkidle' });
    await teacherPage.getByText('1001').first().waitFor({ state: 'visible', timeout: 15000 });
    await teacherPage.getByRole('button', { name: /All Present/i }).click();
    await teacherPage.getByRole('button', { name: /Save Attendance/i }).click();
    await teacherPage.getByText(/Attendance submitted atomically/i).first().waitFor({ state: 'visible', timeout: 10000 });

    // Switch to Slot 2 (11:30 AM) of same subject on same day
    const slotTrigger = teacherPage.locator('button[role="combobox"]').filter({ hasText: /09:00 AM|21011/i }).last();
    await slotTrigger.click();
    await teacherPage.locator('[role="option"]').filter({ hasText: /11:30 AM/i }).first().click();
    await teacherPage.getByRole('button', { name: /All Absent/i }).click();
    await teacherPage.getByRole('button', { name: /Save Attendance/i }).click();

    // Duplicate lock check: Save Attendance button should now be replaced by Submitted + Enable Corrections
    await teacherPage.getByRole('button', { name: /Enable Corrections/i }).waitFor({ state: 'visible', timeout: 15000 });
    await teacherPage.getByRole('button', { name: /Enable Corrections/i }).click();
    await teacherPage.getByPlaceholder(/Correction reason/i).fill('Late bus arrival');
    await teacherPage.getByRole('button', { name: /All Late/i }).click();
    await teacherPage.getByRole('button', { name: /Save Corrections/i }).click();
    await teacherPage.getByText(/Correction saved/i).first().waitFor({ state: 'visible', timeout: 10000 });
    console.log('✓ Playwright Teacher multi-slot attendance + duplicate lock + correction with reason passed');

    // Reports & PDF/Excel Export check on /attendance
    await teacherPage.getByRole('tab', { name: /Reports & Exports/i }).click();
    await teacherPage.getByText('100.0%').first().waitFor({ state: 'visible', timeout: 15000 });
    const [pdfDownload] = await Promise.all([
      teacherPage.waitForEvent('download'),
      teacherPage.getByRole('button', { name: /Export PDF/i }).click(),
    ]);
    assert.ok(pdfDownload.suggestedFilename().endsWith('.pdf'));

    const [xlsDownload] = await Promise.all([
      teacherPage.waitForEvent('download'),
      teacherPage.getByRole('button', { name: /Export Excel/i }).click(),
    ]);
    assert.ok(xlsDownload.suggestedFilename().endsWith('.xlsx'));

    // Audit History Tab check
    await teacherPage.getByRole('tab', { name: /Audit History/i }).click();
    await teacherPage.getByText('Late bus arrival').first().waitFor({ state: 'visible', timeout: 10000 });
    console.log('✓ Playwright Reports (PDF & Excel exports) and Audit History verified');

    // Cross-Portal Synchronization Checks: Student, HOD, Teacher Dashboard, Admin Portal
    await studentPage.bringToFront();
    await studentPage.getByRole('tab', { name: 'Attendance' }).click();
    await studentPage.getByText(/100\.0%\s*Eligible/i).first().waitFor({ state: 'visible', timeout: 25000 });

    await hodPage.bringToFront();
    await hodPage.getByText('100.0%').first().waitFor({ state: 'visible', timeout: 25000 });
    await hodPage.getByText('Late bus arrival').first().waitFor({ state: 'visible', timeout: 25000 });

    await teacherPage.goto(`${vite.url}/teacher`, { waitUntil: 'networkidle' });
    await teacherPage.getByText('100%').first().waitFor({ state: 'visible', timeout: 25000 });

    await adminPage.bringToFront();
    await adminPage.getByText('Attendance (100%)').first().waitFor({ state: 'visible', timeout: 25000 });

    // Admin updates policy: disable Count Late as Present -> Student & HOD portals drop to 50.0% Below 80%!
    await adminPage.goto(`${vite.url}/attendance`, { waitUntil: 'networkidle' });
    await adminPage.getByRole('tab', { name: /Attendance Policy/i }).click();
    const lateSwitch = adminPage.locator('button[role="switch"]').first();
    await lateSwitch.click();
    await adminPage.getByRole('button', { name: /Save Policy/i }).click();
    await adminPage.getByText(/policy updated across portals/i).first().waitFor({ state: 'visible', timeout: 10000 });

    await studentPage.bringToFront();
    await studentPage.getByText(/50\.0%\s*Below 80%/i).first().waitFor({ state: 'visible', timeout: 25000 });

    await hodPage.bringToFront();
    await hodPage.getByText(/50\.0%\s*Below 80%/i).first().waitFor({ state: 'visible', timeout: 25000 });
    console.log('✓ Live attendance & policy synchronization verified across Teacher, Student, HOD & Admin portals');

    console.log('\nALL ATTENDANCE MANAGEMENT DB, RLS, HOD & PLAYWRIGHT CHECKS PASSED!');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (vite?.proc) vite.proc.kill('SIGTERM');
    await pg.end();
  }
}

runTests().catch((err) => {
  console.error('\nATTENDANCE TEST FAILED:', err);
  process.exit(1);
});
