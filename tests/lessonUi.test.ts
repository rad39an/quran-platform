import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { LessonDraft } from '../src/domain/quran/types';
import { LessonCard } from '../src/features/learn/LessonCard';

const lesson: LessonDraft = {
  lessonIndex: 2,
  unitIndex: 1,
  pageNumber: 3,
  half: 'top',
  fromVerseKey: '2:6',
  toVerseKey: '2:11',
  verseCount: 6,
  verseKeys: ['2:6', '2:7', '2:8', '2:9', '2:10', '2:11'],
};

function render(status: 'completed' | 'available' | 'locked', isCurrent = false) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(LessonCard, {
        lesson,
        status,
        isCurrent,
        rangeLabel: '٢:٦ – ٢:١١',
      }),
    ),
  );
}

describe('LessonCard states', () => {
  it('renders a locked lesson without a link and with a text label', () => {
    const html = render('locked');
    expect(html).toContain('مقفل');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('data-lesson-status="locked"');
    expect(html).not.toContain('href="/learn/2"');
  });

  it('renders an available lesson as a link to its route', () => {
    const html = render('available', true);
    expect(html).toContain('href="/learn/2"');
    expect(html).toContain('متاح');
    expect(html).toContain('التالي لك');
    expect(html).toContain('aria-current="step"');
  });

  it('shows completion text and the frozen range', () => {
    const html = render('completed');
    expect(html).toContain('مكتمل');
    expect(html).toContain('٢:٦ – ٢:١١');
    expect(html).toContain('٦');
    expect(html).toContain('الدرس ٢');
  });
});
