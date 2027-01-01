import type { ChapterRef, Direction, SpreadMode } from '../types';

export const MOBILE_BREAKPOINT = 768;

export function resolveEffectiveSpread(
  requested: SpreadMode,
  viewportWidth: number,
): SpreadMode {
  return viewportWidth < MOBILE_BREAKPOINT ? 'single' : requested;
}

export function getColumnsPerSpread(spread: SpreadMode): 1 | 2 {
  return spread === 'double' ? 2 : 1;
}

export interface ColumnLayout {
  columnCount: 1 | 2;
  columnWidth: number;
  columnGap: number;
  stride: number;
}

export function computeColumnLayout(
  viewportWidth: number,
  spread: SpreadMode,
  columnGap: number,
): ColumnLayout {
  const columnCount = getColumnsPerSpread(spread);
  const safeWidth = Math.max(1, viewportWidth);
  const safeGap = Math.max(0, columnGap);
  const columnWidth =
    columnCount === 2 ? Math.max(1, (safeWidth - safeGap) / 2) : safeWidth;
  return {
    columnCount,
    columnWidth,
    columnGap: safeGap,
    stride: columnWidth + safeGap,
  };
}

export function computePageCount(
  contentExtent: number,
  columnWidth: number,
  columnGap: number,
): number {
  const stride = Math.max(1, columnWidth + columnGap);
  if (contentExtent <= columnWidth + 1) return 1;
  return Math.max(1, Math.ceil((contentExtent + columnGap - 1) / stride));
}

export function getMaxStartPage(
  pagesInChapter: number,
  columnsPerSpread: 1 | 2,
): number {
  const safePages = Math.max(1, pagesInChapter);
  return Math.floor((safePages - 1) / columnsPerSpread) * columnsPerSpread;
}

export function clampPageStart(
  page: number,
  pagesInChapter: number,
  columnsPerSpread: 1 | 2,
): number {
  const maxStart = getMaxStartPage(pagesInChapter, columnsPerSpread);
  const safePage = Number.isFinite(page) ? Math.floor(page) : 0;
  const clamped = Math.min(maxStart, Math.max(0, safePage));
  return Math.floor(clamped / columnsPerSpread) * columnsPerSpread;
}

export function computeTranslateX(
  pageInChapter: number,
  stride: number,
  dir: Direction,
): number {
  if (pageInChapter === 0) return 0;
  return dir === 'rtl' ? pageInChapter * stride : -pageInChapter * stride;
}

export function computeChapterSlideStartX(
  finalTx: number,
  stride: number,
  columnsPerSpread: 1 | 2,
  dir: Direction,
  delta: 1 | -1,
): number {
  const dirSign = dir === 'rtl' ? 1 : -1;
  return finalTx - dirSign * delta * columnsPerSpread * stride;
}

export type PageStepResult =
  | { type: 'same-chapter'; page: number }
  | { type: 'next-chapter'; chapterIndex: number }
  | { type: 'prev-chapter'; chapterIndex: number }
  | { type: 'boundary' };

export function stepPage(
  chapterIndex: number,
  pageInChapter: number,
  pagesInChapter: number,
  columnsPerSpread: 1 | 2,
  totalChapters: number,
  delta: 1 | -1,
): PageStepResult {
  if (delta === 1) {
    const next = pageInChapter + columnsPerSpread;
    if (next < pagesInChapter) {
      return { type: 'same-chapter', page: next };
    }
    if (chapterIndex + 1 < totalChapters) {
      return { type: 'next-chapter', chapterIndex: chapterIndex + 1 };
    }
    return { type: 'boundary' };
  }

  if (pageInChapter > 0) {
    return {
      type: 'same-chapter',
      page: Math.max(0, pageInChapter - columnsPerSpread),
    };
  }
  if (chapterIndex > 0) {
    return { type: 'prev-chapter', chapterIndex: chapterIndex - 1 };
  }
  return { type: 'boundary' };
}

export function estimateChapterPages(
  chapters: readonly ChapterRef[],
  measuredPages: ReadonlyMap<string, number>,
): number[] {
  let measuredPageSum = 0;
  let measuredWeightSum = 0;
  for (const ch of chapters) {
    const measured = measuredPages.get(ch.id);
    if (measured !== undefined) {
      measuredPageSum += Math.max(1, measured);
      measuredWeightSum += ch.weight ?? 1;
    }
  }
  const pagesPerWeight = measuredWeightSum > 0 ? measuredPageSum / measuredWeightSum : 1;
  return chapters.map((ch) => {
    const measured = measuredPages.get(ch.id);
    if (measured !== undefined) return Math.max(1, measured);
    return Math.max(1, Math.round((ch.weight ?? 1) * pagesPerWeight));
  });
}

