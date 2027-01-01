import { describe, expect, it } from 'vitest';
import {
  captureVisibleAnchorOffset,
  clampPageStart,
  computeChapterSlideStartX,
  computeColumnLayout,
  computeGlobalProgress,
  computePageCount,
  computeTranslateX,
  detectSwipeAction,
  estimateChapterPages,
  findNodeAtOffset,
  findPageForRect,
  getOffsetForNode,
  percentToChapterPosition,
  resolveEffectiveSpread,
  resolveNavigationKey,
  stepPage,
} from '../src/engine/paginator';

describe('paginator math', () => {
  it('forces single spread below 768px', () => {
    expect(resolveEffectiveSpread('double', 767)).toBe('single');
    expect(resolveEffectiveSpread('double', 768)).toBe('double');
    expect(resolveEffectiveSpread('single', 1200)).toBe('single');
  });

  it('computes column width, stride, and page counts accurately', () => {
    const doubleLayout = computeColumnLayout(864, 'double', 64);
    expect(doubleLayout.columnCount).toBe(2);
    expect(doubleLayout.columnWidth).toBe(400);
    expect(doubleLayout.stride).toBe(464);

    // 4 columns total width = 4*400 + 3*64 = 1792
    expect(computePageCount(1792, 400, 64)).toBe(4);
    // 1 column with tiny subpixel overflow
    expect(computePageCount(400.5, 400, 64)).toBe(1);
    // 2 columns
    expect(computePageCount(864, 400, 64)).toBe(2);
  });

  it('clamps and snaps page starts to spread boundaries', () => {
    expect(clampPageStart(3, 5, 2)).toBe(2);
    expect(clampPageStart(4, 5, 2)).toBe(4);
    expect(clampPageStart(9, 5, 2)).toBe(4);
    expect(clampPageStart(-2, 5, 2)).toBe(0);
    expect(clampPageStart(3, 4, 2)).toBe(2);
    expect(clampPageStart(3, 5, 1)).toBe(3);
    expect(clampPageStart(Number.NaN, 5, 2)).toBe(0);
    expect(clampPageStart(Number.POSITIVE_INFINITY, 5, 2)).toBe(0);
  });

  it('mirrors translateX sign for RTL vs LTR', () => {
    expect(computeTranslateX(0, 464, 'ltr')).toBe(0);
    expect(computeTranslateX(0, 464, 'rtl')).toBe(0);
    expect(computeTranslateX(2, 464, 'ltr')).toBe(-928);
    expect(computeTranslateX(2, 464, 'rtl')).toBe(928);
  });

  it('computes chapter slide start offset matching pagination direction', () => {
    // RTL next slides right (startTx < finalTx), RTL prev slides left (startTx > finalTx)
    expect(computeChapterSlideStartX(0, 400, 1, 'rtl', 1)).toBe(-400);
    expect(computeChapterSlideStartX(0, 464, 2, 'rtl', 1)).toBe(-928);
    expect(computeChapterSlideStartX(928, 464, 2, 'rtl', -1)).toBe(1856);
    expect(computeChapterSlideStartX(400, 400, 1, 'rtl', -1)).toBe(800);

    // LTR next slides left (startTx > finalTx), LTR prev slides right (startTx < finalTx)
    expect(computeChapterSlideStartX(0, 400, 1, 'ltr', 1)).toBe(400);
    expect(computeChapterSlideStartX(0, 464, 2, 'ltr', 1)).toBe(928);
    expect(computeChapterSlideStartX(-928, 464, 2, 'ltr', -1)).toBe(-1856);
    expect(computeChapterSlideStartX(-400, 400, 1, 'ltr', -1)).toBe(-800);
  });

  it('steps cleanly across chapter boundaries without skipping or duplicating', () => {
    expect(stepPage(0, 0, 4, 2, 2, 1)).toEqual({ type: 'same-chapter', page: 2 });
    expect(stepPage(0, 2, 4, 2, 2, 1)).toEqual({ type: 'next-chapter', chapterIndex: 1 });
    expect(stepPage(1, 0, 3, 2, 2, 1)).toEqual({ type: 'same-chapter', page: 2 });
    expect(stepPage(1, 2, 3, 2, 2, 1)).toEqual({ type: 'boundary' });

    expect(stepPage(1, 2, 3, 2, 2, -1)).toEqual({ type: 'same-chapter', page: 0 });
    expect(stepPage(1, 0, 3, 2, 2, -1)).toEqual({ type: 'prev-chapter', chapterIndex: 0 });
    expect(stepPage(0, 0, 4, 2, 2, -1)).toEqual({ type: 'boundary' });
  });

  it('estimates chapter pages and maps global percent <-> chapter position', () => {
    const chapters = [
      { id: 'c1', title: '1', src: '1.html', weight: 1 },
      { id: 'c2', title: '2', src: '2.html', weight: 3 },
    ];
    const measured = new Map([['c1', 4]]);
    expect(estimateChapterPages(chapters, measured)).toEqual([4, 12]);

    const start = computeGlobalProgress([4, 12], 0, 0, 2);
    expect(start).toEqual({ globalPage: 1, totalPages: 16, percent: 0 });
    const end = computeGlobalProgress([4, 12], 1, 10, 2);
    expect(end.percent).toBe(100);

    expect(percentToChapterPosition(0, [4, 12]).chapterIndex).toBe(0);
    expect(percentToChapterPosition(50, [4, 12]).chapterIndex).toBe(1);
    expect(percentToChapterPosition(100, [4, 12])).toMatchObject({
      chapterIndex: 1,
      ratio: 1,
      globalPage: 16,
      totalPages: 16,
    });
  });

  it('maps keyboard navigation differently for RTL vs LTR and ignores inputs', () => {
    const base = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, target: null };
    expect(resolveNavigationKey({ ...base, key: 'ArrowLeft' }, 'rtl')).toBe('next');
    expect(resolveNavigationKey({ ...base, key: 'ArrowRight' }, 'rtl')).toBe('prev');
    expect(resolveNavigationKey({ ...base, key: 'ArrowRight' }, 'ltr')).toBe('next');
    expect(resolveNavigationKey({ ...base, key: 'ArrowLeft' }, 'ltr')).toBe('prev');
    expect(resolveNavigationKey({ ...base, key: ' ' }, 'ltr')).toBe('next');
    expect(resolveNavigationKey({ ...base, key: ' ', shiftKey: true }, 'ltr')).toBe('prev');
    expect(resolveNavigationKey({ ...base, key: 'PageDown' }, 'rtl')).toBe('next');
    expect(resolveNavigationKey({ ...base, key: 'PageUp' }, 'rtl')).toBe('prev');
    expect(resolveNavigationKey({ ...base, key: 'Home' }, 'ltr')).toBe('first');
    expect(resolveNavigationKey({ ...base, key: 'End' }, 'ltr')).toBe('last');

    const input = document.createElement('input');
    expect(resolveNavigationKey({ ...base, key: 'ArrowRight', target: input }, 'ltr')).toBeNull();

    const btn = document.createElement('button');
    const link = document.createElement('a');
    const roleBtn = document.createElement('div');
    roleBtn.setAttribute('role', 'button');
    expect(resolveNavigationKey({ ...base, key: ' ', target: btn }, 'ltr')).toBeNull();
    expect(resolveNavigationKey({ ...base, key: ' ', target: link }, 'rtl')).toBeNull();
    expect(resolveNavigationKey({ ...base, key: ' ', target: roleBtn }, 'ltr')).toBeNull();
    expect(resolveNavigationKey({ ...base, key: 'ArrowRight', target: btn }, 'ltr')).toBe('next');
  });

  it('detects horizontal swipes respecting threshold, ratio, dir, and selection', () => {
    expect(detectSwipeAction(-80, 10, 'ltr', false)).toBe('next');
    expect(detectSwipeAction(80, 10, 'ltr', false)).toBe('prev');
    expect(detectSwipeAction(80, 10, 'rtl', false)).toBe('next');
    expect(detectSwipeAction(-80, 10, 'rtl', false)).toBe('prev');
    expect(detectSwipeAction(40, 0, 'rtl', false)).toBeNull();
    expect(detectSwipeAction(80, 70, 'rtl', false)).toBeNull();
    expect(detectSwipeAction(80, 0, 'rtl', true)).toBeNull();
  });

  it('captures and resolves text node offsets for anchor restoration', () => {
    const el = document.createElement('div');
    el.innerHTML = '<p>Hello </p><p>world <strong>again</strong></p>';
    const loc = findNodeAtOffset(el, 13);
    expect(loc).not.toBeNull();
    expect(getOffsetForNode(el, loc!.node, loc!.offset)).toBe(13);
    expect(loc!.node.data.slice(loc!.offset)).toBe('gain');

    const secondP = el.querySelectorAll('p')[1];
    expect(getOffsetForNode(el, secondP, 1)).toBe(12);
  });

  it('captures visible anchor offset with proportional fallback when layout rects are empty', () => {
    const el = document.createElement('div');
    el.textContent = 'abcdefghij';
    const rect = { left: 0, right: 400, top: 0, bottom: 600, width: 400, height: 600 } as DOMRect;
    expect(captureVisibleAnchorOffset(el, rect, 'ltr', 0, 4)).toBe(0);
    expect(captureVisibleAnchorOffset(el, rect, 'ltr', 2, 4)).toBe(5);
  });

  it('maps element rects to page indices for both RTL and LTR', () => {
    expect(
      findPageForRect({ left: 930, right: 1000 }, { left: 0, right: 500 }, 464, 'ltr', 4),
    ).toBe(2);
    expect(
      findPageForRect({ left: -500, right: -430 }, { left: 0, right: 500 }, 464, 'rtl', 4),
    ).toBe(2);
  });
});
