import { LESSON_COUNT, completedCount, isLessonNumber, isLessonUnlocked } from './progression';
import { PROGRESS_VERSION, type GuestProfile, type LessonCompletion, type ProgressState } from './types';

/**
 * Pure progress state: creation, repair of stored data, merging between tabs and
 * the single completion transition. No storage, no React.
 */

export interface NormalizedProgress {
  state: ProgressState;
  /** True when something invalid was dropped or normalised. */
  repaired: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

export function createProgress(user: GuestProfile, nowIso: string): ProgressState {
  return {
    version: PROGRESS_VERSION,
    user,
    completions: [],
    lastLessonIndex: 1,
    lastActivityAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * An explicit reset. It keeps the guest identity (so the learner stays the same
 * person) but stamps `resetAt`, which makes the reset win over older
 * completions still held by another open tab.
 */
export function resetProgressState(user: GuestProfile, nowIso: string): ProgressState {
  return { ...createProgress(user, nowIso), resetAt: nowIso };
}

/**
 * Validates one stored payload. Returns null when the identity itself is
 * unusable (the caller then keeps a backup of the raw text and starts fresh).
 *
 * Repairs are conservative: valid completions are kept, but the set is cut at
 * the first gap so a hand-edited storage entry cannot unlock lesson 50 without
 * lessons 1–49. Duplicate, out-of-range and malformed entries are dropped.
 */
export function normalizeProgress(raw: unknown, nowIso: string): NormalizedProgress | null {
  if (!isRecord(raw)) return null;
  if (raw.version !== PROGRESS_VERSION) return null;

  const userRaw = raw.user;
  if (!isRecord(userRaw) || typeof userRaw.id !== 'string' || userRaw.id.trim() === '') {
    return null;
  }
  let repaired = false;
  const createdAt = isIsoDate(userRaw.createdAt) ? userRaw.createdAt : nowIso;
  if (createdAt !== userRaw.createdAt) repaired = true;
  const user: GuestProfile = { id: userRaw.id, createdAt };

  // Optional: absent in payloads written before resets were tracked.
  const resetRaw = raw.resetAt;
  let resetAt: string | undefined;
  if (resetRaw !== undefined) {
    if (isIsoDate(resetRaw)) resetAt = resetRaw;
    else repaired = true;
  }
  const resetInstant = resetAt ? Date.parse(resetAt) : null;

  const seen = new Map<number, string>();
  if (Array.isArray(raw.completions)) {
    for (const entry of raw.completions) {
      if (!isRecord(entry)) {
        repaired = true;
        continue;
      }
      const index = entry.lessonIndex;
      if (typeof index !== 'number' || !isLessonNumber(index)) {
        repaired = true;
        continue;
      }
      if (seen.has(index)) {
        repaired = true;
        continue;
      }
      const completedAt = isIsoDate(entry.completedAt) ? entry.completedAt : nowIso;
      if (completedAt !== entry.completedAt) repaired = true;
      // A completion at or before the reset is not part of this progress.
      if (resetInstant !== null && Date.parse(completedAt) <= resetInstant) {
        repaired = true;
        continue;
      }
      seen.set(index, completedAt);
    }
  } else {
    repaired = true;
  }

  const completions: LessonCompletion[] = [];
  for (let index = 1; index <= LESSON_COUNT; index += 1) {
    const completedAt = seen.get(index);
    if (!completedAt) break;
    completions.push({ lessonIndex: index, completedAt });
  }
  if (completions.length !== seen.size) repaired = true;

  const lastRaw = raw.lastLessonIndex;
  let lastLessonIndex = isLessonNumber(lastRaw as number) ? (lastRaw as number) : 1;
  if (lastLessonIndex !== lastRaw) repaired = true;

  const lastActivityAt = isIsoDate(raw.lastActivityAt) ? raw.lastActivityAt : nowIso;
  if (lastActivityAt !== raw.lastActivityAt) repaired = true;
  const updatedAt = isIsoDate(raw.updatedAt) ? raw.updatedAt : nowIso;
  if (updatedAt !== raw.updatedAt) repaired = true;

  return {
    state: {
      version: PROGRESS_VERSION,
      user,
      completions,
      lastLessonIndex,
      lastActivityAt,
      updatedAt,
      ...(resetAt ? { resetAt } : {}),
    },
    repaired,
  };
}

function laterIso(a: string, b: string): string {
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

function laterOptionalIso(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return laterIso(a, b);
}

/**
 * Combines two views of the same guest (two tabs, or in-memory vs stored).
 *
 * Rules, in order:
 * 1. The newest explicit reset is authoritative: completions recorded at or
 *    before it are dropped, so an older tab cannot restore erased progress.
 * 2. Surviving completions are unioned, keeping the earliest timestamp, then
 *    cut at the first gap so the stored set is always a valid prefix.
 * 3. “Last opened lesson” comes from the side with the most recent activity and
 *    is clamped to the unlocked range, so a stale tab cannot point past it.
 */
export function mergeProgressStates(a: ProgressState, b: ProgressState): ProgressState {
  if (a.user.id !== b.user.id) return a;

  const resetAt = laterOptionalIso(a.resetAt, b.resetAt);
  const resetInstant = resetAt ? Date.parse(resetAt) : null;

  const byIndex = new Map<number, string>();
  for (const completion of [...a.completions, ...b.completions]) {
    if (resetInstant !== null && Date.parse(completion.completedAt) <= resetInstant) continue;
    const existing = byIndex.get(completion.lessonIndex);
    if (!existing || Date.parse(completion.completedAt) < Date.parse(existing)) {
      byIndex.set(completion.lessonIndex, completion.completedAt);
    }
  }

  const completions: LessonCompletion[] = [];
  for (let index = 1; index <= LESSON_COUNT; index += 1) {
    const completedAt = byIndex.get(index);
    if (!completedAt) break;
    completions.push({ lessonIndex: index, completedAt });
  }

  const latestActivity = Date.parse(a.lastActivityAt) >= Date.parse(b.lastActivityAt) ? a : b;
  const highestReachable = Math.min(LESSON_COUNT, completions.length + 1);
  const lastLessonIndex = Math.max(1, Math.min(latestActivity.lastLessonIndex, highestReachable));

  return {
    version: PROGRESS_VERSION,
    user: a.user,
    completions,
    lastLessonIndex,
    lastActivityAt: laterIso(a.lastActivityAt, b.lastActivityAt),
    updatedAt: laterIso(a.updatedAt, b.updatedAt),
    ...(resetAt ? { resetAt } : {}),
  };
}

export type ApplyCompletionResult =
  | { applied: true; state: ProgressState }
  | {
      applied: false;
      reason: 'already-completed' | 'locked' | 'out-of-range';
      state: ProgressState;
    };

/**
 * The only way a lesson becomes complete. Idempotent: repeating it for a
 * completed lesson leaves the stored completions untouched.
 */
export function applyCompletion(
  state: ProgressState,
  lessonIndex: number,
  nowIso: string,
): ApplyCompletionResult {
  if (!isLessonNumber(lessonIndex)) {
    return { applied: false, reason: 'out-of-range', state };
  }
  if (lessonIndex <= completedCount(state)) {
    return { applied: false, reason: 'already-completed', state };
  }
  if (!isLessonUnlocked(state, lessonIndex)) {
    return { applied: false, reason: 'locked', state };
  }
  return {
    applied: true,
    state: {
      ...state,
      completions: [...state.completions, { lessonIndex, completedAt: nowIso }],
      lastLessonIndex: lessonIndex,
      lastActivityAt: nowIso,
      updatedAt: nowIso,
    },
  };
}

/** Records “last lesson reached” when the learner opens an unlocked lesson. */
export function touchLesson(state: ProgressState, lessonIndex: number, nowIso: string): ProgressState {
  if (!isLessonNumber(lessonIndex) || !isLessonUnlocked(state, lessonIndex)) return state;
  if (state.lastLessonIndex === lessonIndex) return state;
  return { ...state, lastLessonIndex: lessonIndex, lastActivityAt: nowIso };
}
