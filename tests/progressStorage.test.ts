import { describe, expect, it } from 'vitest';
import { applyCompletion, createProgress, resetProgressState } from '../src/domain/progress/state';
import type { ProgressState } from '../src/domain/progress/types';
import {
  PROGRESS_BACKUP_HISTORY_KEY,
  PROGRESS_BACKUP_KEY,
  PROGRESS_STORAGE_KEY,
  ProgressStorageError,
  createLocalProgressRepository,
  createMemoryStorage,
  type KeyValueStorage,
} from '../src/features/progress/progressStorage';

const NOW = '2026-11-29T09:00:00.000Z';

function fixedClock() {
  return () => NOW;
}

function sequentialUsers() {
  let counter = 0;
  return (createdAt: string) => {
    counter += 1;
    return { id: `guest-${counter}`, createdAt };
  };
}

describe('local progress repository', () => {
  it('creates one guest identity and keeps it across reloads', () => {
    const storage = createMemoryStorage();
    const first = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const created = first.load();
    expect(created.created).toBe(true);
    expect(created.state.user.id).toBe('guest-1');

    const second = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    }).load();
    expect(second.created).toBe(false);
    expect(second.state.user.id).toBe('guest-1');
    expect(second.state.completions).toEqual([]);
  });

  it('persists completions and reads them back with timestamps', () => {
    const storage = createMemoryStorage();
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const state = repo.load().state;
    const result = applyCompletion(state, 1, NOW);
    if (!result.applied) throw new Error('fixture failed');
    repo.save(result.state);

    const reloaded = repo.load();
    expect(reloaded.state.completions).toEqual([{ lessonIndex: 1, completedAt: NOW }]);
    expect(reloaded.recovered).toBe(false);
  });

  it('backs up unreadable data before starting a fresh identity', () => {
    const storage = createMemoryStorage();
    storage.setItem(PROGRESS_STORAGE_KEY, '{broken json');
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const result = repo.load();

    expect(result.recovered).toBe(true);
    expect(result.created).toBe(true);
    expect(storage.getItem(PROGRESS_BACKUP_KEY)).toBe('{broken json');
    expect(result.state.completions).toEqual([]);
  });

  it('repairs a gap instead of trusting the stored unlock state', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        user: { id: 'guest-1', createdAt: NOW },
        completions: [
          { lessonIndex: 1, completedAt: NOW },
          { lessonIndex: 2, completedAt: NOW },
          { lessonIndex: 9, completedAt: NOW },
        ],
        lastLessonIndex: 9,
        lastActivityAt: NOW,
        updatedAt: NOW,
      }),
    );
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const result = repo.load();
    expect(result.recovered).toBe(true);
    expect(result.state.completions.map((item) => item.lessonIndex)).toEqual([1, 2]);

    const persisted = JSON.parse(storage.getItem(PROGRESS_STORAGE_KEY) ?? '{}') as ProgressState;
    expect(persisted.completions).toHaveLength(2);
  });

  it('reports a write failure instead of pretending to save', () => {
    const base = createMemoryStorage();
    let failWrites = false;
    const storage: KeyValueStorage = {
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        if (failWrites) throw new Error('quota exceeded');
        base.setItem(key, value);
      },
      removeItem: (key) => base.removeItem(key),
    };
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const state = repo.load().state;
    failWrites = true;

    const next = applyCompletion(createProgress(state.user, NOW), 1, NOW);
    expect(next.applied).toBe(true);
    expect(() => repo.save(next.state)).toThrow(ProgressStorageError);
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).not.toContain('"completions":[{"lessonIndex":1');
  });

  it('clears stored progress on an explicit reset', () => {
    const storage = createMemoryStorage();
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const state = repo.load().state;
    const result = applyCompletion(state, 1, NOW);
    if (!result.applied) throw new Error('fixture failed');
    repo.save(result.state);

    repo.clear();
    expect(storage.getItem(PROGRESS_STORAGE_KEY)).toBeNull();
  });
});

const USER = { id: 'guest-safety', createdAt: NOW };

function completedThrough(count: number, base: ProgressState): ProgressState {
  let state = base;
  for (let index = base.completions.length + 1; index <= count; index += 1) {
    const result = applyCompletion(state, index, NOW);
    if (!result.applied) throw new Error(`fixture failed at lesson ${index}`);
    state = result.state;
  }
  return state;
}

interface Faults {
  /** Return true to make getItem throw for that key. */
  get?: (key: string) => boolean;
  /** Return true to make setItem throw for that key. */
  set?: (key: string) => boolean;
}

