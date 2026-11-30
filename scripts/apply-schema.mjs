import { neon } from '@neondatabase/serverless';
import fs from 'fs';
import path from 'path';

const sqlUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!sqlUrl) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const sql = neon(sqlUrl);

async function run() {
  console.log('Connecting to Neon PostgreSQL staging branch...');

  const migrationDir = 'supabase/migrations';
  const files = fs.readdirSync(migrationDir).sort();

  for (const file of files) {
    if (!file.endsWith('.sql')) continue;
    console.log(`\n--- Applying ${file} ---`);
    let content = fs.readFileSync(path.join(migrationDir, file), 'utf8');

    // 1. Remove references to auth.users
    content = content.replace(/REFERENCES\s+auth\.users\s*(?:\([^)]+\))?(?:\s+ON\s+DELETE\s+[A-Z\s]+)?/gi, '');
    
    // 2. Remove storage.buckets and storage.objects statements
    content = content.replace(/CREATE\s+POLICY\s+[^;]+ON\s+storage\.[^;]+;/gis, '-- storage policy omitted');
    content = content.replace(/INSERT\s+INTO\s+storage\.buckets[^;]+;/gis, '-- storage insert omitted');
    content = content.replace(/CREATE\s+TRIGGER\s+[^;]+ON\s+auth\.users[^;]+;/gis, '-- auth trigger omitted');

    // Split SQL by semicolon, but preserve function definitions ($$ blocks)
    const statements = [];
    let current = '';
    let inDollarQuote = false;
    let dollarTag = '';

    const lines = content.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('--') && !inDollarQuote) {
        continue;
      }

      current += line + '\n';

      // Check for dollar quotes ($$ or $tag$)
      const matches = line.match(/\$[a-zA-Z0-9_]*\$/g);
      if (matches) {
        for (const m of matches) {
          if (!inDollarQuote) {
            inDollarQuote = true;
            dollarTag = m;
          } else if (inDollarQuote && m === dollarTag) {
            inDollarQuote = false;
            dollarTag = '';
          }
        }
      }

      if (!inDollarQuote && trimmed.endsWith(';')) {
        const stmt = current.trim();
        if (stmt.length > 0 && !stmt.startsWith('--')) {
          statements.push(stmt);
        }
        current = '';
      }
    }
    if (current.trim().length > 0 && !current.trim().startsWith('--')) {
      statements.push(current.trim());
    }

    for (let i = 0; i < statements.length; i++) {
      let stmt = statements[i];
      // Skip empty or comment statements
      if (!stmt || stmt.startsWith('--')) continue;

      try {
        await sql.query(stmt);
      } catch (err) {
        // Ignore "already exists" or "does not exist" on drops
        const msg = err.message || '';
        if (
          msg.includes('already exists') ||
          msg.includes('does not exist') ||
          msg.includes('multiple primary keys') ||
          msg.includes('duplicate key')
        ) {
          // Expected during idempotent re-runs
          // console.log(`Notice on stmt ${i+1}: ${msg}`);
        } else {
          console.warn(`Warning on [${file}] stmt ${i+1}: ${msg}\nStatement preview: ${stmt.slice(0, 100)}...`);
        }
      }
    }
    console.log(`✓ Processed ${file}`);
  }

  // Grant necessary permissions to anonymous and authenticated roles
  console.log('\nGranting permissions to anonymous and authenticated roles...');
  try {
    await sql`GRANT USAGE ON SCHEMA public TO anonymous, authenticated;`;
    await sql`GRANT ALL ON ALL TABLES IN SCHEMA public TO anonymous, authenticated;`;
    await sql`GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anonymous, authenticated;`;
    await sql`GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anonymous, authenticated;`;
    console.log('✓ Granted permissions.');
  } catch (err) {
    console.warn('Grant warning:', err.message);
  }

  console.log('\nVerification of tables in schema public:');
  const tables = await sql`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
  `;
  console.log(tables.map(t => t.tablename));
}

run().catch(console.error);
