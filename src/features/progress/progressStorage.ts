import {
  createProgress,
  mergeProgressStates,
  normalizeProgress,
} from '../../domain/progress/state';
import type { GuestProfile, ProgressState } from '../../domain/progress/types';

/**
 * Local persistence for guest progress.
 *
 * The repository interface is the seam for a future cloud sync: lesson screens
 * only ever call `load` / `save` / `subscribe`, so replacing this module with a
 * remote-backed one does not change learning logic.
 *
 * Safety rules:
 * - unreadable data is backed up under a separate key before anything replaces it;
 * - repairable data keeps every valid completion (a gap ends the prefix);
 * - writes are the only failure point reported to the UI — no fake success.
 */

export const PROGRESS_STORAGE_KEY = 'hifz:guest-progress:v1';
export const PROGRESS_BACKUP_KEY = 'hifz:guest-progress:v1:corrupt';
/**
 * Older corrupt payloads are moved here when a newer one takes the primary
 * backup slot, so writing a backup never destroys an earlier one.
 */
export const PROGRESS_BACKUP_HISTORY_KEY = 'hifz:guest-progress:v1:corrupt-history';

/** How many previous corrupt payloads are retained, newest last. */
const BACKUP_HISTORY_LIMIT = 5;

export class ProgressStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProgressStorageError';
  }
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ProgressLoadResult {
  state: ProgressState;
  /** A brand-new guest identity was generated on this load. */
  created: boolean;
  /** Stored data was unreadable or partly invalid and was repaired/backed up. */
  recovered: boolean;
}

export interface ProgressRepository {
  readonly key: string;
  load(): ProgressLoadResult;
  /**
   * Current stored progress (or null) without creating an identity or writing.
   * Used before a read-modify-write so a background tab never invents a guest.
   */
  read(): ProgressState | null;
  /**
   * Merges with what is on disk, persists the union and returns exactly what
   * was stored. Throws ProgressStorageError when the write did not happen.
   */
  save(state: ProgressState): ProgressState;
  /** Cross-tab notifications. Returns an unsubscribe function. */
  subscribe(listener: (state: ProgressState) => void): () => void;
  clear(): void;
}

function nowIso(): string {
  return new Date().toISOString();
}

let fallbackCounter = 0;

