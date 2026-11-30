import { neon } from '@neondatabase/serverless';

const authUrl = process.env.NEON_AUTH_BASE_URL;
const dataApiUrl = process.env.NEON_DATA_API_URL;
const sql = neon(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);

async function signupOrGet(email, password, name) {
  try {
    const res = await fetch(authUrl + '/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost:8084' },
      body: JSON.stringify({ email, password, name })
    });
    if (res.ok) {
      const data = await res.json();
      return data.user.id;
    }
  } catch (e) {
    // Already exists, try sign in
  }

  const signinRes = await fetch(authUrl + '/sign-in/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Origin': 'http://localhost:8084' },
    body: JSON.stringify({ email, password })
  });
  if (signinRes.ok) {
    const data = await signinRes.json();
    return data.user.id;
  }
  throw new Error(`Failed to create or login user ${email}`);
}

async function seed() {
  console.log('--- Seeding Initial Users for DIIT ---');

  const users = [
    { email: 'admin@daffodil.ac.bd', password: 'DietAdmin2026!#', name: 'DIIT System Admin', role: 'admin' },
    { email: 'teacher@daffodil.ac.bd', password: 'DietTeacher2026!#', name: 'Engr. Tashin Khan (Teacher)', role: 'teacher' },
    { email: 'student1@daffodil.ac.bd', password: 'DietStudent2026!#', name: 'Arif Hossain (Student 1)', role: 'student', roll: '1001', tech: '85', sem: 1 },
    { email: 'student2@daffodil.ac.bd', password: 'DietStudent2026!#', name: 'Rahim Uddin (Student 2)', role: 'student', roll: '1002', tech: '62', sem: 1 },
    { email: 'accounts@daffodil.ac.bd', password: 'DietAccounts2026!#', name: 'Accounts Officer', role: 'accountant' },
  ];

  for (const u of users) {
    const userId = await signupOrGet(u.email, u.password, u.name);
    console.log(`User ${u.email} -> Neon Auth ID: ${userId}`);

    // Create or update profiles
    const existingProfile = await sql`SELECT id FROM public.profiles WHERE email = ${u.email}`;
    let profileId;
    if (existingProfile.length > 0) {
      profileId = existingProfile[0].id;
      await sql`UPDATE public.profiles SET user_id = ${userId}, full_name = ${u.name}, role = ${u.role} WHERE id = ${profileId}`;
    } else {
      const inserted = await sql`
        INSERT INTO public.profiles (user_id, email, full_name, role)
        VALUES (${userId}, ${u.email}, ${u.name}, ${u.role})
        RETURNING id
      `;
      profileId = inserted[0].id;
    }

    // Assign role in user_roles
    await sql`DELETE FROM public.user_roles WHERE user_id = ${userId}`;
    await sql`INSERT INTO public.user_roles (user_id, role) VALUES (${userId}, ${u.role}::app_role)`;

    // Role-specific records
    if (u.role === 'teacher') {
      const existingTeacher = await sql`SELECT id FROM public.teachers WHERE profile_id = ${profileId}`;
      let teacherId;
      if (existingTeacher.length === 0) {
        const tInserted = await sql`
          INSERT INTO public.teachers (profile_id, employee_id, department, designation, subjects)
          VALUES (${profileId}, 'T-101', 'Computer Science and Technology', 'Senior Lecturer', ARRAY['Computer Graphics', 'Database Management'])
          RETURNING id
        `;
        teacherId = tInserted[0].id;
      } else {
        teacherId = existingTeacher[0].id;
      }

      // Assign teacher to Tech 85, Semester 1 with a subject
      const sub = await sql`SELECT id FROM public.subjects WHERE semester = 1 LIMIT 1`;
      const subjectId = sub[0]?.id;

      await sql`DELETE FROM public.teacher_subject_assignments WHERE teacher_id = ${teacherId}`;
      await sql`
        INSERT INTO public.teacher_subject_assignments (teacher_id, subject_id, technology_code, semester, is_active)
        VALUES (${teacherId}, ${subjectId}, '85', 1, true)
      `;
      console.log(`Assigned Teacher ${u.name} to Tech 85 (CST), Semester 1`);
    }

    if (u.role === 'student') {
      const existingStudent = await sql`SELECT id FROM public.students WHERE profile_id = ${profileId}`;
      if (existingStudent.length === 0) {
        await sql`
          INSERT INTO public.students (profile_id, roll_number, registration_number, technology, semester, batch)
          VALUES (${profileId}, ${u.roll}, ${'REG-' + u.roll}, ${u.tech}, ${u.sem}, '2026')
        `;
      } else {
        await sql`
          UPDATE public.students 
          SET roll_number = ${u.roll}, technology = ${u.tech}, semester = ${u.sem}
          WHERE profile_id = ${profileId}
        `;
      }
      console.log(`Configured Student ${u.name} (Roll: ${u.roll}, Tech: ${u.tech}, Sem: ${u.sem})`);
    }
  }

  console.log('\n✓ Seeding completed successfully!');
}

seed().catch(console.error);
