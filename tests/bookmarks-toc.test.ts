import { describe, expect, it, vi } from 'vitest';
import { faStrings } from '../src/locales';
import { createSafeStorage, loadBookmarks, saveBookmarks } from '../src/storage';
import type { Bookmark, TocNode } from '../src/types';
import {
  createBookmarksPane,
  dedupeBookmarks,
  extractExcerpt,
  findMatchingBookmark,
  sortBookmarks,
  toggleBookmark,
} from '../src/ui/bookmarks-pane';
import { createDrawer, resolveTabKey } from '../src/ui/drawer';
import { createTocPane } from '../src/ui/toc-pane';

const chapters = [
  { id: 'ch-1', title: 'فصل ۱' },
  { id: 'ch-2', title: 'فصل ۲' },
];

describe('bookmarks helpers & pane', () => {
  it('adds, dedupes, sorts by chapter order then anchorOffset, and removes bookmarks', () => {
    const first = toggleBookmark([], chapters, {
      chapterId: 'ch-2',
      chapterTitle: 'فصل ۲',
      anchorOffset: 20,
      pageLabel: 5,
      excerpt: 'متن دوم',
      rangeStart: 0,
      rangeEnd: 40,
      createdAt: 1000,
    });
    expect(first.added).toBe(true);

    const second = toggleBookmark(first.bookmarks, chapters, {
      chapterId: 'ch-1',
      chapterTitle: 'فصل ۱',
      anchorOffset: 10,
      pageLabel: 2,
      excerpt: 'متن اول',
      rangeStart: 0,
      rangeEnd: 25,
      createdAt: 2000,
    });
    expect(second.bookmarks.map((b) => b.chapterId)).toEqual(['ch-1', 'ch-2']);

    const duped = dedupeBookmarks([
      ...second.bookmarks,
      { ...second.bookmarks[0], createdAt: 3000, excerpt: 'به‌روز' },
    ]);
    expect(duped).toHaveLength(2);
    expect(duped[0].excerpt).toBe('به‌روز');

    const sorted = sortBookmarks(
      [
        { ...second.bookmarks[0], anchorOffset: 50, id: 'a' },
        { ...second.bookmarks[0], anchorOffset: 10, id: 'b' },
      ],
      chapters,
    );
    expect(sorted.map((b) => b.id)).toEqual(['b', 'a']);

    expect(findMatchingBookmark(second.bookmarks, 'ch-1', 0, 20)).toBeTruthy();
    expect(findMatchingBookmark(second.bookmarks, 'ch-1', 15, 25)).toBeUndefined();

    const removed = toggleBookmark(second.bookmarks, chapters, {
      chapterId: 'ch-1',
      chapterTitle: 'فصل ۱',
      anchorOffset: 10,
      pageLabel: 2,
      excerpt: 'متن اول',
      rangeStart: 0,
      rangeEnd: 25,
    });
    expect(removed.added).toBe(false);
    expect(removed.bookmarks.map((b) => b.chapterId)).toEqual(['ch-2']);
  });

  it('truncates excerpts around 80 chars and persists bookmarks via storage helpers', () => {
    const long = 'word '.repeat(30);
    const excerpt = extractExcerpt(long, 80);
    expect(excerpt.length).toBeLessThanOrEqual(81);
    expect(excerpt.endsWith('…')).toBe(true);

    const store = createSafeStorage(null);
    const list: Bookmark[] = [
      {
        id: 'b1',
        chapterId: 'ch-1',
        chapterTitle: 'فصل ۱',
        anchorOffset: 0,
        pageLabel: 1,
        excerpt: 'نمونه',
        createdAt: Date.UTC(2024, 2, 20, 12, 0, 0),
      },
    ];
    saveBookmarks(store, 'kr', 'book-1', list);
    expect(loadBookmarks(store, 'kr', 'book-1')).toEqual(list);
  });

  it('renders localized page numbers, Jalali dates, and delete action in bookmarks pane', () => {
    const onNavigate = vi.fn();
    const onDelete = vi.fn();
    const pane = createBookmarksPane({
      lang: 'fa',
      strings: faStrings,
      chapters,
      onNavigate,
      onDelete,
    });

    pane.render([]);
    expect(pane.el.textContent).toContain(faStrings.noBookmarks);

    const bm: Bookmark = {
      id: 'b1',
      chapterId: 'ch-1',
      chapterTitle: 'فصل ۱',
      anchorOffset: 0,
      pageLabel: 24,
      excerpt: 'شروع فصل',
      createdAt: Date.UTC(2024, 2, 20, 12, 0, 0),
    };
    pane.render([bm]);
    expect(pane.el.textContent).toContain('صفحه ۲۴');
    expect(pane.el.textContent).toContain('۱۴۰۳');

    (pane.el.querySelector('.kr-bookmark-delete') as HTMLButtonElement).click();
    expect(onDelete).toHaveBeenCalledWith('b1');
    expect(onNavigate).not.toHaveBeenCalled();

    (pane.el.querySelector('.kr-bookmark-row') as HTMLButtonElement).click();
    expect(onNavigate).toHaveBeenCalledWith(bm);
  });
});

