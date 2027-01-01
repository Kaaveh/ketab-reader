import type { BookManifest, ChapterRef } from '../types';
import type { ChapterLoader } from './loader';
import { resolveUrl } from './loader';

export interface SearchEntry {
  chapterId: string;
  title: string;
  section?: string;
  text: string;
  anchor?: string;
}

interface NormalizedSearchEntry {
  entry: SearchEntry;
  normTitle: string;
  normSection: string;
  normText: string;
  combined: string;
}

export interface SnippetPart {
  text: string;
  hit: boolean;
}

export interface SearchResult {
  entry: SearchEntry;
  score: number;
  snippet: SnippetPart[];
}

export interface OffsetMappedText {
  normalized: string;
  starts: number[];
  ends: number[];
}

const CHAR_FOLD_MAP: Record<string, string> = {
  '\u064A': '\u06CC', // Arabic Yeh ي -> Persian ی
  '\u0649': '\u06CC', // Alef Maksura ى -> Persian ی
  '\u0643': '\u06A9', // Arabic Kaf ك -> Persian ک
  '\u0629': '\u0647', // Ta Marbuta ة -> ه
  '\u0623': '\u0627', // Alef with Hamza above أ -> ا
  '\u0625': '\u0627', // Alef with Hamza below إ -> ا
  '\u0622': '\u0627', // Alef with Madda آ -> ا
};

const DIACRITIC_RE = /[\u064B-\u065F\u0670]/;
const DIACRITIC_GLOBAL_RE = /[\u064B-\u065F\u0670]/g;
const SPACE_LIKE_RE = /[\s\u200C]/;
const SPACE_LIKE_GLOBAL_RE = /[\s\u200C]+/g;
const FOLD_GLOBAL_RE = /[\u064A\u0649\u0643\u0629\u0623\u0625\u0622]/g;

export function normalizeWithOffsetMap(text: string): OffsetMappedText {
  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let pendingSpaceStart = -1;
  let pendingSpaceEnd = -1;

  for (let i = 0; i < text.length; i++) {
    const raw = text[i];
    if (DIACRITIC_RE.test(raw)) {
      continue;
    }
    if (SPACE_LIKE_RE.test(raw)) {
      if (normalized.length > 0) {
        if (pendingSpaceStart === -1) pendingSpaceStart = i;
        pendingSpaceEnd = i + 1;
      }
      continue;
    }
    if (pendingSpaceStart !== -1) {
      normalized += ' ';
      starts.push(pendingSpaceStart);
      ends.push(pendingSpaceEnd);
      pendingSpaceStart = -1;
      pendingSpaceEnd = -1;
    }
    const folded = (CHAR_FOLD_MAP[raw] ?? raw).toLowerCase();
    for (let j = 0; j < folded.length; j++) {
      normalized += folded[j];
      starts.push(i);
      ends.push(i + 1);
    }
  }

  return { normalized, starts, ends };
}

export function normalizeForSearch(text: string): string {
  return text
    .replace(DIACRITIC_GLOBAL_RE, '')
    .replace(FOLD_GLOBAL_RE, (ch) => CHAR_FOLD_MAP[ch] ?? ch)
    .replace(SPACE_LIKE_GLOBAL_RE, ' ')
    .trim()
    .toLowerCase();
}

function toNormalizedEntry(entry: SearchEntry): NormalizedSearchEntry {
  const normTitle = normalizeForSearch(entry.title);
  const normSection = normalizeForSearch(entry.section ?? '');
  const normText = normalizeForSearch(entry.text);
  return {
    entry,
    normTitle,
    normSection,
    normText,
    combined: `${normTitle} ${normSection} ${normText}`,
  };
}

function splitQueryTerms(normalizedQuery: string): string[] {
  if (!normalizedQuery) return [];
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const part of normalizedQuery.split(' ')) {
    if (part && !seen.has(part)) {
      seen.add(part);
      terms.push(part);
    }
  }
  return terms;
}

function stripUrlPath(raw: string): { path: string; anchor?: string } {
  const hashIdx = raw.indexOf('#');
  const withoutHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
  const rawAnchor = hashIdx >= 0 ? raw.slice(hashIdx + 1) : '';
  const queryIdx = withoutHash.indexOf('?');
  const pathPart = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;

  let decodedPath = pathPart;
  let decodedAnchor = rawAnchor;
  try {
    decodedPath = decodeURIComponent(pathPart);
  } catch {
    // Keep raw path when percent-encoding is invalid.
  }
  try {
    decodedAnchor = rawAnchor ? decodeURIComponent(rawAnchor) : '';
  } catch {
    // Keep raw anchor.
  }

  const normalizedPath = decodedPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  return {
    path: normalizedPath,
    anchor: decodedAnchor || undefined,
  };
}

function basename(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx >= 0 ? path.slice(idx + 1) : path;
}

