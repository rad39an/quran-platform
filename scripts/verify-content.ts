/**
 * Offline content gate. Fails the build if the imported Quran content is
 * missing, duplicated, split across lessons, does not reconstruct from its
 * words, drifted from the frozen lesson ranges, or lost its page mapping.
 * Never rewrites text.
 */
import { readFileSync } from 'node:fs';
import { validateFrozenLessons, hasIssues } from '../src/domain/lessons/boundaries';
import { TANZIL_COPYRIGHT_NOTICE, TANZIL_LICENSE_URL, TANZIL_URL } from '../src/domain/attribution';
import { findReconstructionFailures } from '../src/domain/quran/integrity';
import { compareVerseKeys } from '../src/domain/quran/verseKey';
import type { ImportDataset } from '../src/domain/quran/types';
import {
  computeChecksum,
  computeLessonsChecksum,
  flattenVerses,
  readDataset,
  readFrozenLessons,
  readManifest,
} from './lib/dataset';
import { quranCdnUrl, resolveAudioUrl } from '../src/data/audio/resolveUrl';

interface CheckResult {
  name: string;
  ok: boolean;
  detail: string;
}

const results: CheckResult[] = [];

function check(name: string, fn: () => string): void {
  try {
    results.push({ name, ok: true, detail: fn() });
  } catch (error) {
    results.push({
      name,
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function verify(dataset: ImportDataset): void {
  const verses = flattenVerses(dataset);
  const lessons = dataset.lessons;
  const frozen = readFrozenLessons();

  check('edition metadata (Tanzil)', () => {
    assert(dataset.edition.id === 'tanzil-uthmani-1.1', 'edition must be tanzil-uthmani-1.1');
    assert(dataset.edition.pagesCount === 604, 'mushaf must be 604 pages');
    assert(dataset.edition.mushafId === 1, 'mushaf id must be 1 (Medina page layout)');
    assert(dataset.edition.script === 'uthmani', 'script must be uthmani');
    assert(/^[a-f0-9]{64}$/.test(dataset.edition.sourceSha256), 'source sha256 is missing');
    assert(dataset.edition.licenseNote.includes('Tanzil'), 'Tanzil licence note is missing');
    return `${dataset.edition.id} / source sha256 ${dataset.edition.sourceSha256.slice(0, 12)}…`;
  });

  check('Tanzil copyright notice (NOTICE)', () => {
    const notice = readFileSync(new URL('../NOTICE', import.meta.url), 'utf8');
    assert(
      notice.includes(TANZIL_COPYRIGHT_NOTICE),
      'NOTICE does not contain the verbatim Tanzil copyright notice',
    );
    assert(notice.includes('data/generated/quran-2.json'), 'NOTICE does not name quran-2.json');
    assert(notice.includes('data/generated/manifest.json'), 'NOTICE does not name manifest.json');
    assert(
      notice.includes('it does not contain verse text'),
      'NOTICE must state that manifest.json does not contain verse text',
    );
    assert(notice.includes(TANZIL_URL), 'NOTICE is missing the Tanzil URL');
    assert(notice.includes(TANZIL_LICENSE_URL), 'NOTICE is missing the license URL');
    assert(
      notice.includes(dataset.edition.sourceSha256),
      'NOTICE source SHA-256 differs from the dataset',
    );
    return 'verbatim notice + quran-2.json text / manifest.json metadata + source/license links + source sha256';
  });

  check('surah boundaries', () => {
    assert(dataset.surah.id === 2, 'surah must be 2');
    assert(dataset.surah.versesCount === 286, 'surah must have 286 verses');
    assert(dataset.surah.pageStart === 2 && dataset.surah.pageEnd === 49, 'pages must be 2..49');
    return '2:1..2:286 on pages 2..49';
  });

  check('verse count = 286', () => {
    assert(verses.length === 286, `found ${verses.length} verses`);
    return `${verses.length} verses`;
  });

  check('verse sequence has no gap and no duplicate', () => {
    const keys = new Set<string>();
    for (let ayah = 1; ayah <= 286; ayah += 1) {
      const key = `2:${ayah}`;
      const verse = verses.find((item) => item.verseKey === key);
      assert(verse, `missing ${key}`);
      assert(!keys.has(key), `duplicate ${key}`);
      keys.add(key);
    }
    assert(keys.size === 286, 'unexpected extra verse keys');
    return '286/286 keys present exactly once';
  });

  check('verse ids unique and ordered', () => {
    const ids = verses.map((verse) => verse.id);
    assert(new Set(ids).size === ids.length, 'duplicate global verse id');
    const sorted = [...verses].sort((a, b) => compareVerseKeys(a.verseKey, b.verseKey));
    assert(
      sorted.every((verse, index) => verse.id === ids[index]),
      'global ids do not follow verse order',
    );
    return `${ids[0]}..${ids[ids.length - 1]}`;
  });

  check('page coverage 2..49', () => {
    const pageNumbers = dataset.pages.map((page) => page.pageNumber);
    assert(pageNumbers.length === 48, `found ${pageNumbers.length} pages`);
    for (let page = 2; page <= 49; page += 1) {
      assert(pageNumbers.includes(page), `missing page ${page}`);
    }
    for (const page of dataset.pages) {
      assert(page.verses.length > 0, `page ${page.pageNumber} is empty`);
      const pageOfVerses = new Set(page.verses.map((verse) => verse.pageNumber));
      assert(
        pageOfVerses.size === 1 && pageOfVerses.has(page.pageNumber),
        `page ${page.pageNumber} holds a verse claiming another page`,
      );
    }
    return '48 pages, every verse on its documented page';
  });

  check('text is non-empty and contains Arabic letters', () => {
    for (const verse of verses) {
      assert(/[\u0621-\u064A]/.test(verse.text), `${verse.verseKey} has no Arabic letters`);
    }
    return '286/286 verses have text';
  });

  check('text reconstructs from words (Tanzil)', () => {
    const failures = findReconstructionFailures(verses);
    assert(failures.length === 0, `${failures.length} verses do not reconstruct`);
    return '286/286 verses exact';
  });

  check('word count = approved 6116', () => {
    const words = verses.reduce((total, verse) => total + verse.words.length, 0);
    assert(words === 6116, `found ${words} words`);
    return `${words} words (approved count rule)`;
  });

  check('lesson count = 94', () => {
    assert(lessons.length === 94, `found ${lessons.length} lessons`);
    return `${lessons.length} lessons`;
  });

  check('lesson indexes are contiguous', () => {
    for (let index = 0; index < lessons.length; index += 1) {
      assert(lessons[index]!.lessonIndex === index + 1, `bad index at position ${index}`);
    }
    return `1..${lessons.length}`;
  });

  check('lesson coverage: no missing/duplicate verse', () => {
    const issues = validateFrozenLessons(lessons, verses);
    assert(!hasIssues(issues), JSON.stringify(issues));
    return '286 verses covered exactly once, in order';
  });

  check('no verse split between lessons', () => {
    const seen = new Map<string, number>();
    for (const lesson of lessons) {
      for (const key of lesson.verseKeys) seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    for (const [key, count] of seen) {
      assert(count === 1, `${key} appears in ${count} lessons`);
    }
    return 'each verse in exactly one lesson';
  });

  check('lesson ranges equal the frozen approved file', () => {
    assert(frozen.lessonCount === lessons.length, 'frozen lesson count differs');
    assert(frozen.lessons.length === lessons.length, 'frozen lessons missing');
    for (let index = 0; index < lessons.length; index += 1) {
      const stored = lessons[index]!;
      const approved = frozen.lessons[index]!;
      assert(
        JSON.stringify(stored) === JSON.stringify(approved),
        `lesson ${stored.lessonIndex} differs from data/lessons-baqarah.json`,
      );
    }
    return `94/94 identical to ${frozen.version}`;
  });

  check('lesson pages match their verses', () => {
    const pageOfVerse = new Map(verses.map((verse) => [verse.verseKey, verse.pageNumber]));
    for (const lesson of lessons) {
      for (const key of lesson.verseKeys) {
        assert(
          pageOfVerse.get(key) === lesson.pageNumber,
          `lesson ${lesson.lessonIndex}: ${key} is not on page ${lesson.pageNumber}`,
        );
      }
    }
    return 'all lessons stay on one documented page';
  });

  check('lesson half labels are coherent (approximate grouping)', () => {
    const byPage = new Map<number, typeof lessons>();
    for (const lesson of lessons) {
      const list = [...(byPage.get(lesson.pageNumber) ?? []), lesson];
      byPage.set(lesson.pageNumber, list);
    }
    for (const [page, pageLessons] of byPage) {
      assert(pageLessons.length <= 2, `page ${page} has more than two lessons`);
      if (pageLessons.length === 1) {
        assert(pageLessons[0]!.half === 'full', `page ${page} single lesson is not full`);
      } else {
        assert(pageLessons[0]!.half === 'top', `page ${page} missing top half`);
        assert(pageLessons[1]!.half === 'bottom', `page ${page} missing bottom half`);
      }
    }
    return 'pages are grouped full / top+bottom; not a verified line layout';
  });

  check('lesson ranges are contiguous across the surah', () => {
    for (let index = 1; index < lessons.length; index += 1) {
      const previous = lessons[index - 1]!;
      const current = lessons[index]!;
      const lastAyah = Number(previous.toVerseKey.split(':')[1]);
      const firstAyah = Number(current.fromVerseKey.split(':')[1]);
      assert(firstAyah === lastAyah + 1, `gap between ${previous.toVerseKey} and ${current.fromVerseKey}`);
      assert(previous.pageNumber <= current.pageNumber, 'pages out of order');
    }
    return '1..286 continuous';
  });

  check('text checksum matches computed text', () => {
    const computed = computeChecksum(verses);
    assert(
      computed === dataset.checksumSha256,
      `dataset checksum ${dataset.checksumSha256} != computed ${computed}`,
    );
    const manifest = readManifest();
    assert(manifest.checksumSha256 === computed, 'manifest checksum differs');
    return computed;
  });

  check('frozen lessons checksum matches', () => {
    const computed = computeLessonsChecksum(lessons);
    assert(
      computed === dataset.lessonsChecksumSha256,
      `lessons checksum ${dataset.lessonsChecksumSha256} != computed ${computed}`,
    );
    const manifest = readManifest();
    assert(manifest.lessonsChecksumSha256 === computed, 'manifest lessons checksum differs');
    return computed;
  });

  check('audio URLs resolvable for every verse', () => {
    for (const verse of verses) {
      const url = resolveAudioUrl(verse.verseKey);
      assert(/^https:\/\/audio\.qurancdn\.com\/.+\.mp3$/.test(url), `bad audio URL: ${url}`);
    }
    return `${verses.length} URLs from quran-cdn template`;
  });

  check('stats match content', () => {
    const words = verses.reduce((total, verse) => total + verse.words.length, 0);
    assert(dataset.stats.pages === dataset.pages.length, 'stats.pages mismatch');
    assert(dataset.stats.verses === verses.length, 'stats.verses mismatch');
    assert(dataset.stats.words === words, 'stats.words mismatch');
    assert(dataset.stats.lessons === lessons.length, 'stats.lessons mismatch');
    return `${dataset.stats.pages} pages / ${dataset.stats.verses} verses / ${words} words / ${lessons.length} lessons`;
  });

  check('sample lesson reconstruction', () => {
    const first = lessons[0]!;
    const verse = verses.find((item) => item.verseKey === first.fromVerseKey)!;
    assert(verse.words.length > 0, 'empty words');
    return `lesson 1 starts at ${first.fromVerseKey}`;
  });

  check('audio template sample', () => quranCdnUrl('2:255'));
}

function main(): void {
  const dataset = readDataset();
  verify(dataset);

  let failed = 0;
  for (const result of results) {
    console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name} — ${result.detail}`);
    if (!result.ok) failed += 1;
  }
  console.log('');
  if (failed > 0) {
    console.error(`${failed} content check(s) failed.`);
    process.exit(1);
  }
  console.log(`All ${results.length} content checks passed.`);
}

main();
