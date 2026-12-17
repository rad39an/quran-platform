/**
 * Tanzil source helpers (build-time only).
 *
 * One deterministic builder is used by the importer and by the independent
 * verification script, so both apply exactly the same structural rules:
 *  - basmala dropped from 2:1 (shown once by the app frame);
 *  - whitespace tokens grouped with standalone Quranic marks attached;
 *  - 2:181 "بَعْدَ مَا" kept as one word (approved Phase 0 count).
 * The Quranic text itself is never edited.
 */
import { createHash } from 'node:crypto';
import type { PageVerse, SurahMeta, VerseWord } from '../../src/domain/quran/types';
import { normalizeWhitespace } from '../../src/domain/quran/integrity';

export const TANZIL_TEXT_URL =
  'https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2' +
  '&marks=true&sajdah=true&rub=true&alef=true&tatweel=true&agree=true';
export const TANZIL_META_URL = 'https://tanzil.net/res/text/metadata/quran-data.xml';
export const TANZIL_LICENSE_URL = 'https://tanzil.net/docs/text_license';

export const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';
export const APPROVED_WORD_COUNT = 6116;

const FETCH_ATTEMPTS = 4;

export interface TanzilRow {
  surah: number;
  ayah: number;
  text: string;
}

export interface StartMarker {
  index: number;
  surah: number;
  ayah: number;
}

export interface SurahAttributes {
  index: number;
  ayas: number;
  start: number;
  name: string;
  tname: string;
  ename: string;
  type: string;
}

export interface TanzilMeta {
  surahs: SurahAttributes[];
  pages: StartMarker[];
  juzs: StartMarker[];
  sajdas: { surah: number; ayah: number }[];
}

