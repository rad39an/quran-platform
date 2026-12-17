import { cn } from '../lib/cn';

export interface StepItem {
  id: string;
  label: string;
}

export interface StepperProps {
  steps: readonly StepItem[];
  /** Zero-based index of the active step. */
  current: number;
  className?: string;
}

/** Ordered steps with a visible current marker; decorative only for now. */
export function Stepper({ steps, current, className }: StepperProps) {
  const active = Math.min(steps.length - 1, Math.max(0, current));

  return (
    <ol className={cn('flex items-center gap-2 text-xs', className)}>
      {steps.map((step, index) => {
        const state = index < active ? 'done' : index === active ? 'current' : 'todo';
        return (
          <li key={step.id} className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold',
                state === 'done' && 'border-brand bg-brand text-white',
                state === 'current' && 'border-brand bg-brand-soft text-brand-strong',
                state === 'todo' && 'border-line bg-surface text-ink-faint',
              )}
            >
              {state === 'done' ? '✓' : index + 1}
            </span>
            <span
              aria-current={state === 'current' ? 'step' : undefined}
              className={cn(
                'truncate',
                state === 'current' ? 'font-semibold text-ink' : 'text-ink-muted',
              )}
            >
              {step.label}
            </span>
            {index < steps.length - 1 ? (
              <span aria-hidden="true" className="h-px w-4 shrink-0 bg-line" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