export function computeGlobalProgress(
  estimatedPages: readonly number[],
  chapterIndex: number,
  pageInChapter: number,
  columnsPerSpread: 1 | 2,
): { globalPage: number; totalPages: number; percent: number } {
  const totalPages = Math.max(
    1,
    estimatedPages.reduce((sum, n) => sum + Math.max(1, n), 0),
  );
  let chapterStart = 0;
  for (let i = 0; i < chapterIndex && i < estimatedPages.length; i++) {
    chapterStart += Math.max(1, estimatedPages[i]);
  }
  const globalStart = Math.min(totalPages - 1, chapterStart + Math.max(0, pageInChapter));
  const globalPage = Math.min(totalPages, globalStart + 1);
  const lastChapterPages =
    estimatedPages.length > 0 ? Math.max(1, estimatedPages[estimatedPages.length - 1]) : 1;
  const maxStart = Math.max(0, totalPages - Math.min(columnsPerSpread, lastChapterPages));
  const percent =
    maxStart === 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((globalStart / maxStart) * 100)));
  return { globalPage, totalPages, percent };
}

export function percentToChapterPosition(
  percent: number,
  estimatedPages: readonly number[],
): { chapterIndex: number; ratio: number; globalPage: number; totalPages: number } {
  const clamped = Math.min(100, Math.max(0, percent));
  const totalPages = Math.max(
    1,
    estimatedPages.reduce((sum, n) => sum + Math.max(1, n), 0),
  );
  if (estimatedPages.length === 0) {
    return { chapterIndex: 0, ratio: 0, globalPage: 1, totalPages: 1 };
  }
  const targetGlobalIndex = (clamped / 100) * (totalPages - 1);
  let acc = 0;
  for (let i = 0; i < estimatedPages.length; i++) {
    const chPages = Math.max(1, estimatedPages[i]);
    if (targetGlobalIndex < acc + chPages || i === estimatedPages.length - 1) {
      const local = Math.min(chPages - 1, Math.max(0, targetGlobalIndex - acc));
      const ratio = chPages <= 1 ? 0 : local / (chPages - 1);
      return {
        chapterIndex: i,
        ratio,
        globalPage: Math.min(totalPages, Math.floor(targetGlobalIndex) + 1),
        totalPages,
      };
    }
    acc += chPages;
  }
  return {
    chapterIndex: estimatedPages.length - 1,
    ratio: 1,
    globalPage: totalPages,
    totalPages,
  };
}

export type NavigationAction = 'next' | 'prev' | 'first' | 'last' | null;

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const el = target as HTMLElement;
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"], [contenteditable=""]')) {
    return true;
  }
  return false;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
  const el = target as HTMLElement;
  const tag = el.tagName.toUpperCase();
  if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
  if (el.getAttribute?.('role') === 'button') return true;
  if (typeof el.closest === 'function' && el.closest('button, a, summary, [role="button"]')) {
    return true;
  }
  return false;
}

export function resolveNavigationKey(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>,
  dir: Direction,
): NavigationAction {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isEditableTarget(event.target)) return null;

  switch (event.key) {
    case 'ArrowLeft':
      return dir === 'rtl' ? 'next' : 'prev';
    case 'ArrowRight':
      return dir === 'rtl' ? 'prev' : 'next';
    case 'PageDown':
      return 'next';
    case 'PageUp':
      return 'prev';
    case ' ':
      if (isInteractiveTarget(event.target)) return null;
      return event.shiftKey ? 'prev' : 'next';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    default:
      return null;
  }
}

export function detectSwipeAction(
  dx: number,
  dy: number,
  dir: Direction,
  hasSelection: boolean,
): 'next' | 'prev' | null {
  if (hasSelection) return null;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX <= 50 || absX <= 1.5 * absY) return null;
  if (dir === 'rtl') {
    return dx > 0 ? 'next' : 'prev';
  }
  return dx < 0 ? 'next' : 'prev';
}

export function getTotalTextLength(root: Node): number {
  return (root.textContent ?? '').length;
}

