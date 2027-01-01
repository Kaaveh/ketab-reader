import type { BookManifest, ChapterRef, Direction } from '../types';

export interface LoaderOptions {
  sanitizeHtml?: (html: string) => string;
  fetchImpl?: typeof fetch;
}

const SKIP_URL_SCHEME = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

function isValidDirection(value: unknown): value is Direction {
  return value === 'rtl' || value === 'ltr';
}

export function validateManifest(raw: unknown): BookManifest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid book manifest: expected an object.');
  }
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== 'string' || !m.id.trim()) {
    throw new Error('Invalid book manifest: missing non-empty string "id".');
  }
  if (typeof m.title !== 'string' || !m.title.trim()) {
    throw new Error('Invalid book manifest: missing non-empty string "title".');
  }
  if (typeof m.lang !== 'string' || !m.lang.trim()) {
    throw new Error('Invalid book manifest: missing non-empty string "lang".');
  }
  if (!isValidDirection(m.dir)) {
    throw new Error('Invalid book manifest: "dir" must be "rtl" or "ltr".');
  }
  if (!Array.isArray(m.chapters) || m.chapters.length === 0) {
    throw new Error('Invalid book manifest: "chapters" must be a non-empty array.');
  }

  const seenIds = new Set<string>();
  for (let i = 0; i < m.chapters.length; i++) {
    const ch = m.chapters[i] as Record<string, unknown> | null;
    if (!ch || typeof ch !== 'object') {
      throw new Error(`Invalid book manifest: chapter at index ${i} must be an object.`);
    }
    if (typeof ch.id !== 'string' || !ch.id.trim()) {
      throw new Error(`Invalid book manifest: chapter at index ${i} missing "id".`);
    }
    if (seenIds.has(ch.id)) {
      throw new Error(`Invalid book manifest: duplicate chapter id "${ch.id}".`);
    }
    seenIds.add(ch.id);
    if (typeof ch.title !== 'string') {
      throw new Error(`Invalid book manifest: chapter "${ch.id}" missing string "title".`);
    }
    if (typeof ch.src !== 'string' || !ch.src.trim()) {
      throw new Error(`Invalid book manifest: chapter "${ch.id}" missing "src".`);
    }
    if (
      ch.weight !== undefined &&
      (typeof ch.weight !== 'number' || !Number.isFinite(ch.weight) || ch.weight <= 0)
    ) {
      throw new Error(
        `Invalid book manifest: chapter "${ch.id}" has invalid "weight" (expected positive number).`,
      );
    }
  }

  if (!Array.isArray(m.toc)) {
    throw new Error('Invalid book manifest: "toc" must be an array.');
  }

  return m as unknown as BookManifest;
}

export function resolveUrl(src: string, baseUrl?: string): string {
  if (SKIP_URL_SCHEME.test(src)) return src;
  const fallbackBase =
    baseUrl ??
    (typeof globalThis.location !== 'undefined' ? globalThis.location.href : undefined);
  if (!fallbackBase) return src;
  try {
    return new URL(src, fallbackBase).toString();
  } catch {
    return src;
  }
}

export function resolveChapterUrls(html: string, chapterUrl: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const attrs = ['src', 'poster', 'href'] as const;
  for (const attr of attrs) {
    const nodes = doc.querySelectorAll(`[${attr}]`);
    for (const el of nodes) {
      const value = el.getAttribute(attr);
      if (!value || SKIP_URL_SCHEME.test(value.trim())) continue;
      el.setAttribute(attr, resolveUrl(value.trim(), chapterUrl));
    }
  }
  const srcsetNodes = doc.querySelectorAll('[srcset]');
  for (const el of srcsetNodes) {
    const raw = el.getAttribute('srcset');
    if (!raw) continue;
    const rewritten = raw
      .split(',')
      .map((entry) => {
        const trimmed = entry.trim();
        if (!trimmed) return '';
        const spaceIdx = trimmed.search(/\s/);
        if (spaceIdx === -1) return resolveUrl(trimmed, chapterUrl);
        const urlPart = trimmed.slice(0, spaceIdx);
        const descriptor = trimmed.slice(spaceIdx);
        return `${resolveUrl(urlPart, chapterUrl)}${descriptor}`;
      })
      .filter(Boolean)
      .join(', ');
    el.setAttribute('srcset', rewritten);
  }
  return doc.body.innerHTML;
}

