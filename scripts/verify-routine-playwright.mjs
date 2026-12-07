import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright';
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

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const AUTH_URL =
  process.env.VERIFY_NEON_AUTH_BASE_URL ||
  process.env.NEON_AUTH_BASE_URL ||
  process.env.VITE_NEON_AUTH_BASE_URL;
const DATA_API_URL =
  process.env.VERIFY_NEON_DATA_API_URL ||
  process.env.NEON_DATA_API_URL ||
  process.env.VITE_NEON_DATA_API_URL;
const ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'neon-data-api';
const BASE_DATA_URL = DATA_API_URL.replace(/\/rest\/v1\/?$/, '');

async function startViteServer(port) {
  const proc = spawn(
    'npx',
    ['vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      env: {
        ...process.env,
        VITE_NEON_AUTH_BASE_URL: AUTH_URL,
        VITE_NEON_DATA_API_URL: DATA_API_URL,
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
    } catch {
      // Wait for dev server boot
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  proc.kill('SIGTERM');
  throw new Error('Timed out waiting for Vite server to start');
}

async function getAdminClient() {
  const signinRes = await fetch(`${AUTH_URL}/sign-in/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
    body: JSON.stringify({ email: 'admin@daffodil.ac.bd', password: 'DietAdmin2026!#' }),
  });
  if (!signinRes.ok) throw new Error(`Admin auth failed: ${signinRes.status}`);
  const cookies = signinRes.headers.getSetCookie
    ? signinRes.headers.getSetCookie()
    : [signinRes.headers.get('set-cookie')];
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');
  const tokenRes = await fetch(`${AUTH_URL}/token`, {
    headers: { Cookie: cookieHeader, Origin: 'http://localhost:8080' },
  });
  const { token } = await tokenRes.json();
  return createClient(BASE_DATA_URL, token || ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

async function signInUi(page, appUrl, email, password, expectedPath) {
  await page.goto(`${appUrl}/auth`, { waitUntil: 'networkidle' });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.locator('form button[type="submit"]').click();
  await page.waitForURL((u) => u.pathname.startsWith(expectedPath), { timeout: 20000 });
}

function computeFutureSlotsForToday() {
  const now = new Date();
  const curHour = now.getHours();
  // Choose two non-overlapping 45-min slots strictly in the future today (or late evening)
  let s1Hour = Math.max(14, curHour + 1);
  if (s1Hour > 21) s1Hour = 21;
  const s2Hour = Math.min(22, s1Hour + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    dayIndex: now.getDay(),
    dayNames: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    slot1: { start: `${pad(s1Hour)}:00`, end: `${pad(s1Hour)}:45`, room: 'Lab-PW-101' },
    slot2: { start: `${pad(s2Hour)}:00`, end: `${pad(s2Hour)}:45`, room: 'Lab-PW-102' },
    conflictRoom: 'Lab-PW-CONFLICT',
  };
}

async function selectRadixOption(page, triggerLocator, optionMatcher) {
  await triggerLocator.click();
  const opt = page.locator('[role="option"]').filter({ hasText: optionMatcher }).first();
  await opt.waitFor({ state: 'visible', timeout: 10000 });
  await opt.click();
}

async function runPlaywrightSuite() {
  console.log('=== PLAYWRIGHT E2E CLASS ROUTINE & RLS SUITE ===');
  const adminClient = await getAdminClient();
  const createdRoutineIds = [];
  let toggledWorkingDay = null;

  let vite = null;
  let browser = null;

  try {
    const appUrl = process.env.APP_URL || (vite = await startViteServer(4177)).url;
    console.log(`✓ App ready at ${appUrl} (Neon Data API: ${DATA_API_URL})`);

    const timing = computeFutureSlotsForToday();
    const todayDayName = timing.dayNames[timing.dayIndex];

    // Ensure today is temporarily configured as working if Playwright runs on Fri/Sat
    const { data: wdRow } = await adminClient
      .from('academic_working_days')
      .select('*')
      .eq('day_of_week', timing.dayIndex)
      .single();
    if (wdRow && !wdRow.is_working_day) {
      toggledWorkingDay = timing.dayIndex;
      await adminClient
        .from('academic_working_days')
        .update({ is_working_day: true })
        .eq('day_of_week', timing.dayIndex);
    }

    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
    });

    const adminCtx = await browser.newContext();
    const teacherCtx = await browser.newContext();
    const student1Ctx = await browser.newContext();
    const student2Ctx = await browser.newContext();

    const adminPage = await adminCtx.newPage();
    const teacherPage = await teacherCtx.newPage();
    const student1Page = await student1Ctx.newPage();
    const student2Page = await student2Ctx.newPage();

    // 1. Admin signs in and opens /routine
    await signInUi(adminPage, appUrl, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin');
    await adminPage.goto(`${appUrl}/routine`, { waitUntil: 'networkidle' });
    await adminPage.getByRole('button', { name: /Add Class Slot/i }).waitFor({ state: 'visible', timeout: 15000 });
    await adminPage.waitForTimeout(800);

    // Helper to open dialog and fill class slot
    const fillAndSubmitSlot = async ({ start, end, room, statusLabel }) => {
      const addBtn = adminPage.getByRole('button', { name: /Add Class Slot/i });
      await addBtn.click();
      const dialog = adminPage.getByRole('dialog');
      await dialog.waitFor({ state: 'visible' });

      const triggers = dialog.locator('button[role="combobox"]');
      // [0] Active Teacher Allocation *, [1] Class Type *, [2] Section, [3] Working Day *, [4] Period Preset, [5] Schedule Status
      await selectRadixOption(adminPage, triggers.nth(0), /21011/);
      await selectRadixOption(adminPage, triggers.nth(3), new RegExp(`^${todayDayName}`, 'i'));

      const timeInputs = dialog.locator('input[type="time"]');
      await timeInputs.nth(0).fill(start);
      await timeInputs.nth(1).fill(end);

      await dialog.getByPlaceholder(/Lab-302/i).fill(room);
      await selectRadixOption(adminPage, triggers.nth(5), new RegExp(`^${statusLabel}$`, 'i'));

      await dialog.getByRole('button', { name: /Save Slot/i }).click();
    };

    // 2. Admin creates Slot 1 & Slot 2 (Published) via UI
    await fillAndSubmitSlot({ ...timing.slot1, statusLabel: 'Published' });
    await adminPage.getByRole('dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await adminPage.getByText(timing.slot1.room).first().waitFor({ state: 'visible', timeout: 10000 });

    await fillAndSubmitSlot({ ...timing.slot2, statusLabel: 'Published' });
    await adminPage.getByRole('dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await adminPage.getByText(timing.slot2.room).first().waitFor({ state: 'visible', timeout: 10000 });

    const { data: insertedRows } = await adminClient
      .from('routines')
      .select('id, room_number, status')
      .in('room_number', [timing.slot1.room, timing.slot2.room]);
    assert.equal(insertedRows.length, 2, 'Two routine slots should be persisted by Admin UI');
    for (const r of insertedRows) createdRoutineIds.push(r.id);

    const todayCard = adminPage.locator('.glass-card').filter({ hasText: todayDayName }).first();
    assert.ok(
      await todayCard.getByText('2 Class(es)').isVisible(),
      'Admin Weekly View active count badge should show 2 Class(es)',
    );
    console.log('✓ Admin scheduled two published slots via UI (active count: 2 Class(es))');

    // 3. Verify Schedule Conflict Prevention in Admin UI
    await fillAndSubmitSlot({
      start: timing.slot1.start,
      end: timing.slot1.end,
      room: timing.conflictRoom,
      statusLabel: 'Published',
    });
    await adminPage.getByText(/conflict/i).first().waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(
      await adminPage.getByRole('dialog').isVisible(),
      true,
      'Dialog must stay open when conflict is rejected',
    );
    await adminPage.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await adminPage.getByRole('dialog').waitFor({ state: 'hidden' });

    const { data: conflictCheck } = await adminClient
      .from('routines')
      .select('id')
      .eq('room_number', timing.conflictRoom);
    assert.equal(conflictCheck.length, 0, 'Conflicting slot must NOT be saved in Neon DB');
    console.log('✓ UI schedule conflict prevention verified (error toast shown & DB untouched)');

    // 4. Verify Teacher Dashboard (Today's Classes & Upcoming Classes) BEFORE cancellation
    await signInUi(teacherPage, appUrl, 'teacher@daffodil.ac.bd', 'DietTeacher2026!#', '/teacher');
    await teacherPage.getByText(timing.slot1.room).first().waitFor({ state: 'visible', timeout: 15000 });
    await teacherPage.getByText('2 scheduled classes').waitFor({ state: 'visible', timeout: 10000 });

    const upcomingCardTeacher = teacherPage
      .locator('.surface-card')
      .filter({ hasText: 'Upcoming Classes' })
      .first();
    assert.ok(await upcomingCardTeacher.getByText(timing.slot1.room).isVisible());
    assert.ok(await upcomingCardTeacher.getByText(timing.slot2.room).isVisible());
    console.log('✓ Teacher Dashboard shows 2 active Today + Upcoming classes before cancellation');

    // 5. Verify Student 1 Routine displays assigned Teacher Name + Active Counts
    await signInUi(student1Page, appUrl, 'student1@daffodil.ac.bd', 'DietStudent2026!#', '/student');
    await student1Page.getByRole('tab', { name: 'Routine' }).click();
    await student1Page.getByText(timing.slot1.room).first().waitFor({ state: 'visible', timeout: 15000 });
    await student1Page.getByText('Engr. Tashin Khan (Teacher)').first().waitFor({ state: 'visible', timeout: 10000 });

    await student1Page.getByRole('tab', { name: 'Full Week' }).click();
    await student1Page.getByText('(2 classes)').first().waitFor({ state: 'visible', timeout: 10000 });
    await student1Page.getByText('Engr. Tashin Khan (Teacher)').first().waitFor({ state: 'visible', timeout: 10000 });
    console.log('✓ Student Routine displays assigned teacher name ("Engr. Tashin Khan (Teacher)") & active count (2 classes)');

    // 6. Verify Student 2 (other technology) CANNOT see Tech 85 routines
    await signInUi(student2Page, appUrl, 'student2@daffodil.ac.bd', 'DietStudent2026!#', '/student');
    await student2Page.getByRole('tab', { name: 'Routine' }).click();
    await student2Page.waitForTimeout(1000);
    assert.equal(await student2Page.getByText(timing.slot1.room).count(), 0);
    assert.equal(await student2Page.getByText(timing.slot2.room).count(), 0);
    console.log('✓ Unenrolled Student 2 (Tech 62) sees 0 Tech 85 classes');

    // 7. Verify Unauthorized UI/Route & Mutation Blocking for Teacher & Student
    await teacherPage.goto(`${appUrl}/routine`, { waitUntil: 'networkidle' });
    await teacherPage.getByText(timing.slot1.room).first().waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await teacherPage.getByRole('button', { name: /Add Class Slot/i }).count(), 0);
    assert.equal(await teacherPage.locator('button[title="Cancel Class"]').count(), 0);
    assert.equal(await teacherPage.getByRole('tab', { name: /Working Days/i }).count(), 0);

    await teacherPage.goto(`${appUrl}/admin`, { waitUntil: 'networkidle' });
    await teacherPage.waitForURL((u) => !u.pathname.startsWith('/admin'), { timeout: 10000 });

    await student1Page.goto(`${appUrl}/routine`, { waitUntil: 'networkidle' });
    await student1Page.getByText(timing.slot1.room).first().waitFor({ state: 'visible', timeout: 10000 });
    await student1Page.getByText('Engr. Tashin Khan (Teacher)').first().waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await student1Page.getByRole('button', { name: /Add Class Slot/i }).count(), 0);
    assert.equal(await student1Page.locator('button[title="Cancel Class"]').count(), 0);

    await student1Page.goto(`${appUrl}/admin`, { waitUntil: 'networkidle' });
    await student1Page.waitForURL((u) => !u.pathname.startsWith('/admin'), { timeout: 10000 });
    console.log('✓ Unauthorized route access & admin routine actions blocked for Teacher & Student');

    // Navigate Teacher & Student back to their dashboards for synchronization check
    await teacherPage.goto(`${appUrl}/teacher`, { waitUntil: 'networkidle' });
    await teacherPage.getByText('2 scheduled classes').waitFor({ state: 'visible', timeout: 10000 });
    await student1Page.goto(`${appUrl}/student`, { waitUntil: 'networkidle' });
    await student1Page.getByRole('tab', { name: 'Routine' }).click();
    await student1Page.getByText(timing.slot1.room).first().waitFor({ state: 'visible', timeout: 10000 });

    // 8. Admin cancels Slot 1 via UI -> verify counts & Today/Upcoming exclusion + Sync!
    const slot1AdminCard = adminPage
      .locator('.glass-card')
      .filter({ hasText: todayDayName })
      .locator('div')
      .filter({ hasText: timing.slot1.room })
      .locator('button[title="Cancel Class"]')
      .first();
    await slot1AdminCard.click();

    const cancelDialog = adminPage.getByRole('dialog');
    await cancelDialog.waitFor({ state: 'visible' });
    await cancelDialog.getByPlaceholder(/Lab maintenance/i).fill('PW Lab Equipment Maintenance');
    await cancelDialog.getByRole('button', { name: /Confirm Cancel/i }).click();
    await cancelDialog.waitFor({ state: 'hidden', timeout: 10000 });

    // Admin Weekly View count badge excludes cancelled class -> '1 Class(es)'
    await todayCard.getByText('1 Class(es)').waitFor({ state: 'visible', timeout: 10000 });
    await todayCard.getByText('PW Lab Equipment Maintenance').waitFor({ state: 'visible', timeout: 10000 });

    // Admin Daily View ("Today's Schedule") excludes cancelled Slot 1 completely
    await adminPage.getByRole('tab', { name: 'Daily View' }).click();
    await adminPage.getByText(`Today's Schedule (${todayDayName})`).waitFor({ state: 'visible' });
    await adminPage.getByText(timing.slot2.room).first().waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await adminPage.getByText('PW Lab Equipment Maintenance').count(), 0);
    console.log('✓ Admin Weekly count updated to 1 Class(es) & Daily View excludes cancelled slot');

    // Verify Teacher Dashboard synchronization (bring focus + await live sync poll/WS)
    await teacherPage.bringToFront();
    await teacherPage.getByText('1 scheduled class').waitFor({ state: 'visible', timeout: 20000 });

    const todayCardTeacher = teacherPage.locator('.surface-card').filter({ hasText: "Today's Classes" }).first();
    assert.equal(
      await todayCardTeacher.getByText(timing.slot1.room).count(),
      0,
      'Cancelled class must be excluded from Teacher Today Classes',
    );
    assert.equal(
      await upcomingCardTeacher.getByText(timing.slot1.room).count(),
      0,
      'Cancelled class must be excluded from Teacher Upcoming Classes',
    );
    assert.ok(await upcomingCardTeacher.getByText(timing.slot2.room).isVisible());
    console.log('✓ Teacher Dashboard synchronized & excluded cancelled class from active count, Today & Upcoming');

    // Verify Student Routine synchronization
    await student1Page.bringToFront();
    await student1Page.getByRole('tab', { name: 'Today' }).click();
    const studentTodayPanel = student1Page.locator('[role="tabpanel"][data-state="active"]').last();
    await studentTodayPanel.getByText(timing.slot1.room).waitFor({ state: 'detached', timeout: 20000 });
    await studentTodayPanel.getByText(timing.slot2.room).first().waitFor({ state: 'visible', timeout: 10000 });
    assert.ok(await studentTodayPanel.getByText('Engr. Tashin Khan (Teacher)').first().isVisible());

    await student1Page.getByRole('tab', { name: 'Full Week' }).click();
    await student1Page.getByText('(1 class)').first().waitFor({ state: 'visible', timeout: 10000 });
    await student1Page.getByText('PW Lab Equipment Maintenance').first().waitFor({ state: 'visible', timeout: 10000 });
    await student1Page.getByText('Engr. Tashin Khan (Teacher)').first().waitFor({ state: 'visible', timeout: 10000 });
    console.log('✓ Student Routine synchronized: Today excludes cancelled, Full Week count is (1 class) with Teacher Name');

    console.log('\nALL PLAYWRIGHT E2E CLASS ROUTINE & RLS CHECKS PASSED!');
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (vite?.proc) {
      vite.proc.kill('SIGTERM');
    }
    if (createdRoutineIds.length > 0) {
      await adminClient.from('routines').delete().in('id', createdRoutineIds);
    }
    if (toggledWorkingDay !== null) {
      await adminClient
        .from('academic_working_days')
        .update({ is_working_day: false })
        .eq('day_of_week', toggledWorkingDay);
    }
  }
}

runPlaywrightSuite().catch((err) => {
  console.error('\nPLAYWRIGHT SUITE FAILED:', err);
  process.exit(1);
});
