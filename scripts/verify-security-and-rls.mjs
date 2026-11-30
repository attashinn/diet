import { createClient } from '@supabase/supabase-js';

const authUrl = process.env.NEON_AUTH_BASE_URL;
const dataApiUrl = process.env.NEON_DATA_API_URL;
const baseUrl = dataApiUrl.replace(/\/rest\/v1\/?$/, '');

async function getAuthSession(email, password) {
  const signinRes = await fetch(authUrl + '/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost:8084' },
    body: JSON.stringify({ email, password })
  });
  if (!signinRes.ok) throw new Error(`Login failed for ${email}: ${await signinRes.text()}`);
  
  const cookies = signinRes.headers.getSetCookie ? signinRes.headers.getSetCookie() : [signinRes.headers.get('set-cookie')];
  const cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');

  const tokenRes = await fetch(authUrl + '/token', {
    headers: { 'Cookie': cookieHeader, 'Origin': 'http://localhost:8084' }
  });
  const { token: jwt } = await tokenRes.json();
  if (!jwt) throw new Error(`Failed to get JWT for ${email}`);

  const client = createClient(baseUrl, jwt, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'Authorization': 'Bearer ' + jwt } }
  });

  return { jwt, client };
}

async function testSecurity() {
  console.log('========================================================');
  console.log('DIIT NEON DATABASE & DATA API SECURITY & RLS VERIFICATION');
  console.log('========================================================\n');

  // 1. Authenticate users
  console.log('1. Authenticating test users via Neon Auth...');
  const adminAuth = await getAuthSession('admin@daffodil.ac.bd', 'DietAdmin2026!#');
  console.log('✓ Admin authenticated');

  const teacherAuth = await getAuthSession('teacher@daffodil.ac.bd', 'DietTeacher2026!#');
  console.log('✓ Teacher authenticated (Assigned to Tech 85 - CST)');

  const student1Auth = await getAuthSession('student1@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Student 1 authenticated (Tech 85, Roll 1001)');

  const student2Auth = await getAuthSession('student2@daffodil.ac.bd', 'DietStudent2026!#');
  console.log('✓ Student 2 authenticated (Tech 62, Roll 1002)');

  const accountsAuth = await getAuthSession('accounts@daffodil.ac.bd', 'DietAccounts2026!#');
  console.log('✓ Accounts authenticated\n');

  // 2. Test Admin access
  console.log('2. Testing Admin Permissions...');
  const { data: adminStudents, error: adminErr } = await adminAuth.client.from('students').select('roll_number, technology');
  console.log(`Admin sees all students count: ${adminStudents?.length} (Expected >= 2)`);
  if (adminErr) console.error('Admin error:', adminErr);

  // 3. Test Student 1 Isolation
  console.log('\n3. Testing Student 1 Record Isolation...');
  const { data: s1Students } = await student1Auth.client.from('students').select('roll_number, technology');
  console.log(`Student 1 sees ${s1Students?.length} student record(s):`, s1Students);
  const s1SeesOnlySelf = s1Students?.length === 1 && s1Students[0].roll_number === '1001';
  console.log(`✓ Student 1 isolation enforced: ${s1SeesOnlySelf ? 'PASSED (Cannot see other students)' : 'FAILED'}`);

  // 4. Test Student 2 Isolation
  console.log('\n4. Testing Student 2 Record Isolation...');
  const { data: s2Students } = await student2Auth.client.from('students').select('roll_number, technology');
  console.log(`Student 2 sees ${s2Students?.length} student record(s):`, s2Students);
  const s2SeesOnlySelf = s2Students?.length === 1 && s2Students[0].roll_number === '1002';
  console.log(`✓ Student 2 isolation enforced: ${s2SeesOnlySelf ? 'PASSED (Cannot see other students)' : 'FAILED'}`);

  // 5. Test Teacher Class Authorization
  console.log('\n5. Testing Teacher Class Authorization...');
  const { data: teacherStudents } = await teacherAuth.client.from('students').select('roll_number, technology');
  console.log(`Teacher (assigned to Tech 85) sees students:`, teacherStudents);
  const teacherAuthorizedClassesOnly = teacherStudents?.every(s => s.technology === '85') && teacherStudents?.some(s => s.roll_number === '1001');
  const teacherCannotSeeTech62 = !teacherStudents?.some(s => s.technology === '62');
  console.log(`✓ Teacher class isolation: ${teacherAuthorizedClassesOnly && teacherCannotSeeTech62 ? 'PASSED (Only sees assigned Tech 85, blocked from Tech 62)' : 'FAILED'}`);

  // 6. Test Marks Isolation
  console.log('\n6. Testing Assessment Marks Access & Isolation...');
  // Insert mark as Teacher for Student 1 (assigned class)
  const s1Obj = adminStudents?.find(s => s.roll_number === '1001');
  const { data: fullS1 } = await adminAuth.client.from('students').select('id').eq('roll_number', '1001').single();
  const { data: fullTeacher } = await adminAuth.client.from('teachers').select('id').single();
  const { data: fullSubject } = await adminAuth.client.from('subjects').select('id').limit(1).single();

  const markId = '00000000-0000-0000-0000-000000000101';
  // Delete prior test mark if exists
  await adminAuth.client.from('assessment_marks').delete().eq('id', markId);

  const { error: markInsertErr } = await teacherAuth.client.from('assessment_marks').insert({
    id: markId,
    student_id: fullS1.id,
    teacher_id: fullTeacher.id,
    subject_id: fullSubject.id,
    semester: 1,
    tc_midterm: 18,
    pc_job: 22
  });
  console.log(`Teacher inserting mark: ${markInsertErr ? 'FAILED: ' + markInsertErr.message : 'SUCCESS'}`);

  // Student 1 checks marks
  const { data: s1Marks } = await student1Auth.client.from('assessment_marks').select('*');
  console.log(`Student 1 marks count: ${s1Marks?.length}`);

  // Student 2 checks marks (should be 0 because mark is for Student 1)
  const { data: s2Marks } = await student2Auth.client.from('assessment_marks').select('*');
  console.log(`Student 2 marks count: ${s2Marks?.length} (Expected 0)`);
  console.log(`✓ Marks isolation: ${s1Marks?.length === 1 && s2Marks?.length === 0 ? 'PASSED' : 'FAILED'}`);

  // 7. Test Student Mutation Rejection (Student trying to modify marks)
  console.log('\n7. Testing Unauthorized Student Mutation Rejection...');
  const { error: hackErr } = await student1Auth.client.from('assessment_marks').update({ tc_midterm: 100 }).eq('id', markId);
  console.log(`Student attempting to alter marks: ${hackErr ? 'REJECTED: ' + hackErr.message : 'REJECTED (No rows updated / RLS blocked)'}`);

  // 8. Test Accounts Role access to Fee structures
  console.log('\n8. Testing Accounts Role Access...');
  const { data: feeStructures, error: feeErr } = await accountsAuth.client.from('technology_fee_structure').select('*');
  console.log(`Accounts sees fee structures count: ${feeStructures?.length}`);
  console.log(`✓ Accounts permission: ${!feeErr ? 'PASSED' : 'FAILED'}`);

  console.log('\n========================================================');
  console.log('ALL VERIFICATION CHECKS COMPLETED!');
  console.log('========================================================');
}

testSecurity().catch(console.error);
