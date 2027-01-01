import { describe, expect, it } from 'vitest';
import { enStrings, faStrings, formatDate, formatNumber, resolveStrings } from '../src/locales';

describe('locales', () => {
  it('resolves Persian strings for fa-* locales and English otherwise', () => {
    expect(resolveStrings('fa')).toBe(faStrings);
    expect(resolveStrings('fa-IR')).toBe(faStrings);
    expect(resolveStrings('en')).toBe(enStrings);
    expect(resolveStrings('en-US')).toBe(enStrings);
  });

  it('merges string overrides without mutating defaults', () => {
    const custom = resolveStrings('en', { back: 'Library' });
    expect(custom.back).toBe('Library');
    expect(custom.of).toBe('of');
    expect(enStrings.back).toBe('Back');
  });

  it('formats numbers with Persian digits for fa and Western digits for en', () => {
    expect(formatNumber(51, 'fa')).toBe('۵۱');
    expect(formatNumber(394, 'fa-IR')).toBe('۳۹۴');
    expect(formatNumber(1234, 'fa')).toBe('۱۲۳۴');
    expect(formatNumber(51, 'en')).toBe('51');
  });

  it('formats dates using Jalali calendar for fa and Gregorian for en', () => {
    // 2024-03-20T12:00:00Z is 1 Farvardin 1403 in Jalali calendar
    const nowruz = Date.UTC(2024, 2, 20, 12, 0, 0);
    const fa = formatDate(nowruz, 'fa');
    const en = formatDate(nowruz, 'en');
    expect(fa).toContain('۱۴۰۳');
    expect(fa).toContain('فروردین');
    expect(en).toContain('2024');
    expect(en).toContain('March');
  });
});
