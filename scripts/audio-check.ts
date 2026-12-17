/**
 * Network audio check for sample verses on both licensed CDNs.
 * Verifies HTTP availability, audio content type and MP3 frame headers.
 */
import 'dotenv/config';
import { readDataset } from './lib/dataset';
import { islamicNetworkUrl, quranCdnUrl } from '../src/data/audio/resolveUrl';

const SAMPLES = ['2:1', '2:7', '2:255', '2:282', '2:286'];

interface AudioProbe {
  label: string;
  url: string;
  ok: boolean;
  detail: string;
}

const probes: AudioProbe[] = [];

function looksLikeMp3(buffer: Uint8Array): boolean {
  if (buffer.length < 4) return false;
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) return true; // ID3
  return buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0;
}

async function probe(label: string, url: string, full: boolean): Promise<void> {
  try {
    const response = await fetch(url, {
      headers: {
        range: full ? 'bytes=0-' : 'bytes=0-4095',
        accept: 'audio/mpeg,*/*',
        'user-agent': 'quran-hifz-phase0-audio-check/1.0',
      },
      redirect: 'follow',
    });
    const buffer = new Uint8Array(await response.arrayBuffer());
    const contentType = response.headers.get('content-type') ?? '';
    const okStatus = response.status === 200 || response.status === 206;
    const okType = contentType.includes('audio') || contentType.includes('octet-stream');
    const okBytes = buffer.byteLength >= (full ? 10_000 : 1024);
    const okHeader = looksLikeMp3(buffer);
    const ok = okStatus && okType && okBytes && okHeader;
    probes.push({
      label,
      url,
      ok,
      detail: ok
        ? `${response.status} ${contentType.split(';')[0]} ${(buffer.byteLength / 1024).toFixed(1)} KB, MP3 header ok`
        : `status=${response.status} type=${contentType || 'none'} bytes=${buffer.byteLength} header=${okHeader}`,
    });
  } catch (error) {
    probes.push({
      label,
      url,
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

async function main(): Promise<void> {
  const dataset = readDataset();
  const globalId = new Map(
    dataset.pages.flatMap((page) => page.verses.map((verse) => [verse.verseKey, verse.id])),
  );

  for (const key of SAMPLES) {
    await probe(`quran-cdn ${key}`, quranCdnUrl(key), false);
  }
  // One full download proves the file is streamable end-to-end.
  await probe('quran-cdn 2:1 (full)', quranCdnUrl('2:1'), true);
  await probe('quran-cdn 2:286 (full)', quranCdnUrl('2:286'), true);

  for (const key of ['2:1', '2:286']) {
    const id = globalId.get(key);
    if (!id) throw new Error(`No global id for ${key}`);
    await probe(`islamic-network ${key}`, islamicNetworkUrl(id), false);
  }

  for (const probeResult of probes) {
    console.log(
      `${probeResult.ok ? 'PASS' : 'FAIL'}  ${probeResult.label} — ${probeResult.detail}`,
    );
    console.log(`      ${probeResult.url}`);
  }

  const failed = probes.filter((probeResult) => !probeResult.ok);
  console.log('');
  if (failed.length > 0) {
    console.error(`${failed.length} audio probe(s) failed.`);
    process.exit(1);
  }
  console.log(`All ${probes.length} audio probes passed.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
