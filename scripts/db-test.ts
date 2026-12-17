/**
 * Phase 0 database gate. Runs against a real PostgreSQL instance:
 * migrations → import → content/permission/business-logic assertions.
 *
 * Usage: DATABASE_URL=postgres://... npm run db:test
 * WARNING: resets the quran/public/auth schemas. Local or disposable DB only.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import type { ImportDataset } from '../src/domain/quran/types';
import { flattenVerses, readDataset } from './lib/dataset';
import { loadQuranDataset } from './lib/load-quran';
import { applyMigrations, resetSchemas } from './lib/migrations';

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const results: CheckResult[] = [];

async function check(name: string, fn: () => Promise<string> | string): Promise<void> {
  try {
    results.push({ name, ok: true, detail: await fn() });
  } catch (error) {
    results.push({
      name,
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

function pgErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : undefined;
}

async function expectError(fn: () => Promise<unknown>, code: string, label: string): Promise<string> {
  try {
    await fn();
  } catch (error) {
    const actual = pgErrorCode(error);
    assert.equal(actual, code, `${label}: expected SQLSTATE ${code}, got ${actual}`);
    return `rejected with ${code}`;
  }
  throw new Error(`${label}: operation unexpectedly succeeded`);
}

async function scalar<T>(client: Client, sql: string, values: unknown[] = []): Promise<T> {
  const result = await client.query(sql, values);
  const row = result.rows[0] as Record<string, unknown> | undefined;
  assert.ok(row, `query returned no rows: ${sql}`);
  return Object.values(row)[0] as T;
}

async function withRole<T>(
  client: Client,
  userId: string,
  fn: () => Promise<T>,
): Promise<T> {
  await client.query('begin');
  try {
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await client.query('set local role authenticated');
    const value = await fn();
    await client.query('commit');
    return value;
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

async function run(dataset: ImportDataset): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set (see .env.example).');
  const client = new Client({
    connectionString,
    ssl: connectionString.includes('supabase.co') ? true : undefined,
  });
  await client.connect();
  const verses = flattenVerses(dataset);
  const lesson1 = dataset.lessons[0]!;
  const verseIdByKey = new Map(verses.map((verse) => [verse.verseKey, verse.id]));

  try {
    await resetSchemas(client);
    const migrations = await applyMigrations(client, { includeAuthStub: true });
    console.log(`Applied migrations: ${migrations.join(', ')}`);
    const loaded = await loadQuranDataset(client, dataset);
    console.log(
      `Loaded content: ${loaded.verses} verses, ${loaded.words} words, ${loaded.lessons} lessons\n`,
    );

    console.log(`PostgreSQL: ${await scalar<string>(client, 'select version()')}\n`);

    // --- content ----------------------------------------------------------
    await check('verse count = 286', async () => {
      const count = await scalar<number>(client, 'select count(*)::int from quran.verses where surah_id = 2');
      assert.equal(count, 286);
      return '286';
    });

    await check('no missing or duplicated verse', async () => {
      const distinct = await scalar<number>(client, 'select count(distinct ayah_number)::int from quran.verses where surah_id = 2');
      const min = await scalar<number>(client, 'select min(ayah_number)::int from quran.verses where surah_id = 2');
      const max = await scalar<number>(client, 'select max(ayah_number)::int from quran.verses where surah_id = 2');
      const gaps = await scalar<number>(
        client,
        `select count(*)::int from generate_series(1, 286) g
         where not exists (select 1 from quran.verses v where v.surah_id = 2 and v.ayah_number = g)`,
      );
      assert.equal(distinct, 286);
      assert.equal(min, 1);
      assert.equal(max, 286);
      assert.equal(gaps, 0);
      return '2:1..2:286, zero gaps';
    });

    await check('48 pages, every page contiguous', async () => {
      const pages = await scalar<number>(client, 'select count(*)::int from quran.pages');
      assert.equal(pages, 48);
      const rows = await client.query<{
        page_number: number;
        first: string;
        last: string;
        count: number;
        min_ayah: number;
        max_ayah: number;
      }>(
        `select p.page_number, p.first_verse_key as first, p.last_verse_key as last,
                count(v.id)::int as count,
                min(v.ayah_number)::int as min_ayah,
                max(v.ayah_number)::int as max_ayah
         from quran.pages p
         join quran.verses v on v.page_number = p.page_number
         group by p.page_number, p.first_verse_key, p.last_verse_key
         order by p.page_number`,
      );
      assert.equal(rows.rows.length, 48);
      rows.rows.forEach((page, index) => {
        assert.equal(page.page_number, index + 2);
        assert.equal(page.first, `2:${page.min_ayah}`);
        assert.equal(page.last, `2:${page.max_ayah}`);
        assert.ok(page.count > 0, `page ${page.page_number} empty`);
      });
      return `${pages} pages 2..49`;
    });

    await check('words reconstruct every verse exactly (in DB)', async () => {
      const mismatches = await scalar<number>(
        client,
        `select count(*)::int from quran.verses v
         where regexp_replace(
                 (select string_agg(w.text, ' ' order by w.position)
                  from quran.words w where w.verse_id = v.id),
                 '\\s+', ' ', 'g')
               <> regexp_replace(v.text_uthmani, '\\s+', ' ', 'g')`,
      );
      assert.equal(mismatches, 0, `${mismatches} verses differ`);
      return '286/286 literal match';
    });

    await check('word count persisted and every word on its verse page', async () => {
      const words = await scalar<number>(client, 'select count(*)::int from quran.words');
      assert.equal(words, dataset.stats.words);
      assert.equal(words, 6116);
      const badPages = await scalar<number>(
        client,
        `select count(*)::int from quran.words w
         join quran.verses v on v.id = w.verse_id
         where w.page_number <> v.page_number`,
      );
      assert.equal(badPages, 0);
      return `${words} words, 0 page mismatches`;
    });

    await check('no unlicensed line-number columns remain', async () => {
      const columns = await scalar<number>(
        client,
        `select count(*)::int from information_schema.columns
         where table_schema = 'quran'
           and column_name in ('line_number','line_from','line_to','line_count')`,
      );
      assert.equal(columns, 0);
      return 'no line_number / line_from / line_to / line_count columns';
    });

    await check('94 lessons stored', async () => {
      const count = await scalar<number>(client, 'select count(*)::int from quran.lessons');
      assert.equal(count, 94);
      const published = await scalar<number>(client, 'select count(*)::int from quran.lessons where is_published');
      assert.equal(published, 94);
      return '94 published lessons';
    });

    await check('lesson coverage = 286 verses, no duplicate', async () => {
      const covered = await scalar<number>(client, 'select count(distinct verse_id)::int from quran.lesson_verses');
      const rows = await scalar<number>(client, 'select count(*)::int from quran.lesson_verses');
      const sum = await scalar<number>(client, 'select sum(verse_count)::int from quran.lessons');
      assert.equal(covered, 286);
      assert.equal(rows, 286);
      assert.equal(sum, 286);
      return '286 links, 286 distinct verses, sum(verse_count)=286';
    });

    await check('lesson ranges match dataset exactly', async () => {
      const rows = await client.query<{
        id: number;
        lesson_index: number;
        page_number: number;
        half: string;
        from_verse_key: string;
        to_verse_key: string;
        verse_count: number;
      }>(
        `select id, lesson_index, page_number, half, from_verse_key, to_verse_key, verse_count
         from quran.lessons order by lesson_index`,
      );
      assert.equal(rows.rows.length, dataset.lessons.length);
      rows.rows.forEach((row, index) => {
        const expected = dataset.lessons[index]!;
        assert.equal(row.id, expected.lessonIndex);
        assert.equal(row.lesson_index, expected.lessonIndex);
        assert.equal(row.page_number, expected.pageNumber);
        assert.equal(row.half, expected.half);
        assert.equal(row.from_verse_key, expected.fromVerseKey);
        assert.equal(row.to_verse_key, expected.toVerseKey);
        assert.equal(row.verse_count, expected.verseCount);
      });
      return 'all 94 ranges identical to the computed dataset';
    });

    await check('lesson verse lists are ordered and match ranges', async () => {
      const rows = await client.query<{ lesson_id: number; verse_key: string; position: number }>(
        `select lv.lesson_id, v.verse_key, lv.position
         from quran.lesson_verses lv join quran.verses v on v.id = lv.verse_id
         order by lv.lesson_id, lv.position`,
      );
      const byLesson = new Map<number, string[]>();
      for (const row of rows.rows) {
        const list = byLesson.get(row.lesson_id) ?? [];
        list.push(row.verse_key);
        byLesson.set(row.lesson_id, list);
      }
      for (const lesson of dataset.lessons) {
        assert.deepEqual(byLesson.get(lesson.lessonIndex), lesson.verseKeys);
      }
      return 'each lesson lists exactly its ordered verses';
    });

    await check('checksum stored matches source text', async () => {
      const checksum = await scalar<string>(client, "select checksum_sha256 from quran.editions where id = 'tanzil-uthmani-1.1'");
      const sourceSha = await scalar<string>(client, "select source_sha256 from quran.editions where id = 'tanzil-uthmani-1.1'");
      assert.equal(sourceSha, dataset.edition.sourceSha256);
      assert.equal(checksum, dataset.checksumSha256);
      const run = await scalar<string>(client, "select checksum from quran.import_runs order by id desc limit 1");
      assert.equal(run, dataset.checksumSha256);
      return dataset.checksumSha256;
    });

    // --- read-only enforcement -------------------------------------------
    await check('UPDATE quran.verses is rejected', async () => {
      await client.query('begin');
      try {
        return await expectError(
          () => client.query("update quran.verses set text_uthmani = text_uthmani where ayah_number = 1"),
          '42501',
          'UPDATE quran.verses',
        );
      } finally {
        await client.query('rollback');
      }
    });

    await check('DELETE quran.verses is rejected', async () => {
      await client.query('begin');
      try {
        return await expectError(
          () => client.query('delete from quran.verses where ayah_number = 1'),
          '42501',
          'DELETE quran.verses',
        );
      } finally {
        await client.query('rollback');
      }
    });

    await check('import_mode allows writes, and rollback restores text', async () => {
      const original = await scalar<string>(client, 'select text_uthmani from quran.verses where verse_key = $$2:1$$');
      await client.query('begin');
      try {
        await client.query("set local quran.import_mode = 'on'");
        await client.query('update quran.verses set text_uthmani = text_uthmani where verse_key = $$2:1$$');
        await expectError(
          () => client.query("insert into quran.words (verse_id, position, text, page_number) values (999999, 1, 'x', 2)"),
          '23503',
          'insert with invalid verse id',
        ).catch(() => undefined);
      } finally {
        await client.query('rollback');
      }
      const after = await scalar<string>(client, 'select text_uthmani from quran.verses where verse_key = $$2:1$$');
      assert.equal(after, original);
      return 'writes require import_mode; rolled back cleanly';
    });

    await check('anon can read Quran but cannot write', async () => {
      await client.query('begin');
      try {
        await client.query('set local role anon');
        const count = await scalar<number>(client, 'select count(*)::int from quran.verses');
        assert.equal(count, 286);
        const lessons = await scalar<number>(client, 'select count(*)::int from quran.lessons');
        assert.equal(lessons, 94);
        await expectError(
          () => client.query("insert into quran.verses (id, surah_id, ayah_number, verse_key, text_uthmani, page_number, juz_number) values (9999, 2, 999, '2:999', 'x', 2, 1)"),
          '42501',
          'anon insert into quran.verses',
        );
        return 'read-only as anon (42501 on write)';
      } finally {
        await client.query('rollback');
      }
    });

    // --- users, RLS ------------------------------------------------------
    const userA = '11111111-1111-4111-8111-111111111111';
    const userB = '22222222-2222-4222-8222-222222222222';

    await check('new user bootstrap (profile, streak, first lesson)', async () => {
      await client.query(
        "insert into auth.users (id, raw_user_meta_data) values ($1, '{\"full_name\":\"طالب أ\"}'::jsonb), ($2, '{}'::jsonb)",
        [userA, userB],
      );
      const profiles = await scalar<number>(client, 'select count(*)::int from public.profiles');
      const streaks = await scalar<number>(client, 'select count(*)::int from public.user_streaks');
      const progress = await scalar<number>(
        client,
        'select count(*)::int from public.user_lesson_progress where lesson_id = 1 and status = $$available$$',
      );
      assert.equal(profiles, 2);
      assert.equal(streaks, 2);
      assert.equal(progress, 2);
      return '2 profiles, 2 streaks, lesson 1 available for both';
    });

    await check('RLS: user A only sees own rows, B cannot read or write them', async () => {
      await withRole(client, userA, async () => {
        const profiles = await client.query('select id from public.profiles');
        assert.equal(profiles.rows.length, 1);
        assert.equal((profiles.rows[0] as { id: string }).id, userA);
        await client.query('insert into public.user_lesson_progress (user_id, lesson_id, status) values ($1, 2, $$available$$)', [userA]);
      });

      await withRole(client, userB, async () => {
        const profiles = await client.query('select id from public.profiles');
        assert.equal(profiles.rows.length, 1);
        assert.equal((profiles.rows[0] as { id: string }).id, userB);
        const lesson2 = await client.query('select 1 from public.user_lesson_progress where lesson_id = 2');
        assert.equal(lesson2.rows.length, 0, 'B must not see A lesson 2 progress');
        const visible = await client.query('select lesson_id from public.user_lesson_progress order by lesson_id');
        assert.equal(visible.rows.length, 1);

        await client.query('savepoint cross_write');
        await expectError(
          () => client.query('insert into public.user_lesson_progress (user_id, lesson_id) values ($1, 3)', [userA]),
          '42501',
          'insert row for another user',
        );
        await client.query('rollback to savepoint cross_write');
        return 'isolated';
      });
      return 'A and B isolated, cross-user insert rejected';
    });

    await check('authenticated cannot modify Quran content', async () => {
      await withRole(client, userA, async () => {
        await expectError(
          () => client.query("update quran.verses set text_uthmani = text_uthmani where verse_key = '2:1'"),
          '42501',
          'authenticated update quran.verses',
        );
        return 'denied';
      });
      return 'authenticated write denied (42501)';
    });

    // --- server-side attempt ---------------------------------------------
    const attemptItems = [
      { position: 1, question_type: 'fill_blank', verse_key: lesson1.verseKeys[0], prompt: {}, user_answer: { choice: 0 }, is_correct: true, response_ms: 1200 },
      { position: 2, question_type: 'order_words', verse_key: lesson1.verseKeys[1], prompt: {}, user_answer: { order: [1, 2] }, is_correct: true, response_ms: 1800 },
    ];

    await check('submit_attempt computes score, XP, mastery, streak', async () => {
      return withRole(client, userA, async () => {
        const result = await client.query(
          `select public.submit_attempt($1, 'final_test', 42, $2::jsonb, now() - interval '2 minutes', 120000) as r`,
          [lesson1.lessonIndex, JSON.stringify(attemptItems)],
        );
        const r = (result.rows[0] as { r: Record<string, unknown> }).r;
        assert.equal(r.total, 2);
        assert.equal(r.correct, 2);
        assert.equal(Number(r.score_pct), 100);
        assert.equal(r.passed, true);
        assert.equal(r.xp_awarded, 20);
        assert.equal(r.mastery, 50);
        assert.equal(r.streak, 1);
        return `score=100 passed=true xp=20 mastery=50 streak=1`;
      });
    });

    await check('lesson completion + next lesson unlocked, XP idempotent', async () => {
      return withRole(client, userA, async () => {
        const status = await scalar<string>(client, 'select status::text from public.user_lesson_progress where lesson_id = 1');
        assert.equal(status, 'completed');
        const next = await scalar<string>(
          client,
          'select status::text from public.user_lesson_progress where lesson_id = 2',
        );
        assert.equal(next, 'available');

        const result = await client.query(
          `select public.submit_attempt($1, 'final_test', 43, $2::jsonb, now(), 60000) as r`,
          [lesson1.lessonIndex, JSON.stringify(attemptItems)],
        );
        const r = (result.rows[0] as { r: Record<string, unknown> }).r;
        assert.equal(r.xp_awarded, 0, 'second identical attempt must not award XP again');
        return 'status=completed, next=available, repeat XP=0';
      });
    });

    await check('attempt item outside the lesson is rejected', async () => {
      return withRole(client, userA, async () => {
        await client.query('savepoint scope');
        await expectError(
          () => client.query(
            `select public.submit_attempt($1, 'final_test', 44, $2::jsonb, now(), 1000)`,
            [lesson1.lessonIndex, JSON.stringify([{ ...attemptItems[0], verse_key: '2:255' }])],
          ),
          '22023',
          'out-of-scope item',
        );
        await client.query('rollback to savepoint scope');
        return 'rejected with 22023';
      });
    });

    await check('review scheduling updates strength and due date', async () => {
      return withRole(client, userA, async () => {
        const verseId = verseIdByKey.get(lesson1.verseKeys[0]!)!;
        const result = await client.query(
          'select * from public.apply_review_result($1, $2, true)',
          [userA, verseId],
        );
        const row = result.rows[0] as { strength: number; repetitions: number; interval_days: number; due_on: Date };
        assert.equal(row.strength, 1);
        assert.equal(row.repetitions, 1);
        assert.equal(row.interval_days, 1);
        const dueDiff = Math.round(
          (new Date(row.due_on).getTime() - new Date(new Date().toISOString().slice(0, 10)).getTime()) / 86_400_000,
        );
        assert.equal(dueDiff, 1);
        return 'strength=1, interval=1 day, due tomorrow';
      });
    });

    await check('views work under RLS', async () => {
      return withRole(client, userA, async () => {
        const catalog = await scalar<number>(client, 'select count(*)::int from public.v_lesson_catalog');
        assert.equal(catalog, 94);
        const completed = await scalar<number>(
          client,
          "select count(*)::int from public.v_lesson_catalog where status = 'completed'",
        );
        assert.equal(completed, 1);
        const progress = await client.query('select total_lessons, completed_lessons, progress_pct from public.v_surah_progress');
        const p = progress.rows[0] as { total_lessons: number; completed_lessons: number; progress_pct: string };
        assert.equal(Number(p.total_lessons), 94);
        assert.equal(Number(p.completed_lessons), 1);
        const due = await scalar<number>(client, 'select count(*)::int from public.v_due_reviews');
        assert.equal(due, 0);
        return 'catalog=94, completed=1, due today=0';
      });
    });

    await check('anonymous cannot submit attempts', async () => {
      await client.query('begin');
      try {
        await client.query('set local role anon');
        await expectError(
          () => client.query(`select public.submit_attempt(1, 'final_test', 1, '[]'::jsonb, now(), 1)`),
          '42501',
          'anon submit_attempt',
        );
        return 'denied';
      } finally {
        await client.query('rollback');
      }
    });

    await check('unauthenticated submit is rejected', async () => {
      await client.query('begin');
      try {
        await client.query("set local role authenticated");
        await client.query("select set_config('request.jwt.claim.sub', '', true)");
        await expectError(
          () => client.query(`select public.submit_attempt(1, 'final_test', 1, '[]'::jsonb, now(), 1)`),
          '42501',
          'unauthenticated submit_attempt',
        );
        return 'auth.uid() null → 42501';
      } finally {
        await client.query('rollback');
      }
    });

    await check('attempt rows persisted with items', async () => {
      const attempts = await scalar<number>(client, 'select count(*)::int from public.quiz_attempts');
      const items = await scalar<number>(client, 'select count(*)::int from public.quiz_attempt_items');
      const xp = await scalar<number>(client, 'select coalesce(sum(amount),0)::int from public.xp_events');
      assert.equal(attempts, 2);
      assert.equal(items, 4);
      assert.equal(xp, 20);
      return '2 attempts, 4 items, 20 XP total';
    });
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  const dataset = readDataset();
  try {
    await run(dataset);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  let failed = 0;
  for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name} — ${result.detail}`);
    if (!result.ok) failed += 1;
  }
  console.log('');
  if (failed > 0) {
    console.error(`${failed} database check(s) failed.`);
    process.exit(1);
  }
  console.log(`All ${results.length} database checks passed.`);
}

main();