function matchChapterByHref(
  href: string,
  chapters: readonly ChapterRef[],
): { chapter: ChapterRef; anchor?: string } | null {
  const { path: hrefPath, anchor } = stripUrlPath(href);
  if (!hrefPath) return null;

  for (const ch of chapters) {
    const chPath = stripUrlPath(ch.src).path;
    if (chPath === hrefPath) return { chapter: ch, anchor };
  }
  for (const ch of chapters) {
    const chPath = stripUrlPath(ch.src).path;
    if (hrefPath.endsWith(`/${chPath}`) || chPath.endsWith(`/${hrefPath}`)) {
      return { chapter: ch, anchor };
    }
  }
  const hrefBase = basename(hrefPath);
  const baseMatches = chapters.filter((ch) => basename(stripUrlPath(ch.src).path) === hrefBase);
  if (baseMatches.length === 1) {
    return { chapter: baseMatches[0], anchor };
  }
  return null;
}

export function adaptSearchIndex(
  raw: unknown,
  chapters: readonly ChapterRef[],
): SearchEntry[] {
  if (!Array.isArray(raw)) return [];
  const chapterById = new Map<string, ChapterRef>();
  for (const ch of chapters) chapterById.set(ch.id, ch);

  const entries: SearchEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    // ketab-reader normalized schema
    if (typeof obj.chapterId === 'string' && chapterById.has(obj.chapterId)) {
      const ch = chapterById.get(obj.chapterId)!;
      const text = typeof obj.text === 'string' ? obj.text : '';
      const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : ch.title;
      const section =
        typeof obj.section === 'string' && obj.section.trim() ? obj.section.trim() : undefined;
      const anchor =
        typeof obj.anchor === 'string' && obj.anchor.trim() ? obj.anchor.trim() : undefined;
      entries.push({ chapterId: ch.id, title, section, text, anchor });
      continue;
    }

    // Quarto native search.json schema
    if (typeof obj.href === 'string') {
      const match = matchChapterByHref(obj.href, chapters);
      if (!match) continue;
      const { chapter, anchor } = match;
      const crumbs = Array.isArray(obj.crumbs)
        ? obj.crumbs.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        : [];
      const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
      const rawSection = typeof obj.section === 'string' ? obj.section.trim() : '';
      const section = rawSection || (crumbs.length > 0 ? crumbs[crumbs.length - 1] : undefined);
      entries.push({
        chapterId: chapter.id,
        title: rawTitle || chapter.title,
        section: section && section !== (rawTitle || chapter.title) ? section : undefined,
        text: typeof obj.text === 'string' ? obj.text : '',
        anchor,
      });
    }
  }

  return entries;
}

export function extractHtmlPlainText(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const el of Array.from(doc.querySelectorAll('script, style'))) {
      el.remove();
    }
    return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  }
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findAllRanges(
  mapped: OffsetMappedText,
  needles: readonly string[],
): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  for (const needle of needles) {
    if (!needle) continue;
    let from = 0;
    while (from <= mapped.normalized.length - needle.length) {
      const idx = mapped.normalized.indexOf(needle, from);
      if (idx === -1) break;
      const origStart = mapped.starts[idx];
      const origEnd = mapped.ends[idx + needle.length - 1];
      if (origStart !== undefined && origEnd !== undefined && origEnd > origStart) {
        ranges.push({ start: origStart, end: origEnd });
      }
      from = idx + Math.max(1, needle.length);
    }
  }
  if (ranges.length <= 1) return ranges;

  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Array<{ start: number; end: number }> = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

