import type { LessonDraft } from '../quran/types';

export const LESSONS_PER_UNIT = 10;

/**
 * Units group 10 consecutive lessons; lesson numbers are assigned by Quran
 * order and never stored by hand.
 */
export function numberLessons(
  drafts: readonly Omit<LessonDraft, 'lessonIndex' | 'unitIndex'>[],
  lessonsPerUnit = LESSONS_PER_UNIT,
): LessonDraft[] {
  return drafts.map((draft, index) => ({
    ...draft,
    lessonIndex: index + 1,
    unitIndex: Math.floor(index / lessonsPerUnit) + 1,
  }));
}