export function getOffsetForNode(root: Node, targetNode: Node, targetOffset: number): number {
  if (!root.contains(targetNode) && root !== targetNode) return 0;
  if (targetNode === root) {
    let total = 0;
    const max = Math.min(targetOffset, root.childNodes.length);
    for (let i = 0; i < max; i++) {
      total += (root.childNodes[i].textContent ?? '').length;
    }
    return total;
  }

  const doc = root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0;
  let current = walker.nextNode();
  while (current) {
    if (current === targetNode) {
      return total + Math.max(0, Math.min(targetOffset, (current.textContent ?? '').length));
    }
    if (targetNode.contains(current)) {
      const max = Math.min(targetOffset, targetNode.childNodes.length);
      for (let i = 0; i < max; i++) {
        total += (targetNode.childNodes[i].textContent ?? '').length;
      }
      return total;
    }
    total += (current.textContent ?? '').length;
    current = walker.nextNode();
  }
  return total;
}

export function findNodeAtOffset(
  root: Node,
  charOffset: number,
): { node: Text; offset: number } | null {
  const doc = root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const target = Math.max(0, charOffset);
  let total = 0;
  let lastText: Text | null = null;
  let current = walker.nextNode() as Text | null;
  while (current) {
    const len = current.data.length;
    lastText = current;
    if (target <= total + len) {
      return { node: current, offset: Math.max(0, target - total) };
    }
    total += len;
    current = walker.nextNode() as Text | null;
  }
  return lastText ? { node: lastText, offset: lastText.data.length } : null;
}

export function findPageForRect(
  rect: Pick<DOMRect, 'left' | 'right'>,
  contentRect: Pick<DOMRect, 'left' | 'right'>,
  stride: number,
  dir: Direction,
  pagesInChapter: number,
): number {
  const raw =
    dir === 'rtl'
      ? (contentRect.right - rect.right) / Math.max(1, stride)
      : (rect.left - contentRect.left) / Math.max(1, stride);
  return Math.min(Math.max(0, pagesInChapter - 1), Math.max(0, Math.floor(raw + 0.02)));
}

interface CaretPositionDoc {
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
  caretPositionFromPoint?: (
    x: number,
    y: number,
  ) => { offsetNode: Node; offset: number } | null;
}

export function captureVisibleAnchorOffset(
  contentEl: HTMLElement,
  viewportRect: DOMRect,
  dir: Direction,
  pageInChapter: number,
  pagesInChapter: number,
): number {
  const totalChars = getTotalTextLength(contentEl);
  if (totalChars === 0) return 0;
  if (pageInChapter === 0) return 0;

  const doc = contentEl.ownerDocument as Document & CaretPositionDoc;
  const startX =
    dir === 'rtl' ? viewportRect.right - 24 : viewportRect.left + 24;
  const ySamples = [
    viewportRect.top + 24,
    viewportRect.top + viewportRect.height * 0.25,
    viewportRect.top + viewportRect.height * 0.5,
  ];

  for (const y of ySamples) {
    if (typeof doc.caretRangeFromPoint === 'function') {
      const range = doc.caretRangeFromPoint(startX, y);
      if (range && contentEl.contains(range.startContainer)) {
        return getOffsetForNode(contentEl, range.startContainer, range.startOffset);
      }
    } else if (typeof doc.caretPositionFromPoint === 'function') {
      const pos = doc.caretPositionFromPoint(startX, y);
      if (pos && contentEl.contains(pos.offsetNode)) {
        return getOffsetForNode(contentEl, pos.offsetNode, pos.offset);
      }
    }
  }

  // Fallback: first text node intersecting the visible viewport horizontally.
  const walker = doc.createTreeWalker(contentEl, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  let offset = 0;
  while (node) {
    if (node.data.trim().length > 0) {
      const range = doc.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      const visible =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.right > viewportRect.left + 1 &&
        rect.left < viewportRect.right - 1;
      if (visible) {
        return offset;
      }
    }
    offset += node.data.length;
    node = walker.nextNode() as Text | null;
  }

  // Final fallback for headless/non-layout environments.
  if (pagesInChapter <= 1) return 0;
  return Math.round((pageInChapter / pagesInChapter) * totalChars);
}

export function measureContentExtent(contentEl: HTMLElement, dir: Direction): number {
  let extent = contentEl.scrollWidth;
  if (contentEl.childNodes.length === 0) return extent;
  try {
    const doc = contentEl.ownerDocument ?? document;
    const range = doc.createRange();
    range.selectNodeContents(contentEl);
    const rects = range.getClientRects();
    const contentRect = contentEl.getBoundingClientRect();
    if (rects.length > 0 && contentRect.width > 0) {
      let maxEdge = 0;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (r.width === 0 && r.height === 0) continue;
        const dist = dir === 'rtl' ? contentRect.right - r.left : r.right - contentRect.left;
        if (dist > maxEdge) maxEdge = dist;
      }
      if (maxEdge > extent) extent = maxEdge;
    }
  } catch {
    // Ignore Range errors in minimal DOM implementations.
  }
  return extent;
}
