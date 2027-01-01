import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountReader } from '../src/index';
import type { BookManifest } from '../src/types';
import {
  clampFontSize,
  clampLineHeight,
  normalizeSettings,
  resetTypographySettings,
  resolveFonts,
} from '../src/ui/settings-popover';

const faManifest: BookManifest = {
  id: 'theme-fa',
  title: 'کتاب نمونه',
  lang: 'fa',
  dir: 'rtl',
  chapters: [
    { id: 'ch-1', title: 'فصل اول', src: 'https://example.test/fa/ch1.html' },
    { id: 'ch-2', title: 'فصل دوم', src: 'https://example.test/fa/ch2.html' },
  ],
  toc: [],
};

const enManifest: BookManifest = {
  id: 'theme-en',
  title: 'Sample Book',
  lang: 'en',
  dir: 'ltr',
  chapters: [{ id: 'ch-1', title: 'Chapter 1', src: 'https://example.test/en/ch1.html' }],
  toc: [],
};

describe('settings helpers', () => {
  it('resolves theme precedence: saved > defaultTheme > white', () => {
    expect(normalizeSettings({}, undefined, 'vazirmatn').theme).toBe('white');
    expect(normalizeSettings({}, 'cream', 'vazirmatn').theme).toBe('cream');
    expect(normalizeSettings({ theme: 'gray' }, 'cream', 'vazirmatn').theme).toBe('gray');
    expect(normalizeSettings({ theme: 'invalid' as 'white' }, 'black', 'vazirmatn').theme).toBe(
      'black',
    );
  });

  it('clamps fontSize and lineHeight cleanly without float drift', () => {
    expect(clampFontSize(5)).toBe(13);
    expect(clampFontSize(42)).toBe(30);
    expect(clampFontSize(18.6)).toBe(19);
    expect(clampFontSize(Number.NaN)).toBe(18);

    expect(clampLineHeight(0.8)).toBe(1.3);
    expect(clampLineHeight(3.5)).toBe(2.4);
    expect(clampLineHeight(1.9 + 0.1)).toBe(2);
    expect(clampLineHeight(1.9 - 0.1)).toBe(1.8);
  });

  it('resets typography/layout defaults while keeping current theme', () => {
    const reset = resetTypographySettings(
      {
        theme: 'black',
        fontSize: 28,
        lineHeight: 2.3,
        align: 'start',
        spread: 'single',
        fontId: 'mono',
      },
      'serif',
    );
    expect(reset).toEqual({
      theme: 'black',
      fontSize: 18,
      lineHeight: 1.9,
      align: 'justify',
      spread: 'double',
      fontId: 'serif',
    });
  });

  it('provides built-in fa/en font lists and respects manifest.fonts override', () => {
    expect(resolveFonts({ lang: 'fa' }).map((f) => f.id)).toEqual([
      'vazirmatn',
      'nazanin',
      'system',
    ]);
    expect(resolveFonts({ lang: 'en' }).map((f) => f.id)).toEqual(['serif', 'sans', 'mono']);
    const custom = [{ id: 'custom', label: 'Custom', family: 'Custom, sans-serif' }];
    expect(resolveFonts({ lang: 'fa', fonts: custom })).toEqual(custom);
  });
});

