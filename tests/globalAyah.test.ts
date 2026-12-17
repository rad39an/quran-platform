import { describe, expect, it } from 'vitest';
import {
  ayahOffsetForSurah,
  globalAyahNumberFor,
  SURAH_VERSE_COUNTS,
  TOTAL_AYAHS,
} from '../src/domain/quran/globalAyah';

describe('global ayah numbers', () => {
  it('has exactly 114 surahs totalling 6236 verses', () => {
    expect(SURAH_VERSE_COUNTS).toHaveLength(114);
    expect(SURAH_VERSE_COUNTS.reduce((sum, count) => sum + count, 0)).toBe(TOTAL_AYAHS);
  });

  it('maps Al-Baqarah onto the mushaf-wide numbering used by the fallback CDN', () => {
    expect(ayahOffsetForSurah(2)).toBe(7);
    expect(globalAyahNumberFor('2:1')).toBe(8);
    expect(globalAyahNumberFor('2:286')).toBe(293);
    expect(globalAyahNumberFor('1:1')).toBe(1);
    expect(globalAyahNumberFor('114:6')).toBe(6236);
  });

  it('rejects verses outside their surah', () => {
    expect(() => globalAyahNumberFor('2:287')).toThrow(/out of range/);
    expect(() => globalAyahNumberFor('115:1')).toThrow(/Surah out of range/);
  });
});