export function buildSnippetParts(
  text: string,
  query: string,
  maxLength = 120,
): SnippetPart[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const normalizedQuery = normalizeForSearch(query);
  if (!normalizedQuery) {
    const truncated = clean.length > maxLength ? `${clean.slice(0, maxLength).trimEnd()}…` : clean;
    return [{ text: truncated, hit: false }];
  }

  const mapped = normalizeWithOffsetMap(clean);
  const terms = splitQueryTerms(normalizedQuery);
  const needles = terms.length > 1 ? [normalizedQuery, ...terms] : [normalizedQuery];
  const phraseIdx = mapped.normalized.indexOf(normalizedQuery);
  let anchorStart = 0;
  let anchorEnd = 0;

  if (phraseIdx !== -1) {
    anchorStart = mapped.starts[phraseIdx];
    anchorEnd = mapped.ends[phraseIdx + normalizedQuery.length - 1];
  } else {
    let firstTermIdx = -1;
    let firstTermLen = 0;
    for (const term of terms) {
      const idx = mapped.normalized.indexOf(term);
      if (idx !== -1 && (firstTermIdx === -1 || idx < firstTermIdx)) {
        firstTermIdx = idx;
        firstTermLen = term.length;
      }
    }
    if (firstTermIdx !== -1) {
      anchorStart = mapped.starts[firstTermIdx];
      anchorEnd = mapped.ends[firstTermIdx + firstTermLen - 1];
    }
  }

  let winStart = 0;
  let winEnd = Math.min(clean.length, maxLength);
  if (clean.length > maxLength && anchorEnd > anchorStart) {
    const center = Math.floor((anchorStart + anchorEnd) / 2);
    winStart = Math.max(0, center - Math.floor(maxLength / 2));
    winEnd = Math.min(clean.length, winStart + maxLength);
    if (winEnd - winStart < maxLength) {
      winStart = Math.max(0, winEnd - maxLength);
    }
    if (winStart > 0) {
      const nextSpace = clean.indexOf(' ', winStart);
      if (nextSpace !== -1 && nextSpace < anchorStart && nextSpace - winStart < 20) {
        winStart = nextSpace + 1;
      }
    }
    if (winEnd < clean.length) {
      const prevSpace = clean.lastIndexOf(' ', winEnd);
      if (prevSpace !== -1 && prevSpace > anchorEnd && winEnd - prevSpace < 20) {
        winEnd = prevSpace;
      }
    }
  }

  const slice = clean.slice(winStart, winEnd);
  const sliceMapped = normalizeWithOffsetMap(slice);
  const hitRanges = findAllRanges(sliceMapped, needles);

  const parts: SnippetPart[] = [];
  if (winStart > 0) {
    parts.push({ text: '…', hit: false });
  }
  let cursor = 0;
  for (const r of hitRanges) {
    if (r.start > cursor) {
      parts.push({ text: slice.slice(cursor, r.start), hit: false });
    }
    parts.push({ text: slice.slice(r.start, r.end), hit: true });
    cursor = r.end;
  }
  if (cursor < slice.length) {
    parts.push({ text: slice.slice(cursor), hit: false });
  }
  if (winEnd < clean.length) {
    parts.push({ text: '…', hit: false });
  }
  return parts;
}

function runSearchOnNormalized(
  entries: readonly NormalizedSearchEntry[],
  query: string,
  limit = 50,
): SearchResult[] {
  const normalizedQuery = normalizeForSearch(query);
  if (!normalizedQuery) return [];
  const terms = splitQueryTerms(normalizedQuery);
  if (terms.length === 0) return [];

  const ranked: Array<{ result: SearchResult; order: number }> = [];

  for (let i = 0; i < entries.length; i++) {
    const item = entries[i];
    if (!terms.every((t) => item.combined.includes(t))) continue;

    let score = 0;
    if (item.normTitle.includes(normalizedQuery)) score += 100;
    if (item.normSection.includes(normalizedQuery)) score += 40;
    if (item.normText.includes(normalizedQuery)) score += 15;

    for (const term of terms) {
      if (item.normTitle.includes(term)) score += 20;
      if (item.normSection.includes(term)) score += 10;
      if (item.normText.includes(term)) score += 2;
    }

    ranked.push({
      result: {
        entry: item.entry,
        score,
        snippet: buildSnippetParts(
          item.entry.text || item.entry.section || item.entry.title,
          query,
        ),
      },
      order: i,
    });
  }

  ranked.sort((a, b) => b.result.score - a.result.score || a.order - b.order);
  return ranked.slice(0, limit).map((item) => item.result);
}

export function searchEntries(
  entries: readonly SearchEntry[],
  query: string,
  limit = 50,
): SearchResult[] {
  return runSearchOnNormalized(entries.map(toNormalizedEntry), query, limit);
}

const SKIP_TEXT_TAGS = new Set(['SCRIPT', 'STYLE']);
const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'SECTION',
  'ARTICLE',
  'PRE',
  'TD',
  'TH',
  'DD',
  'DT',
  'FIGCAPTION',
]);

function closestBlock(node: Node, root: Node): Element | null {
  let el: Node | null = node.parentNode;
  while (el && el !== root) {
    if (el.nodeType === 1 && BLOCK_TAGS.has((el as Element).tagName.toUpperCase())) {
      return el as Element;
    }
    el = el.parentNode;
  }
  return null;
}

function isInsideSkippedTag(node: Node, root: Node): boolean {
  let el: Node | null = node.parentNode;
  while (el && el !== root) {
    if (el.nodeType === 1 && SKIP_TEXT_TAGS.has((el as Element).tagName.toUpperCase())) {
      return true;
    }
    el = el.parentNode;
  }
  return false;
}

