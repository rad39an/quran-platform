import { toArabicDigits } from '../../lib/format';
import {
  Button,
  ChevronEndIcon,
  ChevronStartIcon,
  KeyboardIcon,
  MinusIcon,
  PlusIcon,
} from '../../ui';

export interface MushafToolbarProps {
  page: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onJump: () => void;
  onShortcuts: () => void;
  fontStepLabel: string;
  canIncreaseFont: boolean;
  canDecreaseFont: boolean;
  onIncreaseFont: () => void;
  onDecreaseFont: () => void;
}

export function MushafToolbar({
  page,
  totalPages,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  onJump,
  onShortcuts,
  fontStepLabel,
  canIncreaseFont,
  canDecreaseFont,
  onIncreaseFont,
  onDecreaseFont,
}: MushafToolbarProps) {
  return (
    <div className="sticky top-14 z-20 -mx-3 border-b border-line bg-paper/95 px-3 py-2 backdrop-blur sm:mx-0 sm:rounded-lg sm:border sm:px-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-1.5 sm:justify-start">
          <Button
            size="icon"
            onClick={onPrevious}
            disabled={!hasPrevious}
            aria-label="الصفحة السابقة"
            title="الصفحة السابقة (→)"
          >
            <ChevronStartIcon />
          </Button>

          <button
            type="button"
            onClick={onJump}
            aria-haspopup="dialog"
            className="flex min-h-11 min-w-28 flex-1 flex-col items-center justify-center rounded-md border border-line bg-surface px-3 leading-tight hover:bg-surface-muted sm:flex-none"
          >
            <span className="tabular text-sm font-semibold text-ink">صفحة {toArabicDigits(page)}</span>
            <span className="tabular text-[11px] text-ink-muted">من {toArabicDigits(totalPages)}</span>
          </button>

          <Button
            size="icon"
            onClick={onNext}
            disabled={!hasNext}
            aria-label="الصفحة التالية"
            title="الصفحة التالية (←)"
          >
            <ChevronEndIcon />
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <div
            className="flex items-center rounded-md border border-line bg-surface"
            role="group"
            aria-label="حجم خط المصحف"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={onDecreaseFont}
              disabled={!canDecreaseFont}
              aria-label="تصغير خط المصحف"
              className="rounded-e-none"
            >
              <MinusIcon />
            </Button>
            <span className="tabular min-w-9 text-center text-xs text-ink-muted" aria-live="polite">
              {fontStepLabel}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={onIncreaseFont}
              disabled={!canIncreaseFont}
              aria-label="تكبير خط المصحف"
              className="rounded-s-none"
            >
              <PlusIcon />
            </Button>
          </div>

          <Button
            size="icon"
            variant="ghost"
            onClick={onShortcuts}
            aria-label="اختصارات لوحة المفاتيح"
            title="اختصارات لوحة المفاتيح"
          >
            <KeyboardIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}
