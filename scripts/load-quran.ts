/**
 * Load the generated dataset into a Postgres/Supabase database.
 * Usage: DATABASE_URL=postgres://... npm run db:load
 */
import 'dotenv/config';
import { Client } from 'pg';
import { readDataset } from './lib/dataset';
import { loadQuranDataset } from './lib/load-quran';

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set (see .env.example).');
  }
  const dataset = readDataset();
  const client = new Client({
    connectionString,
    ssl: connectionString.includes('supabase.co') ? true : undefined,
  });
  await client.connect();
  try {
    const result = await loadQuranDataset(client, dataset);
    console.log(
      `Loaded edition ${dataset.edition.id}: ${result.verses} verses, ${result.words} words, ${result.lessons} lessons.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
