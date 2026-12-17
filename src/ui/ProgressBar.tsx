import { cn } from '../lib/cn';

export interface ProgressBarProps {
  value: number;
  max?: number;
  label: string;
  /** Hide the visible value while keeping it for assistive tech. */
  hideValue?: boolean;
  className?: string;
}

export function ProgressBar({
  value,
  max = 100,
  label,
  hideValue = false,
  className,
}: ProgressBarProps) {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(safeMax, Math.max(0, value));
  const percent = Math.round((clamped / safeMax) * 100);

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted ring-1 ring-inset ring-line"
      >
        {/* RTL: the inner bar is anchored to the inline start (right). */}
        <div
          className="h-full rounded-full bg-brand transition-[width] duration-200 ease-soft"
          style={{ width: `${percent}%` }}
        />
      </div>
      {hideValue ? null : (
        <span className="tabular shrink-0 text-xs text-ink-muted">{percent}٪</span>
      )}
    </div>
  );
}
