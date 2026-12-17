/**
 * Import Al-Baqarah from Tanzil (Uthmani 1.1, marks=true&rub=true) and attach
 * the frozen Phase 0 lesson ranges (94 lessons, verse ranges only).
 *
 * Build-time only: the app never calls a Quran API at runtime. The text is
 * never edited; see scripts/lib/tanzil.ts for the two structural rules
 * (basmala in 2:1, approved word grouping).
 *
 * Nothing replaces the current dataset until every check passes: the dataset
 * and manifest are written to temporary files first, then renamed.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hasIssues, validateFrozenLessons } from '../src/domain/lessons/boundaries';
import type { ImportDataset, LessonDraft, MushafPage } from '../src/domain/quran/types';
import {
  DATASET_PATH,
  GENERATED_DIR,
  MANIFEST_PATH,
  RAW_DIR,
  computeChecksum,
  computeLessonsChecksum,
  readFrozenLessons,
  writeDataset,
} from './lib/dataset';
import {
  APPROVED_WORD_COUNT,
  TANZIL_LICENSE_URL,
  TANZIL_META_URL,
  TANZIL_TEXT_URL,
  buildSurah,
  download,
} from './lib/tanzil';

const SURAH_ID = 2;
const AYAH_COUNT = 286;
const APPROVED_LESSON_COUNT = 94;
const APPROVED_PAGE_START = 2;
const APPROVED_PAGE_END = 49;

interface PreviousVerse {
  verseKey: string;
  text: string;
  pageNumber: number;
}

/** Loads the pre-existing dataset in either the QPC or the Tanzil shape. */
function readPreviousVerses(): PreviousVerse[] | null {
  const candidates = [
    resolve(GENERATED_DIR, 'backup/quran-2.pre-tanzil.json'),
    DATASET_PATH,
  ];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8')) as {
        pages?: { pageNumber: number; verses: Record<string, unknown>[] }[];
      };
      const verses: PreviousVerse[] = [];
      for (const page of raw.pages ?? []) {
        for (const verse of page.verses) {
          const text =
            (verse.text as string | undefined) ??
            (verse.textUthmani as string | undefined) ??
            (verse.textQpcHafs as string | undefined);
          if (!text) continue;
          verses.push({
            verseKey: String(verse.verseKey),
            text,
            pageNumber: Number(verse.pageNumber ?? page.pageNumber),
          });
        }
      }
      if (verses.length > 0) return verses;
    } catch {
      // ignore malformed backups and try the next candidate
    }
  }
  return null;
}

