import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  findLesson,
  lessonPages,
  parseLessonParam,
  versesForLesson,
  verseIndex,
} from '../src/domain/lessons/lessonContent';
import { validateImportDataset } from '../src/domain/quran/dataset';
import type { ImportDataset } from '../src/domain/quran/types';

const datasetPath = 'data/generated/quran-2.json';
const hasDataset = existsSync(datasetPath);

function loadApprovedDataset(): ImportDataset {
  return validateImportDataset(JSON.parse(readFileSync(datasetPath, 'utf8')));
}

describe('lesson route param', () => {
  it('accepts only lesson numbers 1..94', () => {
    expect(parseLessonParam('1')).toBe(1);
    expect(parseLessonParam('94')).toBe(94);
    for (const raw of ['0', '95', '100', 'abc', '1.5', '-3', '', undefined]) {
      expect(parseLessonParam(raw)).toBeNull();
    }
  });
});

describe('lesson content from the approved dataset', () => {
  it.skipIf(!hasDataset)('exposes 94 lessons and refuses 0 and 95', () => {
    const dataset = loadApprovedDataset();
    expect(dataset.lessons).toHaveLength(94);
    expect(findLesson(dataset, 1)?.fromVerseKey).toBe('2:1');
    expect(findLesson(dataset, 94)?.toVerseKey).toBe('2:286');
    expect(findLesson(dataset, 0)).toBeNull();
    expect(findLesson(dataset, 95)).toBeNull();
  });

  it.skipIf(!hasDataset)('matches every lesson range exactly, in order, once', () => {
    const dataset = loadApprovedDataset();
    const index = verseIndex(dataset);
    const seen: string[] = [];

    for (const lesson of dataset.lessons) {
      const verses = versesForLesson(dataset, lesson, index);
      expect(verses.map((verse) => verse.verseKey)).toEqual(lesson.verseKeys);
      expect(verses).toHaveLength(lesson.verseCount);
      expect(verses[0]?.verseKey).toBe(lesson.fromVerseKey);
      expect(verses.at(-1)?.verseKey).toBe(lesson.toVerseKey);

      for (const verse of verses) {
        // Text is taken from the dataset, never typed in a component.
        expect(verse.text).toBe(verse.words.map((word) => word.text).join(' '));
        expect(verse.pageNumber).toBe(lesson.pageNumber);
      }
      seen.push(...verses.map((verse) => verse.verseKey));
    }

    expect(seen).toHaveLength(286);
    expect(new Set(seen).size).toBe(286);
    expect(seen[0]).toBe('2:1');
    expect(seen.at(-1)).toBe('2:286');
  });

  it.skipIf(!hasDataset)('keeps verses in ascending Quran order with no gaps', () => {
    const dataset = loadApprovedDataset();
    const flat = dataset.lessons.flatMap((lesson) => lesson.verseKeys);
    const numbers = flat.map((key) => Number(key.split(':')[1]));
    for (let index = 1; index < numbers.length; index += 1) {
      expect(numbers[index]).toBe(numbers[index - 1]! + 1);
    }
  });

  it.skipIf(!hasDataset)('reports the pages a lesson spans', () => {
    const dataset = loadApprovedDataset();
    const lesson = findLesson(dataset, 1)!;
    const verses = versesForLesson(dataset, lesson);
    expect(lessonPages(lesson, verses)).toEqual([2]);
  });

  it.skipIf(!hasDataset)('refuses to render a lesson when a verse is missing', () => {
    const dataset = loadApprovedDataset();
    const lesson = findLesson(dataset, 1)!;
    const broken = new Map(verseIndex(dataset));
    broken.delete('2:3');
    expect(() => versesForLesson(dataset, lesson, broken)).toThrow(/2:3/);
  });
});
