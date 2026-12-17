import type { LessonStatus, ProgressState } from './types';

/**
 * Unlock rules, pure and shared by the path screen, the lesson route guard and
 * the completion action — so a locked lesson can never be opened by editing a
 * URL or by bypassing a hidden button.
 *
 * Lessons are completed in order, therefore the completed set is a contiguous
 * prefix and the only available lesson is the one right after it.
 */

export const LESSON_COUNT = 94;

export function isLessonNumber(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= LESSON_COUNT;
}

export function completedCount(state: ProgressState): number {
  return Math.min(LESSON_COUNT, state.completions.length);
}

export function isLessonCompleted(state: ProgressState, lessonIndex: number): boolean {
  return isLessonNumber(lessonIndex) && lessonIndex <= completedCount(state);
}

export function isLessonUnlocked(state: ProgressState, lessonIndex: number): boolean {
  if (!isLessonNumber(lessonIndex)) return false;
  return lessonIndex <= completedCount(state) + 1;
}

export function lessonStatus(state: ProgressState, lessonIndex: number): LessonStatus {
  if (!isLessonNumber(lessonIndex)) return 'locked';
  if (isLessonCompleted(state, lessonIndex)) return 'completed';
  if (isLessonUnlocked(state, lessonIndex)) return 'available';
  return 'locked';
}

/** The single lesson the learner may start now, or null when all are done. */
export function currentLessonIndex(state: ProgressState): number | null {
  const next = completedCount(state) + 1;
  return next > LESSON_COUNT ? null : next;
}

export function nextLessonIndex(lessonIndex: number): number | null {
  if (!isLessonNumber(lessonIndex)) return null;
  return lessonIndex < LESSON_COUNT ? lessonIndex + 1 : null;
}

/** Where “continue” should go: the last opened lesson if still reachable. */
export function resumeLessonIndex(state: ProgressState): number {
  const current = currentLessonIndex(state);
  if (current === null) return LESSON_COUNT;
  const last = state.lastLessonIndex;
  return isLessonUnlocked(state, last) ? last : current;
}

export function totalCompleted(state: ProgressState): number {
  return completedCount(state);
}
