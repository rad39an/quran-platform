import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  LESSON_COUNT,
  completedCount,
  currentLessonIndex,
  resumeLessonIndex,
} from '../../domain/progress/progression';
import type { LessonDraft } from '../../domain/quran/types';
import { formatDateAr, toArabicDigits } from '../../lib/format';
import { Button, Card, Modal, ProgressBar, ResetIcon, Skeleton } from '../../ui';
import { useProgress } from '../progress/ProgressProvider';
import { LessonCard } from './LessonCard';
import { useDataset } from './useDataset';

/** «2:1» → «٢:١»، والشكل الظاهر يأتي من ملف الدروس لا من نص مكتوب. */
function arabicVerseKey(verseKey: string): string {
  return verseKey
    .split(':')
    .map((part) => toArabicDigits(Number(part)))
    .join(':');
}

function rangeLabel(lesson: LessonDraft): string {
  return `${arabicVerseKey(lesson.fromVerseKey)} – ${arabicVerseKey(lesson.toVerseKey)}`;
}

function groupByUnit(lessons: readonly LessonDraft[]): Map<number, LessonDraft[]> {
  const units = new Map<number, LessonDraft[]>();
  for (const lesson of lessons) {
    const list = units.get(lesson.unitIndex) ?? [];
    list.push(lesson);
    units.set(lesson.unitIndex, list);
  }
  return units;
}

