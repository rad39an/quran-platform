import type { ImportDataset, LessonDraft, PageVerse } from '../quran/types';
import { LESSON_COUNT } from '../progress/progression';

/**
 * Reads a lesson's verses from the approved dataset. The lesson file is the
 * only source of ranges; verse text is never written in components.
 */

export class LessonDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LessonDataError';
  }
}

/** URL param → lesson number, or null (never a silent fallback). */
export function parseLessonParam(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,2}$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= LESSON_COUNT ? value : null;
}

export function findLesson(dataset: ImportDataset, lessonIndex: number): LessonDraft | null {
  if (!Number.isInteger(lessonIndex) || lessonIndex < 1 || lessonIndex > LESSON_COUNT) return null;
  return dataset.lessons.find((lesson) => lesson.lessonIndex === lessonIndex) ?? null;
}

export function verseIndex(dataset: ImportDataset): Map<string, PageVerse> {
  const map = new Map<string, PageVerse>();
  for (const page of dataset.pages) {
    for (const verse of page.verses) map.set(verse.verseKey, verse);
  }
  return map;
}

/**
 * Returns the lesson's verses in Quran order. Throws if a key is missing or the
 * count disagrees, so a partial lesson can never be rendered as complete.
 */
export function versesForLesson(
  dataset: ImportDataset,
  lesson: LessonDraft,
  index: Map<string, PageVerse> = verseIndex(dataset),
): PageVerse[] {
  const verses: PageVerse[] = [];
  for (const key of lesson.verseKeys) {
    const verse = index.get(key);
    if (!verse) throw new LessonDataError(`الآية ${key} غير موجودة في بيانات المصحف.`);
    verses.push(verse);
  }
  if (verses.length !== lesson.verseCount) {
    throw new LessonDataError(
      `عدد آيات الدرس ${lesson.lessonIndex} لا يطابق البيانات المعتمدة.`,
    );
  }
  return verses;
}

/** Page numbers a lesson spans, in reading order (usually one). */
export function lessonPages(lesson: LessonDraft, verses: readonly PageVerse[]): number[] {
  const pages = new Set<number>();
  for (const verse of verses) pages.add(verse.pageNumber);
  if (pages.size === 0) pages.add(lesson.pageNumber);
  return [...pages].sort((a, b) => a - b);
}
