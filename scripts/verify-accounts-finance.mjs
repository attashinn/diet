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

async function ensureRoleAccount(pgClient, params) {
  const { email, password, fullName, role } = params;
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
      userId = sess.userId;
    }
  }
  assert.ok(userId, `Could not resolve Neon Auth user_id for ${email}`);

  if (!profileId) {
    const profRes = await pgClient.query(
      `INSERT INTO public.profiles (user_id, full_name, email, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE SET full_name = EXCLUDED.full_name, role = $4
       RETURNING id`,
      [userId, fullName, email, role],
    );
    profileId = profRes.rows[0].id;
  } else {
    await pgClient.query(`UPDATE public.profiles SET role = $1 WHERE id = $2`, [role, profileId]);
  }

  await pgClient.query(`DELETE FROM public.user_roles WHERE user_id = $1`, [userId]);
  await pgClient.query(
    `INSERT INTO public.user_roles (user_id, role) VALUES ($1, $2::app_role)`,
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
    console.log('1. Provisioning isolated pure-Accountant fixture & cleaning finance state on test-finance...');
    await ensureRoleAccount(pgClient, {
      email: 'accountant.only@daffodil.ac.bd',
      password: 'DietAccountant2026!#',
      fullName: 'Farhana Yasmin (Senior Accountant)',
      role: 'accountant',
    });

    const adminSession = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
    const accountantSession = await getAuthSession('accountant.only@daffodil.ac.bd', 'DietAccountant2026!#');
    const teacherSession = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
    const student1Session = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
    const student2Session = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');

    const stu1 = (
      await pgClient.query(
        `SELECT id, roll_number, technology, semester, session_id
         FROM public.students WHERE roll_number = '1001' LIMIT 1`,
      )
    ).rows[0];
    const stu2 = (
      await pgClient.query(
        `SELECT id, roll_number FROM public.students WHERE roll_number = '1002' LIMIT 1`,
      )
    ).rows[0];
    assert.ok(stu1 && stu2, 'Expected student1 & student2');

    // Clean existing test finance records on this isolated branch and assign GPA 4.75 (25% merit tier) to student1
    await pgClient.query(`DELETE FROM public.payment_reversal_requests`);
    await pgClient.query(`DELETE FROM public.payments WHERE student_id IN ($1, $2)`, [stu1.id, stu2.id]);
    await pgClient.query(`DELETE FROM public.custom_invoice_assignments WHERE student_id IN ($1, $2)`, [stu1.id, stu2.id]);
    await pgClient.query(`DELETE FROM public.student_fees WHERE student_id IN ($1, $2)`, [stu1.id, stu2.id]);
    await pgClient.query(`DELETE FROM public.ledger_entries`);
    await pgClient.query(`DELETE FROM public.exam_sessions WHERE name = 'Finance Exam Clearance Session'`);
    await pgClient.query(`UPDATE public.students SET admission_gpa = 4.75, is_golden_a_plus = false WHERE id = $1`, [stu1.id]);

    console.log('2. Testing Accountant vs Admin RLS, Bulk Semester Billing, Scholarships, Atomic Payments & Duplicate Guards...');

    // Permission checks: Accountant CANNOT update fee_policy_config, technology_fee_structure, or scholarships
    const { data: policyRow } = await adminSession.client
      .from('fee_policy_config')
      .select('*')
      .limit(1)
      .single();

    const { data: accPolicyUpd, error: accPolicyErr } = await accountantSession.client
      .from('fee_policy_config')
      .update({ exam_clearance_max_allowed_due: 99999 })
      .eq('id', policyRow.id)
      .select();
    assert.ok(
      Boolean(accPolicyErr) || !accPolicyUpd || accPolicyUpd.length === 0,
      'Accountant must be blocked by RLS from modifying Admin fee_policy_config',
    );

    const { data: accSchUpd, error: accSchErr } = await accountantSession.client
      .from('scholarships')
      .update({ waiver_percentage: 99 })
      .eq('name', 'GPA 4.50 - 4.99')
      .select();
    assert.ok(
      Boolean(accSchErr) || !accSchUpd || accSchUpd.length === 0,
      'Accountant must be blocked by RLS from modifying Admin scholarship tiers',
    );

    // Teacher & Student CANNOT collect payments or insert student_fees
    const { error: teacherPayErr } = await teacherSession.client.rpc('receive_student_payment', {
      _student_fee_id: '00000000-0000-0000-0000-000000000000',
      _amount: 100,
      _payment_method: 'cash',
    });
    assert.ok(teacherPayErr && teacherPayErr.message.includes('Unauthorized'), 'Teacher must be blocked from payment collection');

    const { error: stuPayErr } = await student1Session.client.rpc('receive_student_payment', {
      _student_fee_id: '00000000-0000-0000-0000-000000000000',
      _amount: 100,
      _payment_method: 'cash',
    });
    assert.ok(stuPayErr && stuPayErr.message.includes('Unauthorized'), 'Student must be blocked from payment collection');

    // Accountant runs Bulk Cohort Semester Fee Generation for Dept 85 Sem 1
    const { data: bulk1, error: bulkErr } = await accountantSession.client.rpc(
      'bulk_generate_cohort_semester_fees',
      { _technology_code: '85', _semester: 1, _batch: null },
    );
    assert.equal(bulkErr, null, `Bulk semester generation failed: ${bulkErr?.message}`);
    assert.ok(bulk1.processed_students >= 1 && bulk1.fees_created >= 9, 'Expected structured semester package fees created');

    // Running bulk generation a second time creates 0 duplicate fees!
    const { data: bulk2 } = await accountantSession.client.rpc('bulk_generate_cohort_semester_fees', {
      _technology_code: '85',
      _semester: 1,
      _batch: null,
    });
    assert.equal(bulk2.fees_created, 0, 'Duplicate semester fee generation must be prevented');

    // Verify 25% GPA 4.75 scholarship waiver was automatically applied to student1's monthly tuition (2000 -> 1500)
    const { data: stu1Monthly } = await accountantSession.client
      .from('student_fees')
      .select('*')
      .eq('student_id', stu1.id)
      .eq('fee_category', 'monthly')
      .limit(1)
      .single();
    assert.equal(Number(stu1Monthly.waiver_percentage), 25, 'Expected automatic 25% merit scholarship waiver on monthly tuition');
    assert.equal(Number(stu1Monthly.amount_due), 1500, 'Expected net monthly due 1500 BDT after 25% waiver from 2000 BDT');

    // Test Atomic Custom Invoice Creation + Overdue Late Fine Calculation
    const { data: custInvRes, error: custInvErr } = await accountantSession.client.rpc(
      'create_and_assign_custom_invoice',
      {
        _title: 'Industrial Lab Workshop',
        _description: 'PLC Hands-on Lab Kit',
        _category: 'workshop',
        _amount: 1000,
        _due_date: '2026-01-01',
        _technology_code: '85',
        _semester: 1,
        _batch: null,
        _student_ids: [stu1.id],
      },
    );
    assert.equal(custInvErr, null, `Atomic custom invoice failed: ${custInvErr?.message}`);
    assert.equal(custInvRes.assigned, 1);

    // Check late fine recompute on overdue monthly fee (set due date to 2026-01-01 -> hits max_fine 300 from seeded rule!)
    await pgClient.query(`UPDATE public.student_fees SET due_date = '2026-01-01' WHERE id = $1`, [stu1Monthly.id]);
    await accountantSession.client.rpc('recompute_student_late_fines', { _student_id: stu1.id });
    const { data: stu1MonthlyWithFine } = await accountantSession.client
      .from('student_fees')
      .select('*')
      .eq('id', stu1Monthly.id)
      .single();
    assert.equal(Number(stu1MonthlyWithFine.late_fine_amount), 300, 'Expected late fine capped at 300 BDT from late_fine_rules');

    // Test Atomic Partial Payment (600 of 1500 + 300 = 1800) + Idempotency + Duplicate Non-Cash Txn + Overpayment block
    const { data: pay1, error: pay1Err } = await accountantSession.client.rpc('receive_student_payment', {
      _student_fee_id: stu1Monthly.id,
      _amount: 600,
      _payment_method: 'bkash',
      _payment_date: '2026-03-10',
      _transaction_id: 'BKASH-TEST-8801',
      _bank_name: null,
      _notes: 'First partial installment',
      _idempotency_key: 'idem-key-8801',
    });
    assert.equal(pay1Err, null, `Atomic partial payment failed: ${pay1Err?.message}`);
    assert.ok(pay1.receipt_number?.startsWith('RCP-'));

    // Replaying exact idempotency_key returns same payment without double-charging!
    const { data: pay1Replay, error: pay1ReplayErr } = await accountantSession.client.rpc('receive_student_payment', {
      _student_fee_id: stu1Monthly.id,
      _amount: 600,
      _payment_method: 'bkash',
      _payment_date: '2026-03-10',
      _transaction_id: 'BKASH-TEST-8801',
      _idempotency_key: 'idem-key-8801',
    });
    assert.equal(pay1ReplayErr, null);
    assert.equal(pay1Replay.id, pay1.id, 'Idempotent retry must return exact existing payment');

    // Different idempotency_key with duplicate active transaction_id MUST fail!
    const { error: dupTxnErr } = await accountantSession.client.rpc('receive_student_payment', {
      _student_fee_id: stu1Monthly.id,
      _amount: 200,
      _payment_method: 'bkash',
      _payment_date: '2026-03-10',
      _transaction_id: 'bkash-test-8801',
      _idempotency_key: 'idem-key-8802',
    });
    assert.ok(dupTxnErr && dupTxnErr.message.includes('Duplicate payment blocked'), 'Duplicate non-cash txn ID must be blocked');

    // Overpayment (> remaining 1200) MUST fail!
    const { error: overPayErr } = await accountantSession.client.rpc('receive_student_payment', {
      _student_fee_id: stu1Monthly.id,
      _amount: 1250,
      _payment_method: 'cash',
      _payment_date: '2026-03-10',
      _idempotency_key: 'idem-key-8803',
    });
    assert.ok(overPayErr && overPayErr.message.includes('exceeds remaining balance'), 'Overpayment must be rejected');

    // Verify ledger_entries automatically received posted revenue for 600 BDT
    const { data: payLedger } = await accountantSession.client
      .from('ledger_entries')
      .select('*')
      .eq('reference_type', 'payment')
      .eq('reference_id', pay1.id)
      .single();
    assert.equal(Number(payLedger.amount), 600);
    assert.equal(payLedger.status, 'posted');

    console.log('3. Testing Payment Reversal Workflow, Audit Immutability & Exam Eligibility Integration...');

    // Accountant CANNOT directly reverse payment or apply manual waiver when policy disables it
    const { error: accRevErr } = await accountantSession.client.rpc('reverse_student_payment', {
      _payment_id: pay1.id,
      _reason: 'Unauthorized direct reversal',
    });
    assert.ok(accRevErr && accRevErr.message.includes('Only Admin'), 'Accountant must not execute direct reversal by default');

    const { error: accWaiverErr } = await accountantSession.client.rpc('apply_student_fee_waiver', {
      _student_fee_id: stu1Monthly.id,
      _waiver_percentage: 50,
      _reason: 'Unauthorized manual waiver',
    });
    assert.ok(accWaiverErr && accWaiverErr.message.includes('Only Admin'), 'Accountant must not apply manual waiver when disabled by policy');

    // Accountant submits reversal request -> Admin approves -> Payment reversed + Invoice restored + Ledger voided!
    const { data: revReq, error: revReqErr } = await accountantSession.client.rpc('request_payment_reversal', {
      _payment_id: pay1.id,
      _reason: 'Entered wrong bKash slip amount',
    });
    assert.equal(revReqErr, null, `Request reversal failed: ${revReqErr?.message}`);
    assert.equal(revReq.status, 'pending');

    // Accountant cannot approve their own reversal request
    const { error: accApproveErr } = await accountantSession.client.rpc('review_payment_reversal', {
      _request_id: revReq.id,
      _decision: 'approved',
    });
    assert.ok(accApproveErr && accApproveErr.message.includes('Only Admin'), 'Accountant cannot approve reversal request');

    // Admin approves reversal request
    const { data: approvedReq, error: approveErr } = await adminSession.client.rpc('review_payment_reversal', {
      _request_id: revReq.id,
      _decision: 'approved',
      _notes: 'Confirmed mistake against bank statement',
    });
    assert.equal(approveErr, null, `Admin reversal approval failed: ${approveErr?.message}`);
    assert.equal(approvedReq.status, 'approved');

    const { data: sfAfterRev } = await adminSession.client
      .from('student_fees')
      .select('amount_paid, status')
      .eq('id', stu1Monthly.id)
      .single();
    assert.equal(Number(sfAfterRev.amount_paid), 0, 'Invoice paid amount must revert to 0 after reversal');

    const { data: ledgerAfterRev } = await adminSession.client
      .from('ledger_entries')
      .select('status')
      .eq('id', payLedger.id)
      .single();
    assert.equal(ledgerAfterRev.status, 'voided', 'Linked revenue ledger entry must be marked voided cleanly');

    // Immutable finance_audit_logs check
    let auditImmutable = false;
    try {
      await pgClient.query(`DELETE FROM public.finance_audit_logs`);
    } catch (e) {
      auditImmutable = e.message.includes('immutable');
    }
    assert.ok(auditImmutable, 'finance_audit_logs must reject UPDATE/DELETE via trigger');

    // Verify Exam Eligibility integration with configurable fee_policy_config
    const regRow = (await pgClient.query(`SELECT id FROM public.grading_regulations LIMIT 1`)).rows[0];
    const { data: exSess } = await adminSession.client
      .from('exam_sessions')
      .insert({
        name: 'Finance Exam Clearance Session',
        session_id: stu1.session_id,
        regulation_id: regRow.id,
        exam_type: 'semester_final',
        result_origin: 'institutional',
        technology_code: '85',
        semester: 1,
        start_date: '2026-06-01',
        end_date: '2026-06-15',
        status: 'scheduled',
        require_attendance_clearance: false,
        require_fee_clearance: true,
      })
      .select('*')
      .single();

    await adminSession.client.rpc('evaluate_exam_session_eligibility', {
      _exam_session_id: exSess.id,
      _technology_code: '85',
      _semester: 1,
    });
    const { data: eligBefore } = await adminSession.client
      .from('exam_eligibility')
      .select('is_eligible, ineligibility_reasons, total_due')
      .eq('exam_session_id', exSess.id)
      .eq('student_id', stu1.id)
      .single();
    assert.equal(eligBefore.is_eligible, false, 'Student with unpaid dues must be exam ineligible when clearance limit = 0');

    // Admin updates fee_policy_config threshold above student1 due -> re-evaluate -> student1 becomes eligible!
    await adminSession.client
      .from('fee_policy_config')
      .update({ exam_clearance_max_allowed_due: Number(eligBefore.total_due) + 500 })
      .eq('id', policyRow.id);
    await adminSession.client.rpc('evaluate_exam_session_eligibility', {
      _exam_session_id: exSess.id,
      _technology_code: '85',
      _semester: 1,
    });
    const { data: eligAfter } = await adminSession.client
      .from('exam_eligibility')
      .select('is_eligible, admit_card_number')
      .eq('exam_session_id', exSess.id)
      .eq('student_id', stu1.id)
      .single();
    assert.equal(eligAfter.is_eligible, true, 'Configurable exam fee clearance limit must unlock eligibility cleanly');
    assert.ok(eligAfter.admit_card_number, 'Admit card must be issued once fee policy threshold passes');

    // Reset exam clearance policy back to strict 0 for normal state
    await adminSession.client
      .from('fee_policy_config')
      .update({ exam_clearance_max_allowed_due: 0 })
      .eq('id', policyRow.id);

    console.log('4. Running authenticated Playwright E2E checks across Accountant, Admin, and Student portals...');
    viteServer = await startViteServer(4183);
    browser = await chromium.launch({
      headless: true,
      executablePath: fs.existsSync(CHROME_PATH) ? CHROME_PATH : undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    // --- ACCOUNTANT E2E ---
    const accMon = { pageErrors: [], apiErrors: [] };
    const ctxAcc = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const pageAcc = await ctxAcc.newPage();
    attachNetworkMonitors(pageAcc, accMon);

    await signInUi(pageAcc, viteServer.url, 'accountant.only@daffodil.ac.bd', 'DietAccountant2026!#', '/accounts');
    await pageAcc.locator('input[placeholder*="Roll number"]').fill('1001');
    await pageAcc.waitForFunction(() => document.body.innerText.includes('Roll: 1001'), null, { timeout: 15000 });
    await pageAcc.locator('button', { hasText: 'Roll: 1001' }).first().click();
    await pageAcc.waitForFunction(() => document.body.innerText.includes('Tuition Waiver'), null, { timeout: 15000 });

    // Collect full payment of custom workshop invoice (1000 BDT) -> downloads receipt PDF
    await pageAcc.locator('[data-testid="collect-fee-btn-custom"]').first().click();
    await pageAcc.locator('[data-testid="payment-amount-input"]').fill('1000');
    await pageAcc.locator('[data-testid="payment-method-select"]').click();
    await pageAcc.getByRole('option', { name: 'Cash' }).click();
    const [receiptDownload] = await Promise.all([
      pageAcc.waitForEvent('download'),
      pageAcc.locator('[data-testid="confirm-payment-btn"]').click(),
    ]);
    assert.ok(receiptDownload.suggestedFilename().endsWith('.pdf'), 'Payment receipt must download as PDF');

    // Accountant records an Institutional Expense in /ledger
    await pageAcc.goto(`${viteServer.url}/ledger`, { waitUntil: 'domcontentloaded' });
    await pageAcc.locator('[data-testid="add-ledger-entry-btn"]').click();
    await pageAcc.locator('[data-testid="ledger-category-select"]').click();
    await pageAcc.getByRole('option', { name: 'Utility Bills' }).click();
    await pageAcc.locator('[data-testid="ledger-amount-input"]').fill('350');
    await pageAcc.locator('[data-testid="ledger-vendor-input"]').fill('DESCO Electricity');
    await pageAcc.locator('[data-testid="ledger-desc-input"]').fill('March Campus Utility');
    await pageAcc.locator('[data-testid="save-ledger-entry-btn"]').click();
    await pageAcc.waitForFunction(() => document.body.innerText.includes('DESCO Electricity'), null, { timeout: 15000 });

    // Accountant checks Financial Reports -> real 1000 revenue & 350 expense, exports PDF & Excel
    await pageAcc.goto(`${viteServer.url}/financial-reports`, { waitUntil: 'domcontentloaded' });
    await pageAcc.waitForFunction(
      () =>
        document.body.innerText.includes('1,000.00') &&
        document.body.innerText.includes('350.00') &&
        !document.body.innerText.includes('Md. Shakil Ahmed'),
      null,
      { timeout: 15000 },
    );
    const [finPdfDownload] = await Promise.all([
      pageAcc.waitForEvent('download'),
      pageAcc.locator('[data-testid="export-finance-pdf-btn"]').click(),
    ]);
    assert.ok(finPdfDownload.suggestedFilename().endsWith('.pdf'));
    const [finExcelDownload] = await Promise.all([
      pageAcc.waitForEvent('download'),
      pageAcc.locator('[data-testid="export-finance-excel-btn"]').click(),
    ]);
    assert.ok(finExcelDownload.suggestedFilename().endsWith('.xlsx'));

    // Accountant visits Fee Policies -> must see Read Only badge & NO save button
    await pageAcc.goto(`${viteServer.url}/accounts/fee-structure`, { waitUntil: 'domcontentloaded' });
    await pageAcc.locator('[data-testid="tab-fee-policy"]').click();
    await pageAcc.waitForFunction(() => document.body.innerText.includes('Read Only'), null, { timeout: 15000 });
    assert.equal(await pageAcc.locator('[data-testid="save-fee-policy-btn"]').count(), 0);
    await ctxAcc.close();

    // --- ADMIN E2E (Policy Config & Audit Log verification) ---
    const adminMon = { pageErrors: [], apiErrors: [] };
    const ctxAdmin = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageAdmin = await ctxAdmin.newPage();
    attachNetworkMonitors(pageAdmin, adminMon);

    await signInUi(pageAdmin, viteServer.url, 'admin@daffodil.ac.bd', 'DietAdmin2026!#', '/admin');
    await pageAdmin.goto(`${viteServer.url}/accounts/fee-structure`, { waitUntil: 'domcontentloaded' });
    await pageAdmin.locator('[data-testid="tab-fee-policy"]').click();
    await pageAdmin.waitForFunction(() => document.body.innerText.includes('Admin Configurable'), null, { timeout: 15000 });
    await pageAdmin.locator('[data-testid="policy-exam-max-due"]').fill('100');
    await pageAdmin.locator('[data-testid="save-fee-policy-btn"]').click();
    await pageAdmin.waitForFunction(() => document.body.innerText.includes('Institutional fee policy saved'), null, { timeout: 15000 });

    // Admin inspects Ledger Audit Trail
    await pageAdmin.goto(`${viteServer.url}/ledger`, { waitUntil: 'domcontentloaded' });
    await pageAdmin.locator('[data-testid="tab-ledger-audit"]').click();
    await pageAdmin.waitForFunction(
      () =>
        document.body.innerText.includes('payment_reversed') &&
        document.body.innerText.includes('expense_recorded'),
      null,
      { timeout: 15000 },
    );
    await ctxAdmin.close();

    // --- STUDENT 1 & STUDENT 2 PORTAL INTEGRATION + ISOLATION ---
    const stu1Mon = { pageErrors: [], apiErrors: [] };
    const ctxStu1 = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
    const pageStu1 = await ctxStu1.newPage();
    attachNetworkMonitors(pageStu1, stu1Mon);

    await signInUi(pageStu1, viteServer.url, 'student1@daffodil.ac.bd', 'DietStudent2026!#', '/student');
    await pageStu1.goto(`${viteServer.url}/student?tab=fees`, { waitUntil: 'domcontentloaded' });
    await pageStu1.waitForFunction(
      () =>
        document.body.innerText.includes('Payment Receipts History') &&
        document.body.innerText.includes('Industrial Lab Workshop') &&
        document.body.innerText.includes('1,000.00'),
      null,
      { timeout: 15000 },
    );
    const [stuReceiptDl] = await Promise.all([
      pageStu1.waitForEvent('download'),
      pageStu1.locator('[data-testid^="student-download-receipt-"]').first().click(),
    ]);
    assert.ok(stuReceiptDl.suggestedFilename().endsWith('.pdf'));
    await ctxStu1.close();

    const stu2Mon = { pageErrors: [], apiErrors: [] };
    const ctxStu2 = await browser.newContext({ viewport: { width: 1366, height: 860 } });
    const pageStu2 = await ctxStu2.newPage();
    attachNetworkMonitors(pageStu2, stu2Mon);

    await signInUi(pageStu2, viteServer.url, 'student2@daffodil.ac.bd', 'DietStudent2026!#', '/student');
    await pageStu2.goto(`${viteServer.url}/student?tab=fees`, { waitUntil: 'domcontentloaded' });
    await pageStu2.waitForFunction(
      () => document.body.innerText.includes('No fee invoices recorded'),
      null,
      { timeout: 15000 },
    );
    const stu2Body = await pageStu2.locator('body').innerText();
    assert.ok(!stu2Body.includes('Industrial Lab Workshop'), 'Student 2 must never see Student 1 fee invoices');
    await ctxStu2.close();

    for (const [label, mon] of [
      ['Accountant', accMon],
      ['Admin', adminMon],
      ['Student1', stu1Mon],
      ['Student2', stu2Mon],
    ]) {
      assert.equal(mon.pageErrors.length, 0, `${label} pageErrors: ${mon.pageErrors.join('; ')}`);
      assert.equal(mon.apiErrors.length, 0, `${label} apiErrors: ${mon.apiErrors.join('; ')}`);
    }

    console.log('✅ All Accounts & Finance Portal Neon RLS, Atomic Transactions, Reversals, Reports & Playwright E2E tests passed!');
  } finally {
    await browser?.close();
    if (viteServer) viteServer.proc.kill('SIGTERM');
    await pgClient.end();
  }
}

main().catch((err) => {
  console.error('❌ Accounts & Finance verification failed:', err);
  process.exit(1);
});
