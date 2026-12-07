import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

const MIGRATION_FILES = [
  'supabase/migrations/20261206041000_academic_foundation_schema_and_normalization.sql',
  'supabase/migrations/20261206042000_scoped_academic_rls_and_grants.sql',
  'supabase/migrations/20261206043000_allocation_guardrails_and_review_rls.sql',
  'supabase/migrations/20261206044000_class_routine_workflow.sql',
  'supabase/migrations/20261206050000_routine_teacher_name_and_realtime.sql',
  'supabase/migrations/20261206060000_timetable_generator_foundation.sql',
  'supabase/migrations/20261206070000_attendance_enum_hod_role.sql',
  'supabase/migrations/20261206071000_complete_attendance_management.sql',
  'supabase/migrations/20261206080000_assignment_submission_system.sql',
  'supabase/migrations/20261206090000_course_materials_management.sql',
  'supabase/migrations/20261206095000_assessment_marks_complete_system.sql',
  'supabase/migrations/20261206103000_teacher_reports_and_analytics_rls.sql',
];

const targetUrl = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!targetUrl) {
  console.error('Error: Set MIGRATION_DATABASE_URL (direct non-pooled Neon URL) or DATABASE_URL_UNPOOLED.');
  process.exit(1);
}

if (targetUrl.includes('-pooler')) {
  console.warn('Warning: Connection string appears to use a pooler endpoint; direct non-pooled URL is recommended for migrations.');
}

async function applyMigrations() {
  const client = new Client({
    connectionString: targetUrl,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    const info = await client.query('SELECT current_database() AS db, current_user AS usr, version() AS ver');
    console.log('Connected:', info.rows[0].db, 'as', info.rows[0].usr);

    for (const relPath of MIGRATION_FILES) {
      const fullPath = path.resolve(relPath);
      const sqlText = fs.readFileSync(fullPath, 'utf8');
      console.log(`\nApplying ${relPath} ...`);
      const noTx = sqlText.trimStart().startsWith('-- NO_TRANSACTION');
      if (noTx) {
        await client.query(sqlText);
        console.log(`✓ Applied (non-transactional) ${relPath}`);
      } else {
        await client.query('BEGIN');
        try {
          await client.query(sqlText);
          await client.query('COMMIT');
          console.log(`✓ Committed ${relPath}`);
        } catch (err) {
          await client.query('ROLLBACK');
          console.error(`✗ Rolled back ${relPath}:`, err.message);
          throw err;
        }
      }
    }
  } finally {
    await client.end();
  }
}

applyMigrations().catch((err) => {
  console.error(err);
  process.exit(1);
});
