import { describe, expect, it } from 'vitest';
import {
  completedCount,
  currentLessonIndex,
  isLessonUnlocked,
  lessonStatus,
  nextLessonIndex,
  resumeLessonIndex,
} from '../src/domain/progress/progression';
import {
  applyCompletion,
  createProgress,
  mergeProgressStates,
  normalizeProgress,
  touchLesson,
} from '../src/domain/progress/state';
import { PROGRESS_VERSION, type ProgressState } from '../src/domain/progress/types';

const user = { id: 'guest-test', createdAt: '2026-11-29T08:00:00.000Z' };
const NOW = '2026-11-29T09:00:00.000Z';

function stamp(second: number): string {
  return new Date(Date.UTC(2026, 10, 29, 9, 0, second)).toISOString();
}

function progressAfter(count: number): ProgressState {
  let state = createProgress(user, NOW);
  for (let index = 1; index <= count; index += 1) {
    const result = applyCompletion(state, index, stamp(index));
    if (!result.applied) throw new Error(`fixture failed at ${index}`);
    state = result.state;
  }
  return state;
}

function indices(state: ProgressState): number[] {
  return state.completions.map((completion) => completion.lessonIndex);
}

describe('lesson progression', () => {
  it('starts with lesson 1 available and lesson 2 locked', () => {
    const state = createProgress(user, NOW);
    expect(completedCount(state)).toBe(0);
    expect(lessonStatus(state, 1)).toBe('available');
    expect(lessonStatus(state, 2)).toBe('locked');
    expect(isLessonUnlocked(state, 1)).toBe(true);
    expect(isLessonUnlocked(state, 2)).toBe(false);
  });

  it('unlocks the next lesson after each completion', () => {
    const first = progressAfter(1);
    expect(lessonStatus(first, 1)).toBe('completed');
    expect(lessonStatus(first, 2)).toBe('available');
    expect(lessonStatus(first, 3)).toBe('locked');

    const second = progressAfter(2);
    expect(lessonStatus(second, 2)).toBe('completed');
    expect(lessonStatus(second, 3)).toBe('available');
    expect(currentLessonIndex(second)).toBe(3);
  });

  it('never re-locks a completed lesson', () => {
    const state = progressAfter(5);
    for (let index = 1; index <= 5; index += 1) {
      expect(lessonStatus(state, index)).toBe('completed');
    }
  });

  it('treats out-of-range lesson numbers as locked', () => {
    const state = createProgress(user, NOW);
    expect(lessonStatus(state, 0)).toBe('locked');
    expect(lessonStatus(state, 95)).toBe('locked');
    expect(lessonStatus(state, 1.5)).toBe('locked');
    expect(isLessonUnlocked(state, 1.2)).toBe(false);
  });

  it('finishes the path at lesson 94 without creating a 95th', () => {
    const state = progressAfter(94);
    expect(completedCount(state)).toBe(94);
    expect(currentLessonIndex(state)).toBeNull();
    expect(nextLessonIndex(94)).toBeNull();
    expect(resumeLessonIndex(state)).toBe(94);
  });
});

describe('completion transition', () => {
  it('records one completion with its timestamp', () => {
    const state = createProgress(user, NOW);
    const result = applyCompletion(state, 1, stamp(1));
    expect(result.applied).toBe(true);
    expect(result.state.completions).toEqual([{ lessonIndex: 1, completedAt: stamp(1) }]);
    expect(result.state.lastLessonIndex).toBe(1);
  });

  it('is idempotent — a repeated press never duplicates a completion', () => {
    const first = applyCompletion(createProgress(user, NOW), 1, stamp(1));
    const again = applyCompletion(first.state, 1, stamp(2));
    expect(again.applied).toBe(false);
    if (!again.applied) expect(again.reason).toBe('already-completed');
    expect(again.state.completions).toHaveLength(1);
    expect(again.state.completions[0]!.completedAt).toBe(stamp(1));
    expect(again.state.updatedAt).toBe(first.state.updatedAt);
  });

  it('refuses to complete a locked lesson', () => {
    const result = applyCompletion(createProgress(user, NOW), 3, stamp(1));
    expect(result.applied).toBe(false);
    if (!result.applied) expect(result.reason).toBe('locked');
    expect(result.state.completions).toHaveLength(0);
  });

  it('refuses lesson numbers outside 1..94', () => {
    for (const index of [0, -1, 95, Number.NaN]) {
      const result = applyCompletion(createProgress(user, NOW), index, stamp(1));
      expect(result.applied).toBe(false);
      if (!result.applied) expect(result.reason).toBe('out-of-range');
    }
  });

  it('records the last-opened lesson only when it is reachable', () => {
    const state = progressAfter(2);
    expect(touchLesson(state, 3, stamp(5)).lastLessonIndex).toBe(3);
    expect(touchLesson(state, 9, stamp(5)).lastLessonIndex).toBe(2);
  });
});

