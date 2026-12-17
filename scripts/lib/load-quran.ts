import type { ImportDataset, LessonDraft, MushafPage, PageVerse } from '../../src/domain/quran/types';

export interface Queryable {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
}

const BATCH_SIZE = 400;

async function insertRows(
  db: Queryable,
  table: string,
  columns: string[],
  rows: unknown[][],
  options: { overrideSystemValues?: boolean } = {},
): Promise<void> {
  for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
    const batch = rows.slice(offset, offset + BATCH_SIZE);
    const values: unknown[] = [];
    const tuples = batch.map((row) => {
      const placeholders = row.map((value) => {
        values.push(value);
        return `$${values.length}`;
      });
      return `(${placeholders.join(', ')})`;
    });
    await db.query(
      `insert into ${table} (${columns.join(', ')}) ${
        options.overrideSystemValues ? 'overriding system value ' : ''
      }values ${tuples.join(', ')}`,
      values,
    );
  }
}

function orderedVerses(page: MushafPage): PageVerse[] {
  return [...page.verses].sort((a, b) => a.ayahNumber - b.ayahNumber);
}

/**
 * Loads the imported dataset into Postgres inside one transaction, with
 * `quran.import_mode = 'on'`. Content tables are replaced; this is meant for a
 * fresh content import (user progress rows reference lesson ids, which are
 * stable and equal to their lesson index).
 */
export async function loadQuranDataset(
  db: Queryable,
  dataset: ImportDataset,
): Promise<{ verses: number; words: number; lessons: number }> {
  const verses = dataset.pages.flatMap((page) => orderedVerses(page));
  const wordRows = verses.flatMap((verse) =>
    verse.words.map((word) => [verse.id, word.position, word.text, word.pageNumber]),
  );
  const wordCount = wordRows.length;
  const lessons = [...dataset.lessons].sort((a, b) => a.lessonIndex - b.lessonIndex);
  const verseIdByKey = new Map(verses.map((verse) => [verse.verseKey, verse.id]));

  await db.query('begin');
  try {
    await db.query("set local quran.import_mode = 'on'");

    await db.query('delete from quran.lesson_verses');
    await db.query('delete from quran.lessons');
    await db.query('delete from quran.words');
    await db.query('delete from quran.verses');
    await db.query('delete from quran.pages');
    await db.query('delete from quran.import_runs');
    await db.query('delete from quran.editions');
    await db.query('delete from quran.surahs');

    await insertRows(
      db,
      'quran.surahs',
      [
        'id',
        'name_ar',
        'name_latin',
        'name_en',
        'verses_count',
        'revelation_place',
        'page_start',
        'page_end',
      ],
      [
        [
          dataset.surah.id,
          dataset.surah.nameAr,
          dataset.surah.nameLatin,
          dataset.surah.nameEn,
          dataset.surah.versesCount,
          dataset.surah.revelationPlace,
          dataset.surah.pageStart,
          dataset.surah.pageEnd,
        ],
      ],
    );

    await insertRows(
      db,
      'quran.editions',
      [
        'id',
        'name_ar',
        'mushaf_id',
        'script',
        'pages_count',
        'source_name',
        'source_url',
        'source_version',
        'checksum_sha256',
        'source_sha256',
        'license_note',
      ],
      [
        [
          dataset.edition.id,
          dataset.edition.nameAr,
          dataset.edition.mushafId,
          dataset.edition.script,
          dataset.edition.pagesCount,
          dataset.edition.sourceName,
          dataset.edition.sourceUrl,
          dataset.edition.sourceVersion,
          dataset.checksumSha256,
          dataset.edition.sourceSha256,
          dataset.edition.licenseNote,
        ],
      ],
    );

    await insertRows(
      db,
      'quran.pages',
      [
        'edition_id',
        'page_number',
        'juz_number',
        'first_verse_key',
        'last_verse_key',
      ],
      [...dataset.pages]
        .sort((a, b) => a.pageNumber - b.pageNumber)
        .map((page) => {
          const pageVerses = orderedVerses(page);
          return [
            dataset.edition.id,
            page.pageNumber,
            page.juzNumber,
            pageVerses[0]!.verseKey,
            pageVerses[pageVerses.length - 1]!.verseKey,
          ];
        }),
    );

    await insertRows(
      db,
      'quran.verses',
      [
        'id',
        'surah_id',
        'ayah_number',
        'verse_key',
        'text_uthmani',
        'page_number',
        'juz_number',
        'sajda',
      ],
      verses.map((verse) => [
        verse.id,
        verse.surahId,
        verse.ayahNumber,
        verse.verseKey,
        verse.text,
        verse.pageNumber,
        verse.juzNumber,
        verse.sajda,
      ]),
    );

    await insertRows(
      db,
      'quran.words',
      ['verse_id', 'position', 'text', 'page_number'],
      wordRows,
    );

    await insertRows(
      db,
      'quran.lessons',
      [
        'id',
        'edition_id',
        'surah_id',
        'lesson_index',
        'unit_index',
        'page_number',
        'half',
        'from_verse_key',
        'to_verse_key',
        'from_verse_id',
        'to_verse_id',
        'verse_count',
        'split_policy',
        'is_published',
      ],
      lessons.map((lesson: LessonDraft) => [
        lesson.lessonIndex,
        dataset.edition.id,
        dataset.surah.id,
        lesson.lessonIndex,
        lesson.unitIndex,
        lesson.pageNumber,
        lesson.half,
        lesson.fromVerseKey,
        lesson.toVerseKey,
        verseIdByKey.get(lesson.fromVerseKey),
        verseIdByKey.get(lesson.toVerseKey),
        lesson.verseCount,
        'verse-range-frozen',
        true,
      ]),
      { overrideSystemValues: true },
    );

    await insertRows(
      db,
      'quran.lesson_verses',
      ['lesson_id', 'verse_id', 'position'],
      lessons.flatMap((lesson) =>
        lesson.verseKeys.map((key, index) => [
          lesson.lessonIndex,
          verseIdByKey.get(key),
          index + 1,
        ]),
      ),
    );

    await db.query(
      `insert into quran.reciters
         (id, name_ar, name_en, style, provider, audio_template, bitrate_kbps, license_note)
       values
         (1, 'مشاري راشد العفاسي', 'Mishary Rashid Alafasy', 'Murattal', 'quran-cdn',
          'https://audio.qurancdn.com/Alafasy/mp3/{surah3}{ayah3}.mp3', 128,
          'Quran.com audio CDN — attribution required, no re-hosting (DATA_SOURCES.md §5).'),
         (2, 'مشاري راشد العفاسي', 'Mishary Rashid Alafasy', 'Murattal', 'islamic-network',
          'https://cdn.islamic.network/quran/audio/128/ar.alafasy/{global}.mp3', 128,
          'Islamic Network CDN — free, attribution required (DATA_SOURCES.md §5).')
       on conflict (id) do update set
         name_ar = excluded.name_ar,
         audio_template = excluded.audio_template,
         license_note = excluded.license_note`,
    );

    await db.query(
      `insert into quran.import_runs
         (edition_id, source, source_version, finished_at, status, stats, checksum)
       values ($1, $2, $3, now(), 'succeeded', $4::jsonb, $5)`,
      [
        dataset.edition.id,
        dataset.edition.sourceName,
        dataset.edition.sourceVersion,
        JSON.stringify(dataset.stats),
        dataset.checksumSha256,
      ],
    );

    await db.query('commit');
  } catch (error) {
    await db.query('rollback');
    throw error;
  }

  return { verses: verses.length, words: wordCount, lessons: lessons.length };
}
