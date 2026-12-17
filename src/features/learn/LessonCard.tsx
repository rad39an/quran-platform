import { Link } from 'react-router';
import type { LessonDraft } from '../../domain/quran/types';
import type { LessonStatus } from '../../domain/progress/types';
import { toArabicDigits } from '../../lib/format';
import { cn } from '../../lib/cn';
import { CheckIcon, LockIcon } from '../../ui/icons';

export interface LessonCardProps {
  lesson: LessonDraft;
  status: LessonStatus;
  isCurrent: boolean;
  /** Range label built from the frozen lesson file, e.g. «٢:١ – ٢:٥». */
  rangeLabel: string;
}

const statusText: Record<LessonStatus, string> = {
  completed: 'مكتمل',
  available: 'متاح',
  locked: 'مقفل',
};

const statusStyles: Record<LessonStatus, string> = {
  completed: 'border-brand/35 bg-brand-soft text-brand-strong',
  available: 'border-brand bg-surface text-ink shadow-soft',
  locked: 'border-line bg-surface-muted text-ink-muted',
};

/**
 * One path node. Locked lessons are not links at all — the route guard is the
 * real protection, this is only the visible state.
 */
export function LessonCard({ lesson, status, isCurrent, rangeLabel }: LessonCardProps) {
  const index = toArabicDigits(lesson.lessonIndex);
  const body = (
    <>
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full border text-sm font-semibold',
          status === 'completed' && 'border-brand bg-brand text-white',
          status === 'available' && 'border-brand bg-brand-soft text-brand-strong',
          status === 'locked' && 'border-line bg-surface text-ink-faint',
        )}
        aria-hidden="true"
      >
        {status === 'completed' ? <CheckIcon width={18} height={18} /> : index}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold text-ink">الدرس {index}</span>
          {isCurrent ? (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
              التالي لك
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
          الآيات {rangeLabel} · {toArabicDigits(lesson.verseCount)}{' '}
          {lesson.verseCount === 1 ? 'آية' : 'آيات'} · صفحة {toArabicDigits(lesson.pageNumber)}
        </span>
      </span>

      <span
        className={cn(
          'flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium',
          statusStyles[status],
        )}
      >
        {status === 'completed' ? <CheckIcon width={13} height={13} /> : null}
        {status === 'locked' ? <LockIcon width={13} height={13} /> : null}
        {statusText[status]}
      </span>
    </>
  );

  const className = cn(
    'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-start transition-colors',
    statusStyles[status],
    status !== 'locked' && 'hover:border-brand hover:bg-brand-soft/60',
  );

  if (status === 'locked') {
    return (
      <li>
        <div className={className} aria-disabled="true" data-lesson-status="locked">
          {body}
        </div>
      </li>
    );
  }

  return (
    <li>
      <Link
        to={`/learn/${lesson.lessonIndex}`}
        className={className}
        aria-current={isCurrent ? 'step' : undefined}
        data-lesson-status={status}
      >
        {body}
      </Link>
    </li>
  );
}
