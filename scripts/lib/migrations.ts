import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const MIGRATIONS_DIR = resolve(projectRoot, 'supabase/migrations');
export const AUTH_STUB_PATH = resolve(projectRoot, 'scripts/sql/auth_stub.sql');

export interface Queryable {
  query: (text: string, values?: unknown[]) => Promise<unknown>;
}

export async function resetSchemas(db: Queryable): Promise<void> {
  // public references quran/auth, so it must go first.
  await db.query('drop schema if exists public cascade');
  await db.query('create schema public');
  await db.query('drop schema if exists quran cascade');
  await db.query('drop schema if exists auth cascade');
}

export async function applyMigrations(
  db: Queryable,
  options: { includeAuthStub: boolean },
): Promise<string[]> {
  if (options.includeAuthStub) {
    const stub = await readFile(AUTH_STUB_PATH, 'utf8');
    await db.query(stub);
  }
  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = await readFile(resolve(MIGRATIONS_DIR, file), 'utf8');
    await db.query(sql);
  }
  return files;
}