async function run(): Promise<void> {
  console.log('Importing Al-Baqarah from Tanzil (Uthmani 1.1, marks + rub)…');

  const textSource = await download(TANZIL_TEXT_URL, 'Tanzil text');
  const metaSource = await download(TANZIL_META_URL, 'Tanzil metadata');
  console.log(`  text:     ${textSource.bytes} bytes, sha256 ${textSource.sha256.slice(0, 12)}…`);
  console.log(`  metadata: ${metaSource.bytes} bytes, sha256 ${metaSource.sha256.slice(0, 12)}…`);

  const built = buildSurah(textSource, metaSource, SURAH_ID);
  const verses = built.verses;

  if (verses.length !== AYAH_COUNT) throw new Error(`Expected 286 verses, got ${verses.length}`);
  if (built.wordTotal !== APPROVED_WORD_COUNT) {
    throw new Error(
      `Word count is ${built.wordTotal}, expected the approved ${APPROVED_WORD_COUNT}. Refusing to continue.`,
    );
  }

  const pageNumbers = [...new Set(verses.map((verse) => verse.pageNumber))].sort((a, b) => a - b);
  if (pageNumbers.length !== 48) throw new Error(`Expected 48 pages, got ${pageNumbers.length}`);
  for (let page = APPROVED_PAGE_START; page <= APPROVED_PAGE_END; page += 1) {
    if (!pageNumbers.includes(page)) throw new Error(`Missing page ${page}`);
  }
  if (pageNumbers[0] !== APPROVED_PAGE_START || pageNumbers[47] !== APPROVED_PAGE_END) {
    throw new Error(`Page range is ${pageNumbers[0]}..${pageNumbers[47]}`);
  }

  const pages: MushafPage[] = pageNumbers.map((pageNumber) => {
    const pageVerses = verses.filter((verse) => verse.pageNumber === pageNumber);
    return { pageNumber, juzNumber: pageVerses[0]!.juzNumber, verses: pageVerses };
  });

  // Literal identity with the approved QPC-era Uthmani text (and its pages).
  const previous = readPreviousVerses();
  let textMatches = 0;
  let pageMatches = 0;
  if (previous) {
    const previousByKey = new Map(previous.map((verse) => [verse.verseKey, verse]));
    for (const verse of verses) {
      const before = previousByKey.get(verse.verseKey);
      if (!before) continue;
      if (before.text.trim() === verse.text.trim()) textMatches += 1;
      if (before.pageNumber === verse.pageNumber) pageMatches += 1;
    }
    if (textMatches !== AYAH_COUNT) {
      throw new Error(
        `Text differs from the current approved text in ${AYAH_COUNT - textMatches} verse(s); refusing to replace it.`,
      );
    }
    if (pageMatches !== AYAH_COUNT) {
      throw new Error(
        `Page numbers differ from the current dataset in ${AYAH_COUNT - pageMatches} verse(s).`,
      );
    }
    console.log(`  text identity: ${textMatches}/286, page identity: ${pageMatches}/286`);
  } else {
    console.log('  no previous dataset found; identity check skipped');
  }

  const frozen = readFrozenLessons();
  if (frozen.surah !== SURAH_ID) throw new Error('Frozen lessons belong to another surah');
  const lessons: LessonDraft[] = frozen.lessons;
  const issues = validateFrozenLessons(lessons, verses);
  if (hasIssues(issues)) {
    throw new Error(`Frozen lesson validation failed: ${JSON.stringify(issues)}`);
  }
  if (lessons.length !== APPROVED_LESSON_COUNT) {
    throw new Error(`Expected ${APPROVED_LESSON_COUNT} lessons, got ${lessons.length}`);
  }

  const checksumSha256 = computeChecksum(verses);
  const lessonsChecksumSha256 = computeLessonsChecksum(lessons);

  const dataset: ImportDataset = {
    edition: {
      id: 'tanzil-uthmani-1.1',
      nameAr: 'مصحف المدينة — رواية حفص عن عاصم (نص عثماني)',
      mushafId: 1,
      script: 'uthmani',
      pagesCount: 604,
      sourceName: 'Tanzil Project — Quran Text (Uthmani)',
      sourceUrl: TANZIL_LICENSE_URL,
      sourceVersion: 'Uthmani 1.1 (February 2021), marks=true&rub=true',
      sourceSha256: textSource.sha256,
      licenseNote:
        'Tanzil terms: verbatim copies are allowed, changing the text is not allowed; credit Tanzil Project and link tanzil.net (DATA_SOURCES.md §14).',
    },
    surah: built.surah,
    pages,
    lessons,
    checksumSha256,
    lessonsChecksumSha256,
    importedAt: new Date().toISOString(),
    stats: {
      pages: pages.length,
      verses: verses.length,
      words: built.wordTotal,
      lessons: lessons.length,
    },
  };

  // ---- Final gate: only now touch the generated files ---------------------
  mkdirSync(RAW_DIR, { recursive: true });
  writeFileSync(resolve(RAW_DIR, 'tanzil-uthmani-1.1.txt'), textSource.body, 'utf8');
  writeFileSync(resolve(RAW_DIR, 'tanzil-quran-data.xml'), metaSource.body, 'utf8');

  // Keep the pre-Tanzil dataset as evidence the first time around.
  const backup = resolve(GENERATED_DIR, 'backup/quran-2.pre-tanzil.json');
  if (existsSync(DATASET_PATH) && !existsSync(backup)) {
    mkdirSync(resolve(GENERATED_DIR, 'backup'), { recursive: true });
    copyFileSync(DATASET_PATH, backup);
  }

  writeDataset(dataset);
  if (!existsSync(DATASET_PATH) || !existsSync(MANIFEST_PATH)) {
    throw new Error('Dataset files were not written');
  }

  const report = {
    importedAt: dataset.importedAt,
    source: dataset.edition.sourceName,
    sourceUrl: TANZIL_LICENSE_URL,
    sourceVersion: dataset.edition.sourceVersion,
    sourceSha256: textSource.sha256,
    metadataSha256: metaSource.sha256,
    textMatchesPrevious: textMatches,
    pageMatchesPrevious: pageMatches,
    stats: dataset.stats,
    wordCountRule:
      'Whitespace units after attaching standalone Quranic marks to their word; 2:181 "بَعْدَ مَا" is one unit.',
    checksumSha256,
    lessonsChecksumSha256,
    frozenLessons: { source: 'data/lessons-baqarah.json', version: frozen.version },
  };
  writeFileSync(
    resolve(GENERATED_DIR, 'tanzil-import-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );

  console.log('Import complete:');
  console.log(
    `  pages:   ${pages.length} (${pages[0]!.pageNumber}..${pages[pages.length - 1]!.pageNumber})`,
  );
  console.log(`  verses:  ${verses.length}`);
  console.log(`  words:   ${built.wordTotal}`);
  console.log(`  lessons: ${lessons.length} (frozen verse ranges)`);
  console.log(`  checksum: ${checksumSha256}`);
  console.log(`  lessons checksum: ${lessonsChecksumSha256}`);
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
