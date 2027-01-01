import { describe, expect, it, vi } from 'vitest';
import {
  ChapterLoader,
  loadManifest,
  resolveChapterUrls,
  resolveUrl,
  validateManifest,
} from '../src/engine/loader';
import type { BookManifest } from '../src/types';

const validManifest: BookManifest = {
  id: 'sample',
  title: 'Sample',
  lang: 'en',
  dir: 'ltr',
  chapters: [
    { id: 'c1', title: 'Ch 1', src: 'ch1.html' },
    { id: 'c2', title: 'Ch 2', src: 'ch2.html' },
  ],
  toc: [],
};

describe('loader', () => {
  it('validates manifest structure and rejects malformed manifests', () => {
    expect(validateManifest(validManifest)).toEqual(validManifest);
    expect(() => validateManifest(null)).toThrow(/object/);
    expect(() => validateManifest({ ...validManifest, dir: 'up' })).toThrow(/dir/);
    expect(() => validateManifest({ ...validManifest, chapters: [] })).toThrow(/non-empty/);
    expect(() =>
      validateManifest({
        ...validManifest,
        chapters: [
          { id: 'dup', title: 'A', src: 'a.html' },
          { id: 'dup', title: 'B', src: 'b.html' },
        ],
      }),
    ).toThrow(/duplicate/i);
    expect(() =>
      validateManifest({
        ...validManifest,
        chapters: [{ id: 'c1', title: 'A', src: 'a.html', weight: -1 }],
      }),
    ).toThrow(/weight/);
  });

  it('resolves relative URLs and leaves special schemes intact', () => {
    expect(resolveUrl('ch1.html', 'https://example.com/books/demo/book.json')).toBe(
      'https://example.com/books/demo/ch1.html',
    );
    expect(resolveUrl('#sec-1', 'https://example.com/books/demo/book.json')).toBe('#sec-1');
    expect(resolveUrl('data:text/plain,hi', 'https://example.com/books/demo/book.json')).toBe(
      'data:text/plain,hi',
    );
  });

  it('rewrites relative asset URLs inside chapter HTML', () => {
    const html =
      '<img src="img/pic.png" srcset="img/a.png 1x, img/b.png 2x"><a href="#note1">n</a><a href="ch2.html">next</a>';
    const out = resolveChapterUrls(html, 'https://example.com/book/ch1.html');
    expect(out).toContain('src="https://example.com/book/img/pic.png"');
    expect(out).toContain('https://example.com/book/img/a.png 1x');
    expect(out).toContain('https://example.com/book/img/b.png 2x');
    expect(out).toContain('href="#note1"');
    expect(out).toContain('href="https://example.com/book/ch2.html"');
  });

  it('caches and deduplicates chapter fetches and invokes sanitizeHtml', async () => {
    const fetchMock = vi.fn(async () => new Response('<p>Hello</p>', { status: 200 }));
    const sanitize = vi.fn((html: string) => html.replace('Hello', 'Clean'));
    const loader = new ChapterLoader(validManifest, 'https://example.com/book/book.json', {
      fetchImpl: fetchMock as unknown as typeof fetch,
      sanitizeHtml: sanitize,
    });

    const [a, b] = await Promise.all([
      loader.loadChapter(validManifest.chapters[0]),
      loader.loadChapter(validManifest.chapters[0]),
    ]);
    const c = await loader.loadChapter(validManifest.chapters[0]);

    expect(a).toBe('<p>Clean</p>');
    expect(b).toBe('<p>Clean</p>');
    expect(c).toBe('<p>Clean</p>');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sanitize).toHaveBeenCalledTimes(1);
  });

  it('throws descriptive error on malformed remote manifest JSON', async () => {
    const fetchMock = vi.fn(async () => new Response('{bad', { status: 200 }));
    await expect(
      loadManifest('https://example.com/book.json', fetchMock as unknown as typeof fetch),
    ).rejects.toThrow(/Malformed book manifest JSON/);
  });

  it('does not bind `this` to ChapterLoader when calling fetchImpl', async () => {
    const seenThis: unknown[] = [];
    const fetchWithThisCheck = function (this: unknown) {
      seenThis.push(this);
      return Promise.resolve(new Response('<p>OK</p>', { status: 200 }));
    };
    const loader = new ChapterLoader(validManifest, 'https://example.com/book/book.json', {
      fetchImpl: fetchWithThisCheck as unknown as typeof fetch,
    });
    await loader.loadChapter(validManifest.chapters[0]);
    expect(seenThis[0]).not.toBe(loader);
  });
});