export function findMatchRangeInDom(
  root: Node,
  query: string,
  startEl?: Element | null,
): Range | null {
  const normalizedQuery = normalizeForSearch(query);
  if (!normalizedQuery) return null;

  const doc = root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return isInsideSkippedTag(node, root)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });

  const nodes: Array<{ node: Text; start: number; end: number }> = [];
  let combined = '';
  let lastBlock: Element | null = null;
  let reachedStart = !startEl;
  let current = walker.nextNode() as Text | null;

  while (current) {
    if (!reachedStart && startEl) {
      const pos = startEl.compareDocumentPosition(current);
      // Match text inside startEl (CONTAINED_BY) or after startEl (FOLLOWING).
      if (pos === 0 || (pos & Node.DOCUMENT_POSITION_CONTAINED_BY) !== 0 || (pos & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) {
        reachedStart = true;
      }
    }
    if (reachedStart) {
      const len = current.data.length;
      if (len > 0) {
        const block = closestBlock(current, root);
        if (nodes.length > 0 && block !== lastBlock) {
          combined += ' ';
        }
        lastBlock = block;
        nodes.push({ node: current, start: combined.length, end: combined.length + len });
        combined += current.data;
      }
    }
    current = walker.nextNode() as Text | null;
  }
  if (!combined) return null;

  const mapped = normalizeWithOffsetMap(combined);
  let matchIdx = mapped.normalized.indexOf(normalizedQuery);
  let matchLen = normalizedQuery.length;

  if (matchIdx === -1) {
    const terms = splitQueryTerms(normalizedQuery);
    for (const term of terms) {
      const idx = mapped.normalized.indexOf(term);
      if (idx !== -1) {
        matchIdx = idx;
        matchLen = term.length;
        break;
      }
    }
  }
  if (matchIdx === -1) return null;

  const origStart = mapped.starts[matchIdx];
  const origEnd = mapped.ends[matchIdx + matchLen - 1];
  if (origStart === undefined || origEnd === undefined) return null;

  const startSlot = nodes.find((n) => origStart >= n.start && origStart < n.end);
  const endSlot = nodes.find((n) => origEnd > n.start && origEnd <= n.end);
  if (!startSlot || !endSlot) return null;

  try {
    const range = doc.createRange();
    range.setStart(startSlot.node, origStart - startSlot.start);
    range.setEnd(endSlot.node, origEnd - endSlot.start);
    return range;
  } catch {
    return null;
  }
}

export interface SearchEngineOptions {
  manifest: BookManifest;
  baseUrl?: string;
  loader: ChapterLoader;
  fetchImpl?: typeof fetch;
}

export class SearchEngine {
  private readonly manifest: BookManifest;
  private readonly baseUrl?: string;
  private readonly loader: ChapterLoader;
  private readonly fetchImpl: typeof fetch;
  private entries: NormalizedSearchEntry[] = [];
  private indexLoaded = false;
  private loadingPromise: Promise<void> | null = null;
  private destroyed = false;
  private progressListeners = new Set<() => void>();

  constructor(opts: SearchEngineOptions) {
    this.manifest = opts.manifest;
    this.baseUrl = opts.baseUrl;
    this.loader = opts.loader;
    this.fetchImpl = opts.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  onProgress(listener: () => void): () => void {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  }

  isLoading(): boolean {
    return this.loadingPromise !== null;
  }

  isReady(): boolean {
    return this.indexLoaded;
  }

  ensureLoaded(): Promise<void> {
    if (this.indexLoaded || this.destroyed) return Promise.resolve();
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      try {
        if (this.manifest.searchIndexUrl) {
          const url = resolveUrl(this.manifest.searchIndexUrl, this.baseUrl);
          const res = await this.fetchImpl(url);
          if (!res.ok) {
            throw new Error(`Failed to load search index (${res.status})`);
          }
          const raw = await res.json();
          if (this.destroyed) return;
          this.entries = adaptSearchIndex(raw, this.manifest.chapters).map(toNormalizedEntry);
          this.indexLoaded = true;
          this.emitProgress();
        } else {
          // Lazy fallback: scan chapters sequentially, caching plain text in memory.
          const collected: NormalizedSearchEntry[] = [];
          for (const chapter of this.manifest.chapters) {
            if (this.destroyed) return;
            try {
              const html = await this.loader.loadChapter(chapter);
              if (this.destroyed) return;
              collected.push(
                toNormalizedEntry({
                  chapterId: chapter.id,
                  title: chapter.title,
                  text: extractHtmlPlainText(html),
                }),
              );
              this.entries = [...collected];
              this.emitProgress();
            } catch {
              // Skip failed chapters during background indexing.
            }
          }
          this.indexLoaded = true;
          this.emitProgress();
        }
      } finally {
        this.loadingPromise = null;
      }
    })();

    return this.loadingPromise;
  }

  search(query: string, limit = 50): SearchResult[] {
    return runSearchOnNormalized(this.entries, query, limit);
  }

  destroy(): void {
    this.destroyed = true;
    this.progressListeners.clear();
  }

  private emitProgress(): void {
    for (const listener of this.progressListeners) {
      listener();
    }
  }
}