/** A memory storage with seeded keys, recorded writes and injectable faults. */
function instrumented(seed: Record<string, string> = {}, faults: Faults = {}) {
  const base = createMemoryStorage();
  for (const [key, value] of Object.entries(seed)) base.setItem(key, value);
  const writes: Array<{ key: string; value: string }> = [];
  const storage: KeyValueStorage = {
    getItem(key) {
      if (faults.get?.(key)) throw new Error('read blocked');
      return base.getItem(key);
    },
    setItem(key, value) {
      if (faults.set?.(key)) throw new Error('write blocked');
      writes.push({ key, value });
      base.setItem(key, value);
    },
    removeItem(key) {
      base.removeItem(key);
    },
  };
  return { storage, writes, base };
}

describe('save path: telling missing, valid, corrupt and unreadable data apart', () => {
  it('1. saves normally when nothing was stored before', () => {
    const { storage, base } = instrumented();
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const state = createProgress(USER, NOW);

    const saved = repo.save(state);

    expect(saved).toEqual(state);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(JSON.stringify(state));
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBeNull();
  });

  it('2. merges with valid stored progress instead of replacing it', () => {
    const { storage, base } = instrumented();
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const baseState = createProgress(USER, NOW);
    repo.save(completedThrough(2, baseState));

    // A stale view holding only lesson 1 must not erase lesson 2.
    const saved = repo.save(completedThrough(1, baseState));

    expect(saved.completions.map((item) => item.lessonIndex)).toEqual([1, 2]);
    const persisted = JSON.parse(base.getItem(PROGRESS_STORAGE_KEY) ?? '{}') as ProgressState;
    expect(persisted.completions.map((item) => item.lessonIndex)).toEqual([1, 2]);
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBeNull();
  });

  it('3. backs up invalid JSON before replacing it', () => {
    const corrupt = '{broken json';
    const { storage, base } = instrumented({ [PROGRESS_STORAGE_KEY]: corrupt });
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const state = createProgress(USER, NOW);

    repo.save(state);

    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(corrupt);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(JSON.stringify(state));
  });

  it('4. backs up valid JSON that does not match the progress schema', () => {
    const corrupt = JSON.stringify({ version: 1, user: { id: '   ' }, completions: [] });
    const { storage, base } = instrumented({ [PROGRESS_STORAGE_KEY]: corrupt });
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const state = createProgress(USER, NOW);

    repo.save(state);

    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(corrupt);
    expect(JSON.parse(base.getItem(PROGRESS_STORAGE_KEY) ?? '{}')).toEqual(state);
  });

  it('5. writes the backup before the replacement', () => {
    const corrupt = 'not json at all';
    const { storage, writes } = instrumented({ [PROGRESS_STORAGE_KEY]: corrupt });
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });

    repo.save(createProgress(USER, NOW));

    const backupAt = writes.findIndex((entry) => entry.key === PROGRESS_BACKUP_KEY);
    const mainAt = writes.findIndex((entry) => entry.key === PROGRESS_STORAGE_KEY);
    expect(backupAt).toBeGreaterThanOrEqual(0);
    expect(mainAt).toBeGreaterThan(backupAt);
    expect(writes[backupAt]!.value).toBe(corrupt);
  });

  it('6. never drops a previous backup when a new one is written', () => {
    const previousBackup = '{"older":"backup"}';
    const corrupt = '{newer broken json';
    const { storage, base } = instrumented({
      [PROGRESS_STORAGE_KEY]: corrupt,
      [PROGRESS_BACKUP_KEY]: previousBackup,
    });
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });

    repo.save(createProgress(USER, NOW));

    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(corrupt);
    expect(JSON.parse(base.getItem(PROGRESS_BACKUP_HISTORY_KEY) ?? '[]')).toEqual([
      previousBackup,
    ]);
  });

  it('7. refuses to replace corrupt data when the backup cannot be written', () => {
    const corrupt = '{broken json';
    const { storage, base, writes } = instrumented(
      { [PROGRESS_STORAGE_KEY]: corrupt },
      { set: (key) => key === PROGRESS_BACKUP_KEY },
    );
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });

    expect(() => repo.save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(corrupt);
    expect(writes.some((entry) => entry.key === PROGRESS_STORAGE_KEY)).toBe(false);
  });

  it('8. refuses to save when storage cannot be read, and does not treat it as empty', () => {
    const original = JSON.stringify(createProgress(USER, NOW));
    const { storage, base, writes } = instrumented(
      { [PROGRESS_STORAGE_KEY]: original },
      { get: (key) => key === PROGRESS_STORAGE_KEY },
    );
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });

    expect(repo.read()).toBeNull();
    expect(() => repo.save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(writes).toHaveLength(0);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(original);
  });

  it('9. keeps the backup and throws when writing the new data fails', () => {
    const corrupt = '{broken json';
    const { storage, base } = instrumented(
      { [PROGRESS_STORAGE_KEY]: corrupt },
      { set: (key) => key === PROGRESS_STORAGE_KEY },
    );
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });

    expect(() => repo.save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(corrupt);
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(corrupt);
  });

  it('10. reports a clear failure and no success when any required step fails', () => {
    const corrupt = '{broken json';
    const { storage } = instrumented(
      { [PROGRESS_STORAGE_KEY]: corrupt },
      { set: (key) => key === PROGRESS_STORAGE_KEY },
    );
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });

    let caught: unknown;
    try {
      repo.save(createProgress(USER, NOW));
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ProgressStorageError);
    expect((caught as Error).message.length).toBeGreaterThan(0);
  });
});

