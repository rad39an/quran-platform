import type { PageVerse } from '../domain/quran/types';
import { toArabicDigits } from '../lib/format';

export interface AyahTextProps {
  verse: PageVerse;
  /** Accessible surah name for the closing label. */
  surahName: string;
}

/**
 * A verse flows inline inside the page paragraph, exactly like a mushaf.
 * The number is a decorative marker; the real label is announced by a
 * screen-reader-only span right after it.
 */
export function AyahText({ verse, surahName }: AyahTextProps) {
  const number = toArabicDigits(verse.ayahNumber);
  const lastWord = verse.words.at(-1)?.text;
  // Keep the final word and its marker on the same line; without this the
  // marker can wrap alone when a verse ends exactly at the page edge.
  const canSplit = Boolean(lastWord) && verse.text.endsWith(lastWord!);
  const tailStart = canSplit ? verse.text.length - lastWord!.length : -1;
  const body = tailStart > 0 ? verse.text.slice(0, tailStart) : verse.text;
  const tail = tailStart > 0 ? verse.text.slice(tailStart) : '';

  const marker = (
    <span className="ayah-marker" aria-hidden="true">
      {number}
    </span>
  );

  return (
    <span className="ayah-text" data-verse-key={verse.verseKey}>
      {body}
      {tail ? (
        <span className="ayah-tail">
          {tail}
          {marker}
        </span>
      ) : (
        marker
      )}
      <span className="sr-only">
        {' '}
        نهاية الآية {number} من سورة {surahName}.
      </span>
    </span>
  );
}
