/**
 * Independent Tanzil verification (needs network).
 *
 * Re-downloads the exact Tanzil files and rebuilds the surah with the same
 * documented rules, then compares the stored dataset verse by verse:
 *   - text: 286/286 identical
 *   - pages: 286/286 identical
 *   - words: 6116/6116 identical (text and order)
 *   - source sha256 matches the recorded provenance
 * Any drift fails the gate: the text must not be silently changed.
 */
import { flattenVerses, readDataset } from './lib/dataset';
import {
  TANZIL_META_URL,
  TANZIL_TEXT_URL,
  buildSurah,
  download,
} from './lib/tanzil';

async function main(): Promise<void> {
  const dataset = readDataset();
  console.log('Re-downloading Tanzil (Uthmani 1.1) for independent verification…');

  const [textSource, metaSource] = await Promise.all([
    download(TANZIL_TEXT_URL, 'Tanzil text'),
    download(TANZIL_META_URL, 'Tanzil metadata'),
  ]);
  const built = buildSurah(textSource, metaSource, dataset.surah.id);
  const stored = flattenVerses(dataset);

  const checks: { name: string; ok: boolean; detail: string }[] = [];

  checks.push({
    name: 'source sha256 matches provenance',
    ok: textSource.sha256 === dataset.edition.sourceSha256,
    detail: `${textSource.sha256.slice(0, 16)}… vs ${dataset.edition.sourceSha256.slice(0, 16)}…`,
  });

  let textDiffs = 0;
  let pageDiffs = 0;
  let wordDiffs = 0;
  let missing = 0;
  const byKey = new Map(built.verses.map((verse) => [verse.verseKey, verse]));

  for (const verse of stored) {
    const source = byKey.get(verse.verseKey);
    if (!source) {
      missing += 1;
      continue;
    }
    if (verse.text.trim() !== source.text.trim()) textDiffs += 1;
    if (verse.pageNumber !== source.pageNumber) pageDiffs += 1;
    const storedWords = verse.words.map((word) => word.text).join(' ');
    const sourceWords = source.words.map((word) => word.text).join(' ');
    if (storedWords !== sourceWords) wordDiffs += 1;
    if (verse.words.length !== source.words.length) wordDiffs += 1;
  }

  checks.push({
    name: 'all 286 verses present in both',
    ok: stored.length === 286 && built.verses.length === 286 && missing === 0,
    detail: `stored=${stored.length}, source=${built.verses.length}, missing=${missing}`,
  });
  checks.push({
    name: 'text identical to Tanzil',
    ok: textDiffs === 0,
    detail: `${286 - textDiffs}/286 identical`,
  });
  checks.push({
    name: 'page numbers identical to Tanzil metadata',
    ok: pageDiffs === 0,
    detail: `${286 - pageDiffs}/286 identical`,
  });
  checks.push({
    name: 'word grouping identical',
    ok: wordDiffs === 0,
    detail: `${286 - wordDiffs}/286 verses with identical words`,
  });
  checks.push({
    name: 'word count is the approved 6116',
    ok:
      built.wordTotal === 6116 &&
      stored.reduce((total, verse) => total + verse.words.length, 0) === 6116,
    detail: `source=${built.wordTotal}, stored=${stored.reduce((total, verse) => total + verse.words.length, 0)}`,
  });

  let failed = 0;
  for (const check of checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'}  ${check.name} — ${check.detail}`);
    if (!check.ok) failed += 1;
  }
  console.log('');
  if (failed > 0) {
    console.error(`${failed} Tanzil verification check(s) failed.`);
    process.exit(1);
  }
  console.log(`All ${checks.length} Tanzil verification checks passed.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
