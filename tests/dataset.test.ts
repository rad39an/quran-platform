import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DatasetValidationError, validateImportDataset } from '../src/domain/quran/dataset';

const expected = { pages: 1, verses: 1, words: 1, lessons: 1 };

function fixture() {
  return {
    edition: { id: 'tanzil-uthmani-1.1' },
    surah: { id: 2 },
    pages: [
      {
        pageNumber: 2,
        juzNumber: 1,
        verses: [
          {
            verseKey: '2:1',
            surahId: 2,
            ayahNumber: 1,
            text: 'تجربة',
            pageNumber: 2,
            words: [{ text: 'تجربة' }],
          },
        ],
      },
    ],
    lessons: [{ verseKeys: ['2:1'] }],
    stats: { pages: 1, verses: 1, words: 1, lessons: 1 },
  };
}

describe('validateImportDataset', () => {
  it('accepts a consistent dataset', () => {
    expect(validateImportDataset(fixture(), expected).stats.verses).toBe(1);
  });

  it('rejects a verse whose text differs from its words', () => {
    const data = fixture();
    data.pages[0]!.verses[0]!.text = 'تجربة ';
    expect(() => validateImportDataset(data, expected)).toThrow(DatasetValidationError);
  });

  it('rejects a duplicate verse', () => {
    const data = fixture();
    data.pages[0]!.verses.push({ ...data.pages[0]!.verses[0]! });
    expect(() => validateImportDataset(data, expected)).toThrow(/مكررة/);
  });

  it('rejects mismatched counts', () => {
    const data = fixture();
    data.stats.verses = 2;
    expect(() => validateImportDataset(data, expected)).toThrow(/عدد الآيات/);
  });

  it('rejects pages that are not contiguous', () => {
    const data = fixture();
    data.pages.push({
      pageNumber: 4,
      juzNumber: 1,
      verses: [
        {
          verseKey: '2:2',
          surahId: 2,
          ayahNumber: 2,
          text: 'x',
          pageNumber: 4,
          words: [{ text: 'x' }],
        },
      ],
    });
    expect(() => validateImportDataset(data, expected)).toThrow(/غير متصلة/);
  });

  it('rejects lessons that miss a verse', () => {
    const data = fixture();
    data.lessons = [];
    expect(() => validateImportDataset(data, expected)).toThrow(/عدد الدروس/);
  });

  it('rejects a non-Tanzil edition', () => {
    const data = fixture();
    data.edition.id = 'quran.com-qpc-hafs-mushaf1';
    expect(() => validateImportDataset(data, expected)).toThrow(/tanzil-uthmani-1.1/);
  });

  const datasetPath = 'data/generated/quran-2.json';
  it.skipIf(!existsSync(datasetPath))('accepts the approved imported dataset', () => {
    const raw: unknown = JSON.parse(readFileSync(datasetPath, 'utf8'));
    const dataset = validateImportDataset(raw);
    expect(dataset.stats).toEqual({ pages: 48, verses: 286, words: 6116, lessons: 94 });
    expect(dataset.pages[0]?.verses[0]?.verseKey).toBe('2:1');
    expect(dataset.pages[47]?.verses.at(-1)?.verseKey).toBe('2:286');
  });
});
