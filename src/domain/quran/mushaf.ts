/**
 * Pure mushaf navigation helpers. No React, no DOM, no data access — so the
 * edge cases (first/last page, invalid URL, RTL arrow keys) are unit-testable.
 */

export const DEFAULT_PAGE = 3;

/** Reading sizes in px; five steps keep the control usable on a phone. */
export const FONT_SCALE_STEPS = [22, 26, 30, 34, 38] as const;
export const DEFAULT_FONT_STEP = 2;

export type PageDirection = 'next' | 'previous';
export type PageAction = PageDirection | 'first' | 'last';

export function isAvailablePage(page: number, available: readonly number[]): boolean {
  return Number.isInteger(page) && available.includes(page);
}

/** "3" / "٣"? Only Latin digits are produced by the URL, so accept integers. */
export function parsePageParam(raw: string | undefined): number | null {
  if (!raw) return null;
  if (!/^\d{1,3}$/.test(raw)) return null;
  const page = Number(raw);
  return Number.isInteger(page) && page > 0 ? page : null;
}

/**
 * Resolve a route param against the pages we actually hold. Unknown values
 * fall back to the closest available page instead of a dead end.
 */
export function resolvePage(
  raw: string | undefined,
  available: readonly number[],
): { page: number; redirected: boolean } {
  if (available.length === 0) return { page: DEFAULT_PAGE, redirected: false };
  const parsed = parsePageParam(raw);
  if (parsed === null) return { page: DEFAULT_PAGE, redirected: true };
  if (isAvailablePage(parsed, available)) return { page: parsed, redirected: false };

  const closest = available.reduce((best, page) =>
    Math.abs(page - parsed) < Math.abs(best - parsed) ? page : best,
  );
  return { page: closest, redirected: true };
}

export function neighbourPage(
  page: number,
  direction: PageDirection,
  available: readonly number[],
): number | null {
  const index = available.indexOf(page);
  if (index === -1) return null;
  const target = direction === 'next' ? index + 1 : index - 1;
  return available[target] ?? null;
}

export function edgePage(edge: 'first' | 'last', available: readonly number[]): number | null {
  if (available.length === 0) return null;
  return edge === 'first' ? available[0]! : available[available.length - 1]!;
}

/**
 * RTL reading: the next page lies to the left, so ArrowLeft advances.
 * PageDown/PageUp follow document order.
 */
export function pageActionForKey(key: string): PageAction | null {
  switch (key) {
    case 'ArrowLeft':
    case 'PageDown':
      return 'next';
    case 'ArrowRight':
    case 'PageUp':
      return 'previous';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    default:
      return null;
  }
}

/** Keyboard shortcuts must not fire while the user is typing in a field. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function clampFontStep(step: number): number {
  if (!Number.isFinite(step)) return DEFAULT_FONT_STEP;
  return Math.min(FONT_SCALE_STEPS.length - 1, Math.max(0, Math.trunc(step)));
}

export function stepFontSize(step: number, delta: number): number {
  return clampFontStep(clampFontStep(step) + delta);
}

export function fontSizeForStep(step: number): number {
  return FONT_SCALE_STEPS[clampFontStep(step)]!;
}
