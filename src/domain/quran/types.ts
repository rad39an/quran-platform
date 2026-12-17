/** Core Quran reference types. Text always comes from the import pipeline. */

export interface VerseWord {
  /** 1-based position inside the verse after the approved word grouping. */
  position: number;
  /**
   * A word exactly as it appears in the Tanzil Uthmani text. A token may hold
   * an internal space when a standalone Quranic mark (or the approved compound
   * in 2:181) belongs to it; joining words with single spaces reproduces the
   * verse text byte for byte.
   */
  text: string;
  pageNumber: number;
}

export interface PageVerse {
  /** Global ayah id (8..293 for Al-Baqarah) derived from Tanzil metadata. */
  id: number;
  surahId: number;
  ayahNumber: number;
  verseKey: string;
  /** Canonical Tanzil Uthmani verse text (basmala excluded in 2:1). */
  text: string;
  pageNumber: number;
  juzNumber: number;
  sajda: boolean;
  words: VerseWord[];
}

export interface MushafPage {
  pageNumber: number;
  juzNumber: number;
  verses: PageVerse[];
}

export interface SurahMeta {
  id: number;
  nameAr: string;
  nameLatin: string;
  nameEn: string | null;
  versesCount: number;
  revelationPlace: 'makkah' | 'madinah';
  pageStart: number;
  pageEnd: number;
}

/** A lesson is a verse range; `half` is an approximate page grouping, not lines. */
export type LessonHalf = 'full' | 'top' | 'bottom';

export interface LessonDraft {
  /** 1-based, assigned in Quran order. */
  lessonIndex: number;
  unitIndex: number;
  pageNumber: number;
  half: LessonHalf;
  fromVerseKey: string;
  toVerseKey: string;
  verseKeys: string[];
  verseCount: number;
}

export interface EditionMeta {
  id: string;
  nameAr: string;
  /** 604-page Medina mushaf used for page numbering (not a QCF glyph edition). */
  mushafId: number;
  script: string;
  pagesCount: number;
  sourceName: string;
  sourceUrl: string;
  sourceVersion: string;
  /** sha256 of the exact downloaded Tanzil text file (provenance). */
  sourceSha256: string;
  licenseNote: string;
}

export interface ImportDataset {
  edition: EditionMeta;
  surah: SurahMeta;
  pages: MushafPage[];
  lessons: LessonDraft[];
  /** sha256 over verse key, page number and canonical text (see scripts/lib/dataset.ts). */
  checksumSha256: string;
  /** sha256 over the frozen lesson ranges (proves they did not drift). */
  lessonsChecksumSha256: string;
  importedAt: string;
  stats: {
    pages: number;
    verses: number;
    words: number;
    lessons: number;
  };
}

export interface Reciter {
  id: number;
  nameAr: string;
  nameEn: string | null;
  style: string | null;
  provider: 'quran-cdn' | 'islamic-network';
  audioTemplate: string;
  bitrateKbps: number | null;
  licenseNote: string;
}
