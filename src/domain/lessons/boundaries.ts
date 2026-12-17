import type { LessonDraft, PageVerse } from '../quran/types';
import { isNextVerse } from '../quran/verseKey';

/**
 * Lesson coverage and frozen-range validation.
 *
 * Phase 0 approved 94 lesson boundaries as verse ranges. They were originally
 * proposed from mushaf page halves, but no licensed source provides the line
 * numbers that would prove a line-accurate half. The `half` label is therefore
 * an approximate page grouping and must not be described as a verified line
 * layout. The ranges themselves are frozen in `data/lessons-baqarah.json` and
 * never recomputed from an external API.
 */

export const APPROVED_LESSON_COUNT = 94;

export interface LessonCoverage {
  verseKeys: string[];
  duplicated: string[];
  missing: string[];
  outOfOrder: string[];
}

/** Coverage check used by the importer and the tests. */
export function checkLessonCoverage(
  orderedVerseKeys: readonly string[],
  lessons: readonly Pick<LessonDraft, 'verseKeys' | 'fromVerseKey' | 'toVerseKey'>[],
): LessonCoverage {
  const seen = new Map<string, number>();
  const flat: string[] = [];
  const outOfOrder: string[] = [];

  for (const lesson of lessons) {
    if (lesson.verseKeys[0] !== lesson.fromVerseKey) outOfOrder.push(lesson.fromVerseKey);
    if (lesson.verseKeys[lesson.verseKeys.length - 1] !== lesson.toVerseKey) {
      outOfOrder.push(lesson.toVerseKey);
    }
    for (let i = 1; i < lesson.verseKeys.length; i += 1) {
      const previous = lesson.verseKeys[i - 1];
      const current = lesson.verseKeys[i];
      if (previous && current && !isNextVerse(previous, current)) {
        outOfOrder.push(current);
      }
    }
    for (const key of lesson.verseKeys) {
      seen.set(key, (seen.get(key) ?? 0) + 1);
      flat.push(key);
    }
  }

  const duplicated = [...seen.entries()].filter(([, count]) => count > 1).map(([key]) => key);
  const expected = new Set(orderedVerseKeys);
  const missing = orderedVerseKeys.filter((key) => !seen.has(key));
  const unexpected = [...seen.keys()].filter((key) => !expected.has(key));

  return { verseKeys: flat, duplicated, missing, outOfOrder: [...outOfOrder, ...unexpected] };
}

export interface FrozenLessonIssues {
  count: string[];
  coverage: string[];
  ranges: string[];
  pages: string[];
  halfs: string[];
}

/**
 * Validates frozen lessons against the imported verses: every verse once, in
 * order, no verse split, each lesson on one mushaf page, and a coherent
 * top/bottom ordering inside a page.
 */
export function validateFrozenLessons(
  lessons: readonly LessonDraft[],
  verses: readonly Pick<PageVerse, 'verseKey' | 'pageNumber'>[],
  expectedCount = APPROVED_LESSON_COUNT,
): FrozenLessonIssues {
  const issues: FrozenLessonIssues = { count: [], coverage: [], ranges: [], pages: [], halfs: [] };

  if (lessons.length !== expectedCount) {
    issues.count.push(`expected ${expectedCount} lessons, found ${lessons.length}`);
  }

  const pageOfVerse = new Map(verses.map((verse) => [verse.verseKey, verse.pageNumber]));
  const coverage = checkLessonCoverage(
    verses.map((verse) => verse.verseKey),
    lessons,
  );
  for (const key of coverage.missing) issues.coverage.push(`missing ${key}`);
  for (const key of coverage.duplicated) issues.coverage.push(`duplicated ${key}`);
  for (const key of coverage.outOfOrder) issues.coverage.push(`out of order ${key}`);

  for (const lesson of lessons) {
    if (lesson.verseKeys.length !== lesson.verseCount) {
      issues.ranges.push(`lesson ${lesson.lessonIndex}: verseCount mismatch`);
    }
    if (lesson.verseKeys[0] !== lesson.fromVerseKey) {
      issues.ranges.push(`lesson ${lesson.lessonIndex}: fromVerseKey mismatch`);
    }
    if (lesson.verseKeys[lesson.verseKeys.length - 1] !== lesson.toVerseKey) {
      issues.ranges.push(`lesson ${lesson.lessonIndex}: toVerseKey mismatch`);
    }
    for (const key of lesson.verseKeys) {
      const page = pageOfVerse.get(key);
      if (page === undefined) {
        issues.pages.push(`lesson ${lesson.lessonIndex}: unknown verse ${key}`);
      } else if (page !== lesson.pageNumber) {
        issues.pages.push(
          `lesson ${lesson.lessonIndex}: ${key} is on page ${page}, lesson claims ${lesson.pageNumber}`,
        );
      }
    }
  }

  for (let index = 1; index < lessons.length; index += 1) {
    const previous = lessons[index - 1]!;
    const current = lessons[index]!;
    const last = previous.verseKeys[previous.verseKeys.length - 1];
    const first = current.verseKeys[0];
    if (last && first && !isNextVerse(last, first)) {
      issues.ranges.push(`gap between ${last} and ${first}`);
    }
    if (current.lessonIndex !== previous.lessonIndex + 1) {
      issues.ranges.push(`lesson index jump at ${current.lessonIndex}`);
    }
  }

  const byPage = new Map<number, LessonDraft[]>();
  for (const lesson of lessons) {
    const list = byPage.get(lesson.pageNumber) ?? [];
    list.push(lesson);
    byPage.set(lesson.pageNumber, list);
  }
  for (const [page, pageLessons] of byPage) {
    if (pageLessons.length > 2) {
      issues.halfs.push(`page ${page}: ${pageLessons.length} lessons`);
    }
    if (pageLessons.length === 1) {
      if (pageLessons[0]!.half !== 'full') {
        issues.halfs.push(`page ${page}: single lesson is not "full"`);
      }
    } else {
      if (pageLessons[0]!.half !== 'top' || pageLessons[1]!.half !== 'bottom') {
        issues.halfs.push(`page ${page}: halves are not ordered top/bottom`);
      }
    }
  }

  return issues;
}

export function hasIssues(issues: FrozenLessonIssues): boolean {
  return Object.values(issues).some((list) => list.length > 0);
}