describe('save path fix: existing behaviour preserved', () => {
  it('completes lessons, keeps the guest identity and survives a reload', () => {
    const { storage } = instrumented();
    const first = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    }).load();
    const completed = completedThrough(3, first.state);

    createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    }).save(completed);

    const reloaded = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    }).load();
    expect(reloaded.created).toBe(false);
    expect(reloaded.state.user.id).toBe(first.state.user.id);
    expect(reloaded.state.completions.map((item) => item.lessonIndex)).toEqual([1, 2, 3]);
  });

  it('resets progress through a save and keeps the identity', () => {
    const { storage } = instrumented();
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
    const loaded = repo.load();
    repo.save(completedThrough(2, loaded.state));

    repo.save(resetProgressState(loaded.state.user, NOW));

    const afterReset = repo.load();
    expect(afterReset.state.completions).toEqual([]);
    expect(afterReset.state.user.id).toBe(loaded.state.user.id);
    expect(afterReset.state.resetAt).toBe(NOW);
  });

  it('recovers from corrupt data, then saves and reloads normally', () => {
    const corrupt = '{broken json';
    const { storage, base } = instrumented({ [PROGRESS_STORAGE_KEY]: corrupt });
    const repo = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });

    const recovered = repo.load();
    expect(recovered.recovered).toBe(true);
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(corrupt);

    const completed = completedThrough(1, recovered.state);
    repo.save(completed);

    const reloaded = createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    }).load();
    expect(reloaded.created).toBe(false);
    expect(reloaded.state.user.id).toBe(recovered.state.user.id);
    expect(reloaded.state.completions.map((item) => item.lessonIndex)).toEqual([1]);
  });
});

