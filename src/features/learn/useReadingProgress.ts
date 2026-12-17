import { useEffect, useRef, useState } from 'react';

/**
 * Percentage of the lesson text the learner has scrolled through. It is a
 * reading aid inside the lesson only — completion is explicit, never automatic.
 */
export function useReadingProgress(lessonIndex: number) {
  const ref = useRef<HTMLElement | null>(null);
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let frame = 0;

    const compute = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const viewport = window.innerHeight || 1;
      const total = Math.max(1, rect.height - viewport * 0.5);
      const read = Math.min(total, Math.max(0, -rect.top + viewport * 0.5));
      setPercent(Math.round((read / total) * 100));
    };

    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(compute);
    };

    compute();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [lessonIndex]);

  return { ref, percent };
}