describe('TOC pane', () => {
  const nestedToc: TocNode[] = [
    {
      title: 'Part 1',
      children: [
        {
          title: 'Section 1.1',
          chapterId: 'ch-1',
          children: [
            {
              title: 'Sub 1.1.1',
              chapterId: 'ch-1',
              anchor: 'a1',
              children: [
                {
                  title: 'Sub 1.1.1.1',
                  chapterId: 'ch-2',
                  children: [
                    {
                      title: 'Deep 4',
                      chapterId: 'ch-2',
                      anchor: 'deep',
                      children: [{ title: 'Deep 5 (clamped)', chapterId: 'ch-2', anchor: 'd5' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ];

  it('renders recursive depth classes clamped to depth 4 and direction-aware chevrons', () => {
    const onNavigate = vi.fn();
    const rtlPane = createTocPane({ toc: nestedToc, dir: 'rtl', strings: faStrings, onNavigate });
    expect(rtlPane.el.querySelector('.kr-toc-depth-0')).not.toBeNull();
    expect(rtlPane.el.querySelector('.kr-toc-depth-4')).not.toBeNull();
    expect(rtlPane.el.querySelector('.kr-toc-depth-5')).toBeNull();
    expect(rtlPane.el.querySelector('.kr-toc-chevron')?.getAttribute('data-chevron')).toBe('left');

    const ltrPane = createTocPane({ toc: nestedToc, dir: 'ltr', strings: faStrings, onNavigate });
    expect(ltrPane.el.querySelector('.kr-toc-chevron')?.getAttribute('data-chevron')).toBe('right');
  });

  it('collapses groups and auto-expands ancestor groups when setting active chapter', () => {
    const onNavigate = vi.fn();
    const pane = createTocPane({ toc: nestedToc, dir: 'rtl', strings: faStrings, onNavigate });
    const groupBtn = pane.el.querySelector('.kr-toc-group-btn') as HTMLButtonElement;
    const childList = pane.el.querySelector(`#${groupBtn.getAttribute('aria-controls')}`) as HTMLElement;

    groupBtn.click();
    expect(groupBtn.getAttribute('aria-expanded')).toBe('false');
    expect(childList.hidden).toBe(true);

    pane.setActiveChapter('ch-2');
    expect(groupBtn.getAttribute('aria-expanded')).toBe('true');
    expect(childList.hidden).toBe(false);
    const activeLink = pane.el.querySelector('.kr-toc-link.is-active') as HTMLButtonElement;
    expect(activeLink.dataset.chapterId).toBe('ch-2');
  });
});

describe('drawer tabs & keyboard', () => {
  it('switches tabs direction-aware with ArrowLeft/ArrowRight and restores focus on Escape', () => {
    expect(resolveTabKey('ArrowLeft', 0, 4, 'rtl')).toBe(1);
    expect(resolveTabKey('ArrowRight', 0, 4, 'rtl')).toBe(3);
    expect(resolveTabKey('ArrowRight', 0, 4, 'ltr')).toBe(1);
    expect(resolveTabKey('ArrowLeft', 0, 4, 'ltr')).toBe(3);

    const root = document.createElement('div');
    const trigger = document.createElement('button');
    root.append(trigger);
    document.body.append(root);

    const drawer = createDrawer({
      root,
      dir: 'rtl',
      strings: faStrings,
      triggerButtons: [trigger],
    });
    root.append(drawer.backdrop, drawer.el);

    drawer.open('toc', trigger);
    expect(drawer.isOpen()).toBe(true);
    expect(drawer.getActiveTab()).toBe('toc');
    const tocTab = drawer.el.querySelector('[data-drawer-tab="toc"]') as HTMLButtonElement;
    tocTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(drawer.getActiveTab()).toBe('bookmarks');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(drawer.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);

    drawer.destroy();
    root.remove();
  });
});