describe('backup history: telling missing, valid, corrupt and unreadable apart', () => {
  const CORRUPT = '{newer broken json';
  const PREVIOUS = '{"older":"backup"}';

  function repoOn(storage: KeyValueStorage) {
    return createLocalProgressRepository(storage, {
      now: fixedClock(),
      createUser: sequentialUsers(),
    });
  }

  function readHistory(storage: KeyValueStorage): unknown {
    return JSON.parse(storage.getItem(PROGRESS_BACKUP_HISTORY_KEY) ?? 'null');
  }

  it('11. creates the history when none exists, keeping the earlier backup', () => {
    const { storage, base } = instrumented({
      [PROGRESS_STORAGE_KEY]: CORRUPT,
      [PROGRESS_BACKUP_KEY]: PREVIOUS,
    });

    repoOn(storage).save(createProgress(USER, NOW));

    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(CORRUPT);
    expect(readHistory(base)).toEqual([PREVIOUS]);
  });

  it('12. appends to a valid history instead of replacing it', () => {
    const existing = ['first', 'second'];
    const { storage, base } = instrumented({
      [PROGRESS_STORAGE_KEY]: CORRUPT,
      [PROGRESS_BACKUP_KEY]: PREVIOUS,
      [PROGRESS_BACKUP_HISTORY_KEY]: JSON.stringify(existing),
    });

    repoOn(storage).save(createProgress(USER, NOW));

    expect(readHistory(base)).toEqual([...existing, PREVIOUS]);
  });

  it('13. refuses the backup when the history is corrupt JSON', () => {
    const brokenHistory = '{not an array';
    const { storage, base, writes } = instrumented({
      [PROGRESS_STORAGE_KEY]: CORRUPT,
      [PROGRESS_BACKUP_KEY]: PREVIOUS,
      [PROGRESS_BACKUP_HISTORY_KEY]: brokenHistory,
    });

    expect(() => repoOn(storage).save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(CORRUPT);
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(PREVIOUS);
    expect(base.getItem(PROGRESS_BACKUP_HISTORY_KEY)).toBe(brokenHistory);
    expect(writes.some((entry) => entry.key === PROGRESS_STORAGE_KEY)).toBe(false);
  });

  it('14. refuses the backup when the history holds non-string entries', () => {
    const mixedHistory = JSON.stringify(['ok', 42]);
    const { storage, base } = instrumented({
      [PROGRESS_STORAGE_KEY]: CORRUPT,
      [PROGRESS_BACKUP_KEY]: PREVIOUS,
      [PROGRESS_BACKUP_HISTORY_KEY]: mixedHistory,
    });

    expect(() => repoOn(storage).save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(CORRUPT);
    expect(base.getItem(PROGRESS_BACKUP_HISTORY_KEY)).toBe(mixedHistory);
  });

  it('15. refuses the backup when the history cannot be read', () => {
    const { storage, base } = instrumented(
      {
        [PROGRESS_STORAGE_KEY]: CORRUPT,
        [PROGRESS_BACKUP_KEY]: PREVIOUS,
        [PROGRESS_BACKUP_HISTORY_KEY]: JSON.stringify(['first']),
      },
      { get: (key) => key === PROGRESS_BACKUP_HISTORY_KEY },
    );

    expect(() => repoOn(storage).save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(CORRUPT);
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(PREVIOUS);
  });

  it('16. refuses the backup when the history cannot be written', () => {
    const existing = JSON.stringify(['first']);
    const { storage, base } = instrumented(
      {
        [PROGRESS_STORAGE_KEY]: CORRUPT,
        [PROGRESS_BACKUP_KEY]: PREVIOUS,
        [PROGRESS_BACKUP_HISTORY_KEY]: existing,
      },
      { set: (key) => key === PROGRESS_BACKUP_HISTORY_KEY },
    );

    expect(() => repoOn(storage).save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(CORRUPT);
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(PREVIOUS);
    expect(base.getItem(PROGRESS_BACKUP_HISTORY_KEY)).toBe(existing);
  });

  it('17. does not duplicate a backup when a failed attempt is retried', () => {
    let failPrimaryBackup = true;
    const { storage, base } = instrumented(
      {
        [PROGRESS_STORAGE_KEY]: CORRUPT,
        [PROGRESS_BACKUP_KEY]: PREVIOUS,
        [PROGRESS_BACKUP_HISTORY_KEY]: JSON.stringify(['first']),
      },
      { set: (key) => failPrimaryBackup && key === PROGRESS_BACKUP_KEY },
    );
    const repo = repoOn(storage);

    // First attempt keeps the earlier backup in the history, then fails to
    // write the new backup, so the main data must remain untouched.
    expect(() => repo.save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(CORRUPT);
    expect(readHistory(base)).toEqual(['first', PREVIOUS]);

    // Retry succeeds without appending the same backup a second time.
    failPrimaryBackup = false;
    const state = createProgress(USER, NOW);
    repo.save(state);

    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(CORRUPT);
    expect(readHistory(base)).toEqual(['first', PREVIOUS]);
    expect(JSON.parse(base.getItem(PROGRESS_STORAGE_KEY) ?? '{}')).toEqual(state);
  });

  it('18. keeps only the five newest backups, dropping the oldest first', () => {
    const five = ['one', 'two', 'three', 'four', 'five'];
    const { storage, base } = instrumented({
      [PROGRESS_STORAGE_KEY]: CORRUPT,
      [PROGRESS_BACKUP_KEY]: PREVIOUS,
      [PROGRESS_BACKUP_HISTORY_KEY]: JSON.stringify(five),
    });

    repoOn(storage).save(createProgress(USER, NOW));

    expect(readHistory(base)).toEqual(['two', 'three', 'four', 'five', PREVIOUS]);
  });

  it('19. leaves the stored data intact when any backup step fails', () => {
    const { storage, base } = instrumented(
      {
        [PROGRESS_STORAGE_KEY]: CORRUPT,
        [PROGRESS_BACKUP_KEY]: PREVIOUS,
        [PROGRESS_BACKUP_HISTORY_KEY]: JSON.stringify(['first']),
      },
      { set: (key) => key === PROGRESS_BACKUP_HISTORY_KEY },
    );

    expect(() => repoOn(storage).save(createProgress(USER, NOW))).toThrow(ProgressStorageError);
    expect(base.getItem(PROGRESS_STORAGE_KEY)).toBe(CORRUPT);
    expect(base.getItem(PROGRESS_BACKUP_KEY)).toBe(PREVIOUS);
    expect(readHistory(base)).toEqual(['first']);
  });
});
