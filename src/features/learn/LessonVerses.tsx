import type { CSSProperties } from 'react';
import type { PageVerse } from '../../domain/quran/types';
import { cn } from '../../lib/cn';
import { AyahText } from '../../ui';

export interface LessonVersesProps {
  verses: readonly PageVerse[];
  surahName: string;
  sizePx: number;
  currentVerseKey: string | null;
}

/**
 * Lesson text flows exactly like the mushaf screen (same component, same
 * tokens). The only addition is a soft highlight on the verse being recited.
 */
export function LessonVerses({ verses, surahName, sizePx, currentVerseKey }: LessonVersesProps) {
  return (
    <p className="ayah-flow" style={{ '--ayah-size': `${sizePx}px` } as CSSProperties}>
      {verses.map((verse) => (
        <span
          key={verse.verseKey}
          className={cn('lesson-verse', verse.verseKey === currentVerseKey && 'is-audio-active')}
        >
          <AyahText verse={verse} surahName={surahName} />
        </span>
      ))}
    </p>
  );
}
