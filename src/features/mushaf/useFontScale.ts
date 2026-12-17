import { useCallback, useState } from 'react';
import {
  clampFontStep,
  FONT_SCALE_STEPS,
  fontSizeForStep,
  stepFontSize,
} from '../../domain/quran/mushaf';

const STORAGE_KEY = 'mushaf:font-step:v1';

function defaultStepForViewport(): number {
  if (typeof window === 'undefined') return 2;
  return window.matchMedia('(max-width: 479px)').matches ? 1 : 2;
}

function readStoredStep(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return defaultStepForViewport();
    return clampFontStep(Number.parseInt(raw, 10));
  } catch {
    // Private mode / storage disabled: fall back to the default silently.
    return defaultStepForViewport();
  }
}

export function useFontScale() {
  const [step, setStep] = useState<number>(readStoredStep);

  const persist = useCallback((next: number) => {
    setStep(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Persisting a preference is best-effort; reading still works.
    }
  }, []);

  const increase = useCallback(() => persist(stepFontSize(step, 1)), [persist, step]);
  const decrease = useCallback(() => persist(stepFontSize(step, -1)), [persist, step]);

  return {
    step,
    sizePx: fontSizeForStep(step),
    canIncrease: step < FONT_SCALE_STEPS.length - 1,
    canDecrease: step > 0,
    increase,
    decrease,
  };
}