describe('settings popover and mobile UX', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<p>متن نمونه برای آزمون تنظیمات.</p>', { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('switches themes, adjusts font/line, resets keeping theme, and persists', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const reader = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'ui-test',
      defaultTheme: 'cream',
    });

    const root = container.querySelector('.kr-root') as HTMLElement;
    const settingsBtn = container.querySelector('.kr-settings-btn') as HTMLButtonElement;
    const popover = container.querySelector('.kr-settings-popover') as HTMLElement;

    expect(root.dataset.theme).toBe('cream');
    expect(container.querySelector('.kr-title')?.textContent).toBe('کتاب نمونه | فصل اول');

    settingsBtn.click();
    expect(popover.hidden).toBe(false);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(popover.querySelector('[data-theme-swatch="cream"]'));

    // Persian swatch preview glyph
    const blackSwatch = popover.querySelector('[data-theme-swatch="black"]') as HTMLButtonElement;
    expect(blackSwatch.textContent).toBe('آ');
    blackSwatch.click();
    expect(root.dataset.theme).toBe('black');
    expect(blackSwatch.getAttribute('aria-pressed')).toBe('true');

    // Font size & line height steppers
    (popover.querySelector('[data-action="font-inc"]') as HTMLButtonElement).click();
    (popover.querySelector('[data-action="line-inc"]') as HTMLButtonElement).click();
    expect(reader.getSettings()).toMatchObject({
      theme: 'black',
      fontSize: 19,
      lineHeight: 2,
    });

    // Align & font selector
    (popover.querySelector('[data-align="start"]') as HTMLButtonElement).click();
    const fontSelect = popover.querySelector('.kr-font-select') as HTMLSelectElement;
    fontSelect.value = 'nazanin';
    fontSelect.dispatchEvent(new Event('change'));
    expect(reader.getSettings()).toMatchObject({ align: 'start', fontId: 'nazanin' });
    expect(root.style.getPropertyValue('--kr-font-family')).toContain('BNazanin');

    // Reset keeps theme
    (popover.querySelector('.kr-reset-btn') as HTMLButtonElement).click();
    expect(reader.getSettings()).toEqual({
      theme: 'black',
      fontSize: 18,
      lineHeight: 1.9,
      align: 'justify',
      spread: 'double',
      fontId: 'vazirmatn',
    });

    const saved = JSON.parse(localStorage.getItem('ui-test:settings') ?? '{}');
    expect(saved.theme).toBe('black');

    // Escape closes and restores focus to settings button
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(popover.hidden).toBe(true);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(settingsBtn);

    reader.destroy();
  });

  it('uses English swatch glyph and renders back button only when provided', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const noBack = await mountReader(container, { src: enManifest, storagePrefix: 'en-no-back' });
    expect(container.querySelector('.kr-back')).toBeNull();
    expect(container.querySelector('[data-theme-swatch="white"]')?.textContent).toBe('A');
    noBack.destroy();

    const withBack = await mountReader(container, {
      src: enManifest,
      storagePrefix: 'en-back',
      backUrl: '/books',
    });
    const back = container.querySelector('.kr-header-end .kr-back') as HTMLAnchorElement;
    expect(back?.getAttribute('href')).toBe('/books');
    withBack.destroy();
  });

  it('forces single column on mobile without overwriting saved desktop spread', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    try {
      localStorage.setItem(
        'mob-test:settings',
        JSON.stringify({
          theme: 'white',
          fontSize: 18,
          lineHeight: 1.9,
          align: 'justify',
          spread: 'double',
          fontId: 'vazirmatn',
        }),
      );

      const reader = await mountReader(container, {
        src: faManifest,
        storagePrefix: 'mob-test',
      });
      const root = container.querySelector('.kr-root') as HTMLElement;
      expect(root.dataset.spread).toBe('single');
      expect(reader.getSettings().spread).toBe('double');

      // Ensure settings update does not clobber desktop spread
      reader.updateSettings({ fontSize: 20 });
      const saved = JSON.parse(localStorage.getItem('mob-test:settings') ?? '{}');
      expect(saved.spread).toBe('double');
      expect(root.dataset.spread).toBe('single');

      // Mobile center tap toggles chrome visibility
      const stage = container.querySelector('.kr-stage') as HTMLElement;
      vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        right: 390,
        top: 50,
        bottom: 780,
        width: 390,
        height: 730,
        x: 0,
        y: 50,
        toJSON: () => ({}),
      });
      stage.dispatchEvent(new MouseEvent('click', { clientX: 195, bubbles: true }));
      expect(root.dataset.chromeHidden).toBe('true');
      expect(container.querySelector('.kr-header')?.getAttribute('aria-hidden')).toBe('true');
      expect((container.querySelector('.kr-header') as HTMLElement).inert).toBe(true);
      expect((container.querySelector('.kr-footer') as HTMLElement).inert).toBe(true);

      // Outside click dismissing Settings must not toggle chrome or turn page
      const settingsBtn = container.querySelector('.kr-settings-btn') as HTMLButtonElement;
      const popover = container.querySelector('.kr-settings-popover') as HTMLElement;
      settingsBtn.click();
      expect(popover.hidden).toBe(false);
      stage.dispatchEvent(new MouseEvent('click', { clientX: 20, bubbles: true }));
      expect(popover.hidden).toBe(true);
      expect(reader.getLocation().chapterId).toBe('ch-1');
      expect(root.dataset.chromeHidden).toBe('true');

      // Interactive link clicks and active text selection do not trigger stage tap
      const link = document.createElement('a');
      link.href = 'https://example.test';
      stage.append(link);
      link.dispatchEvent(new MouseEvent('click', { clientX: 195, bubbles: true }));
      expect(root.dataset.chromeHidden).toBe('true');
      link.remove();

      vi.spyOn(window, 'getSelection').mockReturnValue({
        isCollapsed: false,
        toString: () => 'selected',
      } as Selection);
      stage.dispatchEvent(new MouseEvent('click', { clientX: 195, bubbles: true }));
      expect(root.dataset.chromeHidden).toBe('true');
      vi.restoreAllMocks();
      vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        right: 390,
        top: 50,
        bottom: 780,
        width: 390,
        height: 730,
        x: 0,
        y: 50,
        toJSON: () => ({}),
      });

      // Mobile RTL left 15% edge tap advances to next chapter
      stage.dispatchEvent(new MouseEvent('click', { clientX: 20, bubbles: true }));
      await vi.waitFor(() => expect(reader.getLocation().chapterId).toBe('ch-2'));

      // Footer arrow buttons are present and wired
      (container.querySelector('.kr-footer-prev') as HTMLButtonElement).click();
      await vi.waitFor(() => expect(reader.getLocation().chapterId).toBe('ch-1'));

      reader.destroy();
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    }
  });

  it('inverts mobile edge taps for LTR books', async () => {
    const ltrTwoCh: BookManifest = {
      ...enManifest,
      chapters: [
        { id: 'ch-1', title: 'Chapter 1', src: 'https://example.test/en/ch1.html' },
        { id: 'ch-2', title: 'Chapter 2', src: 'https://example.test/en/ch2.html' },
      ],
    };
    const container = document.createElement('div');
    document.body.append(container);
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    try {
      const reader = await mountReader(container, {
        src: ltrTwoCh,
        storagePrefix: 'mob-ltr',
      });
      const stage = container.querySelector('.kr-stage') as HTMLElement;
      vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        right: 390,
        top: 50,
        bottom: 780,
        width: 390,
        height: 730,
        x: 0,
        y: 50,
        toJSON: () => ({}),
      });

      stage.dispatchEvent(new MouseEvent('click', { clientX: 370, bubbles: true }));
      await vi.waitFor(() => expect(reader.getLocation().chapterId).toBe('ch-2'));

      stage.dispatchEvent(new MouseEvent('click', { clientX: 20, bubbles: true }));
      await vi.waitFor(() => expect(reader.getLocation().chapterId).toBe('ch-1'));

      reader.destroy();
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    }
  });
});
