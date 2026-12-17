/**
 * Second-source page-boundary check: compares every page's first/last ayah and
 * verse count against alquran.cloud (independent of Quran.com).
 */
import { readDataset } from './lib/dataset';

interface AlquranPage {
  data: {
    number: number;
    ayahs: { numberInSurah: number; surah: { number: number } }[];
  };
}

const ATTEMPTS = 3;

async function fetchPage(page: number): Promise<AlquranPage> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`https://api.alquran.cloud/v1/page/${page}/quran-uthmani`, {
        headers: { 'user-agent': 'quran-hifz-phase0-crosscheck/1.0' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as AlquranPage;
    } catch (error) {
      lastError = error;
      await new Promise((done) => setTimeout(done, 400 * attempt));
    }
  }
  throw new Error(`alquran.cloud page ${page}: ${lastError instanceof Error ? lastError.message : lastError}`);
}

async function main(): Promise<void> {
  const dataset = readDataset();
  let failures = 0;

  for (const page of dataset.pages) {
    const external = await fetchPage(page.pageNumber);
    const ayahs = external.data.ayahs.filter((ayah) => ayah.surah.number === 2);
    const first = ayahs[0]?.numberInSurah;
    const last = ayahs[ayahs.length - 1]?.numberInSurah;
    const expectedFirst = page.verses[0]!.ayahNumber;
    const expectedLast = page.verses[page.verses.length - 1]!.ayahNumber;
    const ok =
      ayahs.length === page.verses.length && first === expectedFirst && last === expectedLast;
    if (!ok) {
      failures += 1;
      console.log(
        `FAIL  page ${page.pageNumber}: quran.com ${expectedFirst}..${expectedLast} (${page.verses.length}) vs alquran.cloud ${first}..${last} (${ayahs.length})`,
      );
    } else if (page.pageNumber % 8 === 0) {
      console.log(`PASS  page ${page.pageNumber}: ${first}..${last} (${ayahs.length} verses) matches`);
    }
  }

  console.log('');
  if (failures > 0) {
    console.error(`${failures} page(s) disagree between sources.`);
    process.exit(1);
  }
  console.log(`All ${dataset.pages.length} page boundaries match alquran.cloud.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
