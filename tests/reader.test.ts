import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KetabReaderElement, mountReader, registerCustomElement } from '../src/index';
import type { BookManifest, LocationState } from '../src/types';

const faManifest: BookManifest = {
  id: 'test-fa',
  title: 'کتاب آزمایشی',
  lang: 'fa',
  dir: 'rtl',
  chapters: [
    { id: 'ch-1', title: 'فصل ۱', src: 'https://example.test/fa/ch1.html' },
    { id: 'ch-2', title: 'فصل ۲', src: 'https://example.test/fa/ch2.html' },
  ],
  toc: [],
};

const chapters: Record<string, string> = {
  'https://example.test/fa/ch1.html': '<p>متن فصل اول برای آزمایش صفحه‌بندی و ناوبری.</p>',
  'https://example.test/fa/ch2.html': '<p>متن فصل دوم برای بررسی عبور بین فصل‌ها.</p>',
};

describe('mountReader integration', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body = chapters[url];
        if (!body) return new Response('not found', { status: 404 });
        return new Response(body, { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('restores saved localStorage position and lets initialLocation override it', async () => {
    const container = document.createElement('div');
    document.body.append(container);

    localStorage.setItem(
      'test-prefix:progress:test-fa',
      JSON.stringify({ chapterId: 'ch-2', anchorOffset: 5, percent: 80, updatedAt: 1 }),
    );

    const restored = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'test-prefix',
    });
    expect(restored.getLocation().chapterId).toBe('ch-2');
    restored.destroy();

    const overridden = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'test-prefix',
      initialLocation: { chapterId: 'ch-1', page: 0 },
    });
    expect(overridden.getLocation().chapterId).toBe('ch-1');
    overridden.destroy();
  });

  it('steps across chapters, updates localized counter, and fires debounced onLocationChange', async () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const seen: LocationState[] = [];

    const reader = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'step-test',
      onLocationChange: (loc) => seen.push(loc),
    });

    expect(container.querySelector('.kr-counter')?.textContent).toBe('۱ از ۲');
    await reader.nextPage();
    expect(reader.getLocation().chapterId).toBe('ch-2');
    expect(container.querySelector('.kr-counter')?.textContent).toBe('۲ از ۲');

    vi.advanceTimersByTime(200);
    expect(seen.at(-1)?.chapterId).toBe('ch-2');

    await reader.prevPage();
    expect(reader.getLocation().chapterId).toBe('ch-1');
    reader.destroy();
  });

  it('shows seekbar tooltip on input and jumps on change', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const reader = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'seek-test',
    });

    const seek = container.querySelector('.kr-seekbar') as HTMLInputElement;
    const tooltip = container.querySelector('.kr-seek-tooltip') as HTMLElement;
    seek.value = '100';
    seek.dispatchEvent(new Event('input'));
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toContain('فصل ۲');

    seek.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(tooltip.hidden).toBe(true);
      expect(reader.getLocation().chapterId).toBe('ch-2');
    });
    reader.destroy();
  });

  it('registers <ketab-reader> and handles connect, ready, error, and disconnect', async () => {
    registerCustomElement('ketab-reader');
    expect(customElements.get('ketab-reader')).toBe(KetabReaderElement);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === 'https://example.test/fa/book.json') {
          return new Response(JSON.stringify(faManifest), { status: 200 });
        }
        const body = chapters[url];
        return body ? new Response(body, { status: 200 }) : new Response('no', { status: 404 });
      }),
    );

    const el = document.createElement('ketab-reader') as KetabReaderElement;
    const readyPromise = new Promise<CustomEvent>((resolve) =>
      el.addEventListener('ketab-ready', (e) => resolve(e as CustomEvent), { once: true }),
    );
    el.setAttribute('src', 'https://example.test/fa/book.json');
    el.setAttribute('storage-prefix', 'ce-test');
    document.body.append(el);
    await readyPromise;
    expect(el.reader).not.toBeNull();
    expect(el.querySelector('.kr-root')).not.toBeNull();

    const errorPromise = new Promise<CustomEvent>((resolve) =>
      el.addEventListener('ketab-error', (e) => resolve(e as CustomEvent), { once: true }),
    );
    el.setAttribute('src', 'https://example.test/missing/book.json');
    await errorPromise;
    expect(el.reader).toBeNull();

    el.remove();
    expect(el.reader).toBeNull();
  });

  it('does not overwrite saved localStorage progress on ResizeObserver before initial load completes', async () => {
    const callbacks: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: ResizeObserverCallback) {
          callbacks.push(cb);
        }
        observe() {}
        disconnect() {}
      },
    );

    let resolveFetch!: (res: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      })),
    );

    const key = 'ro-test:progress:test-fa';
    const saved = { chapterId: 'ch-2', anchorOffset: 12, percent: 60, updatedAt: 42 };
    localStorage.setItem(key, JSON.stringify(saved));

    const container = document.createElement('div');
    document.body.append(container);
    const seen: LocationState[] = [];
    const mountPromise = mountReader(container, {
      src: faManifest,
      storagePrefix: 'ro-test',
      onLocationChange: (loc) => seen.push(loc),
    });

    await vi.waitFor(() => expect(callbacks.length).toBeGreaterThan(0));
    callbacks[0]([], {} as ResizeObserver);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(saved);
    expect(seen).toHaveLength(0);

    resolveFetch(new Response(chapters['https://example.test/fa/ch2.html'], { status: 200 }));
    const reader = await mountPromise;
    expect(reader.getLocation().chapterId).toBe('ch-2');
    reader.destroy();
  });

  it('clamps settings, honors defaultTheme vs saved theme, and survives NaN page param', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const first = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'settings-test',
      defaultTheme: 'cream',
      initialLocation: { chapterId: 'ch-1', page: Number.NaN },
    });
    expect(first.getLocation().pageInChapter).toBe(0);
    expect(first.getSettings().theme).toBe('cream');

    first.updateSettings({ theme: 'black', fontSize: 99, lineHeight: 0.5 });
    expect(first.getSettings()).toMatchObject({ theme: 'black', fontSize: 30, lineHeight: 1.3 });
    first.destroy();

    const second = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'settings-test',
      defaultTheme: 'cream',
    });
    expect(second.getSettings().theme).toBe('black');
    second.destroy();
  });

  it('shows inline retry error when chapter fetch fails', async () => {
    let fail = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (fail) return new Response('err', { status: 500 });
        return new Response('<p>Recovered</p>', { status: 200 });
      }),
    );

    const container = document.createElement('div');
    document.body.append(container);
    const reader = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'err-test',
    });

    const status = container.querySelector('.kr-status') as HTMLElement;
    expect(status.hidden).toBe(false);

    fail = false;
    (container.querySelector('.kr-retry-btn') as HTMLButtonElement).click();
    await vi.waitFor(() => {
      expect(status.hidden).toBe(true);
      expect(container.querySelector('.kr-content')?.textContent).toContain('Recovered');
    });
    reader.destroy();
  });

  it('opens unified drawer, shows empty notes placeholder, and persists dog-ear bookmarks', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const reader = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'drawer-test',
    });

    const tocBtn = container.querySelector('.kr-toc-btn') as HTMLButtonElement;
    expect(tocBtn.disabled).toBe(false);
    tocBtn.click();
    const drawer = container.querySelector('.kr-drawer') as HTMLElement;
    expect(drawer.hidden).toBe(false);

    (drawer.querySelector('[data-drawer-tab="notes"]') as HTMLButtonElement).click();
    expect(drawer.querySelector('.kr-notes-pane')?.textContent).toContain('هنوز یادداشتی ثبت نشده است');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(drawer.hidden).toBe(true);

    const dogEar = container.querySelector('.kr-bookmark-btn') as HTMLButtonElement;
    expect(dogEar.getAttribute('aria-pressed')).toBe('false');
    dogEar.click();
    expect(dogEar.getAttribute('aria-pressed')).toBe('true');

    tocBtn.click();
    (drawer.querySelector('[data-drawer-tab="bookmarks"]') as HTMLButtonElement).click();
    expect(drawer.querySelector('.kr-bookmark-item')).not.toBeNull();
    reader.destroy();

    const reloaded = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'drawer-test',
    });
    expect(
      container.querySelector('.kr-bookmark-btn')?.getAttribute('aria-pressed'),
    ).toBe('true');
    reloaded.destroy();
  });

  it('searches via lazy chapter fallback, renders mark snippet, and jumps to matched chapter', async () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.append(container);
    const reader = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'search-int-test',
    });

    (container.querySelector('.kr-search-btn') as HTMLButtonElement).click();
    const input = container.querySelector('.kr-search-input') as HTMLInputElement;
    input.value = 'عبور';
    input.dispatchEvent(new Event('input'));

    await vi.advanceTimersByTimeAsync(250);
    await vi.waitFor(() => {
      const mark = container.querySelector('.kr-search-snippet mark');
      expect(mark?.textContent).toBe('عبور');
    });

    (container.querySelector('.kr-search-row') as HTMLButtonElement).click();
    await vi.waitFor(() => {
      expect(reader.getLocation().chapterId).toBe('ch-2');
    });
    expect((container.querySelector('.kr-drawer') as HTMLElement).hidden).toBe(true);
    reader.destroy();
  });

  it('intercepts a[data-kr-chapter] clicks for in-reader navigation and ignores modified clicks, selections, or unknown chapters', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === 'https://example.test/fa/ch1.html') {
          return new Response(
            '<p><a href="https://example.test/other" data-kr-chapter="ch-2" data-kr-anchor="sec-1">رجوع به فصل ۲</a> <a href="https://example.test/missing" data-kr-chapter="ch-missing">فصل نامعلوم</a> <a href="#fn1" role="doc-noteref" data-kr-chapter="ch-2">پانویس</a></p><aside id="fn1">متن پانویس</aside>',
            { status: 200 },
          );
        }
        if (url === 'https://example.test/fa/ch2.html') {
          return new Response('<p id="sec-1">بخش اول فصل دوم</p>', { status: 200 });
        }
        return new Response('not found', { status: 404 });
      }),
    );

    const container = document.createElement('div');
    document.body.append(container);
    const reader = await mountReader(container, {
      src: faManifest,
      storagePrefix: 'chapter-link-test',
    });

    const link = container.querySelector('a[data-kr-chapter="ch-2"]:not([role])') as HTMLAnchorElement;
    const unknownLink = container.querySelector('a[data-kr-chapter="ch-missing"]') as HTMLAnchorElement;
    const footnoteLink = container.querySelector('a[role="doc-noteref"]') as HTMLAnchorElement;
    expect(link).not.toBeNull();

    const modifiedClick = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      metaKey: true,
    });
    link.dispatchEvent(modifiedClick);
    expect(modifiedClick.defaultPrevented).toBe(false);
    expect(reader.getLocation().chapterId).toBe('ch-1');

    const middleClick = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 1,
    });
    link.dispatchEvent(middleClick);
    expect(middleClick.defaultPrevented).toBe(false);
    expect(reader.getLocation().chapterId).toBe('ch-1');

    const selSpy = vi.spyOn(globalThis, 'getSelection').mockReturnValue({
      isCollapsed: false,
      toString: () => 'متن',
    } as Selection);
    const selectedClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(selectedClick);
    expect(selectedClick.defaultPrevented).toBe(false);
    expect(reader.getLocation().chapterId).toBe('ch-1');
    selSpy.mockRestore();

    const unknownClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    unknownLink.dispatchEvent(unknownClick);
    expect(unknownClick.defaultPrevented).toBe(false);
    expect(reader.getLocation().chapterId).toBe('ch-1');

    const fnClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    footnoteLink.dispatchEvent(fnClick);
    expect(fnClick.defaultPrevented).toBe(true);
    expect(reader.getLocation().chapterId).toBe('ch-1');
    expect((container.querySelector('.kr-footnote-popover') as HTMLElement).hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect((container.querySelector('.kr-footnote-popover') as HTMLElement).hidden).toBe(true);

    const normalClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(normalClick);
    expect(normalClick.defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      expect(reader.getLocation().chapterId).toBe('ch-2');
    });
    expect(document.activeElement).toBe(container.querySelector('.kr-root'));
    reader.destroy();
  });
});
