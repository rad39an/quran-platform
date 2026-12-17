/**
 * Independent source probe for Al-Baqarah (read-only).
 *
 * Fetches the surah from two licensable sources and compares them with the
 * current QPC Hafs import:
 *   - Al Quran Cloud: GET /v1/surah/2/quran-uthmani (verse text + page/juz)
 *   - Tanzil: the Uthmani text file with pause marks (`marks=true`) plus the
 *     604-page metadata file, both from tanzil.net.
 *
 * It never writes `quran-2.json`, `manifest.json` or the database, and it
 * never edits Quranic text: everything is compared as returned by the source.
 * Evidence is written to `data/generated/source-probe/` (gitignored).
 *
 * Run: npm run probe:sources
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ImportDataset, PageVerse } from '../src/domain/quran/types';

const AQ_BAQARAH_URL = 'https://api.alquran.cloud/v1/surah/2/quran-uthmani';
const TANZIL_TEXT_URL =
  'https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2' +
  '&marks=true&sajdah=true&rub=true&alef=true&tatweel=true&agree=true';
const TANZIL_META_URL = 'https://tanzil.net/res/text/metadata/quran-data.xml';

const DATASET_PATH = resolve(process.cwd(), 'data/generated/quran-2.json');
const OUT_DIR = resolve(process.cwd(), 'data/generated/source-probe');
const SURAH = 2;
const AYAH_COUNT = 286;

interface AlQuranAyah {
  number: number;
  numberInSurah: number;
  text: string;
  page: number;
  juz: number;
  hizbQuarter: number;
  sajda: boolean | Record<string, unknown>;
}

interface AlQuranResponse {
  code: number;
  status: string;
  data: {
    number: number;
    numberOfAyahs: number;
    ayahs: AlQuranAyah[];
  };
}

interface TanzilRow {
  surah: number;
  ayah: number;
  text: string;
}

interface TanzilPageStart {
  index: number;
  surah: number;
  ayah: number;
}

interface Finding {
  id: string;
  label: string;
  value: string | number;
  detail?: string;
}

interface Check {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

const findings: Finding[] = [];
const checks: Check[] = [];

function check(id: string, label: string, pass: boolean, detail: string): void {
  checks.push({ id, label, pass, detail });
}

function finding(id: string, label: string, value: string | number, detail?: string): void {
  findings.push({ id, label, value, ...(detail ? { detail } : {}) });
}

const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function fetchText(url: string, label: string): Promise<string> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { accept: '*/*', 'user-agent': 'quran-hifz-source-probe/1.0' },
        redirect: 'follow',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < 4) await sleep(400 * 2 ** (attempt - 1));
    }
  }
  throw new Error(
    `${label}: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

const TATWEEL = '\u0640';
const MARK_RANGES: [number, number][] = [
  [0x0610, 0x061a], // signs above/below
  [0x064b, 0x065f], // tanween, harakat, shadda, sukun, superscript alef
  [0x0670, 0x0670], // superscript alef
  [0x06d6, 0x06ed], // Quranic annotation signs incl. waqf/pause marks
  [0x06e9, 0x06e9], // sajda sign
];

function isMarkOnlyToken(token: string): boolean {
  for (const char of token) {
    if (char === TATWEEL) continue;
    const code = char.codePointAt(0) ?? 0;
    if (!MARK_RANGES.some(([from, to]) => code >= from && code <= to)) return false;
  }
  return token.length > 0;
}

function isArabicLetter(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x0621 && code <= 0x064a) ||
    code === 0x0671 ||
    (code >= 0x066e && code <= 0x06d3)
  );
}

/** Letter skeleton: drops tatweel, diacritics and Quranic marks, unifies alef/ya. */
function skeleton(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (char === TATWEEL) continue;
    if (MARK_RANGES.some(([from, to]) => code >= from && code <= to)) continue;
    if (code === 0x0671 || code === 0x0622 || code === 0x0623 || code === 0x0625) {
      out += '\u0627';
    } else if (code === 0x0649) {
      out += '\u064a';
    } else {
      out += char;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function countMarks(text: string): number {
  let total = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 0x064b && code <= 0x0652) total += 1;
    else if (code === 0x0670) total += 1;
  }
  return total;
}

const PAUSE_MARKS: { code: number; name: string }[] = [
  { code: 0x06d6, name: 'small high ligature sad-lam-alef (waqf)' },
  { code: 0x06d7, name: 'small high ligature qaf-lam-alef (waqf)' },
  { code: 0x06d8, name: 'small high meem isolated form (waqf)' },
  { code: 0x06d9, name: 'small high lam-alef (waqf)' },
  { code: 0x06da, name: 'small high jeem (waqf)' },
  { code: 0x06db, name: 'small high three dots (waqf)' },
  { code: 0x06dc, name: 'small high seen (waqf)' },
  { code: 0x06de, name: 'start of rub el hizb' },
  { code: 0x06df, name: 'small high rounded zero (waqf)' },
  { code: 0x06e0, name: 'small high upright rectangular zero (waqf)' },
  { code: 0x06e1, name: 'small high dotless head of khah' },
  { code: 0x06e2, name: 'small high meem (waqf)' },
  { code: 0x06e5, name: 'small waw' },
  { code: 0x06e6, name: 'small yeh' },
  { code: 0x06e7, name: 'small high yeh (waqf)' },
  { code: 0x06e8, name: 'small high noon (waqf)' },
  { code: 0x06ed, name: 'small low meem (waqf)' },
];

function pauseMarkInventory(texts: readonly string[]): Record<string, number> {
  const counts = new Map<number, number>();
  for (const text of texts) {
    for (const char of text) {
      const code = char.codePointAt(0) ?? 0;
      if (PAUSE_MARKS.some((mark) => mark.code === code)) {
        counts.set(code, (counts.get(code) ?? 0) + 1);
      }
    }
  }
  const out: Record<string, number> = {};
  for (const [code, count] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
    const name = PAUSE_MARKS.find((mark) => mark.code === code)?.name ?? 'unknown';
    out[`U+${code.toString(16).toUpperCase().padStart(4, '0')} ${name}`] = count;
  }
  return out;
}

function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Words a quiz may use: whitespace tokens that are not a standalone mark. */
function quizWords(text: string): string[] {
  return words(text).filter((token) => !isMarkOnlyToken(token));
}

function parseTanzil(text: string): TanzilRow[] {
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

function parseTanzilPages(xml: string): TanzilPageStart[] {
  const pages: TanzilPageStart[] = [];
  const pattern = /<page index="(\d+)" sura="(\d+)" aya="(\d+)"/g;
  let match = pattern.exec(xml);
  while (match) {
    pages.push({ index: Number(match[1]), surah: Number(match[2]), ayah: Number(match[3]) });
    match = pattern.exec(xml);
  }
  return pages.sort((a, b) => a.index - b.index);
}

/** The page whose first verse is the last one at or before this verse. */
function pageFor(pages: readonly TanzilPageStart[], surah: number, ayah: number): number {
  let current = 1;
  for (const page of pages) {
    if (page.surah < surah || (page.surah === surah && page.ayah <= ayah)) current = page.index;
  }
  return current;
}

function mismatchSample(
  verseKeys: readonly string[],
  left: readonly string[],
  right: readonly string[],
): string[] {
  const sample: string[] = [];
  for (let index = 0; index < left.length && sample.length < 5; index += 1) {
    const a = (left[index] ?? '').trim();
    const b = (right[index] ?? '').trim();
    if (a !== b) sample.push(`${verseKeys[index]} — ${a} | ${b}`);
  }
  return sample;
}

async function run(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });

  // ---- Current dataset: read-only reference -----------------------------
  const datasetText = readFileSync(DATASET_PATH, 'utf8');
  const datasetFileHashBefore = sha256(datasetText);
  const dataset = JSON.parse(datasetText) as ImportDataset;
  const current: PageVerse[] = dataset.pages
    .slice()
    .sort((a, b) => a.pageNumber - b.pageNumber)
    .flatMap((page) => page.verses.slice().sort((a, b) => a.ayahNumber - b.ayahNumber));
  const currentKeys = current.map((verse) => verse.verseKey);
  const currentWords = current.reduce((total, verse) => total + verse.words.length, 0);
  const currentChecksum = sha256(
    current.map((verse) => `${verse.verseKey}\t${verse.pageNumber}\t${verse.text}`).join('\n') + '\n',
  );

  check(
    'dataset-shape',
    'النسخة الحالية سليمة قبل المقارنة',
    current.length === AYAH_COUNT &&
      dataset.lessons.length === 94 &&
      currentWords === 6116 &&
      dataset.checksumSha256 === currentChecksum,
    `${current.length} آية، ${dataset.lessons.length} درسًا، ${currentWords} كلمة، البصمة ${dataset.checksumSha256.slice(0, 12)}…`,
  );

  // ---- Al Quran Cloud ---------------------------------------------------
  const aqRaw = await fetchText(AQ_BAQARAH_URL, 'Al Quran Cloud');
  const aq = JSON.parse(aqRaw) as AlQuranResponse;
  const aqAyahs = aq.data.ayahs.slice().sort((a, b) => a.numberInSurah - b.numberInSurah);
  const aqTexts = aqAyahs.map((ayah) => ayah.text);

  check(
    'alquran-shape',
    'Al Quran Cloud: ٢٨٦ آية متسلسلة من ١ إلى ٢٨٦',
    aq.code === 200 &&
      aq.data.number === SURAH &&
      aq.data.numberOfAyahs === AYAH_COUNT &&
      aqAyahs.length === AYAH_COUNT &&
      aqAyahs.every((ayah, index) => ayah.numberInSurah === index + 1),
    `code=${aq.code}، العدد=${aqAyahs.length}`,
  );

  // ---- Tanzil -----------------------------------------------------------
  const tanzilRaw = await fetchText(TANZIL_TEXT_URL, 'Tanzil text');
  const tanzilMetaRaw = await fetchText(TANZIL_META_URL, 'Tanzil metadata');
  const tanzilRows = parseTanzil(tanzilRaw);
  const tanzilSurah = tanzilRows.filter((row) => row.surah === SURAH);
  const tanzilTexts = tanzilSurah.map((row) => row.text);
  const tanzilPages = parseTanzilPages(tanzilMetaRaw);

  check(
    'tanzil-shape',
    'Tanzil: ٦٢٣٦ آية في الملف، وسورة البقرة ٢٨٦ آية متسلسلة',
    tanzilRows.length === 6236 &&
      tanzilSurah.length === AYAH_COUNT &&
      tanzilSurah.every((row, index) => row.ayah === index + 1) &&
      tanzilPages.length === 604,
    `صفوف=${tanzilRows.length}، البقرة=${tanzilSurah.length}، صفحات=${tanzilPages.length}`,
  );

  // ---- Text completeness ------------------------------------------------
  const nonEmpty = (texts: readonly string[]): boolean =>
    texts.length === AYAH_COUNT && texts.every((text) => [...text].some(isArabicLetter));
  check(
    'text-complete',
    'كل آية في المصدرين تحمل نصًّا عربيًا غير فارغ',
    nonEmpty(aqTexts) && nonEmpty(tanzilTexts),
    `Al Quran Cloud=${aqTexts.filter((text) => [...text].some(isArabicLetter)).length}/286، Tanzil=${tanzilTexts.filter((text) => [...text].some(isArabicLetter)).length}/286`,
  );

  check(
    'literal-reconstruction',
    'إعادة تركيب كل آية من كلماتها كما وردت (بلا تعديل)',
    aqTexts.every((text) => words(text).join(' ') === text.trim()) &&
      tanzilTexts.every((text) => words(text).join(' ') === text.trim()),
    'تجزئة المصدرين على الفراغات، والوصل يعيد النص نفسه حرفيًا في ٢٨٦ آية لكل مصدر',
  );

  // ---- Comparison with the current QPC text -----------------------------
  const currentText = current.map((verse) => verse.text);
  const exact = (left: readonly string[], right: readonly string[]): number =>
    left.filter((text, index) => text.trim() === (right[index] ?? '').trim()).length;
  const sameSkeleton = (left: readonly string[], right: readonly string[]): number =>
    left.filter((text, index) => skeleton(text) === skeleton(right[index] ?? '')).length;

  finding('aq-vs-tanzil-exact', 'Al Quran Cloud = Tanzil (نص حرفي)', `${exact(aqTexts, tanzilTexts)}/286`);
  finding('aq-vs-tanzil-skeleton', 'Al Quran Cloud = Tanzil (هيكل الحروف)', `${sameSkeleton(aqTexts, tanzilTexts)}/286`);
  finding(
    'tanzil-vs-current-exact',
    'Tanzil = النص العثماني المخزَّن (حرفيًا)',
    `${exact(tanzilTexts, currentText)}/286`,
  );

  // 2:1 in the Tanzil file carries the basmala; the dataset stores it once in
  // the app frame, so compare that verse without its first four tokens.
  const withoutBasmala = (text: string): string => words(text).slice(4).join(' ');
  const tanzilAdjusted = tanzilTexts.map((text, index) =>
    index === 0 ? withoutBasmala(text) : text,
  );
  const adjustedExact = exact(tanzilAdjusted, currentText);
  finding(
    'tanzil-vs-current-adjusted',
    'Tanzil = النص العثماني الحالي (حرفيًا، بعد استبعاد البسملة من ٢:١)',
    `${adjustedExact}/286`,
  );
  check(
    'tanzil-text-identity',
    'نص Tanzil مطابق حرفيًا للنص العثماني المخزَّن في المشروع',
    adjustedExact === AYAH_COUNT,
    `${adjustedExact}/286 آية متطابقة حرفيًا (الفرق الوحيد: البسملة في ٢:١)`,
  );
  finding('tanzil-vs-current-skeleton', 'Tanzil = النص المخزَّن (هيكل الحروف)', `${sameSkeleton(tanzilTexts, currentText)}/286`);
  finding('aq-vs-current-skeleton', 'Al Quran Cloud = النص المخزَّن (هيكل الحروف)', `${sameSkeleton(aqTexts, currentText)}/286`);

  finding(
    'tanzil-diff-sample',
    'أمثلة فروق Tanzil عن النص العثماني الحالي',
    mismatchSample(currentKeys, tanzilAdjusted, currentText).length,
    mismatchSample(currentKeys, tanzilAdjusted, currentText).join('\n'),
  );

  // ---- Word boundaries --------------------------------------------------
  const aqWordCounts = aqTexts.map((text) => quizWords(text).length);
  const tanzilWordCounts = tanzilTexts.map((text) => quizWords(text).length);
  const currentWordCounts = current.map((verse) => verse.words.length);
  const sameCount = (counts: readonly number[]): number =>
    counts.filter((count, index) => index > 0 && count === currentWordCounts[index]).length;
  const wordDelta = (counts: readonly number[]): string[] =>
    counts
      .map((count, index) => ({ key: currentKeys[index], count, current: currentWordCounts[index] }))
      .filter((item) => item.count !== item.current)
      .map((item) => `${item.key}: ${item.count} ≠ ${item.current}`);

  finding('word-total-aq', 'كلمات Al Quran Cloud (بلا علامات وقف مستقلة)', aqWordCounts.reduce((a, b) => a + b, 0));
  finding('word-total-tanzil', 'كلمات Tanzil (بلا علامات وقف مستقلة)', tanzilWordCounts.reduce((a, b) => a + b, 0));
  finding('word-total-current', 'كلمات النسخة الحالية', currentWords);
  finding('word-match-aq', 'تطابق حدود الكلمات مع النسخة الحالية (Al Quran Cloud)', `${sameCount(aqWordCounts)}/285 (باستثناء ٢:١ التي تحمل البسملة)`);
  finding('word-match-tanzil', 'تطابق حدود الكلمات مع النسخة الحالية (Tanzil)', `${sameCount(tanzilWordCounts)}/285 (باستثناء ٢:١)`);
  finding('word-delta-tanzil', 'اختلافات عدد الكلمات (Tanzil)', wordDelta(tanzilWordCounts).length, wordDelta(tanzilWordCounts).join('، '));
  finding('word-delta-aq', 'اختلافات عدد الكلمات (Al Quran Cloud)', wordDelta(aqWordCounts).length, wordDelta(aqWordCounts).join('، '));

  const markOnlyTokens = (texts: readonly string[]): number =>
    texts.reduce(
      (total, text) => total + words(text).filter((token) => isMarkOnlyToken(token)).length,
      0,
    );
  finding('mark-tokens-aq', 'رموز وقف قائمة بذاتها (Al Quran Cloud)', markOnlyTokens(aqTexts));
  finding('mark-tokens-tanzil', 'رموز وقف قائمة بذاتها (Tanzil)', markOnlyTokens(tanzilTexts));

  // ---- Pages ------------------------------------------------------------
  const currentPages = current.map((verse) => verse.pageNumber);
  const aqPages = aqAyahs.map((ayah) => ayah.page);
  const tanzilDerivedPages = tanzilSurah.map((row) => pageFor(tanzilPages, SURAH, row.ayah));
  const pageMatches = (pages: readonly number[]): number =>
    pages.filter((page, index) => page === currentPages[index]).length;

  finding('page-aq', 'صفحات Al Quran Cloud مطابقة لصفحات النسخة الحالية', `${pageMatches(aqPages)}/286`);
  finding(
    'page-tanzil',
    'صفحات Tanzil (من ملف ٦٠٤ صفحات) مطابقة للنسخة الحالية',
    `${pageMatches(tanzilDerivedPages)}/286`,
  );
  check(
    'page-compatibility',
    'المصدران يعطيان نفس أرقام صفحات المصحف (٢..٤٩) للبقرة',
    pageMatches(aqPages) === AYAH_COUNT && pageMatches(tanzilDerivedPages) === AYAH_COUNT,
    `Al Quran Cloud=${pageMatches(aqPages)}/286، Tanzil=${pageMatches(tanzilDerivedPages)}/286`,
  );

  // ---- What each source does not provide --------------------------------
  finding('aq-fields', 'حقول Al Quran Cloud المتاحة', Object.keys(aqAyahs[0] ?? {}).join(', '));
  finding('aq-no-words', 'كلمات مفهرسة/أسطر في Al Quran Cloud', 'غير متاح — التجزئة على الفراغات فقط');
  finding('tanzil-no-words', 'كلمات مفهرسة/أسطر في Tanzil', 'غير متاح — التجزئة على الفراغات فقط، والصفحات من ملف منفصل');
  finding('tanzil-no-lines', 'أرقام الأسطر داخل الصفحة (المصدران)', 'غير متاح — لا يمكن إعادة بناء نصف الصفحة بالأسطر');

  // ---- Volume -----------------------------------------------------------
  finding('chars-aq', 'أحرف Al Quran Cloud (بالبقرة)', aqTexts.reduce((total, text) => total + [...text].length, 0));
  finding('chars-tanzil', 'أحرف Tanzil (بالبقرة)', tanzilTexts.reduce((total, text) => total + [...text].length, 0));
  finding('chars-current', 'أحرف النسخة الحالية', currentText.reduce((total, text) => total + [...text].length, 0));
  finding('harakat-aq', 'حركات Al Quran Cloud', aqTexts.reduce((total, text) => total + countMarks(text), 0));
  finding('harakat-tanzil', 'حركات Tanzil', tanzilTexts.reduce((total, text) => total + countMarks(text), 0));
  finding(
    'harakat-current',
    'حركات النص المخزَّن',
    currentText.reduce((total, text) => total + countMarks(text), 0),
  );

  const pauseAq = pauseMarkInventory(aqTexts);
  const pauseTanzil = pauseMarkInventory(tanzilTexts);
  const pauseCurrent = pauseMarkInventory(currentText);
  finding('pause-aq', 'مجموع علامات الوقف/الترميز (Al Quran Cloud)', Object.values(pauseAq).reduce((a, b) => a + b, 0));
  finding('pause-tanzil', 'مجموع علامات الوقف/الترميز (Tanzil، marks=true)', Object.values(pauseTanzil).reduce((a, b) => a + b, 0));
  finding('pause-current', 'مجموع علامات الوقف/الترميز (QPC الحالي)', Object.values(pauseCurrent).reduce((a, b) => a + b, 0));

  // ---- Evidence files ---------------------------------------------------
  writeFileSync(join(OUT_DIR, 'alquran-baqarah.json'), `${aqRaw.trim()}\n`, 'utf8');
  writeFileSync(
    join(OUT_DIR, 'tanzil-baqarah.txt'),
    `${tanzilSurah.map((row) => `${row.surah}|${row.ayah}|${row.text}`).join('\n')}\n`,
    'utf8',
  );
  writeFileSync(
    join(OUT_DIR, 'tanzil-pages.json'),
    `${JSON.stringify(tanzilPages, null, 2)}\n`,
    'utf8',
  );

  const datasetFileHashAfter = sha256(readFileSync(DATASET_PATH, 'utf8'));
  check(
    'dataset-untouched',
    'لم تتغير بيانات المشروع الحالية',
    datasetFileHashAfter === datasetFileHashBefore,
    `quran-2.json sha256=${datasetFileHashBefore.slice(0, 12)}… (بلا كتابة)`,
  );

  const report = {
    generatedAt: new Date().toISOString(),
    surah: SURAH,
    sources: {
      alQuranCloud: { url: AQ_BAQARAH_URL, edition: 'quran-uthmani', license: 'use, store and show freely; keep exactly; credit source' },
      tanzil: {
        url: TANZIL_TEXT_URL,
        version: 'Uthmani 1.1 (Feb 2021), marks=true&rub=true',
        metadataUrl: TANZIL_META_URL,
        license: 'verbatim copies allowed; changes forbidden; credit Tanzil + link tanzil.net',
      },
    },
    checks,
    findings,
    pauseMarks: { alQuranCloud: pauseAq, tanzil: pauseTanzil, current: pauseCurrent },
    current: { checksumSha256: dataset.checksumSha256, verses: current.length, words: currentWords, lessons: dataset.lessons.length },
  };
  writeFileSync(join(OUT_DIR, 'probe-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  // ---- Console summary --------------------------------------------------
  console.log(`\nQuran source probe — Al-Baqarah (${AYAH_COUNT} verses)\n`);
  for (const item of checks) {
    console.log(`${item.pass ? '✔' : '✖'} ${item.label}\n   ${item.detail}`);
  }
  console.log('\nFindings');
  for (const item of findings) {
    console.log(`• ${item.label}: ${item.value}${item.detail ? ` — ${item.detail}` : ''}`);
  }
  console.log(`\nEvidence written to ${OUT_DIR}`);

  const failed = checks.filter((item) => !item.pass);
  if (failed.length > 0) {
    console.error(`\n✖ ${failed.length} check(s) failed`);
    process.exit(1);
  }
}

run().catch((error: unknown) => {
  console.error(`✖ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
