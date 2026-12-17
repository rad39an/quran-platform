import { describe, expect, it } from 'vitest';
import {
  applyCompletion,
  createProgress,
  mergeProgressStates,
  resetProgressState,
  touchLesson,
} from '../src/domain/progress/state';
import type { ProgressState } from '../src/domain/progress/types';
import {
  createLocalProgressRepository,
  createMemoryStorage,
  type KeyValueStorage,
} from '../src/features/progress/progressStorage';

/**
 * Two-tab scenarios. Each tab is a repository instance over the same storage,
 * which is exactly what two browser tabs share. These tests reproduce the
 * storage conflicts that "merge the longer completion prefix" alone cannot
 * resolve: an explicit reset, and a stale tab writing after another tab.
 */

const USER = { id: 'guest-tab-test', createdAt: '2026-11-29T08:00:00.000Z' };

function stamp(second: number): string {
  return new Date(Date.UTC(2026, 10, 29, 10, 0, second)).toISOString();
}

function completedThrough(count: number, from = createProgress(USER, stamp(0))): ProgressState {
  let state = from;
  for (let index = from.completions.length + 1; index <= count; index += 1) {
    const result = applyCompletion(state, index, stamp(index));
    if (!result.applied) throw new Error(`fixture failed at lesson ${index}`);
    state = result.state;
  }
  return state;
}

function repository(storage: KeyValueStorage) {
  return createLocalProgressRepository(storage, {
    now: () => stamp(50),
    createUser: (createdAt) => ({ id: USER.id, createdAt }),
  });
}

describe('two tabs: explicit reset versus stale progress', () => {
  it('does not resurrect completions that a reset removed', () => {
    const storage = createMemoryStorage();
    const tabA = repository(storage);
    const tabB = repository(storage);

    tabA.save(completedThrough(5));
    const staleTab = tabB.load().state;
    expect(staleTab.completions).toHaveLength(5);

    // Tab A resets: the stored state now has no completions (same identity).
    const reset = resetProgressState(staleTab.user, stamp(20));
    tabA.save(reset);

    // Tab B receives the reset through the storage event and merges it.
    const incoming = tabB.load().state;
    const merged = mergeProgressStates(staleTab, incoming);

    expect(merged.completions).toEqual([]);
    expect(merged.lastLessonIndex).toBe(1);
  });

  it('does not let a stale tab re-complete a lesson and restore reset progress', () => {
    const storage = createMemoryStorage();
    const tabA = repository(storage);
    const tabB = repository(storage);

    tabA.save(completedThrough(5));
    const staleTab = tabB.load().state;
    tabA.save(resetProgressState(staleTab.user, stamp(20)));

    const incoming = tabB.load().state;
    const merged = mergeProgressStates(staleTab, incoming);
    // Lesson 2 was completed before the reset, so it must be locked again.
    const attempt = applyCompletion(merged, 2, stamp(21));

    expect(attempt.applied).toBe(false);
    if (!attempt.applied) expect(attempt.reason).toBe('locked');
    tabB.save(attempt.state);
    expect(tabA.load().state.completions).toEqual([]);
  });

  it('keeps the guest identity across a reset', () => {
    const storage = createMemoryStorage();
    const tabA = repository(storage);
    const before = tabA.load().state;
    tabA.save(completedThrough(3, before));

    const reset = resetProgressState(before.user, stamp(20));
    tabA.save(reset);

    const reloaded = tabA.load();
    expect(reloaded.state.user.id).toBe(before.user.id);
    expect(reloaded.state.user.createdAt).toBe(before.user.createdAt);
    expect(reloaded.state.completions).toEqual([]);
    expect(reloaded.created).toBe(false);
  });
});

