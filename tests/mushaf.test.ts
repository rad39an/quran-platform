import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAGE,
  edgePage,
  FONT_SCALE_STEPS,
  fontSizeForStep,
  isTypingTarget,
  neighbourPage,
  pageActionForKey,
  parsePageParam,
  resolvePage,
  stepFontSize,
} from '../src/domain/quran/mushaf';

const pages = [2, 3, 4, 5];

describe('page params', () => {
  it('accepts only positive integer params', () => {
    expect(parsePageParam('3')).toBe(3);
    expect(parsePageParam('049')).toBe(49);
    expect(parsePageParam(undefined)).toBeNull();
    expect(parsePageParam('')).toBeNull();
    expect(parsePageParam('3.5')).toBeNull();
    expect(parsePageParam('-2')).toBeNull();
    expect(parsePageParam('abc')).toBeNull();
    expect(parsePageParam('0')).toBeNull();
  });

  it('keeps an available page', () => {
    expect(resolvePage('3', pages)).toEqual({ page: 3, redirected: false });
  });

  it('falls back to the closest page for out-of-range values', () => {
    expect(resolvePage('999', pages)).toEqual({ page: 5, redirected: true });
    expect(resolvePage('1', pages)).toEqual({ page: 2, redirected: true });
  });

  it('redirects malformed params to the default page', () => {
    expect(resolvePage('abc', pages)).toEqual({ page: DEFAULT_PAGE, redirected: true });
    expect(resolvePage(undefined, pages)).toEqual({ page: DEFAULT_PAGE, redirected: true });
    expect(resolvePage('3', [])).toEqual({ page: DEFAULT_PAGE, redirected: false });
  });
});

describe('paging', () => {
  it('stops at both ends instead of wrapping', () => {
    expect(neighbourPage(2, 'previous', pages)).toBeNull();
    expect(neighbourPage(2, 'next', pages)).toBe(3);
    expect(neighbourPage(5, 'next', pages)).toBeNull();
    expect(neighbourPage(5, 'previous', pages)).toBe(4);
    expect(neighbourPage(9, 'next', pages)).toBeNull();
  });

  it('resolves first and last pages', () => {
    expect(edgePage('first', pages)).toBe(2);
    expect(edgePage('last', pages)).toBe(5);
    expect(edgePage('first', [])).toBeNull();
  });

  it('maps RTL arrow keys to the visual reading direction', () => {
    expect(pageActionForKey('ArrowLeft')).toBe('next');
    expect(pageActionForKey('ArrowRight')).toBe('previous');
    expect(pageActionForKey('PageDown')).toBe('next');
    expect(pageActionForKey('PageUp')).toBe('previous');
    expect(pageActionForKey('Home')).toBe('first');
    expect(pageActionForKey('End')).toBe('last');
    expect(pageActionForKey('a')).toBeNull();
  });

  it('never treats a keyboard event target as a typing field in Node', () => {
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('font scale', () => {
  it('clamps to the five available steps', () => {
    expect(stepFontSize(0, -1)).toBe(0);
    expect(stepFontSize(4, 1)).toBe(4);
    expect(stepFontSize(2, 1)).toBe(3);
    expect(stepFontSize(Number.NaN, 1)).toBe(3);
    expect(fontSizeForStep(-5)).toBe(FONT_SCALE_STEPS[0]);
    expect(fontSizeForStep(99)).toBe(FONT_SCALE_STEPS[4]);
  });
});
