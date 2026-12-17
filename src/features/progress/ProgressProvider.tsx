import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { lessonStatus } from '../../domain/progress/progression';
import {
  applyCompletion,
  mergeProgressStates,
  resetProgressState,
  touchLesson,
} from '../../domain/progress/state';
import type { LessonStatus, ProgressState } from '../../domain/progress/types';
import {
  ProgressStorageError,
  createBrowserStorage,
  createLocalProgressRepository,
  type ProgressRepository,
} from './progressStorage';

/**
 * React binding for the progress repository. All unlock decisions come from
 * domain functions; this file only holds the current snapshot and turns storage
 * failures into an explicit outcome instead of a fake success.
 */

export type CompletionFailure = 'already-completed' | 'locked' | 'out-of-range' | 'storage';

export interface CompletionOutcome {
  ok: boolean;
  applied: boolean;
  reason?: CompletionFailure;
  /** Human-readable storage failure, already localised. */
  message?: string;
  state: ProgressState;
}

export interface ProgressContextValue {
  state: ProgressState;
  recovered: boolean;
  storageError: string | null;
  statusOf: (lessonIndex: number) => LessonStatus;
  completeLesson: (lessonIndex: number) => CompletionOutcome;
  visitLesson: (lessonIndex: number) => void;
  resetProgress: () => boolean;
  dismissStorageError: () => void;
}

const ProgressContext = createContext<ProgressContextValue | null>(null);

function messageFor(error: unknown): string {
  return error instanceof ProgressStorageError
    ? error.message
    : 'تعذّر حفظ التقدم على هذا الجهاز. تحقق من مساحة التخزين ثم أعد المحاولة.';
}

export function ProgressProvider({
  children,
  repository,
}: {
  children: ReactNode;
  /** Test seam; the app always uses the browser repository. */
  repository?: ProgressRepository;
}) {
  const [repo] = useState<ProgressRepository>(
    () => repository ?? createLocalProgressRepository(createBrowserStorage()),
  );
  const [initial] = useState(() => repo.load());
  const [state, setState] = useState<ProgressState>(initial.state);
  const [recovered] = useState(initial.recovered);
  const [storageError, setStorageError] = useState<string | null>(null);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Another tab wrote progress: merge, never replace with a shorter prefix.
  useEffect(
    () =>
      repo.subscribe((incoming) => {
        setState((previous) => {
          const merged = mergeProgressStates(previous, incoming);
          stateRef.current = merged;
          return merged;
        });
      }),
    [repo],
  );

  const statusOf = useCallback(
    (lessonIndex: number): LessonStatus => lessonStatus(state, lessonIndex),
    [state],
  );

  const completeLesson = useCallback(
    (lessonIndex: number): CompletionOutcome => {
      const now = new Date().toISOString();
      const stored = repo.read();
      const merged = stored ? mergeProgressStates(stateRef.current, stored) : stateRef.current;
      const result = applyCompletion(merged, lessonIndex, now);

      if (!result.applied) {
        if (result.reason === 'already-completed') setState(merged);
        return { ok: result.reason === 'already-completed', applied: false, reason: result.reason, state: merged };
      }

      let persisted: ProgressState;
      try {
        persisted = repo.save(result.state);
      } catch (error) {
        const message = messageFor(error);
        setStorageError(message);
        return { ok: false, applied: false, reason: 'storage', message, state: merged };
      }

      // A reset from another tab may have landed between the merge and the
      // write; the persisted state is the truth, so never report a completion
      // that was not actually stored.
      const applied = persisted.completions.some(
        (completion) => completion.lessonIndex === lessonIndex,
      );

      setStorageError(null);
      setState(persisted);
      stateRef.current = persisted;
      return applied
        ? { ok: true, applied: true, state: persisted }
        : { ok: false, applied: false, reason: 'locked', state: persisted };
    },
    [repo],
  );

  const visitLesson = useCallback(
    (lessonIndex: number) => {
      const now = new Date().toISOString();
      const stored = repo.read();
      const base = stored ? mergeProgressStates(stateRef.current, stored) : stateRef.current;
      const next = touchLesson(base, lessonIndex, now);
      if (next === base) {
        if (base !== stateRef.current) {
          stateRef.current = base;
          setState(base);
        }
        return;
      }
      try {
        const persisted = repo.save(next);
        stateRef.current = persisted;
        setState(persisted);
      } catch {
        // Reaching a lesson is not a durable write the learner must see fail.
      }
    },
    [repo],
  );

  const resetProgress = useCallback((): boolean => {
    try {
      // Written as a stamped reset rather than deleting the key: the identity
      // survives, and another open tab learns the reset through the merge.
      const fresh = resetProgressState(stateRef.current.user, new Date().toISOString());
      const persisted = repo.save(fresh);
      setState(persisted);
      stateRef.current = persisted;
      setStorageError(null);
      return true;
    } catch (error) {
      setStorageError(messageFor(error));
      return false;
    }
  }, [repo]);

  const dismissStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<ProgressContextValue>(
    () => ({
      state,
      recovered,
      storageError,
      statusOf,
      completeLesson,
      visitLesson,
      resetProgress,
      dismissStorageError,
    }),
    [state, recovered, storageError, statusOf, completeLesson, visitLesson, resetProgress, dismissStorageError],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const context = useContext(ProgressContext);
  if (!context) throw new Error('useProgress must be used inside <ProgressProvider>');
  return context;
}
