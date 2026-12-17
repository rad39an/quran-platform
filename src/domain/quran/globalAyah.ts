/**
 * Global ayah numbers (1..6236) are required by the Islamic Network CDN, whose
 * audio URLs use the mushaf-wide verse index instead of "surah:ayah".
 *
 * This is Quran *metadata* (verse counts per surah), not Quranic text. The
 * counts are the standard Hafs/Uthmani division; a unit test asserts the total
 * is exactly 6236 and that Al-Baqarah starts at 8 and ends at 293.
 */
import { parseVerseKey } from './verseKey';

/** Verses per surah, index 0 = surah 1. */
export const SURAH_VERSE_COUNTS: readonly number[] = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89,
  59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30,
  52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15,
  21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

export const TOTAL_AYAHS = 6236;

/** Number of verses before `surahId` (surah 1 → 0, surah 2 → 7). */
export function ayahOffsetForSurah(surahId: number): number {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > SURAH_VERSE_COUNTS.length) {
    throw new Error(`Surah out of range: ${surahId}`);
  }
  let offset = 0;
  for (let i = 0; i < surahId - 1; i += 1) offset += SURAH_VERSE_COUNTS[i]!;
  return offset;
}

/** Mushaf-wide ayah number (1..6236) for a "surah:ayah" key. */
export function globalAyahNumberFor(verseKey: string): number {
  const { surahId, ayahNumber } = parseVerseKey(verseKey);
  const verseCount = SURAH_VERSE_COUNTS[surahId - 1]!;
  if (ayahNumber > verseCount) {
    throw new Error(`Ayah ${ayahNumber} is out of range for surah ${surahId}`);
  }
  return ayahOffsetForSurah(surahId) + ayahNumber;
}
