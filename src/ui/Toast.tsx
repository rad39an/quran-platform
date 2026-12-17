import { useEffect } from 'react';

export interface ToastProps {
  message: string | null;
  onDismiss: () => void;
  /** ms before auto-dismiss; pass 0 to keep it until dismissed. */
  duration?: number;
}

export function Toast({ message, onDismiss, duration = 3500 }: ToastProps) {
  useEffect(() => {
    if (!message || duration <= 0) return;
    const timer = window.setTimeout(onDismiss, duration);
    return () => window.clearTimeout(timer);
  }, [message, duration, onDismiss]);

  if (!message) return null;

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-center">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto max-w-sm rounded-md border border-line bg-ink px-4 py-3 text-sm leading-relaxed text-paper shadow-lifted"
      >
        {message}
      </div>
    </div>
  );
}
