import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ImportDataset, LessonDraft, PageVerse } from '../../src/domain/quran/types';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const GENERATED_DIR = resolve(projectRoot, 'data/generated');
export const DATASET_PATH = resolve(GENERATED_DIR, 'quran-2.json');
export const MANIFEST_PATH = resolve(GENERATED_DIR, 'manifest.json');
export const RAW_DIR = resolve(GENERATED_DIR, 'raw');
export const FROZEN_LESSONS_PATH = resolve(projectRoot, 'data/lessons-baqarah.json');

/**
 * sha256 over the canonical content: verse order, verse key, page number and
 * Tanzil Uthmani text. The exact separators make the checksum stable.
 */
export function computeChecksum(verses: readonly PageVerse[]): string {
  const hash = createHash('sha256');
  for (const verse of verses) {
    hash.update(`${verse.verseKey}\t${verse.pageNumber}\t${verse.text}\n`, 'utf8');
  }
  return hash.digest('hex');
}

/** sha256 over the frozen lesson ranges: proves the approved boundaries did not drift. */
export function computeLessonsChecksum(lessons: readonly LessonDraft[]): string {
  const hash = createHash('sha256');
  for (const lesson of lessons) {
    hash.update(
      `${lesson.lessonIndex}\t${lesson.pageNumber}\t${lesson.half}\t${lesson.fromVerseKey}\t${lesson.toVerseKey}\t${lesson.verseKeys.join(',')}\n`,
      'utf8',
    );
  }
  return hash.digest('hex');
}

export function flattenVerses(dataset: Pick<ImportDataset, 'pages'>): PageVerse[] {
  return dataset.pages
    .slice()
    .sort((a, b) => a.pageNumber - b.pageNumber)
    .flatMap((page) =>
      page.verses
        .slice()
        .sort((a, b) => a.surahId - b.surahId || a.ayahNumber - b.ayahNumber),
    );
}

/** Writes both files to temporary names first, then renames them (atomic replace). */
export function writeDataset(dataset: ImportDataset): void {
  mkdirSync(GENERATED_DIR, { recursive: true });
  const datasetTemp = `${DATASET_PATH}.tmp`;
  const manifestTemp = `${MANIFEST_PATH}.tmp`;
  writeFileSync(datasetTemp, `${JSON.stringify(dataset, null, 2)}\n`, 'utf8');
  writeFileSync(
    manifestTemp,
    `${JSON.stringify(
      {
        edition: dataset.edition.id,
        script: dataset.edition.script,
        surah: dataset.surah.id,
        checksumSha256: dataset.checksumSha256,
        lessonsChecksumSha256: dataset.lessonsChecksumSha256,
        sourceSha256: dataset.edition.sourceSha256,
        importedAt: dataset.importedAt,
        stats: dataset.stats,
        source: {
          name: dataset.edition.sourceName,
          url: dataset.edition.sourceUrl,
          version: dataset.edition.sourceVersion,
          license: dataset.edition.licenseNote,
        },
        wordCountRule:
          'Whitespace units after attaching standalone Quranic marks to their word; 2:181 "بَعْدَ مَا" is one unit (approved Phase 0 count).',
        lessonBoundaries: {
          source: 'data/lessons-baqarah.json',
          approvedAt: '2026-11-29',
          note: 'Verse ranges frozen from the approved Phase 0 lessons. half is approximate, not a line layout.',
        },
        lessons: dataset.lessons.map((lesson) => ({
          index: lesson.lessonIndex,
          page: lesson.pageNumber,
          half: lesson.half,
          from: lesson.fromVerseKey,
          to: lesson.toVerseKey,
          verses: lesson.verseCount,
        })),
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  renameSync(datasetTemp, DATASET_PATH);
  renameSync(manifestTemp, MANIFEST_PATH);
}

export function datasetExists(): boolean {
  return existsSync(DATASET_PATH);
}

export function readDataset(): ImportDataset {
  if (!existsSync(DATASET_PATH)) {
    throw new Error(
      `Dataset not found at ${DATASET_PATH}. The approved file is committed in git; restore it or run "npm run import:quran" (needs network).`,
    );
  }
  return JSON.parse(readFileSync(DATASET_PATH, 'utf8')) as ImportDataset;
}

const LESSON_HALVES = new Set(['full', 'top', 'bottom']);

export interface FrozenLessonsFile {
  surah: number;
  version: string;
  approvedAt: string;
  note: string;
  lessonCount: number;
  lessons: LessonDraft[];
}

/** Reads the committed, approved lesson ranges. Never fetches or recomputes them. */
export function readFrozenLessons(): FrozenLessonsFile {
  if (!existsSync(FROZEN_LESSONS_PATH)) {
    throw new Error(`Frozen lessons not found at ${FROZEN_LESSONS_PATH}.`);
  }
  const raw = JSON.parse(readFileSync(FROZEN_LESSONS_PATH, 'utf8')) as FrozenLessonsFile;
  if (!Array.isArray(raw.lessons) || raw.lessons.length === 0) {
    throw new Error('Frozen lessons file has no lessons.');
  }
  for (const lesson of raw.lessons) {
    const ok =
      Number.isInteger(lesson.lessonIndex) &&
      Number.isInteger(lesson.unitIndex) &&
      Number.isInteger(lesson.pageNumber) &&
      LESSON_HALVES.has(lesson.half) &&
      typeof lesson.fromVerseKey === 'string' &&
      typeof lesson.toVerseKey === 'string' &&
      Array.isArray(lesson.verseKeys) &&
      lesson.verseKeys.length > 0 &&
      lesson.verseCount === lesson.verseKeys.length;
    if (!ok) {
      throw new Error(`Frozen lesson ${lesson.lessonIndex ?? '?'} is malformed.`);
    }
  }
  return raw;
}

export function readManifest(): {
  checksumSha256: string;
  lessonsChecksumSha256: string;
  stats: ImportDataset['stats'];
  importedAt: string;
} {
  if (!existsSync(MANIFEST_PATH)) {
    throw new Error(`Manifest not found at ${MANIFEST_PATH}. Run "npm run import:quran" first.`);
  }
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
}
