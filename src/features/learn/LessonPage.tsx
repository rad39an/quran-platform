import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import {
  findLesson,
  parseLessonParam,
  versesForLesson,
  type LessonDataError,
} from '../../domain/lessons/lessonContent';
import {
  LESSON_COUNT,
  completedCount,
  nextLessonIndex,
} from '../../domain/progress/progression';
import { formatDateAr, toArabicDigits } from '../../lib/format';
import {
  Button,
  Card,
  ChevronEndIcon,
  ChevronStartIcon,
  PauseIcon,
  PlayIcon,
  ProgressBar,
  Skeleton,
  StopIcon,
  Toast,
} from '../../ui';
import { useProgress } from '../progress/ProgressProvider';
import { useFontScale } from '../mushaf/useFontScale';
import { LessonVerses } from './LessonVerses';
import { useDataset } from './useDataset';
import { AUDIO_ERROR_TEXT, useLessonAudio } from './useLessonAudio';
import { useReadingProgress } from './useReadingProgress';

function arabicVerseKey(verseKey: string): string {
  return verseKey
    .split(':')
    .map((part) => toArabicDigits(Number(part)))
    .join(':');
}

function rangeLabel(from: string, to: string): string {
  return from === to ? arabicVerseKey(from) : `${arabicVerseKey(from)} – ${arabicVerseKey(to)}`;
}

