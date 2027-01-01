import { describe, expect, it, vi } from 'vitest';
import { ChapterLoader } from '../src/engine/loader';
import {
  SearchEngine,
  adaptSearchIndex,
  buildSnippetParts,
  findMatchRangeInDom,
  normalizeForSearch,
  normalizeWithOffsetMap,
  searchEntries,
} from '../src/engine/search';
import { faStrings } from '../src/locales';
import type { BookManifest, ChapterRef } from '../src/types';
import { createSearchPane } from '../src/ui/search-pane';

const chapters: ChapterRef[] = [
  { id: 'ch-1', title: 'فصل اول', src: 'ch1.html' },
  { id: 'ch-2', title: 'فصل دوم', src: 'sections/ch2.html' },
];

describe('search normalization', () => {
  it('folds Arabic yeh, kaf, ta marbuta, alef variants, tashkeel, ZWNJ, and Latin case', () => {
    expect(normalizeForSearch('كِتابِ يُسْرَى')).toBe('کتاب یسری');
    expect(normalizeForSearch('توجه‌آگاهی')).toBe('توجه اگاهی');
    expect(normalizeForSearch('أإآ مدرسة')).toBe('ااا مدرسه');
    expect(normalizeForSearch('Hello   World')).toBe('hello world');
    expect(normalizeForSearch('  توجه   آگاهی  ')).toBe('توجه اگاهی');
  });

  it('tracks original character offsets across stripped diacritics and ZWNJ', () => {
    const raw = 'كِتاب\u200cآزما';
    const mapped = normalizeWithOffsetMap(raw);
    expect(mapped.normalized).toBe('کتاب ازما');
    expect(mapped.starts.length).toBe(mapped.normalized.length);
    expect(mapped.ends.length).toBe(mapped.normalized.length);
    const spaceIdx = mapped.normalized.indexOf(' ');
    expect(raw.slice(mapped.starts[spaceIdx], mapped.ends[spaceIdx])).toBe('\u200c');
  });
});

describe('adaptSearchIndex', () => {
  it('maps Quarto native search.json entries by stripping #hash and matching chapter src', () => {
    const quarto = [
      {
        objectID: '1',
        href: './ch1.html#dawn',
        title: '',
        section: 'سپیده‌دم',
        text: 'متن مربوط به سپیده‌دم و آغاز سفر.',
        crumbs: ['بخش ۱', 'سپیده‌دم'],
      },
      {
        objectID: '2',
        href: 'https://example.test/book/sections/ch2.html#peak',
        title: 'قله',
        section: '',
        text: 'رسیدن به بالای کوه.',
        crumbs: ['فصل دوم'],
      },
      {
        objectID: '3',
        href: 'unknown.html',
        title: 'ناشناخته',
        text: 'باید نادیده گرفته شود.',
      },
    ];

    const adapted = adaptSearchIndex(quarto, chapters);
    expect(adapted).toHaveLength(2);
    expect(adapted[0]).toEqual({
      chapterId: 'ch-1',
      title: 'فصل اول',
      section: 'سپیده‌دم',
      text: 'متن مربوط به سپیده‌دم و آغاز سفر.',
      anchor: 'dawn',
    });
    expect(adapted[1]).toEqual({
      chapterId: 'ch-2',
      title: 'قله',
      section: 'فصل دوم',
      text: 'رسیدن به بالای کوه.',
      anchor: 'peak',
    });
  });

  it('accepts ketab-reader normalized schema entries directly', () => {
    const adapted = adaptSearchIndex(
      [{ chapterId: 'ch-1', title: 'آغاز', section: 'مقدمه', text: 'سلام دنیا', anchor: 'intro' }],
      chapters,
    );
    expect(adapted).toEqual([
      { chapterId: 'ch-1', title: 'آغاز', section: 'مقدمه', text: 'سلام دنیا', anchor: 'intro' },
    ]);
  });
});

