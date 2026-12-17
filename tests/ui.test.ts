import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PageVerse, SurahMeta } from '../src/domain/quran/types';
import {
  AyahText,
  Button,
  ProgressBar,
  Sheet,
  Skeleton,
  Stepper,
  SurahHeader,
  Toast,
} from '../src/ui';

const verse: PageVerse = {
  id: 8,
  surahId: 2,
  ayahNumber: 6,
  verseKey: '2:6',
  text: 'كلمة أولى كلمة ثانية',
  pageNumber: 3,
  juzNumber: 1,
  sajda: false,
  words: [
    { position: 1, text: 'كلمة', pageNumber: 3 },
    { position: 2, text: 'أولى', pageNumber: 3 },
    { position: 3, text: 'كلمة ثانية', pageNumber: 3 },
  ],
};

const surah: SurahMeta = {
  id: 2,
  nameAr: 'البقرة',
  nameLatin: 'Al-Baqara',
  nameEn: 'The Cow',
  versesCount: 286,
  revelationPlace: 'madinah',
  pageStart: 2,
  pageEnd: 49,
};

describe('design system markup', () => {
  it('renders the verse text, its marker and an accessible label', () => {
    const html = renderToStaticMarkup(createElement(AyahText, { verse, surahName: 'البقرة' }));
    expect(html).toContain('data-verse-key="2:6"');
    expect(html.replace(/<[^>]+>/g, '')).toContain('كلمة أولى كلمة ثانية');
    expect(html).toContain('ayah-tail');
    expect(html).toContain('٦');
    expect(html).toContain('نهاية الآية');
  });

  it('renders the surah header with place and count', () => {
    const html = renderToStaticMarkup(createElement(SurahHeader, { surah }));
    expect(html).toContain('البقرة');
    expect(html).toContain('مدنية');
    expect(html).toContain('٢٨٦');
  });

  it('exposes progressbar values', () => {
    const html = renderToStaticMarkup(
      createElement(ProgressBar, { value: 12, max: 48, label: 'موضع الصفحة' }),
    );
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="12"');
    expect(html).toContain('aria-valuemax="48"');
  });

  it('marks the current step for assistive tech', () => {
    const html = renderToStaticMarkup(
      createElement(Stepper, {
        steps: [
          { id: 'a', label: 'الاستماع' },
          { id: 'b', label: 'الترديد' },
        ],
        current: 1,
      }),
    );
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('الترديد');
  });

  it('renders a disabled button without a submit default', () => {
    const html = renderToStaticMarkup(
      createElement(Button, { disabled: true, children: 'التالي' }),
    );
    expect(html).toContain('type="button"');
    expect(html).toContain('disabled');
  });

  it('renders a loading skeleton with a status label', () => {
    const html = renderToStaticMarkup(createElement(Skeleton, { label: 'جارٍ التحميل' }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
  });

  it('renders nothing for an empty toast and a live region otherwise', () => {
    expect(renderToStaticMarkup(createElement(Toast, { message: null, onDismiss: () => {} }))).toBe(
      '',
    );
    const html = renderToStaticMarkup(
      createElement(Toast, { message: 'تم النسخ', onDismiss: () => {} }),
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });

  it('renders a closed dialog for a closed sheet', () => {
    const html = renderToStaticMarkup(
      createElement(Sheet, {
        open: false,
        onClose: () => {},
        title: 'الانتقال إلى صفحة',
        children: createElement('p', null, 'محتوى'),
      }),
    );
    expect(html).toContain('<dialog');
    expect(html).toContain('sheet-dialog');
    expect(html).toContain('aria-labelledby');
  });
});
