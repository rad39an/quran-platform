import { cn } from '../lib/cn';

export interface SkeletonProps {
  className?: string;
  /** Screen-reader text; omit for purely decorative placeholders. */
  label?: string;
}

export function Skeleton({ className, label }: SkeletonProps) {
  return (
    <div
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-busy={label ? true : undefined}
      className={cn(
        'animate-pulse rounded-md bg-surface-muted motion-reduce:animate-none',
        className,
      )}
    >
      {label ? <span className="sr-only">{label}</span> : null}
    </div>
  );
}
