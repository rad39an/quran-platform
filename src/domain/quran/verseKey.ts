/** Helpers for "surah:ayah" verse keys. Pure, no I/O. */

const VERSE_KEY_PATTERN = /^([1-9]\d{0,2}):([1-9]\d{0,2})$/;

export interface VerseKeyParts {
  surahId: number;
  ayahNumber: number;
}

export function parseVerseKey(key: string): VerseKeyParts {
  const match = VERSE_KEY_PATTERN.exec(key);
  if (!match) {
    throw new Error(`Invalid verse key: ${key}`);
  }
  const surahId = Number(match[1]);
  const ayahNumber = Number(match[2]);
  if (surahId < 1 || surahId > 114) {
    throw new Error(`Surah out of range: ${key}`);
  }
  return { surahId, ayahNumber };
}

export function formatVerseKey(surahId: number, ayahNumber: number): string {
  return `${surahId}:${ayahNumber}`;
}

/** Stable numeric order for verse keys. */
export function compareVerseKeys(a: string, b: string): number {
  const left = parseVerseKey(a);
  const right = parseVerseKey(b);
  return left.surahId - right.surahId || left.ayahNumber - right.ayahNumber;
}

/** True when `key` follows `previous` directly inside the same surah. */
export function isNextVerse(previous: string, key: string): boolean {
  const left = parseVerseKey(previous);
  const right = parseVerseKey(key);
  return left.surahId === right.surahId && right.ayahNumber === left.ayahNumber + 1;
}
