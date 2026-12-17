/**
 * Guest progress types. Phase 2 stores progress locally only; the shape is
 * deliberately storage-agnostic so a cloud sync repository can replace the
 * local one later without touching lesson logic.
 */

export const PROGRESS_VERSION = 1;

/** The local identity created on first launch. Never an account. */
export interface GuestProfile {
  id: string;
  createdAt: string;
}

export interface LessonCompletion {
  lessonIndex: number;
  /** ISO timestamp of the single completion write for this lesson. */
  completedAt: string;
}

/**
 * Lessons are completed strictly in order, so `completions` is always a
 * contiguous prefix starting at lesson 1. Unlock state is derived from it;
 * storing it separately would allow the two to disagree.
 */
export interface ProgressState {
  version: typeof PROGRESS_VERSION;
  user: GuestProfile;
  completions: LessonCompletion[];
  /** Last lesson the user opened (1..94). */
  lastLessonIndex: number;
  lastActivityAt: string;
  updatedAt: string;
  /**
   * When the learner last reset progress. Optional so payloads written before
   * this field existed stay readable. Merging treats a newer reset as
   * authoritative: completions recorded at or before it are discarded, which is
   * what stops another open tab from restoring progress the learner erased.
   */
  resetAt?: string;
}

export type LessonStatus = 'completed' | 'available' | 'locked';
