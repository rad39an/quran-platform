import type { CSSProperties } from 'react';
import type { MushafPage, SurahMeta } from '../../domain/quran/types';
import { toArabicDigits } from '../../lib/format';
import { AyahText, SurahHeader } from '../../ui';

export interface PageFrameProps {
  page: MushafPage;
  surah: SurahMeta;
  sizePx: number;
  firstPage: number;
}

export function PageFrame({ page, surah, sizePx, firstPage }: PageFrameProps) {
  const showsSurahHead = page.pageNumber === firstPage;

  return (
    <article
      className="page-sheet relative overflow-hidden rounded-lg px-4 py-6 sm:px-8 sm:py-8"
      aria-label={`صفحة ${toArabicDigits(page.pageNumber)} من سورة ${surah.nameAr}`}
      style={{ '--ayah-size': `${sizePx}px` } as CSSProperties}
    >
      {showsSurahHead ? <SurahHeader surah={surah} /> : null}

      <p className="ayah-flow">
        {page.verses.map((verse) => (
          <AyahText key={verse.verseKey} verse={verse} surahName={surah.nameAr} />
        ))}
      </p>

      <footer className="mt-8 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-faint">
        <span>
          الجزء {toArabicDigits(page.juzNumber)} · {toArabicDigits(surah.versesCount)} آية في السورة
        </span>
        <span className="tabular">صفحة {toArabicDigits(page.pageNumber)}</span>
      </footer>
    </article>
  );
}