export async function loadManifest(
  src: string | BookManifest,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ manifest: BookManifest; baseUrl?: string }> {
  if (typeof src !== 'string') {
    const manifest = validateManifest(src);
    const baseUrl =
      typeof globalThis.location !== 'undefined' ? globalThis.location.href : undefined;
    return { manifest, baseUrl };
  }

  const manifestUrl = resolveUrl(src);
  const res = await fetchImpl(manifestUrl);
  if (!res.ok) {
    throw new Error(`Failed to load book manifest (${res.status} ${res.statusText}): ${manifestUrl}`);
  }
  let parsed: unknown;
  try {
    parsed = await res.json();
  } catch (err) {
    throw new Error(
      `Malformed book manifest JSON at ${manifestUrl}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return {
    manifest: validateManifest(parsed),
    baseUrl: manifestUrl,
  };
}

export class ChapterLoader {
  readonly manifest: BookManifest;
  readonly baseUrl?: string;
  private readonly cache = new Map<string, string>();
  private readonly inflight = new Map<string, Promise<string>>();
  private readonly sanitizeHtml?: (html: string) => string;
  private readonly fetchImpl: typeof fetch;
  private prefetchTimer: ReturnType<typeof setTimeout> | null = null;
  private prefetchIdleId: number | null = null;

  constructor(manifest: BookManifest, baseUrl?: string, options: LoaderOptions = {}) {
    this.manifest = manifest;
    this.baseUrl = baseUrl;
    this.sanitizeHtml = options.sanitizeHtml;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  getChapterIndex(chapterId: string): number {
    return this.manifest.chapters.findIndex((c) => c.id === chapterId);
  }

  resolveChapterUrl(chapter: ChapterRef): string {
    return resolveUrl(chapter.src, this.baseUrl);
  }

  getCached(chapter: ChapterRef): string | undefined {
    return this.cache.get(this.resolveChapterUrl(chapter));
  }

  async loadChapter(chapter: ChapterRef): Promise<string> {
    const url = this.resolveChapterUrl(chapter);
    const cached = this.cache.get(url);
    if (cached !== undefined) return cached;

    const pending = this.inflight.get(url);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const doFetch = this.fetchImpl;
        const res = await doFetch(url);
        if (!res.ok) {
          throw new Error(`Failed to load chapter "${chapter.id}" (${res.status})`);
        }
        const rawHtml = await res.text();
        const resolvedHtml = resolveChapterUrls(rawHtml, url);
        const finalHtml = this.sanitizeHtml ? this.sanitizeHtml(resolvedHtml) : resolvedHtml;
        this.cache.set(url, finalHtml);
        return finalHtml;
      } finally {
        this.inflight.delete(url);
      }
    })();

    this.inflight.set(url, promise);
    return promise;
  }

  prefetchAdjacent(chapterIndex: number): void {
    this.cancelPendingPrefetch();
    const targets = [chapterIndex + 1, chapterIndex - 1]
      .filter((i) => i >= 0 && i < this.manifest.chapters.length)
      .map((i) => this.manifest.chapters[i]);

    const run = () => {
      this.prefetchTimer = null;
      this.prefetchIdleId = null;
      for (const ch of targets) {
        if (!this.getCached(ch)) {
          void this.loadChapter(ch).catch(() => {
            // Prefetch is best-effort; errors surface on explicit navigation.
          });
        }
      }
    };

    if (typeof globalThis.requestIdleCallback === 'function') {
      this.prefetchIdleId = globalThis.requestIdleCallback(run);
    } else {
      this.prefetchTimer = setTimeout(run, 200);
    }
  }

  cancelPendingPrefetch(): void {
    if (this.prefetchIdleId !== null && typeof globalThis.cancelIdleCallback === 'function') {
      globalThis.cancelIdleCallback(this.prefetchIdleId);
      this.prefetchIdleId = null;
    }
    if (this.prefetchTimer !== null) {
      clearTimeout(this.prefetchTimer);
      this.prefetchTimer = null;
    }
  }
}
