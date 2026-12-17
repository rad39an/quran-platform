import { describe, expect, it } from 'vitest';
import { datasetExists, flattenVerses, readDataset } from '../scripts/lib/dataset';
import { findReconstructionFailures } from '../src/domain/quran/integrity';
import { checkLessonCoverage } from '../src/domain/lessons/boundaries';

/**
 * Runs against the imported dataset. Skipped only when the generated data is
 * absent; `npm run verify:content` is the gate that always fails in that case.
 */
describe.skipIf(!datasetExists())('imported Al-Baqarah content', () => {
  const dataset = readDataset();
  const verses = flattenVerses(dataset);

  it('uses the approved Tanzil edition', () => {
    expect(dataset.edition.id).toBe('tanzil-uthmani-1.1');
    expect(dataset.edition.script).toBe('uthmani');
    expect(dataset.edition.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it('contains all 286 verses in order, once', () => {
    expect(verses).toHaveLength(286);
    const keys = verses.map((verse) => verse.verseKey);
    expect(new Set(keys).size).toBe(286);
    expect(keys[0]).toBe('2:1');
    expect(keys[285]).toBe('2:286');
  });

  it('keeps 48 pages and 6116 words', () => {
    expect(dataset.pages).toHaveLength(48);
    expect(dataset.stats.words).toBe(6116);
    expect(verses.reduce((total, verse) => total + verse.words.length, 0)).toBe(6116);
  });

  it('reconstructs every verse from its words', () => {
    expect(findReconstructionFailures(verses)).toEqual([]);
  });

  it('assigns every verse to exactly one of the 94 lessons', () => {
    const coverage = checkLessonCoverage(
      verses.map((verse) => verse.verseKey),
      dataset.lessons,
    );
    expect(coverage.missing).toEqual([]);
    expect(coverage.duplicated).toEqual([]);
    expect(coverage.outOfOrder).toEqual([]);
    expect(dataset.lessons).toHaveLength(94);
  });
});
