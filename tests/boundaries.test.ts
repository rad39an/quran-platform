import { describe, expect, it } from 'vitest';
import {
  checkLessonCoverage,
  hasIssues,
  validateFrozenLessons,
} from '../src/domain/lessons/boundaries';
import type { LessonDraft, PageVerse } from '../src/domain/quran/types';

function verse(ayah: number, page: number): Pick<PageVerse, 'verseKey' | 'pageNumber'> {
  return { verseKey: `2:${ayah}`, pageNumber: page };
}

function lesson(
  index: number,
  page: number,
  half: LessonDraft['half'],
  first: number,
  last: number,
): LessonDraft {
  const verseKeys = Array.from({ length: last - first + 1 }, (_, offset) => `2:${first + offset}`);
  return {
    lessonIndex: index,
    unitIndex: 1,
    pageNumber: page,
    half,
    fromVerseKey: `2:${first}`,
    toVerseKey: `2:${last}`,
    verseKeys,
    verseCount: verseKeys.length,
  };
}

const verses = [
  verse(1, 2),
  verse(2, 2),
  verse(3, 3),
  verse(4, 3),
  verse(5, 4),
];

describe('frozen lesson validation', () => {
  it('accepts 94-style ranges that cover every verse once', () => {
    const lessons = [lesson(1, 2, 'full', 1, 2), lesson(2, 3, 'top', 3, 3), lesson(3, 3, 'bottom', 4, 4), lesson(4, 4, 'full', 5, 5)];
    expect(hasIssues(validateFrozenLessons(lessons, verses, 4))).toBe(false);
  });

  it('never allows a verse in two lessons', () => {
    const lessons = [lesson(1, 2, 'full', 1, 2), lesson(2, 2, 'top', 2, 3)];
    const issues = validateFrozenLessons(lessons, verses, 2);
    expect(issues.coverage.some((issue) => issue.includes('duplicated 2:2'))).toBe(true);
  });

  it('detects a missing verse and a gap between ranges', () => {
    const lessons = [lesson(1, 2, 'full', 1, 2), lesson(2, 4, 'full', 4, 5)];
    const issues = validateFrozenLessons(lessons, verses, 2);
    expect(issues.coverage.some((issue) => issue.includes('missing 2:3'))).toBe(true);
    expect(issues.ranges.some((issue) => issue.includes('gap'))).toBe(true);
  });

  it('rejects a lesson whose verses are on another page', () => {
    const lessons = [lesson(1, 2, 'top', 1, 3), lesson(2, 2, 'bottom', 4, 5)];
    const issues = validateFrozenLessons(lessons, verses, 2);
    expect(issues.pages.some((issue) => issue.includes('2:3 is on page 3'))).toBe(true);
  });

  it('requires top/bottom order and "full" for a single lesson on a page', () => {
    const swapped = [lesson(1, 3, 'bottom', 3, 3), lesson(2, 3, 'top', 4, 4)];
    expect(validateFrozenLessons(swapped, verses, 2).halfs.length).toBeGreaterThan(0);

    const single = [lesson(1, 4, 'top', 5, 5)];
    expect(validateFrozenLessons(single, verses, 1).halfs.length).toBeGreaterThan(0);
  });

  it('keeps coverage helpers usable on the frozen ranges', () => {
    const lessons = [lesson(1, 2, 'full', 1, 2), lesson(2, 3, 'full', 3, 5)];
    const coverage = checkLessonCoverage(
      verses.map((item) => item.verseKey),
      lessons,
    );
    expect(coverage.missing).toEqual([]);
    expect(coverage.duplicated).toEqual([]);
    expect(coverage.outOfOrder).toEqual([]);
  });
});
