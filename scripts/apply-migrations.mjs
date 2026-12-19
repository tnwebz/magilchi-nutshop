#!/usr/bin/env node
/**
 * Database migration runner for NutShop POS
 * Usage: SUPABASE_DB_URL="postgresql://..." node scripts/apply-migrations.mjs
 * Get DB URL from: Supabase Dashboard > Project Settings > Database > Connection string
 */
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, '../supabase/migrations');
const seedFile = join(__dirname, '../supabase/seed.sql');

const dbUrl = process.env.SUPABASE_DB_URL;
if (!dbUrl) {
  console.error('Set SUPABASE_DB_URL to your Supabase connection string');
  process.exit(1);
}

try {
  const { default: postgres } = await import('postgres');
  const sql = postgres(dbUrl, { max: 1, ssl: 'require' });
  const files = readdirSync(migrationsDir).sort().filter(f => f.endsWith('.sql'));
  for (const file of files) {
    console.log(`Applying ${file}...`);
    await sql.unsafe(readFileSync(join(migrationsDir, file), 'utf8'));
    console.log(`OK ${file}`);
  }
  console.log('Applying seed data...');
  await sql.unsafe(readFileSync(seedFile, 'utf8'));
  console.log('OK seed.sql');
  await sql.end();
  console.log('All migrations applied.');
} catch (err) {
  console.error('Migration failed:', err.message);
  process.exit(1);
}
