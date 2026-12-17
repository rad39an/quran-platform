import type { ImportDataset, PageVerse } from './types';

/** Immutable Phase 0 expectations; the UI refuses to render anything else. */
export const APPROVED_COUNTS = {
  pages: 48,
  verses: 286,
  words: 6116,
  lessons: 94,
} as const;

export class DatasetValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatasetValidationError';
  }
}

function fail(message: string): never {
  throw new DatasetValidationError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function validateVerse(verse: unknown, pageNumber: number, keys: Set<string>): void {
  if (!isRecord(verse)) fail('بيانات آية غير صالحة.');
  const { verseKey, surahId, ayahNumber, text, words, pageNumber: versePage } = verse;
  if (typeof verseKey !== 'string' || !verseKey.startsWith('2:')) fail('مفتاح آية غير متوقع.');
  if (keys.has(verseKey)) fail(`آية مكررة: ${verseKey}`);
  keys.add(verseKey);
  if (typeof text !== 'string' || text.trim().length === 0) fail(`نص فارغ في ${verseKey}`);
  if (versePage !== pageNumber) fail(`صفحة الآية ${verseKey} لا تطابق صفحتها.`);
  if (!Array.isArray(words) || words.length === 0) fail(`كلمات مفقودة في ${verseKey}`);

  const parts: string[] = [];
  for (const word of words) {
    if (!isRecord(word) || typeof word.text !== 'string' || word.text.length === 0) {
      fail(`كلمة غير صالحة في ${verseKey}`);
    }
    parts.push(word.text);
  }
  if (parts.join(' ') !== text) fail(`نص ${verseKey} لا يساوي تركيب كلماته.`);

  const key = typeof verseKey === 'string' ? verseKey.split(':') : [];
  if (Number(key[1]) !== ayahNumber || surahId !== 2) fail(`ترقيم ${verseKey} غير متسق.`);
  void verse;
}

/**
 * Validates shape, coverage and — most importantly — that every verse text is
 * exactly its words joined by a space, so the UI can never show altered text.
 */
export function validateImportDataset(
  raw: unknown,
  expected: { pages: number; verses: number; words: number; lessons: number } = APPROVED_COUNTS,
): ImportDataset {
  if (!isRecord(raw)) fail('ملف البيانات غير صالح.');
  if (!isRecord(raw.edition) || raw.edition.id !== 'tanzil-uthmani-1.1') {
    fail('إصدار النص ليس tanzil-uthmani-1.1.');
  }
  if (!isRecord(raw.surah) || raw.surah.id !== 2) fail('السورة المستوردة ليست البقرة.');
  if (!Array.isArray(raw.pages) || raw.pages.length === 0) fail('لا صفحات في البيانات.');
  if (!Array.isArray(raw.lessons)) fail('لا دروس في البيانات.');
  if (!isRecord(raw.stats)) fail('لا إحصاءات في البيانات.');

  const keys = new Set<string>();
  let verseCount = 0;
  let wordCount = 0;
  let previousPage = 0;

  for (const page of raw.pages) {
    if (!isRecord(page)) fail('صفحة غير صالحة.');
    const pageNumber = page.pageNumber;
    if (typeof pageNumber !== 'number' || !Number.isInteger(pageNumber) || pageNumber < 2) {
      fail('رقم صفحة غير صالح.');
    }
    if (previousPage !== 0 && pageNumber !== previousPage + 1) fail('صفحات غير متصلة.');
    previousPage = pageNumber;
    if (typeof page.juzNumber !== 'number' || page.juzNumber < 1 || page.juzNumber > 30) {
      fail(`جزء غير صالح في الصفحة ${pageNumber}.`);
    }
    if (!Array.isArray(page.verses) || page.verses.length === 0) {
      fail(`الصفحة ${pageNumber} بلا آيات.`);
    }
    for (const verse of page.verses) {
      validateVerse(verse, pageNumber, keys);
      verseCount += 1;
      wordCount += (verse as PageVerse).words.length;
    }
  }

  if (verseCount !== raw.stats.verses || verseCount !== expected.verses) {
    fail(`عدد الآيات ${verseCount} لا يطابق ${expected.verses}.`);
  }
  if (raw.pages.length !== raw.stats.pages || raw.pages.length !== expected.pages) {
    fail(`عدد الصفحات ${raw.pages.length} لا يطابق ${expected.pages}.`);
  }
  if (wordCount !== raw.stats.words || wordCount !== expected.words) {
    fail(`عدد الكلمات ${wordCount} لا يطابق ${expected.words}.`);
  }
  if (raw.lessons.length !== raw.stats.lessons || raw.lessons.length !== expected.lessons) {
    fail(`عدد الدروس ${raw.lessons.length} لا يطابق ${expected.lessons}.`);
  }

  const covered = new Set<string>();
  for (const lesson of raw.lessons) {
    if (!isRecord(lesson) || !Array.isArray(lesson.verseKeys)) fail('درس غير صالح.');
    for (const key of lesson.verseKeys) {
      if (typeof key !== 'string' || !keys.has(key)) fail(`درس يشير إلى آية غير موجودة: ${key}`);
      if (covered.has(key)) fail(`الآية ${key} مكررة بين الدروس.`);
      covered.add(key);
    }
  }
  if (covered.size !== expected.verses) fail('تغطية الدروس لا تساوي عدد الآيات.');

  return raw as unknown as ImportDataset;
}
