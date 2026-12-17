import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Renders before the label in RTL (visually at the start). */
  startIcon?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary:
    'bg-brand text-white border border-brand hover:bg-brand-strong hover:border-brand-strong shadow-soft',
  secondary:
    'bg-surface text-ink border border-line hover:bg-surface-muted hover:border-line-strong',
  ghost: 'bg-transparent text-ink-muted border border-transparent hover:bg-surface-muted hover:text-ink',
};

const sizes: Record<Size, string> = {
  md: 'min-h-11 px-4 text-sm',
  lg: 'min-h-12 px-5 text-base',
  icon: 'size-11 p-0 text-base',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', startIcon, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex touch-manipulation select-none items-center justify-center gap-2 rounded-md font-medium transition-colors duration-150 ease-soft',
        'disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {startIcon ? (
        <span aria-hidden="true" className="shrink-0">
          {startIcon}
        </span>
      ) : null}
      {children}
    </button>
  );
});
