import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import {
  TANZIL_COPYRIGHT_NOTICE,
  TANZIL_LICENSE_URL,
  TANZIL_URL,
} from '../src/domain/attribution';
import SourcesPage from '../src/features/sources/SourcesPage';

const noticeFile = readFileSync(new URL('../NOTICE', import.meta.url), 'utf8');

describe('Tanzil copyright notice', () => {
  it('keeps the complete verbatim notice in the NOTICE file', () => {
    expect(TANZIL_COPYRIGHT_NOTICE).toContain('Tanzil Quran Text');
    expect(TANZIL_COPYRIGHT_NOTICE).toContain('Copyright (C) 2007-2021 Tanzil Project');
    expect(TANZIL_COPYRIGHT_NOTICE).toContain('License: Creative Commons Attribution 3.0');
    expect(TANZIL_COPYRIGHT_NOTICE).toContain('CHANGING IT IS NOT ALLOWED.');
    expect(TANZIL_COPYRIGHT_NOTICE).toContain('This copyright notice shall be included');
    expect(noticeFile).toContain(TANZIL_COPYRIGHT_NOTICE);
  });

  it('ties NOTICE to the verse text file, the metadata file and the source links', () => {
    expect(noticeFile).toContain('data/generated/quran-2.json — contains the verbatim');
    expect(noticeFile).toContain(
      'data/generated/manifest.json — contains the source, edition, SHA-256',
    );
    expect(noticeFile).toContain('it does not contain verse text');
    expect(noticeFile).toContain(TANZIL_URL);
    expect(noticeFile).toContain(TANZIL_LICENSE_URL);
    expect(noticeFile).toContain('http://tanzil.net/updates/');
  });

  it('renders the full notice and links on the sources page', () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(SourcesPage)),
    );
    expect(html).toContain(TANZIL_COPYRIGHT_NOTICE);
    expect(html).toContain(`href="${TANZIL_URL}"`);
    expect(html).toContain(`href="${TANZIL_LICENSE_URL}"`);
    expect(html).toContain('data/generated/quran-2.json');
    expect(html).toContain('data/generated/manifest.json');
    expect(html).toContain('لا يحتوي نص');
  });
});