describe('normalising stored progress', () => {
  function stored(completions: unknown): unknown {
    return {
      version: PROGRESS_VERSION,
      user,
      completions,
      lastLessonIndex: 4,
      lastActivityAt: NOW,
      updatedAt: NOW,
    };
  }

  it('keeps a valid prefix untouched', () => {
    const result = normalizeProgress(
      stored([
        { lessonIndex: 1, completedAt: stamp(1) },
        { lessonIndex: 2, completedAt: stamp(2) },
      ]),
      NOW,
    );
    expect(result?.repaired).toBe(false);
    expect(result?.state.completions).toHaveLength(2);
  });

  it('cuts the prefix at the first gap so edited storage cannot unlock later lessons', () => {
    const result = normalizeProgress(
      stored([
        { lessonIndex: 1, completedAt: stamp(1) },
        { lessonIndex: 50, completedAt: stamp(2) },
      ]),
      NOW,
    );
    expect(result?.repaired).toBe(true);
    expect(indices(result!.state)).toEqual([1]);
    expect(lessonStatus(result!.state, 50)).toBe('locked');
  });

  it('drops duplicates, invalid entries and fixes timestamps', () => {
    const result = normalizeProgress(
      stored([
        { lessonIndex: 1, completedAt: stamp(1) },
        { lessonIndex: 1, completedAt: stamp(2) },
        { lessonIndex: 2, completedAt: 'not-a-date' },
        { lessonIndex: 99, completedAt: stamp(3) },
        { lessonIndex: 'x', completedAt: stamp(3) },
        null,
      ]),
      NOW,
    );
    expect(indices(result!.state)).toEqual([1, 2]);
    expect(result?.repaired).toBe(true);
    expect(result?.state.completions[1]!.completedAt).toBe(NOW);
  });

  it('rejects payloads without a usable identity or a known version', () => {
    expect(normalizeProgress({ version: PROGRESS_VERSION, user: {}, completions: [] }, NOW)).toBeNull();
    expect(normalizeProgress({ version: 99, user, completions: [] }, NOW)).toBeNull();
    expect(normalizeProgress('nope', NOW)).toBeNull();
  });
});

describe('merging two tabs', () => {
  it('keeps the longer prefix when a stale tab reports fewer lessons', () => {
    const fresh = progressAfter(3);
    const stale = progressAfter(1);
    const merged = mergeProgressStates(fresh, stale);
    expect(indices(merged)).toEqual([1, 2, 3]);
    expect(merged.lastActivityAt).toBe(fresh.lastActivityAt);
  });

  it('keeps the earliest completion timestamp for each lesson', () => {
    const base = progressAfter(2);
    const later: ProgressState = {
      ...base,
      completions: [
        { lessonIndex: 1, completedAt: stamp(30) },
        { lessonIndex: 2, completedAt: stamp(31) },
      ],
    };
    const merged = mergeProgressStates(base, later);
    expect(merged.completions[0]!.completedAt).toBe(stamp(1));
  });

  it('ignores a different guest identity', () => {
    const mine = progressAfter(2);
    const other = createProgress({ id: 'someone-else', createdAt: NOW }, NOW);
    expect(mergeProgressStates(mine, other)).toBe(mine);
  });
});