export interface Downloaded {
  body: string;
  sha256: string;
  bytes: number;
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export async function download(url: string, label: string): Promise<Downloaded> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { accept: '*/*', 'user-agent': 'quran-hifz-tanzil/1.0' },
        redirect: 'follow',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = Buffer.from(await response.arrayBuffer());
      return {
        body: buffer.toString('utf8'),
        sha256: createHash('sha256').update(buffer).digest('hex'),
        bytes: buffer.byteLength,
      };
    } catch (error) {
      lastError = error;
      if (attempt < FETCH_ATTEMPTS) await sleep(400 * 2 ** (attempt - 1));
    }
  }
  throw new Error(
    `${label}: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

export function parseTanzil(text: string): TanzilRow[] {
  const rows: TanzilRow[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [surahText, ayahText, verseText] = trimmed.split('|');
    if (!surahText || !ayahText || verseText === undefined) continue;
    const surah = Number(surahText);
    const ayah = Number(ayahText);
    if (!Number.isInteger(surah) || !Number.isInteger(ayah)) continue;
    rows.push({ surah, ayah, text: verseText });
  }
  return rows;
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  const pattern = /([a-zA-Z]+)="([^"]*)"/g;
  let match = pattern.exec(tag);
  while (match) {
    result[match[1]!] = match[2]!;
    match = pattern.exec(tag);
  }
  return result;
}

export function parseMeta(xml: string): TanzilMeta {
  const surahs: SurahAttributes[] = [];
  for (const match of xml.matchAll(/<sura index="(\d+)"[^>]*\/>/g)) {
    const attr = attributes(match[0]);
    surahs.push({
      index: Number(attr.index),
      ayas: Number(attr.ayas),
      start: Number(attr.start),
      name: attr.name ?? '',
      tname: attr.tname ?? '',
      ename: attr.ename ?? '',
      type: attr.type ?? '',
    });
  }

  const markers = (section: string, tagName: string): StartMarker[] => {
    const start = xml.indexOf(`<${section}`);
    const end = xml.indexOf(`</${section}>`, start);
    const body = start >= 0 && end > start ? xml.slice(start, end) : '';
    return [
      ...body.matchAll(new RegExp(`<${tagName} index="(\\d+)" sura="(\\d+)" aya="(\\d+)"`, 'g')),
    ].map((match) => ({
      index: Number(match[1]),
      surah: Number(match[2]),
      ayah: Number(match[3]),
    }));
  };

  const sajdaStart = xml.indexOf('<sajdas');
  const sajdaEnd = xml.indexOf('</sajdas>', sajdaStart);
  const sajdaBody =
    sajdaStart >= 0 && sajdaEnd > sajdaStart ? xml.slice(sajdaStart, sajdaEnd) : '';
  const sajdas = [...sajdaBody.matchAll(/<sajda index="\d+" sura="(\d+)" aya="(\d+)"/g)].map(
    (match) => ({ surah: Number(match[1]), ayah: Number(match[2]) }),
  );

  return {
    surahs,
    pages: markers('pages', 'page').sort((a, b) => a.index - b.index),
    juzs: markers('juzs', 'juz').sort((a, b) => a.index - b.index),
    sajdas,
  };
}

export function markerAtOrBefore(markers: readonly StartMarker[], surah: number, ayah: number): number {
  let current = markers[0]?.index ?? 1;
  for (const marker of markers) {
    if (marker.surah < surah || (marker.surah === surah && marker.ayah <= ayah)) {
      current = marker.index;
    }
  }
  return current;
}

const MARK_RANGES: [number, number][] = [
  [0x0610, 0x061a],
  [0x064b, 0x065f],
  [0x0670, 0x0670],
  [0x06d6, 0x06ed],
];

export function isMarkOnly(token: string): boolean {
  let hasMark = false;
  for (const char of token) {
    if (char === '\u0640') continue;
    const code = char.codePointAt(0) ?? 0;
    if (!MARK_RANGES.some(([from, to]) => code >= from && code <= to)) return false;
    hasMark = true;
  }
  return hasMark;
}

/** Letter skeleton, used only to recognise the basmala robustly. */
export function skeleton(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (char === '\u0640') continue;
    if (MARK_RANGES.some(([from, to]) => code >= from && code <= to)) continue;
    if (code === 0x0671 || code === 0x0622 || code === 0x0623 || code === 0x0625) out += '\u0627';
    else if (code === 0x0649) out += '\u064a';
    else out += char;
  }
  return out.replace(/\s+/g, ' ').trim();
}

export interface BuiltSurah {
  surah: SurahMeta;
  verses: PageVerse[];
  wordTotal: number;
  sourceSha256: string;
  metadataSha256: string;
}

/**
 * Builds the surah from the raw Tanzil text + metadata. Throws when the source
 * shape, verse order, basmala or reconstruction is not exactly as expected.
 */
export function buildSurah(
  textSource: Downloaded,
  metaSource: Downloaded,
  surahId: number,
): BuiltSurah {
  if (!textSource.body.includes('Tanzil Quran Text (Uthmani, Version 1.1)')) {
    throw new Error('Downloaded Tanzil file does not carry the expected version 1.1 header.');
  }
  const rows = parseTanzil(textSource.body);
  if (rows.length !== 6236) throw new Error(`Expected 6236 Tanzil rows, got ${rows.length}`);

  const meta = parseMeta(metaSource.body);
  if (meta.surahs.length !== 114) throw new Error(`Expected 114 surahs, got ${meta.surahs.length}`);
  if (meta.pages.length !== 604) throw new Error(`Expected 604 pages, got ${meta.pages.length}`);
  if (meta.juzs.length !== 30) throw new Error(`Expected 30 juz markers, got ${meta.juzs.length}`);

  const surahMeta = meta.surahs.find((surah) => surah.index === surahId);
  if (!surahMeta) throw new Error(`Tanzil metadata has no surah ${surahId}`);

  const surahRows = rows
    .filter((row) => row.surah === surahId)
    .sort((a, b) => a.ayah - b.ayah);
  if (surahRows.length !== surahMeta.ayas) {
    throw new Error(`Surah ${surahId} rows: ${surahRows.length}, metadata says ${surahMeta.ayas}`);
  }
  for (let index = 0; index < surahRows.length; index += 1) {
    if (surahRows[index]!.ayah !== index + 1) {
      throw new Error(`Surah ${surahId} sequence broken at ${surahRows[index]!.ayah}`);
    }
  }

  const firstTokens = surahRows[0]!.text.split(/\s+/).filter(Boolean);
  if (skeleton(firstTokens.slice(0, 4).join(' ')) !== skeleton(BASMALA)) {
    throw new Error('2:1 does not start with the expected basmala; refusing to guess.');
  }
  const withoutBasmala = firstTokens.slice(4).join(' ');
  if (!withoutBasmala) throw new Error('2:1 has no text after the basmala');
  surahRows[0] = { ...surahRows[0]!, text: withoutBasmala };

  const sajdaKeys = new Set(meta.sajdas.map((sajda) => `${sajda.surah}:${sajda.ayah}`));
  const verses: PageVerse[] = [];
  let wordTotal = 0;

  for (const row of surahRows) {
    const text = normalizeWhitespace(row.text);
    const pageNumber = markerAtOrBefore(meta.pages, surahId, row.ayah);
    const juzNumber = markerAtOrBefore(meta.juzs, surahId, row.ayah);
    const verseKey = `${surahId}:${row.ayah}`;
    const words = splitWords(verseKey, text, pageNumber);
    if (words.map((word) => word.text).join(' ') !== text) {
      throw new Error(`${verseKey}: words do not reconstruct the verse`);
    }
    wordTotal += words.length;
    verses.push({
      id: surahMeta.start + row.ayah,
      surahId,
      ayahNumber: row.ayah,
      verseKey,
      text,
      pageNumber,
      juzNumber,
      sajda: sajdaKeys.has(verseKey),
      words,
    });
  }

  const pageNumbers = [...new Set(verses.map((verse) => verse.pageNumber))];
  return {
    surah: {
      id: surahId,
      nameAr: surahMeta.name,
      nameLatin: surahMeta.tname,
      nameEn: surahMeta.ename || null,
      versesCount: surahMeta.ayas,
      revelationPlace: surahMeta.type === 'Medinan' ? 'madinah' : 'makkah',
      pageStart: Math.min(...pageNumbers),
      pageEnd: Math.max(...pageNumbers),
    },
    verses,
    wordTotal,
    sourceSha256: textSource.sha256,
    metadataSha256: metaSource.sha256,
  };
}

/**
 * Approved word grouping (Phase 0 count = 6116):
 * - whitespace tokens, except that a token made only of Quranic marks belongs
 *   to the neighbouring word (kept in the word text, never counted alone);
 * - 2:181 "بَعْدَ مَا" is one word, matching the approved count.
 */
export function splitWords(verseKey: string, text: string, pageNumber: number): VerseWord[] {
  const words: string[] = [];
  let leadingMarks = '';
  for (const token of text.split(/\s+/).filter(Boolean)) {
    if (isMarkOnly(token)) {
      if (words.length === 0) {
        leadingMarks = leadingMarks ? `${leadingMarks} ${token}` : token;
      } else {
        words[words.length - 1] = `${words[words.length - 1]} ${token}`;
      }
      continue;
    }
    if (leadingMarks) {
      words.push(`${leadingMarks} ${token}`);
      leadingMarks = '';
      continue;
    }
    const last = words[words.length - 1];
    if (verseKey === '2:181' && token === 'مَا' && last?.endsWith('بَعْدَ')) {
      words[words.length - 1] = `${last} ${token}`;
      continue;
    }
    words.push(token);
  }
  if (leadingMarks) words.push(leadingMarks);
  return words.map((text, index) => ({ position: index + 1, text, pageNumber }));
}