describe('snippets, ranking, and DOM matching', () => {
  it('extracts ~120 char context snippet with <mark> hit parts matching Persian variants', () => {
    const text =
      'این یک متن آزمایشی بسیار طولانی است که برای بررسی برش خودکار خلاصه و پیدا کردن عبارت توجه‌آگاهی با نیم‌فاصله در میانه پاراگراف نوشته شده است.';
    const parts = buildSnippetParts(text, 'توجه آگاهی', 80);
    const hits = parts.filter((p) => p.hit).map((p) => p.text);
    expect(hits).toEqual(['توجه‌آگاهی']);
    const joined = parts.map((p) => p.text).join('');
    expect(joined.length).toBeLessThanOrEqual(90);
    expect(joined).toContain('توجه‌آگاهی');
  });

  it('ranks title matches above body matches and caps results at 50', () => {
    const entries = [
      ...Array.from({ length: 55 }, (_, i) => ({
        chapterId: 'ch-1',
        title: `بخش ${i}`,
        text: 'در متن این بخش کلمه کتاب آمده است.',
      })),
      { chapterId: 'ch-2', title: 'درباره كتاب', text: 'توضیح کوتاه.' },
    ];
    const results = searchEntries(entries, 'کتاب', 50);
    expect(results).toHaveLength(50);
    expect(results[0].entry.chapterId).toBe('ch-2');
  });

  it('finds a live DOM Range even when query omits ZWNJ and uses Arabic yeh/kaf', () => {
    const article = document.createElement('article');
    article.innerHTML = '<p>سلام، در اینجا <strong>توجه‌آگاهی</strong> و <em>کتاب</em> بررسی می‌شود.</p>';
    const range = findMatchRangeInDom(article, 'توجه آگاهي');
    expect(range).not.toBeNull();
    expect(range?.toString()).toBe('توجه‌آگاهی');
  });

  it('skips script/style nodes, separates block siblings, and starts at anchor element', () => {
    const article = document.createElement('article');
    article.innerHTML =
      '<style>.secret { color: red; }</style>' +
      '<script>const hidden = "secret";</script>' +
      '<p>کلمه تکراری</p>' +
      '<h2 id="sec-2">بخش دوم</h2><p>کلمه تکراری دوم</p>' +
      '<p>foo</p><p>bar</p>';

    expect(findMatchRangeInDom(article, 'secret')).toBeNull();
    expect(findMatchRangeInDom(article, 'ooba')).toBeNull();
    const crossBlock = findMatchRangeInDom(article, 'foo bar');
    expect(crossBlock).not.toBeNull();
    expect(crossBlock?.startContainer.textContent).toBe('foo');
    expect(crossBlock?.endContainer.textContent).toBe('bar');

    const anchorEl = article.querySelector('#sec-2');
    const anchored = findMatchRangeInDom(article, 'کلمه تکراری', anchorEl);
    expect(anchored).not.toBeNull();
    expect(anchored?.startContainer.parentElement?.textContent).toBe('کلمه تکراری دوم');
  });
});

