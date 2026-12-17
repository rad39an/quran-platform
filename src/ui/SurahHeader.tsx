import type { SurahMeta } from '../domain/quran/types';
import { toArabicDigits } from '../lib/format';

export interface SurahHeaderProps {
  surah: SurahMeta;
}

const placeLabels = {
  makkah: 'مكية',
  madinah: 'مدنية',
} as const;

/** Visible only at the surah's first page; purely informational. */
export function SurahHeader({ surah }: SurahHeaderProps) {
  return (
    <header className="mb-6 border-y border-line py-5 text-center">
      <p className="text-xs font-medium tracking-[0.2em] text-ink-faint">سورة</p>
      <h2 className="mt-1 font-quran text-3xl leading-normal text-ink sm:text-4xl">
        {surah.nameAr}
      </h2>
      <p className="mt-2 text-sm text-ink-muted">
        {placeLabels[surah.revelationPlace]} · {toArabicDigits(surah.versesCount)} آية · الصفحات{' '}
        {toArabicDigits(surah.pageStart)}–{toArabicDigits(surah.pageEnd)}
      </p>
    </header>
  );
}
