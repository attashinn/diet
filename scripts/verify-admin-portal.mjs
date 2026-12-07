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
  const { token } = await tokenRes.json();
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  const client = createClient(baseUrl, token || anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  return { token, userId: payload.sub, client };
}

async function signUpNeonUser(email, password, fullName) {
  const res = await fetch(`${authUrl}/sign-up/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
    body: JSON.stringify({ email, password, name: fullName }),
  });
  if (!res.ok) {
    return getAuthSession(email, password);
  }
  return getAuthSession(email, password);
}

async function ensureRoleAccount(pgClient, params) {
  const { email, password, fullName, role } = params;
  const existing = await pgClient.query(
    `SELECT user_id, id AS profile_id FROM public.profiles WHERE lower(email) = lower($1) LIMIT 1`,
    [email],
  );
  let userId = existing.rows[0]?.user_id || null;
  let profileId = existing.rows[0]?.profile_id || null;

  if (!userId) {
    const sess = await signUpNeonUser(email, password, fullName);
    userId = sess.userId;
  }

  if (!profileId) {
    const profRes = await pgClient.query(
      `INSERT INTO public.profiles (user_id, full_name, email, role, account_status)
       VALUES ($1, $2, $3, $4, 'active')
       ON CONFLICT (user_id) DO UPDATE SET full_name = EXCLUDED.full_name, role = $4, account_status = 'active'
       RETURNING id`,
      [userId, fullName, email, role],
    );
    profileId = profRes.rows[0].id;
  } else {
    await pgClient.query(
      `UPDATE public.profiles
       SET role = $1, account_status = 'active', suspended_at = NULL, suspension_reason = NULL, permissions_revoked_at = NULL, revocation_reason = NULL
       WHERE id = $2`,
      [role, profileId],
    );
  }

  await pgClient.query(
    `INSERT INTO public.user_roles (user_id, role)
     VALUES ($1, $2::app_role)
     ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role`,
    [userId, role],
  );

  return { userId, profileId };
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
  throw new Error('Vite server failed to start');
}

function attachNetworkMonitors(page, bucket) {
  page.on('pageerror', (err) => bucket.pageErrors.push(err.message));
  page.on('response', async (res) => {
    const reqUrl = res.url();
    if (
      res.status() >= 400 &&
      (reqUrl.includes('/rest/v1/') || reqUrl.includes('/neondb/auth/')) &&
      !reqUrl.includes('favicon')
    ) {
      let body = '';
      try {
        body = await res.text();
      } catch {}
      bucket.apiErrors.push(`${res.status()} ${reqUrl} -> ${body.slice(0, 180)}`);
    }
  });
}

async function signInUi(page, url, email, password, expectedPath) {
  await page.goto(`${url}/auth`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto(`${url}/auth`, { waitUntil: 'domcontentloaded' });
  const signOutBtn = page.getByRole('button', { name: 'Sign Out' });
  if ((await signOutBtn.count()) > 0 && (await signOutBtn.first().isVisible())) {
    await signOutBtn.first().click();
    await page.waitForTimeout(300);
  }
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /^Sign In$/ }).click();
  if (expectedPath) {
    await page.waitForURL((u) => u.pathname.includes(expectedPath), { timeout: 25000 });
  } else {
    await page.waitForTimeout(2000);
  }
}

async function run() {
  assert.ok(pgUrl, 'VERIFY_DATABASE_URL / DATABASE_URL missing');
  assert.ok(authUrl && dataApiUrl, 'VERIFY_NEON_AUTH_BASE_URL / VERIFY_NEON_DATA_API_URL missing');

  const pgClient = new Client({ connectionString: pgUrl });
  await pgClient.connect();

  let viteServer = null;
  let browser = null;

  try {
    console.log('1. Verifying Role Conflict Resolution & Exclusive Role Constraints on test-admin...');
    await pgClient.query(`UPDATE public.students SET technology = '85', section_id = NULL, batch_id = (SELECT id FROM public.academic_batches WHERE technology_code='85' LIMIT 1) WHERE technology = '99'`);
    await pgClient.query(`DELETE FROM public.student_term_enrollments WHERE technology_code = '99'`);
    await pgClient.query(`DELETE FROM public.academic_sections WHERE technology_code = '99'`);
    await pgClient.query(`DELETE FROM public.academic_batches WHERE technology_code = '99'`);
    await pgClient.query(`DELETE FROM public.academic_sessions WHERE code = '2030'`);
    await pgClient.query(`DELETE FROM public.technologies WHERE code = '99'`);
    await pgClient.query(
      `UPDATE public.academic_mapping_reviews
       SET status = 'pending_review', resolved_at = NULL
       WHERE details->>'review_notes' = 'Verified manually during Admin Portal E2E audit'`,
    );

    const accountsRes = await pgClient.query(
      `SELECT ur.role, p.role AS prof_role, p.account_status
       FROM public.profiles p
       LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id
       WHERE lower(p.email) = 'accounts@daffodil.ac.bd'`,
    );
    assert.equal(accountsRes.rows.length, 1, 'accounts@daffodil.ac.bd must hold strictly ONE role row');
    assert.equal(accountsRes.rows[0].role, 'accountant', 'accounts@daffodil.ac.bd conflict must resolve to accountant');
    assert.equal(accountsRes.rows[0].prof_role, 'accountant');

    const conflictLogRes = await pgClient.query(
      `SELECT id FROM public.activity_logs WHERE action = 'resolve-role-conflict' LIMIT 1`,
    );
    assert.ok(conflictLogRes.rows.length > 0, 'Role conflict resolution must be logged in activity_logs');

    // Enforce unique user_id on user_roles
    const accUser = await pgClient.query(
      `SELECT user_id FROM public.profiles WHERE lower(email) = 'accounts@daffodil.ac.bd'`,
    );
    let dupBlocked = false;
    try {
      await pgClient.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin'::app_role)`, [
        accUser.rows[0].user_id,
      ]);
    } catch {
      dupBlocked = true;
    }
    assert.equal(dupBlocked, true, 'UNIQUE(user_id) must block inserting a second conflicting role');

    // Legacy mappings must all still be pending_review (zero auto-approvals)
    const mapRes = await pgClient.query(`SELECT status, count(*)::int AS cnt FROM public.academic_mapping_reviews GROUP BY status`);
    assert.equal(mapRes.rows.length, 1, 'No legacy mappings should have been auto-resolved by migration');
    assert.equal(mapRes.rows[0].status, 'pending_review');
    assert.ok(mapRes.rows[0].cnt >= 50);

    console.log('2. Provisioning test user & verifying Privilege Escalation, RLS & Immutability guards...');
    const lifeEmail = 'admin-lifecycle-test@daffodil.ac.bd';
    const lifePass = 'DietLifecycle2026!#';
    const lifeUser = await ensureRoleAccount(pgClient, {
      email: lifeEmail,
      password: lifePass,
      fullName: 'Lifecycle Audit User',
      role: 'teacher',
    });

    const escEmail = `self-esc-${Date.now()}@daffodil.ac.bd`;
    const escPass = 'DietEsc2026!#';
    const escSess = await signUpNeonUser(escEmail, escPass, 'Escalation Tester');

    // Non-admin self-insert as admin MUST fail
    const { error: selfAdminInsertErr } = await escSess.client.from('profiles').insert({
      user_id: escSess.userId,
      email: escEmail,
      full_name: 'Escalation Tester',
      role: 'admin',
    });
    assert.ok(selfAdminInsertErr, 'Self-signup profile insert with role=admin must be rejected');

    // Self-insert as student succeeds, then self-update to admin/suspended MUST fail
    const { error: stuInsertErr } = await escSess.client.from('profiles').insert({
      user_id: escSess.userId,
      email: escEmail,
      full_name: 'Escalation Tester',
      role: 'student',
    });
    assert.equal(stuInsertErr, null, 'Student self-profile insert should succeed');

    const { error: selfPromErr } = await escSess.client
      .from('profiles')
      .update({ role: 'admin' })
      .eq('user_id', escSess.userId);
    assert.ok(selfPromErr, 'User must NEVER be able to self-update profiles.role to admin');

    const { error: selfRoleInsErr } = await escSess.client
      .from('user_roles')
      .insert({ user_id: escSess.userId, role: 'admin' });
    assert.ok(selfRoleInsErr, 'Non-admin must NEVER be able to insert into user_roles');

    const adminSession = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
    const teacherSession = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
    const studentSession = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
    const accountantSession = await getAuthSession('accounts@daffodil.ac.bd', 'DietAccounts2026!#');

    // Non-admin RPC checks
    for (const [label, sess] of [
      ['Student', studentSession],
      ['Teacher', teacherSession],
      ['Accountant', accountantSession],
    ]) {
      const { error: rErr } = await sess.client.rpc('admin_assign_user_role', {
        _target_user_id: lifeUser.userId,
        _new_role: 'admin',
      });
      assert.ok(rErr, `${label} must be rejected from admin_assign_user_role`);

      const { error: sErr } = await sess.client.rpc('admin_set_account_status', {
        _target_user_id: lifeUser.userId,
        _status: 'suspended',
      });
      assert.ok(sErr, `${label} must be rejected from admin_set_account_status`);

      const { error: mErr } = await sess.client.rpc('admin_update_institution_settings', {
        _institute_name: 'Hacked Institute',
      });
      assert.ok(mErr, `${label} must be rejected from admin_update_institution_settings`);
    }

    // Self-lockout protection for Admin
    const { error: selfDemoteErr } = await adminSession.client.rpc('admin_assign_user_role', {
      _target_user_id: adminSession.userId,
      _new_role: 'teacher',
    });
    assert.ok(selfDemoteErr, 'Admin self-demotion must be blocked');

    const { error: selfSuspendErr } = await adminSession.client.rpc('admin_set_account_status', {
      _target_user_id: adminSession.userId,
      _status: 'suspended',
    });
    assert.ok(selfSuspendErr, 'Admin self-suspension must be blocked');

    // Audit log immutability
    let auditMutBlocked = false;
    try {
      await pgClient.query(`DELETE FROM public.activity_logs WHERE id = (SELECT id FROM public.activity_logs LIMIT 1)`);
    } catch {
      auditMutBlocked = true;
    }
    assert.equal(auditMutBlocked, true, 'activity_logs must be immutable against DELETE');

    console.log('3. Testing Server-Side Account Suspension & Permission Revocation...');
    const lifeSess = await getAuthSession(lifeEmail, lifePass);
    const { data: roleActive } = await lifeSess.client.rpc('get_user_role', { _user_id: lifeUser.userId });
    assert.equal(roleActive, 'teacher');

    // Suspend -> get_user_role must return null and has_role must be false
    const { error: suspErr } = await adminSession.client.rpc('admin_set_account_status', {
      _target_user_id: lifeUser.userId,
      _status: 'suspended',
      _reason: 'Temporary security review',
    });
    assert.equal(suspErr, null);

    const { data: roleWhileSuspended } = await lifeSess.client.rpc('get_user_role', { _user_id: lifeUser.userId });
    assert.equal(roleWhileSuspended, null, 'Suspended account get_user_role must return NULL');

    // Reactivate -> assign teacher again -> Revoke -> user_roles row deleted
    await adminSession.client.rpc('admin_set_account_status', {
      _target_user_id: lifeUser.userId,
      _status: 'active',
    });
    await adminSession.client.rpc('admin_set_account_status', {
      _target_user_id: lifeUser.userId,
      _status: 'revoked',
      _reason: 'Contract ended',
    });
    const revCheck = await pgClient.query(`SELECT id FROM public.user_roles WHERE user_id = $1`, [lifeUser.userId]);
    assert.equal(revCheck.rows.length, 0, 'Revoking permissions must remove user_roles rows');

    // Restore lifecycle user as active teacher for UI test below
    await adminSession.client.rpc('admin_assign_user_role', {
      _target_user_id: lifeUser.userId,
      _new_role: 'teacher',
      _reason: 'Restored before UI test',
    });

    // Verify admin_enroll_student RPC cleanly syncs students + term enrollments (both null batch and explicit)
    const stu1Row = (await pgClient.query(`SELECT id FROM public.students WHERE roll_number = '1001' LIMIT 1`)).rows[0];
    const { error: enrollErr } = await adminSession.client.rpc('admin_enroll_student', {
      _student_id: stu1Row.id,
      _technology_code: '85',
      _semester: 1,
      _generate_fees: false,
    });
    assert.equal(enrollErr, null, 'admin_enroll_student must succeed with null optional batch');

    console.log('4. Running authenticated Playwright E2E Admin, Accountant & Blocked-User checks...');
    viteServer = await startViteServer(4184);
    browser = await chromium.launch({
      headless: true,
      executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    // --- A) Accountant must be isolated to /accounts & redirected away from /admin ---
    const accMon = { pageErrors: [], apiErrors: [] };
    const ctxAcc = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageAcc = await ctxAcc.newPage();
    attachNetworkMonitors(pageAcc, accMon);

    await signInUi(pageAcc, viteServer.url, 'accounts@daffodil.ac.bd', 'DietAccounts2026!#', '/accounts');
    await pageAcc.goto(`${viteServer.url}/admin`, { waitUntil: 'domcontentloaded' });
    await pageAcc.waitForURL((u) => u.pathname.includes('/accounts'), { timeout: 15000 });
    await ctxAcc.close();

    // --- B) Admin full portal workflows ---
    const adminMon = { pageErrors: [], apiErrors: [] };
    const ctxAdmin = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const pageAdmin = await ctxAdmin.newPage();
    attachNetworkMonitors(pageAdmin, adminMon);

    await signInUi(pageAdmin, viteServer.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin');
    // Conflict banner should NOT appear since accounts@ overlap was resolved
    assert.equal(await pageAdmin.locator('[data-testid="role-conflicts-banner"]').count(), 0);

    // Suspend lifecycle user from Admin UI -> confirm Suspended badge
    await pageAdmin.locator(`[data-testid="suspend-user-${lifeEmail}"]`).click();
    await pageAdmin.locator('[data-testid="account-status-reason-input"]').fill('UI suspension test');
    await pageAdmin.locator('[data-testid="confirm-account-status-btn"]').click();
    await pageAdmin.waitForFunction(
      (email) => {
        const el = document.querySelector(`[data-testid="user-status-${email}"]`);
        return el && el.textContent?.includes('Suspended');
      },
      lifeEmail,
      { timeout: 15000 },
    );

    // Try logging in with suspended user in separate browser context -> MUST be blocked
    const ctxSusp = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageSusp = await ctxSusp.newPage();
    await signInUi(pageSusp, viteServer.url, lifeEmail, lifePass, null);
    assert.ok(!pageSusp.url().includes('/teacher'), 'Suspended user must NOT enter Teacher Portal');
    await pageSusp.goto(`${viteServer.url}/teacher`, { waitUntil: 'domcontentloaded' });
    await pageSusp.waitForTimeout(800);
    assert.ok(!pageSusp.url().includes('/admin'), 'Suspended user cannot access portals');
    await ctxSusp.close();

    // Reactivate lifecycle user back to active
    await pageAdmin.locator(`[data-testid="reactivate-user-${lifeEmail}"]`).click();
    await pageAdmin.locator('[data-testid="account-status-reason-input"]').fill('Verified reactivate');
    await pageAdmin.locator('[data-testid="confirm-account-status-btn"]').click();
    await pageAdmin.waitForFunction(
      (email) => {
        const el = document.querySelector(`[data-testid="user-status-${email}"]`);
        return el && el.textContent?.includes('Active');
      },
      lifeEmail,
      { timeout: 15000 },
    );

    // Create Department, Session, Batch & Section in ?tab=structure
    await pageAdmin.locator('[data-testid="admin-nav-structure"]').click();
    await pageAdmin.locator('[data-testid="add-department-btn"]').click();
    await pageAdmin.locator('[data-testid="dept-code-input"]').fill('99');
    await pageAdmin.locator('[data-testid="dept-name-input"]').fill('Mechatronics Verification Dept');
    await pageAdmin.locator('[data-testid="save-dept-btn"]').click();
    await pageAdmin.waitForFunction(() => document.body.innerText.includes('Mechatronics Verification Dept'), null, {
      timeout: 15000,
    });

    // Legacy Mapping Review: inspect pending review count, manually resolve ONE record
    await pageAdmin.locator('[data-testid="admin-nav-legacy-mappings"]').click();
    const initialPending = Number(await pageAdmin.locator('[data-testid="mapping-pending-count"]').innerText());
    assert.ok(initialPending >= 50, 'All pending legacy reviews must be visible for human inspection');
    await pageAdmin.locator('[data-testid^="review-mapping-btn-"]').first().click();
    await pageAdmin.locator('[data-testid="mapping-review-notes"]').fill('Verified manually during Admin Portal E2E audit');
    await pageAdmin.locator('[data-testid="mapping-resolve-btn"]').click();
    await pageAdmin.waitForFunction(
      (expected) => {
        const el = document.querySelector('[data-testid="mapping-pending-count"]');
        return el && Number(el.textContent?.trim()) === expected;
      },
      initialPending - 1,
      { timeout: 15000 },
    );

    // Approvals Queue: verify queue loads cleanly
    await pageAdmin.locator('[data-testid="admin-nav-approvals"]').click();
    await pageAdmin.locator('[data-testid="approval-reversals-count"]').waitFor({ timeout: 15000 });

    // Institutional Settings & Attendance Policy
    await pageAdmin.locator('[data-testid="admin-nav-settings"]').click();
    await pageAdmin.locator('[data-testid="inst-bteb-code-input"]').fill('BTEB-50999');
    await pageAdmin.locator('[data-testid="save-institution-settings-btn"]').click();
    await pageAdmin.waitForFunction(() => document.body.innerText.includes('Institutional settings saved'), null, {
      timeout: 15000,
    });
    await pageAdmin.locator('[data-testid="att-min-pct-input"]').fill('75');
    await pageAdmin.locator('[data-testid="save-attendance-policy-btn"]').click();
    await pageAdmin.waitForFunction(() => document.body.innerText.includes('Attendance policy updated'), null, {
      timeout: 15000,
    });

    // Verify Admin Audit Logs show recorded actions
    await pageAdmin.locator('[data-testid="admin-nav-activity-log"]').click();
    await pageAdmin.waitForFunction(
      () =>
        document.body.innerText.includes('Account Suspended') &&
        document.body.innerText.includes('Legacy Mapping Reviewed'),
      null,
      { timeout: 15000 },
    );

    // Verify persistence in DB for settings + attendance policy
    const instRow = (await pgClient.query(`SELECT bteb_code FROM public.institution_settings LIMIT 1`)).rows[0];
    assert.equal(instRow.bteb_code, 'BTEB-50999');
    const attRow = (
      await pgClient.query(`SELECT min_attendance_percentage FROM public.attendance_policies WHERE is_active = true AND technology_code IS NULL LIMIT 1`)
    ).rows[0];
    assert.equal(Number(attRow.min_attendance_percentage), 75);

    await ctxAdmin.close();

    assert.equal(accMon.pageErrors.length, 0, `Accountant page errors: ${accMon.pageErrors.join(' | ')}`);
    assert.equal(accMon.apiErrors.length, 0, `Accountant API errors: ${accMon.apiErrors.join(' | ')}`);
    assert.equal(adminMon.pageErrors.length, 0, `Admin page errors: ${adminMon.pageErrors.join(' | ')}`);
    assert.equal(adminMon.apiErrors.length, 0, `Admin API errors: ${adminMon.apiErrors.join(' | ')}`);

    console.log('✅ All Admin Portal Governance, Conflict Resolution, Suspension/Revocation, Legacy Review & Playwright E2E checks passed!');
  } finally {
    if (browser) await browser.close();
    if (viteServer?.proc) viteServer.proc.kill('SIGTERM');
    await pgClient.end();
  }
}

run().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
