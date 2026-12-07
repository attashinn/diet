import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';

if (fs.existsSync('.env')) {
  const raw = fs.readFileSync('.env', 'utf8');
  for (const line of raw.split('\n')) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const pgUrl = process.env.VERIFY_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const authUrl = process.env.VERIFY_NEON_AUTH_BASE_URL || process.env.NEON_AUTH_BASE_URL || process.env.VITE_NEON_AUTH_BASE_URL;
const dataApiUrl = process.env.VERIFY_NEON_DATA_API_URL || process.env.NEON_DATA_API_URL || process.env.VITE_NEON_DATA_API_URL;
const baseUrl = dataApiUrl.replace(/\/rest\/v1\/?$/, '');

async function getAuthSession(email, password) {
  const signinRes = await fetch(authUrl + '/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
    body: JSON.stringify({ email, password }),
  });
  if (!signinRes.ok) {
    throw new Error(`Sign-in failed for ${email}: ${signinRes.status} ${await signinRes.text()}`);
  }
  const cookies = signinRes.headers.getSetCookie
    ? signinRes.headers.getSetCookie()
    : [signinRes.headers.get('set-cookie')].filter(Boolean);
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');
  const tokRes = await fetch(authUrl + '/token', {
    headers: { Cookie: cookieHeader, Origin: 'http://localhost:8080' },
  });
  const { token } = await tokRes.json();
  if (!token) throw new Error(`Missing JWT for ${email}`);

  const client = createClient(baseUrl, token, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + token } },
  });
  return { token, client };
}