describe('SearchEngine searchIndexUrl and error handling', () => {
  it('fetches Quarto searchIndexUrl, handles 404/malformed JSON/destroy, and avoids retrying on every keystroke', async () => {
    const manifest: BookManifest = {
      id: 'idx-book',
      title: 'Index Book',
      lang: 'fa',
      dir: 'rtl',
      chapters,
      toc: [],
      searchIndexUrl: 'search.json',
    };

    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify([{ href: 'ch1.html#intro', title: 'آغاز', section: '', text: 'متن اصلي كتاب.' }]),
        { status: 200 },
      ),
    );
    const okEngine = new SearchEngine({
      manifest,
      baseUrl: 'https://example.test/',
      loader: new ChapterLoader(manifest, 'https://example.test/', { fetchImpl: okFetch as unknown as typeof fetch }),
      fetchImpl: okFetch as unknown as typeof fetch,
    });
    await okEngine.ensureLoaded();
    expect(okEngine.isReady()).toBe(true);
    expect(okEngine.search('کتاب')[0]?.entry.anchor).toBe('intro');
    await okEngine.ensureLoaded();
    expect(okFetch).toHaveBeenCalledTimes(1);

    // 404 + search pane does not retry on every keystroke
    const failFetch = vi.fn(async () => new Response('missing', { status: 404 }));
    const failEngine = new SearchEngine({
      manifest,
      baseUrl: 'https://example.test/',
      loader: new ChapterLoader(manifest, 'https://example.test/', { fetchImpl: failFetch as unknown as typeof fetch }),
      fetchImpl: failFetch as unknown as typeof fetch,
    });
    const pane = createSearchPane({
      engine: failEngine,
      lang: 'fa',
      strings: faStrings,
      onSelectResult: vi.fn(),
    });
    const input = pane.el.querySelector('.kr-search-input') as HTMLInputElement;
    input.value = 'x';
    pane.ensureIndex(true);
    await vi.waitFor(() => {
      expect(failFetch).toHaveBeenCalledTimes(1);
      expect(failEngine.isLoading()).toBe(false);
    });
    input.value = 'a';
    input.dispatchEvent(new Event('input'));
    input.value = 'ab';
    input.dispatchEvent(new Event('input'));
    expect(failFetch).toHaveBeenCalledTimes(1);
    pane.destroy();

    // Malformed JSON rejects cleanly
    const badJsonFetch = vi.fn(async () => new Response('{not json', { status: 200 }));
    const badJsonEngine = new SearchEngine({
      manifest,
      baseUrl: 'https://example.test/',
      loader: new ChapterLoader(manifest, 'https://example.test/', { fetchImpl: badJsonFetch as unknown as typeof fetch }),
      fetchImpl: badJsonFetch as unknown as typeof fetch,
    });
    await expect(badJsonEngine.ensureLoaded()).rejects.toThrow();
    expect(badJsonEngine.isReady()).toBe(false);

    // destroy() mid-flight does not populate entries
    let resolveFetch!: (res: Response) => void;
    const pendingFetch = vi.fn(() => new Promise<Response>((r) => { resolveFetch = r; }));
    const dyingEngine = new SearchEngine({
      manifest,
      baseUrl: 'https://example.test/',
      loader: new ChapterLoader(manifest, 'https://example.test/', { fetchImpl: pendingFetch as unknown as typeof fetch }),
      fetchImpl: pendingFetch as unknown as typeof fetch,
    });
    const p = dyingEngine.ensureLoaded();
    dyingEngine.destroy();
    resolveFetch(new Response(JSON.stringify([{ href: 'ch1.html', text: 'late' }]), { status: 200 }));
    await p;
    expect(dyingEngine.isReady()).toBe(false);
    expect(dyingEngine.search('late')).toHaveLength(0);
  });
});

describe('SearchEngine lazy fallback', () => {
  it('fetches chapters sequentially and caches stripped plain text when searchIndexUrl is omitted', async () => {
    const manifest: BookManifest = {
      id: 'lazy-book',
      title: 'Lazy',
      lang: 'fa',
      dir: 'rtl',
      chapters,
      toc: [],
    };
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith('ch1.html')) {
        return new Response('<p>متن فصل اول درباره كتاب.</p>', { status: 200 });
      }
      if (url.endsWith('ch2.html')) {
        return new Response('<p>متن فصل دوم درباره نور.</p>', { status: 200 });
      }
      return new Response('missing', { status: 404 });
    });

    const loader = new ChapterLoader(manifest, 'https://example.test/', {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const engine = new SearchEngine({
      manifest,
      baseUrl: 'https://example.test/',
      loader,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await engine.ensureLoaded();
    expect(engine.isReady()).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(engine.search('کتاب')).toHaveLength(1);
    expect(engine.search('نور')).toHaveLength(1);
    // Repeated ensureLoaded reuses cached index without refetching.
    await engine.ensureLoaded();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