export default function LearnPage() {
  const datasetState = useDataset();
  const { state, statusOf, resetProgress } = useProgress();
  const [resetOpen, setResetOpen] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const lessons = datasetState.status === 'ready' ? datasetState.dataset.lessons : [];
  const units = useMemo(() => groupByUnit(lessons), [lessons]);

  const done = completedCount(state);
  const current = currentLessonIndex(state);
  const resume = resumeLessonIndex(state);
  const finishedSurah = current === null;

  function confirmReset() {
    setResetError(null);
    if (resetProgress()) {
      setResetMessage('أُعيد ضبط التقدم على هذا الجهاز. يمكنك البدء من الدرس الأول.');
      setResetOpen(false);
    } else {
      setResetError('تعذّر تصفير التقدم. تحقق من إعدادات التخزين في المتصفح ثم حاول مرة أخرى.');
    }
  }

  if (datasetState.status === 'loading') {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-6">
        <span className="sr-only" role="status">
          جارٍ تحميل مسار الدروس…
        </span>
        <Skeleton className="mb-3 h-7 w-52" />
        <Skeleton className="mb-6 h-5 w-full" />
        <Skeleton className="h-28 w-full" />
        <div className="mt-4 space-y-2">
          {[0, 1, 2, 3, 4].map((item) => (
            <Skeleton key={item} className="h-16 w-full" />
          ))}
        </div>
      </main>
    );
  }

  if (datasetState.status === 'error') {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10">
        <Card title="تعذّر فتح مسار الدروس" className="p-5">
          <p className="text-sm leading-relaxed text-ink-muted">{datasetState.message}</p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            يمكنك مراجعة{' '}
            <Link className="font-medium text-brand underline" to="/sources">
              صفحة المصادر
            </Link>{' '}
            لمعرفة مصدر النص وشروط استخدامه.
          </p>
        </Card>
      </main>
    );
  }

  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-3 pb-12 pt-5 sm:px-4">
      <header className="mb-4 px-1">
        <p className="text-xs font-medium tracking-[0.15em] text-ink-faint">مسار التعلّم</p>
        <h1 className="mt-1 text-2xl font-bold leading-snug text-ink">حفظ سورة البقرة</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          {toArabicDigits(LESSON_COUNT)} درسًا قصيرًا، كل درس نطاق آيات كامل. يُفتح الدرس التالي
          بإتمام الحالي، دون درجة نجاح أو مؤقت.
        </p>
      </header>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-sm font-semibold text-ink">
            {toArabicDigits(done)} من {toArabicDigits(LESSON_COUNT)} درسًا مكتملة
          </p>
          <p className="tabular text-xs text-ink-muted">
            {finishedSurah ? 'اكتملت السورة' : `الدرس التالي: ${toArabicDigits(resume)}`}
          </p>
        </div>
        <ProgressBar
          value={done}
          max={LESSON_COUNT}
          label={`الدروس المكتملة: ${toArabicDigits(done)} من ${toArabicDigits(LESSON_COUNT)}`}
          className="mt-3"
        />
        <p className="mt-2 text-xs text-ink-faint">آخر نشاط: {formatDateAr(state.lastActivityAt)}</p>

        <div className="mt-4">
          {finishedSurah ? (
            <p className="rounded-md border border-brand/30 bg-brand-soft px-3 py-2.5 text-sm leading-relaxed text-brand-strong">
              أتممت جميع دروس سورة البقرة. لا توجد دروس إضافية في هذا المسار.
            </p>
          ) : (
            <Link
              to={`/learn/${resume}`}
              className="inline-flex min-h-12 w-full touch-manipulation items-center justify-center rounded-md border border-brand bg-brand px-5 text-base font-semibold text-white shadow-soft transition-colors hover:bg-brand-strong"
            >
              {done === 0 ? 'ابدأ الدرس الأول' : `متابعة الدرس ${toArabicDigits(resume)}`}
            </Link>
          )}
        </div>
      </Card>

      {resetMessage ? (
        <p role="status" className="mt-3 rounded-md border border-line bg-surface px-4 py-3 text-sm text-ink">
          {resetMessage}
        </p>
      ) : null}

      <div className="mt-6 space-y-6">
        {[...units.entries()].map(([unitIndex, unitLessons]) => (
          <section key={unitIndex} aria-labelledby={`unit-${unitIndex}`} className="px-1">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 id={`unit-${unitIndex}`} className="text-sm font-semibold text-ink">
                الوحدة {toArabicDigits(unitIndex)}
              </h2>
              <span className="tabular text-xs text-ink-muted">
                الصفحات {toArabicDigits(unitLessons[0]!.pageNumber)}–
                {toArabicDigits(unitLessons[unitLessons.length - 1]!.pageNumber)}
              </span>
            </div>
            <ol className="space-y-2">
              {unitLessons.map((lesson) => (
                <LessonCard
                  key={lesson.lessonIndex}
                  lesson={lesson}
                  status={statusOf(lesson.lessonIndex)}
                  isCurrent={!finishedSurah && lesson.lessonIndex === current}
                  rangeLabel={rangeLabel(lesson)}
                />
              ))}
            </ol>
          </section>
        ))}
      </div>

      <Card tone="muted" className="mt-8 p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-ink">إعادة ضبط التقدم</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          يحذف سجل إتمام الدروس على هذا الجهاز فقط، ويعيدك إلى الدرس الأول. لا يمكن التراجع.
        </p>
        <Button
          variant="secondary"
          className="mt-3"
          startIcon={<ResetIcon />}
          onClick={() => {
            setResetError(null);
            setResetOpen(true);
          }}
        >
          إعادة ضبط التقدم
        </Button>
      </Card>

      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="إعادة ضبط التقدم؟">
        <p className="text-sm leading-relaxed text-ink">
          سيُحذف سجل الدروس المكتملة على هذا الجهاز وتعود إلى الدرس الأول. لا يمكن التراجع عن هذه
          الخطوة.
        </p>
        {resetError ? (
          <p role="alert" className="mt-3 rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger">
            {resetError}
          </p>
        ) : null}
        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button onClick={() => setResetOpen(false)}>إلغاء</Button>
          <Button
            onClick={confirmReset}
            className="border-danger bg-danger text-white hover:border-danger hover:bg-danger/90"
          >
            نعم، صفّر التقدم
          </Button>
        </div>
      </Modal>
    </main>
  );
}
