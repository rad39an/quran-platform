import { parseVerseKey } from '../../domain/quran/verseKey';

/**
 * Audio URLs are built per verse; files are streamed from the licensed CDN and
 * never re-hosted. See DATA_SOURCES.md §5.
 */
export type AudioProvider = 'quran-cdn' | 'islamic-network';

export interface ReciterSource {
  id: string;
  nameAr: string;
  provider: AudioProvider;
  /** quran-cdn: {surah}{ayah} padded, islamic-network: global ayah number. */
  quranCdnPath?: string;
  islamicNetworkEdition?: string;
  bitrateKbps: number;
  licenseNote: string;
}

export const RECITERS: Record<string, ReciterSource> = {
  alafasy: {
    id: 'alafasy',
    nameAr: 'مشاري راشد العفاسي',
    provider: 'quran-cdn',
    quranCdnPath: 'Alafasy/mp3',
    islamicNetworkEdition: 'ar.alafasy',
    bitrateKbps: 128,
    licenseNote: 'Quran.com audio CDN — attribution required, no re-hosting.',
  },
};

const pad3 = (value: number): string => value.toString().padStart(3, '0');

export function quranCdnUrl(verseKey: string, reciter: ReciterSource = RECITERS.alafasy!): string {
  if (!reciter.quranCdnPath) {
    throw new Error(`Reciter ${reciter.id} has no Quran.com CDN path`);
  }
  const { surahId, ayahNumber } = parseVerseKey(verseKey);
  return `https://audio.qurancdn.com/${reciter.quranCdnPath}/${pad3(surahId)}${pad3(ayahNumber)}.mp3`;
}

export function islamicNetworkUrl(
  globalAyahNumber: number,
  reciter: ReciterSource = RECITERS.alafasy!,
): string {
  if (!Number.isInteger(globalAyahNumber) || globalAyahNumber < 1 || globalAyahNumber > 6236) {
    throw new Error(`Invalid global ayah number: ${globalAyahNumber}`);
  }
  const edition = reciter.islamicNetworkEdition ?? 'ar.alafasy';
  return `https://cdn.islamic.network/quran/audio/${reciter.bitrateKbps}/${edition}/${globalAyahNumber}.mp3`;
}

export interface ResolveAudioOptions {
  provider?: AudioProvider;
  /** Required for the Islamic Network fallback (global ayah id 1..6236). */
  globalAyahNumber?: number;
  reciter?: ReciterSource;
}

export function resolveAudioUrl(verseKey: string, options: ResolveAudioOptions = {}): string {
  const provider = options.provider ?? options.reciter?.provider ?? 'quran-cdn';
  if (provider === 'islamic-network') {
    if (!options.globalAyahNumber) {
      throw new Error('globalAyahNumber is required for the Islamic Network provider');
    }
    return islamicNetworkUrl(options.globalAyahNumber, options.reciter);
  }
  return quranCdnUrl(verseKey, options.reciter);
}
