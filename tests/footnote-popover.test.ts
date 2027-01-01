import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountReader } from '../src/index';
import type { BookManifest } from '../src/types';
import {
  extractFootnoteHtml,
  findFootnoteLink,
  findFootnoteTarget,
} from '../src/ui/footnote-popover';

const chapterHtml = `
  <p>متن با پانویس پاندوک <a href="#fn1" class="footnote-ref" id="fnref1" role="doc-noteref"><sup>1</sup></a> و
     پانویس سفارشی <a href="#n2-2"><sup>۲</sup></a> و
     لینک عادی <a href="#sec-2">بخش دوم</a> و
     پانویس غایب <a href="#fn-missing" class="footnote-ref"><sup>3</sup></a>.</p>
  <h2 id="sec-2">بخش دوم</h2>
  <p id="n2-2">توضیح سفارشی از کتاب لینجی لو.<a href="#n2-2-ref" class="footnote-back">↩︎</a></p>
  <section class="footnotes">
    <ol>
      <li id="fn1"><p>توضیح پانویس اول. <a href="#fnref1" class="footnote-back" role="doc-backlink">↩︎</a></p></li>
    </ol>
  </section>
`;

const manifest: BookManifest = {
  id: 'fn-book',
  title: 'کتاب پانویس',
  lang: 'fa',
  dir: 'rtl',
  chapters: [{ id: 'ch-1', title: 'فصل ۱', src: 'https://example.test/fn/ch1.html' }],
  toc: [],
};

describe('footnote helpers', () => {
  it('matches Pandoc/Quarto and custom #nX-Y superscript links but ignores normal anchors', () => {
    const host = document.createElement('div');
    host.innerHTML = chapterHtml;

    const pandoc = host.querySelector('a.footnote-ref') as HTMLAnchorElement;
    const custom = host.querySelector('a[href="#n2-2"]') as HTMLAnchorElement;
    const normal = host.querySelector('a[href="#sec-2"]') as HTMLAnchorElement;

    expect(findFootnoteLink(pandoc.firstChild, host)).toBe(pandoc);
    expect(findFootnoteLink(custom.firstChild, host)).toBe(custom);
    expect(findFootnoteLink(normal, host)).toBeNull();

    expect(findFootnoteTarget(host, pandoc)?.id).toBe('fn1');
    expect(findFootnoteTarget(host, custom)?.id).toBe('n2-2');
  });

  it('strips backlink arrows and applies sanitizer hook', () => {
    const host = document.createElement('div');
    host.innerHTML = chapterHtml;
    const fn1 = host.querySelector('#fn1') as Element;
    const cleaned = extractFootnoteHtml(fn1);
    expect(cleaned).toContain('توضیح پانویس اول.');
    expect(cleaned).not.toContain('↩');
    expect(cleaned).not.toContain('footnote-back');

    const sanitized = extractFootnoteHtml(fn1, (html) => html.replace('اول', 'اصلاح‌شده'));
    expect(sanitized).toContain('اصلاح‌شده');
  });

  it('resolves empty inline anchor targets (<a id="n2-2"></a>) to their containing paragraph', () => {
    const host = document.createElement('div');
    host.innerHTML = `
      <p>متن <a href="#n2-2"><sup>۲</sup></a></p>
      <p><a id="n2-2"></a>۲. متن پاورقی لین‌چی لو. <a href="#m2-2">↩︎</a></p>
    `;
    const link = host.querySelector('a[href="#n2-2"]') as HTMLAnchorElement;
    const target = findFootnoteTarget(host, link);
    expect(target?.tagName).toBe('P');
    const html = extractFootnoteHtml(target!);
    expect(html).toContain('متن پاورقی لین‌چی لو.');
    expect(html).not.toContain('↩');
  });
});

describe('footnote popover integration', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(chapterHtml, { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('opens on both Pandoc and custom #n2-2 links, falls back when missing, and restores focus on Escape', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const reader = await mountReader(container, {
      src: manifest,
      storagePrefix: 'fn-test',
    });

    const popover = container.querySelector('.kr-footnote-popover') as HTMLElement;
    const body = container.querySelector('.kr-footnote-body') as HTMLElement;
    const pandoc = container.querySelector('a.footnote-ref') as HTMLAnchorElement;
    const custom = container.querySelector('a[href="#n2-2"]') as HTMLAnchorElement;
    const missing = container.querySelector('a[href="#fn-missing"]') as HTMLAnchorElement;

    // Pandoc footnote opens
    const pandocEvt = new MouseEvent('click', { bubbles: true, cancelable: true });
    pandoc.dispatchEvent(pandocEvt);
    expect(pandocEvt.defaultPrevented).toBe(true);
    expect(popover.hidden).toBe(false);
    expect(body.textContent).toContain('توضیح پانویس اول.');
    expect(body.textContent).not.toContain('↩');

    // Escape closes and returns focus to trigger
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(popover.hidden).toBe(true);
    expect(document.activeElement).toBe(pandoc);

    // Custom linji-lu #n2-2 footnote opens
    const customEvt = new MouseEvent('click', { bubbles: true, cancelable: true });
    custom.querySelector('sup')!.dispatchEvent(customEvt);
    expect(customEvt.defaultPrevented).toBe(true);
    expect(popover.hidden).toBe(false);
    expect(body.textContent).toContain('توضیح سفارشی از کتاب لینجی لو.');
    expect(body.textContent).not.toContain('↩');

    // Close before testing missing footnote fallback
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(popover.hidden).toBe(true);

    // Missing footnote falls back gracefully without preventing default navigation
    const missingEvt = new MouseEvent('click', { bubbles: true, cancelable: true });
    missing.dispatchEvent(missingEvt);
    expect(missingEvt.defaultPrevented).toBe(false);

    // Outside click dismisses footnote popover and consumes the event (does not toggle chrome)
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
    try {
      const root = container.querySelector('.kr-root') as HTMLElement;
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
      pandoc.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      expect(popover.hidden).toBe(false);
      stage.dispatchEvent(new MouseEvent('click', { clientX: 195, bubbles: true, cancelable: true }));
      expect(popover.hidden).toBe(true);
      expect(root.dataset.chromeHidden).not.toBe('true');
    } finally {
      Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    }

    reader.destroy();
  });
});
