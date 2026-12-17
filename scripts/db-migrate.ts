/**
 * Apply supabase/migrations to a Postgres database.
 *
 * Local development on a bare Postgres needs `--local` so the auth schema stub
 * (auth.users + auth.uid()) is created first; Supabase already provides it.
 * `--fresh` drops the app schemas before migrating (never use on production).
 */
import 'dotenv/config';
import { Client } from 'pg';
import { applyMigrations, resetSchemas } from './lib/migrations';

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set (see .env.example).');

  const fresh = process.argv.includes('--fresh');
  const local = process.argv.includes('--local') || fresh;

  const client = new Client({
    connectionString,
    ssl: connectionString.includes('supabase.co') ? true : undefined,
  });
  await client.connect();
  try {
    if (fresh) {
      if (connectionString.includes('supabase.co')) {
        throw new Error('--fresh is refused for hosted Supabase.');
      }
      await resetSchemas(client);
      console.log('Dropped quran/public/auth schemas.');
    }
    const applied = await applyMigrations(client, { includeAuthStub: local });
    console.log(`Applied ${applied.length} migration(s): ${applied.join(', ')}`);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
