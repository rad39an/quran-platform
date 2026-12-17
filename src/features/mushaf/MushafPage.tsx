import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { ImportDataset } from '../../domain/quran/types';
import {
  edgePage,
  isTypingTarget,
  neighbourPage,
  pageActionForKey,
  resolvePage,
  type PageAction,
} from '../../domain/quran/mushaf';
import { toArabicDigits } from '../../lib/format';
import { Button, Card, ProgressBar, Skeleton } from '../../ui';
import { loadDataset } from './loadDataset';
import { useFontScale } from './useFontScale';
import { MushafToolbar } from './MushafToolbar';
import { PageFrame } from './PageFrame';
import { PageJumpSheet } from './PageJumpSheet';
import { ShortcutsModal } from './ShortcutsModal';

type DatasetState =
  | { status: 'loading' }
  | { status: 'ready'; dataset: ImportDataset }
  | { status: 'error'; message: string };

export default function MushafPage() {
  const { page: rawPage } = useParams();
  const navigate = useNavigate();
  const font = useFontScale();
  const [state, setState] = useState<DatasetState>({ status: 'loading' });
  const [jumpOpen, setJumpOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    loadDataset().then(
      (dataset) => {
        if (active) setState({ status: 'ready', dataset });
      },
      (error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'تعذّر تحميل البيانات.';
        setState({ status: 'error', message });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const dataset = state.status === 'ready' ? state.dataset : null;
  const pageNumbers = useMemo(
    () => (dataset ? dataset.pages.map((page) => page.pageNumber) : []),
    [dataset],
  );

  const resolved = dataset ? resolvePage(rawPage, pageNumbers) : null;
  const currentPage = resolved?.page ?? null;
  const page = useMemo(
    () => (dataset && currentPage ? dataset.pages.find((item) => item.pageNumber === currentPage) : null),
    [dataset, currentPage],
  );

  useEffect(() => {
    if (!resolved?.redirected) return;
    navigate(`/mushaf/${resolved.page}`, { replace: true });
  }, [resolved, navigate]);

  useEffect(() => {
    if (!page) return;
    document.title = `صفحة ${toArabicDigits(page.pageNumber)} — سورة البقرة`;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [page]);

  const goTo = useCallback(
    (target: number | null) => {
      if (target !== null) navigate(`/mushaf/${target}`);
    },
    [navigate],
  );

  const runAction = useCallback(
    (action: PageAction) => {
      if (!currentPage) return;
      if (action === 'next' || action === 'previous') {
        goTo(neighbourPage(currentPage, action, pageNumbers));
      } else {
        goTo(edgePage(action, pageNumbers));
      }
    },
    [currentPage, pageNumbers, goTo],
  );

  useEffect(() => {
    if (!page) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (document.querySelector('dialog[open]')) return;
      const action = pageActionForKey(event.key);
      if (!action) return;
      event.preventDefault();
      runAction(action);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, runAction]);

  if (state.status === 'error') {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10">
        <Card title="تعذّر عرض المصحف" className="p-5">
          <p className="text-sm leading-relaxed text-ink-muted">{state.message}</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            راجع <Link className="font-medium text-brand underline" to="/sources">صفحة المصادر</Link> لمعرفة
            مصدر النص وشروط استخدامه.
          </p>
        </Card>
      </main>
    );
  }

  if (state.status === 'loading' || !dataset || !page || currentPage === null) {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-6">
        <span className="sr-only" role="status">
          جارٍ تحميل صفحة المصحف…
        </span>
        <div className="mb-3 flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-4 w-20" />
        </div>
        <Skeleton className="mb-3 h-14 w-full" />
        <div className="space-y-3 rounded-lg border border-line bg-surface p-5">
          {['w-full', 'w-11/12', 'w-full', 'w-10/12', 'w-full', 'w-9/12', 'w-8/12'].map((width) => (
            <Skeleton key={width} className={`h-6 ${width}`} />
          ))}
        </div>
      </main>
    );
  }

  const firstPage = pageNumbers[0]!;
  const lastPage = pageNumbers[pageNumbers.length - 1]!;
  const hasPrevious = neighbourPage(currentPage, 'previous', pageNumbers) !== null;
  const hasNext = neighbourPage(currentPage, 'next', pageNumbers) !== null;
  const position = pageNumbers.indexOf(currentPage) + 1;

  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-3 pb-12 pt-4 sm:px-4">
      <h1 className="sr-only">
        المصحف — سورة {dataset.surah.nameAr}، صفحة {toArabicDigits(currentPage)}
      </h1>

      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-ink">سورة {dataset.surah.nameAr}</span>
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-strong">
            قراءة فقط
          </span>
        </div>
        <span className="tabular text-xs text-ink-muted">
          صفحة {toArabicDigits(currentPage)} · الجزء {toArabicDigits(page.juzNumber)}
        </span>
      </div>

      <MushafToolbar
        page={currentPage}
        totalPages={pageNumbers.length}
        hasPrevious={hasPrevious}
        hasNext={hasNext}
        onPrevious={() => runAction('previous')}
        onNext={() => runAction('next')}
        onJump={() => setJumpOpen(true)}
        onShortcuts={() => setShortcutsOpen(true)}
        fontStepLabel={`${toArabicDigits(font.sizePx)}`}
        canIncreaseFont={font.canIncrease}
        canDecreaseFont={font.canDecrease}
        onIncreaseFont={font.increase}
        onDecreaseFont={font.decrease}
      />

      <div className="mt-2 px-1">
        <ProgressBar
          value={position}
          max={pageNumbers.length}
          label={`موضع الصفحة ${toArabicDigits(currentPage)} ضمن الصفحات المتاحة`}
          hideValue
        />
      </div>

      <p className="sr-only" aria-live="polite">
        صفحة {toArabicDigits(currentPage)}، الجزء {toArabicDigits(page.juzNumber)}
      </p>

      <div className="mt-3">
        <PageFrame page={page} surah={dataset.surah} sizePx={font.sizePx} firstPage={firstPage} />
      </div>

      <nav aria-label="تنقل الصفحات" className="mt-4 flex items-center justify-between gap-3">
        <Button
          size="lg"
          onClick={() => runAction('previous')}
          disabled={!hasPrevious}
          className="flex-1"
        >
          الصفحة السابقة
        </Button>
        <Button
          size="lg"
          variant="primary"
          onClick={() => runAction('next')}
          disabled={!hasNext}
          className="flex-1"
        >
          الصفحة التالية
        </Button>
      </nav>

      <p className="mt-4 px-1 text-center text-xs leading-relaxed text-ink-faint">
        النص العثماني من مشروع تنزيل (Tanzil) — يُعرض دون تعديل. أرقام الصفحات والجزء من
        بيانات المصحف، والعرض متدفق لا يحاكي تخطيط الأسطر في المصحف المطبوع.
      </p>

      <PageJumpSheet
        open={jumpOpen}
        onClose={() => setJumpOpen(false)}
        firstPage={firstPage}
        lastPage={lastPage}
        currentPage={currentPage}
        onGo={goTo}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </main>
  );
}
