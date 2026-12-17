import { describe, expect, it } from 'vitest';
import {
  findReconstructionFailures,
  normalizeWhitespace,
  reconstructVerse,
  verseReconstructs,
} from '../src/domain/quran/integrity';

const words = [
  { text: 'ا', position: 1, pageNumber: 2 },
  { text: 'ب', position: 2, pageNumber: 2 },
  { text: 'ت', position: 3, pageNumber: 2 },
];

describe('Quran text integrity', () => {
  it('reconstructs the canonical text from its words', () => {
    expect(reconstructVerse(words)).toBe('ا ب ت');
    expect(verseReconstructs({ text: 'ا ب ت', words })).toBe(true);
  });

  it('keeps a compound word that carries an internal space', () => {
    const compound = [
      { text: 'بَعْدَ مَا', position: 1, pageNumber: 3 },
      { text: 'سَمِعَهُۥ', position: 2, pageNumber: 3 },
    ];
    expect(reconstructVerse(compound)).toBe('بَعْدَ مَا سَمِعَهُۥ');
  });

  it('treats non-breaking spaces like normal spaces', () => {
    expect(normalizeWhitespace('ا\u00a0ب')).toBe('ا ب');
  });

  it('detects an altered verse', () => {
    const failures = findReconstructionFailures([
      { verseKey: '2:1', text: 'ا ب ت', words },
      { verseKey: '2:2', text: 'ا ب ث', words },
    ]);
    expect(failures).toHaveLength(1);
    expect(failures[0]!.verseKey).toBe('2:2');
  });
});
