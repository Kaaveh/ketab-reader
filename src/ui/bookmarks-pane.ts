import { formatDate, formatNumber } from '../locales';
import type { Bookmark, ChapterRef, LocaleStrings } from '../types';
import { createIcon } from './icons';

export function extractExcerpt(text: string, maxChars = 80): string {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxChars) return collapsed;
  const slice = collapsed.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= maxChars * 0.6 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

export function dedupeBookmarks(bookmarks: readonly Bookmark[]): Bookmark[] {
  const byKey = new Map<string, Bookmark>();
  for (const b of bookmarks) {
    const key = `${b.chapterId}:${b.anchorOffset}`;
    const existing = byKey.get(key);
    if (!existing || b.createdAt >= existing.createdAt) {
      byKey.set(key, b);
    }
  }
  return Array.from(byKey.values());
}

export function sortBookmarks(
  bookmarks: readonly Bookmark[],
  chapters: readonly Pick<ChapterRef, 'id'>[],
): Bookmark[] {
  const order = new Map<string, number>();
  chapters.forEach((ch, idx) => order.set(ch.id, idx));
  return [...bookmarks].sort((a, b) => {
    const ia = order.get(a.chapterId) ?? Number.MAX_SAFE_INTEGER;
    const ib = order.get(b.chapterId) ?? Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    return a.anchorOffset - b.anchorOffset;
  });
}

export function findMatchingBookmark(
  bookmarks: readonly Bookmark[],
  chapterId: string,
  rangeStart: number,
  rangeEnd: number,
): Bookmark | undefined {
  const lo = Math.min(rangeStart, rangeEnd);
  const hi = Math.max(rangeStart, rangeEnd);
  return bookmarks.find(
    (b) => b.chapterId === chapterId && b.anchorOffset >= lo && b.anchorOffset <= hi,
  );
}

export interface ToggleBookmarkInput {
  chapterId: string;
  chapterTitle: string;
  anchorOffset: number;
  pageLabel: number;
  excerpt: string;
  rangeStart: number;
  rangeEnd: number;
  createdAt?: number;
}

export function toggleBookmark(
  bookmarks: readonly Bookmark[],
  chapters: readonly Pick<ChapterRef, 'id'>[],
  input: ToggleBookmarkInput,
): { bookmarks: Bookmark[]; added: boolean; bookmark?: Bookmark } {
  const match = findMatchingBookmark(
    bookmarks,
    input.chapterId,
    input.rangeStart,
    input.rangeEnd,
  );
  if (match) {
    return {
      bookmarks: bookmarks.filter((b) => b.id !== match.id),
      added: false,
      bookmark: match,
    };
  }
  const createdAt = input.createdAt ?? Date.now();
  const next: Bookmark = {
    id: `${input.chapterId}-${input.anchorOffset}-${createdAt}`,
    chapterId: input.chapterId,
    chapterTitle: input.chapterTitle,
    anchorOffset: Math.max(0, input.anchorOffset),
    pageLabel: Math.max(1, Math.round(input.pageLabel)),
    excerpt: extractExcerpt(input.excerpt),
    createdAt,
  };
  return {
    bookmarks: sortBookmarks(dedupeBookmarks([...bookmarks, next]), chapters),
    added: true,
    bookmark: next,
  };
}

export interface BookmarksPaneOptions {
  lang: string;
  strings: LocaleStrings;
  chapters: readonly Pick<ChapterRef, 'id'>[];
  onNavigate: (bookmark: Bookmark) => void;
  onDelete: (bookmarkId: string) => void;
}

export interface BookmarksPaneController {
  el: HTMLDivElement;
  render: (bookmarks: readonly Bookmark[]) => void;
}

export function createBookmarksPane(
  opts: BookmarksPaneOptions,
): BookmarksPaneController {
  const { lang, strings, chapters, onNavigate, onDelete } = opts;

  const el = document.createElement('div');
  el.className = 'kr-bookmarks-pane';

  function render(bookmarks: readonly Bookmark[]): void {
    el.replaceChildren();
    const sorted = sortBookmarks(dedupeBookmarks(bookmarks), chapters);
    if (sorted.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'kr-drawer-empty';
      empty.textContent = strings.noBookmarks;
      el.append(empty);
      return;
    }

    const list = document.createElement('ul');
    list.className = 'kr-bookmark-list';

    for (const bm of sorted) {
      const li = document.createElement('li');
      li.className = 'kr-bookmark-item';

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'kr-bookmark-row';
      mainBtn.addEventListener('click', () => onNavigate(bm));

      const topRow = document.createElement('div');
      topRow.className = 'kr-bookmark-meta';

      const title = document.createElement('span');
      title.className = 'kr-bookmark-title';
      title.textContent = bm.chapterTitle;

      const page = document.createElement('span');
      page.className = 'kr-bookmark-page';
      page.textContent = `${strings.pageLabel} ${formatNumber(bm.pageLabel, lang)}`;

      topRow.append(title, page);

      const date = document.createElement('div');
      date.className = 'kr-bookmark-date';
      date.textContent = formatDate(bm.createdAt, lang, 'numeric');

      mainBtn.append(topRow, date);

      if (bm.excerpt) {
        const excerpt = document.createElement('p');
        excerpt.className = 'kr-bookmark-excerpt';
        excerpt.textContent = bm.excerpt;
        mainBtn.append(excerpt);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'kr-bookmark-delete';
      delBtn.setAttribute('aria-label', strings.delete);
      delBtn.append(createIcon('trash'));
      delBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        onDelete(bm.id);
      });

      li.append(mainBtn, delBtn);
      list.append(li);
    }

    el.append(list);
  }

  return { el, render };
}