export default function LessonPage() {
  const params = useParams();
  const lessonIndex = parseLessonParam(params.lessonIndex);
  const datasetState = useDataset();
  const { state, statusOf, completeLesson, visitLesson } = useProgress();
  const font = useFontScale();
  const { ref: articleRef, percent } = useReadingProgress(lessonIndex ?? 0);

  const status = lessonIndex === null ? 'locked' : statusOf(lessonIndex);
  const lesson =
    datasetState.status === 'ready' && lessonIndex !== null
      ? findLesson(datasetState.dataset, lessonIndex)
      : null;

  const content = useMemo(() => {
    if (datasetState.status !== 'ready' || !lesson) return null;
    try {
      return { verses: versesForLesson(datasetState.dataset, lesson), error: null as string | null };
    } catch (error) {
      const message =
        (error as LessonDataError).message || 'تعذّر قراءة آيات هذا الدرس من البيانات المعتمدة.';
      return { verses: [], error: message };
    }
  }, [datasetState, lesson]);

  const verseKeys = useMemo(
    () => (content ? content.verses.map((verse) => verse.verseKey) : []),
    [content],
  );
  const audio = useLessonAudio(verseKeys);

  const [notice, setNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const busyRef = useRef(false);

  // Opening an unlocked lesson only records “last reached”; it never completes it.
  useEffect(() => {
    if (lessonIndex === null || status === 'locked') return;
    visitLesson(lessonIndex);
  }, [lessonIndex, status, visitLesson]);

  useEffect(() => {
    if (!lesson) return;
    document.title = `الدرس ${toArabicDigits(lesson.lessonIndex)} — سورة البقرة`;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [lesson]);

  useEffect(() => {
    setNotice(null);
    setSaveError(null);
  }, [lessonIndex]);

  if (lessonIndex === null) return <Navigate to="/learn" replace />;

  if (datasetState.status === 'loading') {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-6">
        <span className="sr-only" role="status">
          جارٍ تحميل الدرس…
        </span>
        <Skeleton className="mb-3 h-7 w-40" />
        <Skeleton className="mb-5 h-5 w-64" />
        <Skeleton className="h-72 w-full" />
      </main>
    );
  }

  if (datasetState.status === 'error') {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10">
        <Card title="تعذّر فتح الدرس" className="p-5">
          <p className="text-sm leading-relaxed text-ink-muted">{datasetState.message}</p>
          <p className="mt-3">
            <Link className="text-sm font-medium text-brand underline" to="/learn">
              العودة إلى مسار الدروس
            </Link>
          </p>
        </Card>
      </main>
    );
  }

  if (!lesson) {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10">
        <Card title="الدرس غير موجود" className="p-5">
          <p className="text-sm leading-relaxed text-ink-muted">
            لا يوجد درس بهذا الرقم في مسار سورة البقرة (١–{toArabicDigits(LESSON_COUNT)}).
          </p>
          <p className="mt-3">
            <Link className="text-sm font-medium text-brand underline" to="/learn">
              العودة إلى مسار الدروس
            </Link>
          </p>
        </Card>
      </main>
    );
  }

  const previous = lesson.lessonIndex > 1 ? lesson.lessonIndex - 1 : null;
  const following = nextLessonIndex(lesson.lessonIndex);
  const completedAt = state.completions.find(
    (completion) => completion.lessonIndex === lesson.lessonIndex,
  )?.completedAt;

  if (status === 'locked') {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10">
        <h1 className="text-xl font-bold text-ink">الدرس {toArabicDigits(lesson.lessonIndex)} مقفل</h1>
        <Card className="mt-4 p-5">
          <p className="text-sm leading-relaxed text-ink">
            لا يمكن فتح هذا الدرس قبل إتمام الدرس السابق. تُفتح الدروس بالترتيب فقط.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            الآيات {rangeLabel(lesson.fromVerseKey, lesson.toVerseKey)} ستكون متاحة بعد إتمام الدرس{' '}
            {previous ? toArabicDigits(previous) : '—'}.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Link
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-brand bg-brand px-4 text-sm font-semibold text-white"
              to="/learn"
            >
              عرض المسار
            </Link>
            {previous ? (
              <Link
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink"
                to={`/learn/${previous}`}
              >
                الدرس السابق
              </Link>
            ) : null}
          </div>
        </Card>
      </main>
    );
  }

  if (content?.error) {
    return (
      <main id="main" className="mx-auto w-full max-w-2xl px-4 py-10">
        <Card title="تعذّر عرض الدرس" className="p-5">
          <p role="alert" className="text-sm leading-relaxed text-ink-muted">
            {content.error}
          </p>
          <p className="mt-3">
            <Link className="text-sm font-medium text-brand underline" to="/learn">
              العودة إلى مسار الدروس
            </Link>
          </p>
        </Card>
      </main>
    );
  }

  const player = audio.player;
  const currentVerseNumber = audio.currentVerseKey?.split(':')[1];
  const audioError =
    player.status === 'error' ? (AUDIO_ERROR_TEXT[player.code] ?? AUDIO_ERROR_TEXT.UNKNOWN!) : null;

  const announcement =
    player.status === 'playing' && currentVerseNumber
      ? `الآية ${toArabicDigits(Number(currentVerseNumber))}`
      : player.status === 'loading'
        ? 'جارٍ تحميل الصوت…'
        : player.status === 'finished'
          ? 'انتهى تشغيل الدرس.'
          : '';

  function handleComplete() {
    if (busyRef.current || !lesson) return;
    busyRef.current = true;
    const outcome = completeLesson(lesson.lessonIndex);
    busyRef.current = false;

    if (outcome.ok) {
      setSaveError(null);
      setNotice(
        outcome.applied
          ? `أتممت الدرس ${toArabicDigits(lesson.lessonIndex)}. فُتح الدرس التالي.`
          : `الدرس ${toArabicDigits(lesson.lessonIndex)} مسجّل مكتملًا مسبقًا.`,
      );
      return;
    }
    setNotice(null);
    if (outcome.reason === 'storage') {
      setSaveError(
        outcome.message ??
          'تعذّر حفظ التقدم على هذا الجهاز. لم يُسجَّل الإتمام؛ تحقق من التخزين ثم أعد المحاولة.',
      );
      return;
    }
    setSaveError('لم يُسجَّل الإتمام: هذا الدرس غير متاح للحفظ في حالته الحالية. أعد تحميل المسار.');
  }

  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-3 pb-12 pt-4 sm:px-4">
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <Link to="/learn" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand">
          <ChevronStartIcon width={16} height={16} />
          المسار
        </Link>
        <span className="tabular text-xs text-ink-muted">
          الدرس {toArabicDigits(lesson.lessonIndex)} من {toArabicDigits(LESSON_COUNT)}
        </span>
      </div>

      <header className="px-1">
        <h1 className="text-2xl font-bold leading-snug text-ink">
          الدرس {toArabicDigits(lesson.lessonIndex)}
        </h1>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">
          الآيات {rangeLabel(lesson.fromVerseKey, lesson.toVerseKey)} ·{' '}
          {toArabicDigits(lesson.verseCount)} {lesson.verseCount === 1 ? 'آية' : 'آيات'} · صفحة{' '}
          {toArabicDigits(lesson.pageNumber)}
        </p>
      </header>

      <section aria-label="الاستماع للدرس" className="mt-4">
        <Card className="p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {audio.isPlaying ? (
              <Button variant="primary" className="w-full sm:w-auto" onClick={audio.pause} startIcon={<PauseIcon />}>
                إيقاف مؤقت
              </Button>
            ) : audio.isPaused ? (
              <Button variant="primary" className="w-full sm:w-auto" onClick={audio.resume} startIcon={<PlayIcon />}>
                متابعة
              </Button>
            ) : (
              <Button variant="primary" className="w-full sm:w-auto" onClick={audio.play} startIcon={<PlayIcon />}>
                تشغيل الدرس
              </Button>
            )}
            <div className="flex items-center gap-2">
              <Button size="icon" onClick={audio.previous} aria-label="الآية السابقة" disabled={!audio.currentVerseKey}>
                <ChevronStartIcon />
              </Button>
              <Button size="icon" onClick={audio.next} aria-label="الآية التالية">
                <ChevronEndIcon />
              </Button>
              <Button size="icon" onClick={audio.stop} aria-label="إيقاف">
                <StopIcon />
              </Button>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-ink-muted" aria-live="polite">
            {currentVerseNumber
              ? `الآية ${toArabicDigits(Number(currentVerseNumber))}`
              : 'التشغيل يقرأ آيات الدرس بالتسلسل باستخدام محرك الصوت المعتمد.'}
            <span className="sr-only"> {announcement}</span>
          </p>

          {audioError ? (
            <p role="alert" className="mt-2 rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">
              {audioError}
            </p>
          ) : null}

          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            الصوت يُبثّ من شبكة مرخّصة ويحتاج اتصالًا بالإنترنت؛ نص الدرس يعمل دونه.
          </p>
        </Card>
      </section>

      <div className="mt-4 px-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs font-medium text-ink-muted">تقدمك في قراءة الدرس</span>
          <span className="tabular text-xs text-ink-muted">{toArabicDigits(percent)}٪</span>
        </div>
        <ProgressBar
          value={percent}
          max={100}
          label={`قرأت ${toArabicDigits(percent)} بالمئة من نص الدرس`}
          hideValue
          className="mt-1"
        />
      </div>

      <article
        ref={articleRef}
        className="page-sheet relative mt-3 overflow-hidden rounded-lg px-4 py-6 sm:px-8 sm:py-8"
        aria-label={`نص الدرس ${toArabicDigits(lesson.lessonIndex)} من سورة البقرة`}
      >
        {content ? (
          <LessonVerses
            verses={content.verses}
            surahName="البقرة"
            sizePx={font.sizePx}
            currentVerseKey={audio.currentVerseKey}
          />
        ) : null}

        <footer className="mt-8 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-faint">
          <span>
            صفحة {toArabicDigits(lesson.pageNumber)} · الجزء{' '}
            {toArabicDigits(content?.verses[0]?.juzNumber ?? 1)}
          </span>
          <span className="tabular">
            {toArabicDigits(lesson.verseCount)} {lesson.verseCount === 1 ? 'آية' : 'آيات'}
          </span>
        </footer>
      </article>

      <section aria-label="إتمام الدرس" className="mt-5">
        {status === 'completed' ? (
          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <span
                aria-hidden="true"
                className="grid size-6 place-items-center rounded-full bg-brand text-white"
              >
                ✓
              </span>
              أتممت هذا الدرس
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-ink-muted">
              {completedAt ? `تاريخ الإكمال: ${formatDateAr(completedAt)}.` : 'سُجّل الإتمام محليًا.'}{' '}
              {following
                ? `الدرس ${toArabicDigits(following)} متاح الآن.`
                : 'بهذا اكتملت دروس سورة البقرة.'}
            </p>

            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
              {following ? (
                <Link
                  to={`/learn/${following}`}
                  className="inline-flex min-h-12 flex-1 items-center justify-center rounded-md border border-brand bg-brand px-5 text-base font-semibold text-white hover:bg-brand-strong"
                >
                  الدرس التالي
                </Link>
              ) : (
                <Link
                  to="/learn"
                  className="inline-flex min-h-12 flex-1 items-center justify-center rounded-md border border-brand bg-brand px-5 text-base font-semibold text-white hover:bg-brand-strong"
                >
                  عرض المسار المكتمل
                </Link>
              )}
              <Link
                to="/learn"
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink"
              >
                المسار
              </Link>
            </div>
          </Card>
        ) : (
          <Card className="p-4 sm:p-5">
            <p className="text-sm leading-relaxed text-ink">
              عند الإتمام يُسجَّل الدرس مرة واحدة ويُفتح التالي. لا توجد درجة نجاح أو مؤقت.
            </p>
            <Button variant="primary" size="lg" className="mt-3 w-full" onClick={handleComplete}>
              إتمام الدرس
            </Button>
            {saveError ? (
              <div role="alert" className="mt-3 rounded-md border border-danger/40 bg-danger-soft px-3 py-2.5">
                <p className="text-sm leading-relaxed text-danger">{saveError}</p>
                <Button className="mt-2" onClick={handleComplete}>
                  إعادة المحاولة
                </Button>
              </div>
            ) : null}
            <p className="mt-2 text-xs text-ink-faint">
              تقدمك محفوظ على هذا الجهاز فقط ({toArabicDigits(completedCount(state))} من{' '}
              {toArabicDigits(LESSON_COUNT)} درسًا).
            </p>
          </Card>
        )}
      </section>

      <Toast message={notice} onDismiss={() => setNotice(null)} />
    </main>
  );
}
