import type { PageVerse, VerseWord } from './types';

/**
 * Text integrity checks.
 *
 * Canonical text = the Tanzil Uthmani 1.1 verse text (basmala excluded from
 * 2:1 because the app frame shows it once). Words are whitespace units after
 * the approved grouping; joining them with single spaces must reproduce the
 * verse exactly, for all 286 verses.
 */
export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Canonical verse text from its words. */
export function reconstructVerse(words: readonly Pick<VerseWord, 'text'>[]): string {
  return normalizeWhitespace(words.map((word) => word.text).join(' '));
}

export function verseReconstructs(verse: Pick<PageVerse, 'text' | 'words'>): boolean {
  return reconstructVerse(verse.words) === normalizeWhitespace(verse.text);
}

export interface ReconstructionFailure {
  verseKey: string;
  expected: string;
  actual: string;
}

export function findReconstructionFailures(
  verses: readonly Pick<PageVerse, 'verseKey' | 'text' | 'words'>[],
): ReconstructionFailure[] {
  const failures: ReconstructionFailure[] = [];
  for (const verse of verses) {
    const actual = reconstructVerse(verse.words);
    const expected = normalizeWhitespace(verse.text);
    if (actual !== expected) {
      failures.push({ verseKey: verse.verseKey, expected, actual });
    }
  }
  return failures;
}