export function createGuestId(): string {
  const cryptoApi = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  fallbackCounter += 1;
  return `guest-${Date.now().toString(36)}-${fallbackCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

export function createGuestProfile(createdAt = nowIso()): GuestProfile {
  return { id: createGuestId(), createdAt };
}

/** In-memory storage keeps the app usable when localStorage is blocked. */
export function createMemoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

export function createBrowserStorage(): KeyValueStorage {
  try {
    if (typeof window === 'undefined') return createMemoryStorage();
    const probe = '__hifz_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    // Private mode or storage disabled: progress still works in this tab.
    return createMemoryStorage();
  }
}

export interface LocalRepositoryOptions {
  now?: () => string;
  createUser?: (createdAt: string) => GuestProfile;
}

export function createLocalProgressRepository(
  storage: KeyValueStorage,
  options: LocalRepositoryOptions = {},
): ProgressRepository {
  const getNow = options.now ?? nowIso;
  const makeUser = options.createUser ?? createGuestProfile;

  function fresh(createdAt: string): ProgressState {
    return createProgress(makeUser(createdAt), createdAt);
  }

  function write(state: ProgressState): void {
    try {
      storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state));
    } catch {
      throw new ProgressStorageError('تعذّر حفظ التقدم على هذا الجهاز.');
    }
  }

  /**
   * The outcome of looking at storage. Kept distinct on purpose: “nothing has
   * been saved yet”, “valid progress”, “data that cannot be used” and “storage
   * could not be read” need different treatment. Collapsing them into `null`
   * is what allowed a save to overwrite unreadable data without a backup.
   */
  type StoredPayload =
    | { kind: 'missing' }
    | { kind: 'valid'; state: ProgressState; repaired: boolean }
    | { kind: 'corrupt'; raw: string }
    | { kind: 'unavailable' };

  /** Reads and classifies the stored payload without ever writing. */
  function readStoredPayload(at: string): StoredPayload {
    let raw: string | null;
    try {
      raw = storage.getItem(PROGRESS_STORAGE_KEY);
    } catch {
      return { kind: 'unavailable' };
    }
    if (raw === null) return { kind: 'missing' };

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { kind: 'corrupt', raw };
    }

    const normalized = normalizeProgress(parsed, at);
    if (!normalized) return { kind: 'corrupt', raw };
    return { kind: 'valid', state: normalized.state, repaired: normalized.repaired };
  }

  /**
   * The outcome of looking at the backup history. Like `StoredPayload`, these
   * cases stay distinct: a corrupt or unreadable history must never be replaced
   * as if it were empty, because that would silently drop earlier backups.
   */
  type BackupHistory =
    | { kind: 'missing' }
    | { kind: 'valid'; entries: string[] }
    | { kind: 'corrupt' }
    | { kind: 'unavailable' };

  /** Reads and classifies the backup history without ever writing. */
  function readBackupHistory(): BackupHistory {
    let raw: string | null;
    try {
      raw = storage.getItem(PROGRESS_BACKUP_HISTORY_KEY);
    } catch {
      return { kind: 'unavailable' };
    }
    if (raw === null) return { kind: 'missing' };

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { kind: 'corrupt' };
    }
    if (!Array.isArray(parsed)) return { kind: 'corrupt' };
    // Non-string entries mean the record cannot be trusted verbatim.
    if (!parsed.every((entry): entry is string => typeof entry === 'string')) {
      return { kind: 'corrupt' };
    }
    return { kind: 'valid', entries: parsed };
  }

  /**
   * Copies the exact corrupt bytes into the backup keys. Throws when the copy
   * did not happen, so the caller can refuse to replace the data.
   * A previous backup is moved into the history key instead of being dropped.
   */
  function backupCorrupt(raw: string): void {
    let previous: string | null;
    try {
      previous = storage.getItem(PROGRESS_BACKUP_KEY);
    } catch {
      throw new ProgressStorageError(
        'تعذّر الوصول إلى نسخة البيانات التالفة، ولم يُستبدل التقدم المحفوظ.',
      );
    }

    // The history is only consulted when this write would displace an earlier
    // backup. Reading or validating it is a required step: if it cannot be
    // trusted, the backup is refused rather than replacing what it holds.
    if (previous !== null && previous !== raw) {
      const history = readBackupHistory();

      if (history.kind === 'unavailable') {
        throw new ProgressStorageError(
          'تعذّر قراءة سجل النسخ الاحتياطية السابقة، ولم يُستبدل التقدم المحفوظ.',
        );
      }
      if (history.kind === 'corrupt') {
        throw new ProgressStorageError(
          'سجل النسخ الاحتياطية السابقة تالف، ولم يُستبدل التقدم المحفوظ.',
        );
      }

      const entries = history.kind === 'valid' ? history.entries : [];
      // A retry after a partly failed step must not append the same backup
      // twice: drop any earlier copy of `previous` before re-appending it once.
      const retained: string[] = [];
      for (const entry of entries) {
        if (entry !== previous && !retained.includes(entry)) retained.push(entry);
      }
      retained.push(previous);
      // Retention policy: newest entries are last; the oldest are dropped first
      // once more than BACKUP_HISTORY_LIMIT entries are held.
      const next = retained.slice(-BACKUP_HISTORY_LIMIT);

      try {
        storage.setItem(PROGRESS_BACKUP_HISTORY_KEY, JSON.stringify(next));
      } catch {
        throw new ProgressStorageError(
          'تعذّر الاحتفاظ بنسخة البيانات التالفة السابقة، ولم يُستبدل التقدم المحفوظ.',
        );
      }
    }

    try {
      storage.setItem(PROGRESS_BACKUP_KEY, raw);
    } catch {
      throw new ProgressStorageError(
        'تعذّر حفظ نسخة احتياطية من البيانات التالفة، ولم يُستبدل التقدم المحفوظ.',
      );
    }
  }

  return {
    key: PROGRESS_STORAGE_KEY,

    load(): ProgressLoadResult {
      const loadedAt = getNow();
      const payload = readStoredPayload(loadedAt);

      if (payload.kind === 'unavailable') {
        // Storage exists but could not be read. Never treat that as empty and
        // never overwrite it: this session runs in memory until a write is
        // possible (save() reports the failure instead of guessing).
        return { state: fresh(loadedAt), created: true, recovered: true };
      }

      if (payload.kind === 'missing') {
        const state = fresh(loadedAt);
        try {
          write(state);
        } catch {
          // Keep working in memory; the UI reports a save failure on completion.
        }
        return { state, created: true, recovered: false };
      }

      if (payload.kind === 'corrupt') {
        // Preserve the exact bytes before replacing anything. If that is not
        // possible, leave the stored value untouched and stay in memory.
        let backedUp = true;
        try {
          backupCorrupt(payload.raw);
        } catch {
          backedUp = false;
        }
        const state = fresh(loadedAt);
        if (backedUp) {
          try {
            write(state);
          } catch {
            // Memory-only session; no destructive fallback.
          }
        }
        return { state, created: true, recovered: true };
      }

      if (payload.repaired) {
        try {
          write(payload.state);
        } catch {
          // Repaired state stays in memory; no destructive fallback.
        }
      }
      return { state: payload.state, created: false, recovered: payload.repaired };
    },

    read(): ProgressState | null {
      const payload = readStoredPayload(getNow());
      return payload.kind === 'valid' ? payload.state : null;
    },

    /**
     * Read-merge-write. Two tabs can both hold a valid prefix of the same
     * progress; writing the union means the later write never deletes a
     * completion the other tab already stored, and a stale tab cannot undo an
     * explicit reset (the newer `resetAt` wins inside the merge).
     */
    save(state: ProgressState): ProgressState {
      const payload = readStoredPayload(getNow());

      // Unreadable storage is not empty storage: writing now would destroy a
      // payload we could not even inspect.
      if (payload.kind === 'unavailable') {
        throw new ProgressStorageError(
          'تعذّر قراءة التقدم المحفوظ، ولم يُحفظ التقدم الجديد. تحقق من مساحة التخزين ثم أعد المحاولة.',
        );
      }

      if (payload.kind === 'corrupt') {
        // The old bytes are copied first. If that copy fails, save() throws and
        // the corrupt payload is left exactly where it was.
        backupCorrupt(payload.raw);
        write(state);
        return state;
      }

      const merged =
        payload.kind === 'valid' && payload.state.user.id === state.user.id
          ? mergeProgressStates(payload.state, state)
          : state;
      write(merged);
      return merged;
    },

    subscribe(listener: (state: ProgressState) => void): () => void {
      if (typeof window === 'undefined') return () => {};
      const handler = (event: StorageEvent) => {
        if (event.key !== null && event.key !== PROGRESS_STORAGE_KEY) return;
        listener(loadSnapshot());
      };
      window.addEventListener('storage', handler);
      return () => window.removeEventListener('storage', handler);
    },

    clear(): void {
      try {
        storage.removeItem(PROGRESS_STORAGE_KEY);
      } catch {
        throw new ProgressStorageError('تعذّر تصفير التقدم على هذا الجهاز.');
      }
    },
  };

  /**
   * Reads without ever writing, so a background tab reacting to another tab's
   * change cannot regenerate an identity by accident.
   */
  function loadSnapshot(): ProgressState {
    const loadedAt = getNow();
    const payload = readStoredPayload(loadedAt);
    return payload.kind === 'valid' ? payload.state : fresh(loadedAt);
  }
}

/** Merge helper re-exported for the provider and its tests. */
export { mergeProgressStates };