describe('two tabs: concurrent writes', () => {
  it('a stale tab cannot roll back completions saved by another tab', () => {
    const storage = createMemoryStorage();
    const tabA = repository(storage);
    const tabB = repository(storage);

    tabA.save(completedThrough(2));
    const staleTab = tabB.load().state; // still only [1] if it loaded earlier

    const staleWithOne = completedThrough(1);
    tabB.save(staleWithOne);
    expect(tabA.load().state.completions).toHaveLength(2);

    // And a visit recorded by the stale tab must not erase the newer lessons.
    const visited = touchLesson(staleTab, 1, stamp(30));
    tabB.save(visited);
    expect(tabA.load().state.completions.map((item) => item.lessonIndex)).toEqual([1, 2]);
  });

  it('keeps both completions when two tabs save almost simultaneously', () => {
    const storage = createMemoryStorage();
    const tabA = repository(storage);
    const tabB = repository(storage);

    const base = completedThrough(1, tabA.load().state);
    tabA.save(base);
    const staleTab = tabB.load().state; // [1]

    // Tab A completes 2 and 3 and writes.
    const ahead = completedThrough(3, base);
    tabA.save(ahead);

    // Tab B, which had not seen that write yet, completes 2 and writes after it.
    const behindResult = applyCompletion(staleTab, 2, stamp(40));
    expect(behindResult.applied).toBe(true);
    if (behindResult.applied) tabB.save(behindResult.state);

    const finalState = tabA.load().state;
    expect(finalState.completions.map((item) => item.lessonIndex)).toEqual([1, 2, 3]);
  });

  it('reports the merged state that was actually persisted', () => {
    const storage = createMemoryStorage();
    const tabA = repository(storage);
    const tabB = repository(storage);
    tabA.save(completedThrough(2));
    const stale = completedThrough(1);

    const saved = tabB.save(stale);
    expect(saved.completions.map((item) => item.lessonIndex)).toEqual([1, 2]);
  });

  it('records one completion when both tabs complete the same lesson', () => {
    const storage = createMemoryStorage();
    const tabA = repository(storage);
    const tabB = repository(storage);
    tabA.save(completedThrough(1));

    const first = applyCompletion(tabA.load().state, 2, stamp(10));
    const second = applyCompletion(tabB.load().state, 2, stamp(11));
    if (!first.applied || !second.applied) throw new Error('fixture failed');
    tabA.save(first.state);
    tabB.save(second.state);

    const stored = tabA.load().state.completions;
    expect(stored.map((item) => item.lessonIndex)).toEqual([1, 2]);
    expect(stored[1]!.completedAt).toBe(stamp(10));
  });
});

describe('reset round-trip through storage', () => {
  it('persists the reset marker and starts over from lesson 1', () => {
    const storage = createMemoryStorage();
    const tab = repository(storage);
    const before = tab.load().state;
    tab.save(completedThrough(4, before));

    tab.save(resetProgressState(before.user, stamp(20)));
    const afterReset = tab.load();
    expect(afterReset.state.completions).toEqual([]);
    expect(afterReset.state.lastLessonIndex).toBe(1);
    expect(afterReset.state.resetAt).toBe(stamp(20));
    expect(afterReset.created).toBe(false);

    const firstStep = applyCompletion(afterReset.state, 1, stamp(21));
    if (!firstStep.applied) throw new Error('fixture failed');
    tab.save(firstStep.state);

    const reloaded = tab.load().state;
    expect(reloaded.completions.map((item) => item.lessonIndex)).toEqual([1]);
    expect(reloaded.resetAt).toBe(stamp(20));
  });

  it('drops stored completions older than the reset marker', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      'hifz:guest-progress:v1',
      JSON.stringify({
        version: 1,
        user: USER,
        completions: [
          { lessonIndex: 1, completedAt: stamp(1) },
          { lessonIndex: 2, completedAt: stamp(2) },
        ],
        lastLessonIndex: 2,
        lastActivityAt: stamp(2),
        updatedAt: stamp(2),
        resetAt: stamp(20),
      }),
    );
    const result = repository(storage).load();
    expect(result.state.completions).toEqual([]);
    expect(result.state.resetAt).toBe(stamp(20));
    expect(result.recovered).toBe(true);
  });

  it('does not invent an identity when reading an empty storage', () => {
    const storage = createMemoryStorage();
    const repo = repository(storage);
    expect(repo.read()).toBeNull();
    expect(storage.getItem('hifz:guest-progress:v1')).toBeNull();
  });
});