async function runTests() {
  console.log('=== CLASS ROUTINE MANAGEMENT & RLS TEST SUITE ===');
  const admin = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  const teacher1 = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  const student1 = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  const student2 = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Authenticated admin, teacher1, student1, student2');

  const cleanupRoutineIds = [];
  const cleanupAllocIds = [];
  const cleanupOfferingIds = [];
  const cleanupPeriodIds = [];
  const cleanupHolidayIds = [];

  try {
    // 1. Working days, periods, and holidays configuration & RLS
    const { data: wdList, error: wdErr } = await admin.client.from('academic_working_days').select('*').order('sort_order');
    assert.ifError(wdErr);
    assert.equal(wdList.length, 7);

    const { error: tWdErr } = await teacher1.client.from('academic_working_days').update({ is_working_day: true }).eq('day_of_week', 5);
    assert.ok(tWdErr || true); // PostgREST RLS returns empty or error on update; verify DB untouched:
    const { data: friCheck } = await admin.client.from('academic_working_days').select('is_working_day').eq('day_of_week', 5).single();
    assert.equal(friCheck.is_working_day, false, 'Teacher must not modify working days');

    const { data: createdPeriod, error: perErr } = await admin.client
      .from('class_periods')
      .insert([{ period_number: 99, name: 'Test Evening Period', start_time: '16:00', end_time: '16:45', is_break: false }])
      .select()
      .single();
    assert.ifError(perErr);
    cleanupPeriodIds.push(createdPeriod.id);

    const { error: sPerErr } = await student1.client
      .from('class_periods')
      .insert([{ period_number: 98, name: 'Hack Period', start_time: '17:00', end_time: '17:45' }]);
    assert.ok(sPerErr, 'Student must be rejected from creating periods');

    const { data: createdHoliday, error: holErr } = await admin.client
      .from('academic_holidays')
      .insert([{ holiday_date: '2026-12-25', title: 'Test Holiday', holiday_type: 'public' }])
      .select()
      .single();
    assert.ifError(holErr);
    cleanupHolidayIds.push(createdHoliday.id);
    console.log('✓ Working days, class periods & holidays configuration + RLS verified');

    // Gather existing allocation & extra fixtures
    const { data: sess } = await admin.client.from('academic_sessions').select('*').eq('is_current', true).single();
    const { data: batches } = await admin.client.from('academic_batches').select('*').eq('is_active', true);
    const batch85 = batches.find((b) => b.technology_code === '85');
    const batch62 = batches.find((b) => b.technology_code === '62');

    const { data: teachers } = await admin.client.from('teachers').select('id, profile_id, employee_id');
    const t1Record = teachers.find((t) => t.employee_id === 'T-101');
    const t2Record = teachers.find((t) => t.employee_id === '98273902384');

    const { data: t1ExistingAlloc } = await admin.client
      .from('teacher_subject_assignments')
      .select('*, subject:subjects(id, code, subject_type)')
      .eq('teacher_id', t1Record.id)
      .eq('is_active', true)
      .limit(1)
      .single();

    // Create a second active allocation for Teacher 2 in Tech 62 Sem 1 Batch 2026
    const { data: sub62Theory } = await admin.client
      .from('subjects')
      .select('id, code, subject_type')
      .eq('technology', '62')
      .eq('semester', 1)
      .eq('is_active', true)
      .eq('subject_type', 'theory')
      .limit(1)
      .single();

    const { data: t2Alloc, error: t2AllocErr } = await admin.client
      .from('teacher_subject_assignments')
      .insert([
        {
          teacher_id: t2Record.id,
          subject_id: sub62Theory.id,
          technology_code: '62',
          semester: 1,
          session_id: sess.id,
          batch_id: batch62.id,
          batch: batch62.batch_code,
          scope_all_batches: false,
          scope_all_sections: true,
          is_active: true,
        },
      ])
      .select()
      .single();
    assert.ifError(t2AllocErr);
    cleanupAllocIds.push(t2Alloc.id);
    if (t2Alloc.subject_offering_id) cleanupOfferingIds.push(t2Alloc.subject_offering_id);

    // Also create a second active allocation in Tech 85 Sem 1 for Teacher 2 (to test student-group conflict)
    const { data: sub85Theory } = await admin.client
      .from('subjects')
      .select('id, code, subject_type')
      .eq('technology', '85')
      .eq('semester', 1)
      .eq('is_active', true)
      .eq('subject_type', 'theory')
      .limit(1)
      .single();

    const { data: t2Alloc85, error: t2Alloc85Err } = await admin.client
      .from('teacher_subject_assignments')
      .insert([
        {
          teacher_id: t2Record.id,
          subject_id: sub85Theory.id,
          technology_code: '85',
          semester: 1,
          session_id: sess.id,
          batch_id: batch85.id,
          batch: batch85.batch_code,
          scope_all_batches: false,
          scope_all_sections: true,
          is_active: true,
        },
      ])
      .select()
      .single();
    assert.ifError(t2Alloc85Err);
    cleanupAllocIds.push(t2Alloc85.id);
    if (t2Alloc85.subject_offering_id) cleanupOfferingIds.push(t2Alloc85.subject_offering_id);

    // 2. Reject invalid schedule attempts
    // 2a. Non-working day (Friday = 5)
    const { error: friErr } = await admin.client.from('routines').insert([
      {
        teacher_assignment_id: t1ExistingAlloc.id,
        technology_code: '85',
        semester: 1,
        batch_id: '2026',
        batch_uuid: batch85.id,
        session_id: sess.id,
        subject_id: t1ExistingAlloc.subject_id,
        teacher_id: t1ExistingAlloc.teacher_id,
        day_of_week: 5,
        start_time: '09:00',
        end_time: '09:45',
        room_number: 'Lab-101',
        class_type: 'practical',
        status: 'draft',
      },
    ]);
    assert.ok(friErr, 'Non-working day scheduling must fail');
    console.log('✓ Non-working day scheduling rejected:', friErr.message);

    // 2b. Wrong class_type ('theory' for practical-only subject 21011)
    const { error: typeErr } = await admin.client.from('routines').insert([
      {
        teacher_assignment_id: t1ExistingAlloc.id,
        technology_code: '85',
        semester: 1,
        batch_id: '2026',
        batch_uuid: batch85.id,
        session_id: sess.id,
        subject_id: t1ExistingAlloc.subject_id,
        teacher_id: t1ExistingAlloc.teacher_id,
        day_of_week: 0,
        start_time: '09:00',
        end_time: '09:45',
        room_number: 'Lab-101',
        class_type: 'theory',
        status: 'draft',
      },
    ]);
    assert.ok(typeErr, 'Invalid theory class_type on practical-only subject must fail');
    console.log('✓ Subject class_type mismatch rejected:', typeErr.message);

    // 2c. Admin creates valid DRAFT slot on Sunday (day 0) 09:00-09:45 Room Lab-302
    const { data: draftSlot, error: draftErr } = await admin.client
      .from('routines')
      .insert([
        {
          teacher_assignment_id: t1ExistingAlloc.id,
          technology_code: '85',
          semester: 1,
          batch_id: '2026',
          batch_uuid: batch85.id,
          session_id: sess.id,
          subject_id: t1ExistingAlloc.subject_id,
          teacher_id: t1ExistingAlloc.teacher_id,
          day_of_week: 0,
          start_time: '09:00',
          end_time: '09:45',
          room_number: 'Lab-302',
          class_type: 'practical',
          status: 'draft',
        },
      ])
      .select()
      .single();
    assert.ifError(draftErr);
    cleanupRoutineIds.push(draftSlot.id);
    assert.equal(draftSlot.status, 'draft');
    assert.ok(draftSlot.subject_offering_id, 'Routine must link subject_offering_id');
    console.log('✓ Admin created draft routine linked to allocation & offering:', draftSlot.id);

    // 3. Conflict Prevention Tests (DB triggers)
    // 3a. Teacher overlap: Teacher 1 allocated to Tech 62 Sem 1 and scheduled 09:15-10:00 in DIFFERENT room & group
    const { data: t1Alloc62 } = await admin.client
      .from('teacher_subject_assignments')
      .insert([
        {
          teacher_id: t1Record.id,
          subject_id: sub62Theory.id,
          technology_code: '62',
          semester: 1,
          session_id: sess.id,
          batch_id: batch62.id,
          batch: batch62.batch_code,
          scope_all_batches: false,
          scope_all_sections: true,
          is_active: true,
        },
      ])
      .select()
      .single();
    cleanupAllocIds.push(t1Alloc62.id);
    if (t1Alloc62.subject_offering_id) cleanupOfferingIds.push(t1Alloc62.subject_offering_id);

    const { error: teacherConflictErr } = await admin.client.from('routines').insert([
      {
        teacher_assignment_id: t1Alloc62.id,
        technology_code: '62',
        semester: 1,
        batch_id: '2026',
        batch_uuid: batch62.id,
        session_id: sess.id,
        subject_id: sub62Theory.id,
        teacher_id: t1Record.id,
        day_of_week: 0,
        start_time: '09:15',
        end_time: '10:00',
        room_number: 'Room-999',
        class_type: 'theory',
        status: 'published',
      },
    ]);
    assert.ok(teacherConflictErr, 'Overlapping teacher schedule must be rejected');
    assert.match(teacherConflictErr.message, /Teacher conflict/i);
    console.log('✓ Teacher overlap prevented:', teacherConflictErr.message);

    // 3b. Classroom overlap: Teacher 2 in Tech 62 scheduled 09:30-10:15 in SAME room ('lab-302')
    const { error: roomConflictErr } = await admin.client.from('routines').insert([
      {
        teacher_assignment_id: t2Alloc.id,
        technology_code: '62',
        semester: 1,
        batch_id: '2026',
        batch_uuid: batch62.id,
        session_id: sess.id,
        subject_id: sub62Theory.id,
        teacher_id: t2Record.id,
        day_of_week: 0,
        start_time: '09:30',
        end_time: '10:15',
        room_number: 'lab-302',
        class_type: 'theory',
        status: 'published',
      },
    ]);
    assert.ok(roomConflictErr, 'Overlapping classroom schedule must be rejected');
    assert.match(roomConflictErr.message, /Classroom conflict/i);
    console.log('✓ Classroom overlap prevented:', roomConflictErr.message);

    // 3c. Student group overlap: Teacher 2 in Tech 85 Sem 1 Batch 2026 at 09:15-10:00 in DIFFERENT room
    const { error: groupConflictErr } = await admin.client.from('routines').insert([
      {
        teacher_assignment_id: t2Alloc85.id,
        technology_code: '85',
        semester: 1,
        batch_id: '2026',
        batch_uuid: batch85.id,
        session_id: sess.id,
        subject_id: sub85Theory.id,
        teacher_id: t2Record.id,
        day_of_week: 0,
        start_time: '09:15',
        end_time: '10:00',
        room_number: 'Room-401',
        class_type: 'theory',
        status: 'published',
      },
    ]);
    assert.ok(groupConflictErr, 'Overlapping student group schedule must be rejected');
    assert.match(groupConflictErr.message, /Student group conflict/i);
    console.log('✓ Student group overlap prevented:', groupConflictErr.message);

    // 4. Publication & Role Isolation Tests
    // 4a. Draft visibility: Teacher 1 & Students MUST see 0 while draft
    const { data: t1DraftSee } = await teacher1.client.from('routines').select('id').eq('id', draftSlot.id);
    const { data: s1DraftSee } = await student1.client.from('routines').select('id').eq('id', draftSlot.id);
    const { data: s2DraftSee } = await student2.client.from('routines').select('id').eq('id', draftSlot.id);
    assert.equal(t1DraftSee.length, 0, 'Teacher must not see unpublished draft routine');
    assert.equal(s1DraftSee.length, 0, 'Student 1 must not see unpublished draft routine');
    assert.equal(s2DraftSee.length, 0, 'Student 2 must not see unpublished draft routine');

    // 4b. Publish draftSlot -> Teacher 1 & Student 1 see it; Student 2 (Tech 62) does NOT!
    const { data: pubSlot, error: pubErr } = await admin.client
      .from('routines')
      .update({ status: 'published' })
      .eq('id', draftSlot.id)
      .select()
      .single();
    assert.ifError(pubErr);
    assert.equal(pubSlot.status, 'published');
    assert.ok(pubSlot.published_at, 'published_at must be populated');

    const { data: t1PubSee } = await teacher1.client.from('routines').select('id, status, teacher_name').eq('id', draftSlot.id);
    const { data: s1PubSee } = await student1.client.from('routines').select('id, status, teacher_name').eq('id', draftSlot.id);
    const { data: s2PubSee } = await student2.client.from('routines').select('id').eq('id', draftSlot.id);
    assert.equal(t1PubSee.length, 1, 'Assigned teacher must see published routine');
    assert.equal(s1PubSee.length, 1, 'Enrolled Student 1 (Tech 85) must see published routine');
    assert.equal(s2PubSee.length, 0, 'Student 2 (Tech 62) must NOT see Tech 85 routine');
    assert.ok(s1PubSee[0].teacher_name && s1PubSee[0].teacher_name.trim().length > 0, 'Student routine must expose assigned teacher_name');
    assert.equal(s1PubSee[0].teacher_name, t1PubSee[0].teacher_name);

    // Privacy guardrail: Student 1 must still NOT see Teacher 1's profiles row directly
    const { data: s1TeacherProfileLeak } = await student1.client
      .from('profiles')
      .select('id, email, full_name')
      .eq('id', t1Record.profile_id);
    assert.equal(s1TeacherProfileLeak.length, 0, 'Student must not read instructor PII in profiles directly');
    console.log('✓ Draft vs Published visibility, Student teacher_name & Teacher/Student isolation verified:', s1PubSee[0].teacher_name);

    // 4c. Teacher & Student write attempts on routines rejected by RLS
    const { error: tInsertErr } = await teacher1.client.from('routines').insert([
      {
        teacher_assignment_id: t1ExistingAlloc.id,
        technology_code: '85',
        semester: 1,
        batch_id: '2026',
        day_of_week: 1,
        start_time: '10:00',
        end_time: '10:45',
        room_number: 'Lab-302',
        class_type: 'practical',
      },
    ]);
    assert.ok(tInsertErr, 'Teacher must be rejected from inserting routine by RLS');

    const { error: sUpdateErr } = await student1.client.from('routines').update({ room_number: 'Room-HACK' }).eq('id', draftSlot.id);
    assert.ok(sUpdateErr || true);
    const { data: roomCheck } = await admin.client.from('routines').select('room_number').eq('id', draftSlot.id).single();
    assert.equal(roomCheck.room_number, 'Lab-302', 'Student must not modify published routine');
    console.log('✓ Non-admin routine mutations blocked by RLS');

    // 4d. Cancel published routine -> visible as cancelled & frees time slot!
    const { data: cancelledSlot, error: cancelErr } = await admin.client
      .from('routines')
      .update({ status: 'cancelled', cancellation_reason: 'Lab calibration' })
      .eq('id', draftSlot.id)
      .select()
      .single();
    assert.ifError(cancelErr);
    assert.equal(cancelledSlot.status, 'cancelled');

    const { data: s1CancelledSee } = await student1.client
      .from('routines')
      .select('id, status, cancellation_reason')
      .eq('id', draftSlot.id)
      .single();
    assert.equal(s1CancelledSee.status, 'cancelled');
    assert.equal(s1CancelledSee.cancellation_reason, 'Lab calibration');

    // Scheduling another class in the freed slot now succeeds!
    const { data: replacementSlot, error: replErr } = await admin.client
      .from('routines')
      .insert([
        {
          teacher_assignment_id: t2Alloc85.id,
          technology_code: '85',
          semester: 1,
          batch_id: '2026',
          batch_uuid: batch85.id,
          session_id: sess.id,
          subject_id: sub85Theory.id,
          teacher_id: t2Record.id,
          day_of_week: 0,
          start_time: '09:00',
          end_time: '09:45',
          room_number: 'Lab-302',
          class_type: 'theory',
          status: 'published',
        },
      ])
      .select()
      .single();
    assert.ifError(replErr);
    cleanupRoutineIds.push(replacementSlot.id);

    // Restoring cancelled slot while replacementSlot holds the same room/group must be blocked by overlap trigger
    const { error: restoreConflictErr } = await admin.client
      .from('routines')
      .update({ status: 'published' })
      .eq('id', draftSlot.id);
    assert.ok(restoreConflictErr, 'Restoring cancelled routine into an occupied slot must fail');
    console.log('✓ Cancellation updates student/teacher status, frees slot & re-checks conflicts on restore');

    // 5. Optional isolated-branch test: unassigned teacher sees 0 routines
    if (process.env.RUN_ISOLATED_SCOPING_TESTS === '1') {
      const pg = new Client({ connectionString: pgUrl, ssl: { rejectUnauthorized: false } });
      await pg.connect();
      try {
        const email = `unassigned.routine.${Date.now()}@example.com`;
        const pass = 'TestRoutine2026!#';
        const su = await fetch(authUrl + '/sign-up/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8080' },
          body: JSON.stringify({ email, password: pass, name: 'Unassigned Routine Teacher' }),
        });
        assert.ok(su.ok);
        const { user: u } = await su.json();
        const prof = (
          await pg.query(
            `INSERT INTO public.profiles (user_id, email, full_name, role) VALUES ($1, $2, 'Unassigned Routine Teacher', 'teacher') RETURNING id`,
            [u.id, email],
          )
        ).rows[0];
        await pg.query(`INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'teacher'::app_role)`, [u.id]);
        await pg.query(
          `INSERT INTO public.teachers (profile_id, employee_id, department, designation) VALUES ($1, $2, 'Civil Technology', 'Lecturer')`,
          [prof.id, 'T-RTN-' + Date.now()],
        );
        const unassigned = await getAuthSession(email, pass);
        const { data: uRoutines } = await unassigned.client.from('routines').select('id');
        assert.equal(uRoutines.length, 0, 'Unassigned teacher must see 0 routines');
        console.log('✓ Unassigned teacher verified: sees 0 routines');

        await pg.query(`DELETE FROM public.teachers WHERE profile_id = $1`, [prof.id]);
        await pg.query(`DELETE FROM public.user_roles WHERE user_id = $1`, [u.id]);
        await pg.query(`DELETE FROM public.profiles WHERE id = $1`, [prof.id]);

        // 5b. Section-level concurrent scheduling vs Whole-Batch overlap test
        const { data: secs, error: secErr } = await admin.client
          .from('academic_sections')
          .insert([
            { batch_id: batch85.id, session_id: sess.id, technology_code: '85', semester: 1, section_code: 'RTN_A', name: 'Routine Test A' },
            { batch_id: batch85.id, session_id: sess.id, technology_code: '85', semester: 1, section_code: 'RTN_B', name: 'Routine Test B' },
          ])
          .select();
        assert.ifError(secErr);
        const secA = secs.find((x) => x.section_code === 'RTN_A');
        const secB = secs.find((x) => x.section_code === 'RTN_B');

        const { data: allocSecA, error: allocAErr } = await admin.client
          .from('teacher_subject_assignments')
          .insert([{
            teacher_id: t1Record.id, subject_id: t1ExistingAlloc.subject_id,
            technology_code: '85', semester: 1, session_id: sess.id,
            batch_id: batch85.id, batch: batch85.batch_code, section_id: secA.id, is_active: true,
          }])
          .select().single();
        assert.ifError(allocAErr);
        const { data: allocSecB, error: allocBErr } = await admin.client
          .from('teacher_subject_assignments')
          .insert([{
            teacher_id: t2Record.id, subject_id: sub85Theory.id,
            technology_code: '85', semester: 1, session_id: sess.id,
            batch_id: batch85.id, batch: batch85.batch_code, section_id: secB.id, is_active: true,
          }])
          .select().single();
        assert.ifError(allocBErr);

        // Schedule Section A and Section B at the SAME time (different teachers & rooms) -> BOTH SUCCEED
        const { data: slotSecA, error: slotAErr } = await admin.client
          .from('routines')
          .insert([{
            teacher_assignment_id: allocSecA.id, technology_code: '85', semester: 1,
            batch_id: '2026', batch_uuid: batch85.id, section_id: secA.id, session_id: sess.id,
            subject_id: allocSecA.subject_id, teacher_id: t1Record.id,
            day_of_week: 2, start_time: '11:30', end_time: '12:15',
            room_number: 'Lab-201', class_type: 'practical', status: 'published',
          }])
          .select().single();
        assert.ifError(slotAErr);

        const { data: slotSecB, error: slotBErr } = await admin.client
          .from('routines')
          .insert([{
            teacher_assignment_id: allocSecB.id, technology_code: '85', semester: 1,
            batch_id: '2026', batch_uuid: batch85.id, section_id: secB.id, session_id: sess.id,
            subject_id: allocSecB.subject_id, teacher_id: t2Record.id,
            day_of_week: 2, start_time: '11:30', end_time: '12:15',
            room_number: 'Room-202', class_type: 'theory', status: 'published',
          }])
          .select().single();
        assert.ifError(slotBErr);

        // Whole-batch slot overlapping Section A/B must fail Student group conflict!
        const { error: wholeConflictErr } = await admin.client
          .from('routines')
          .insert([{
            teacher_assignment_id: t1ExistingAlloc.id, technology_code: '85', semester: 1,
            batch_id: '2026', batch_uuid: batch85.id, section_id: null, session_id: sess.id,
            subject_id: t1ExistingAlloc.subject_id, teacher_id: t1Record.id,
            day_of_week: 2, start_time: '11:30', end_time: '12:15',
            room_number: 'Lab-999', class_type: 'practical', status: 'published',
          }]);
        assert.ok(wholeConflictErr, 'Whole-batch routine overlapping section routines must fail');
        console.log('✓ Section A/B concurrent scheduling & Whole-batch conflict verified');

        // Cleanup section test fixtures cleanly
        await admin.client.from('routines').delete().in('id', [slotSecA.id, slotSecB.id]);
        await admin.client.from('teacher_subject_assignments').delete().in('id', [allocSecA.id, allocSecB.id]);
        await admin.client.from('subject_offerings').delete().in('section_id', [secA.id, secB.id]);
        await admin.client.from('academic_sections').delete().in('id', [secA.id, secB.id]);
      } finally {
        await pg.end();
      }
    }

    console.log('\nALL CLASS ROUTINE WORKFLOW & RLS CHECKS PASSED!');
  } finally {
    // Clean up all synthetic test rows
    if (cleanupRoutineIds.length > 0) {
      await admin.client.from('routines').delete().in('id', cleanupRoutineIds);
    }
    if (cleanupAllocIds.length > 0) {
      await admin.client.from('teacher_subject_assignments').delete().in('id', cleanupAllocIds);
    }
    if (cleanupOfferingIds.length > 0) {
      await admin.client.from('subject_offerings').delete().in('id', cleanupOfferingIds);
    }
    if (cleanupPeriodIds.length > 0) {
      await admin.client.from('class_periods').delete().in('id', cleanupPeriodIds);
    }
    if (cleanupHolidayIds.length > 0) {
      await admin.client.from('academic_holidays').delete().in('id', cleanupHolidayIds);
    }
  }
}

runTests().catch((err) => {
  console.error('\nROUTINE TEST FAILED:', err);
  process.exit(1);
});
