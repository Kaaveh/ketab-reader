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

  it('registers <ketab-reader> and exposes reader lifecycle', () => {
    registerCustomElement('ketab-reader');
    expect(customElements.get('ketab-reader')).toBe(KetabReaderElement);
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
});
