import { escapeId } from '../ui/footnote-popover';
import type { HighlightNote } from '../types';
import { getOffsetForNode } from './paginator';

export const CONTEXT_WINDOW = 32;

export interface TextAnchor {
  startOffset: number;
  endOffset: number;
  quote: string;
  prefix: string;
  suffix: string;
}

export interface OffsetRange {
  startOffset: number;
  endOffset: number;
}

interface IndexedTextNode {
  node: Text;
  start: number;
  end: number;
}

function collectTextNodes(root: Node): IndexedTextNode[] {
  const doc = root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: IndexedTextNode[] = [];
  let cursor = 0;
  let current = walker.nextNode() as Text | null;
  while (current) {
    const len = current.data.length;
    if (len > 0) {
      nodes.push({ node: current, start: cursor, end: cursor + len });
      cursor += len;
    }
    current = walker.nextNode() as Text | null;
  }
  return nodes;
}

export function extractSelectionAnchor(root: HTMLElement, range: Range): TextAnchor | null {
  if (range.collapsed) return null;
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;

  let startOffset = getOffsetForNode(root, range.startContainer, range.startOffset);
  let endOffset = getOffsetForNode(root, range.endContainer, range.endOffset);
  if (endOffset <= startOffset) return null;

  const fullText = root.textContent ?? '';
  let quote = fullText.slice(startOffset, endOffset);
  if (!quote.trim()) return null;

  const leadingWs = quote.length - quote.trimStart().length;
  const trailingWs = quote.length - quote.trimEnd().length;
  startOffset += leadingWs;
  endOffset -= trailingWs;
  if (endOffset <= startOffset) return null;

  quote = fullText.slice(startOffset, endOffset);
  const prefix = fullText.slice(Math.max(0, startOffset - CONTEXT_WINDOW), startOffset);
  const suffix = fullText.slice(endOffset, endOffset + CONTEXT_WINDOW);

  return { startOffset, endOffset, quote, prefix, suffix };
}

function commonSuffixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a[a.length - 1 - i] === b[b.length - 1 - i]) {
    i++;
  }
  return i;
}

function commonPrefixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a[i] === b[i]) {
    i++;
  }
  return i;
}

/**
 * Resolve a highlight's character range inside `fullText`.
 * Priority:
 * 1. Exact match at `[startOffset, endOffset]`.
 * 2. Nearest match where `quote` + `prefix` + `suffix` score highest.
 * 3. First exact match of `quote` inside the chapter.
 */
export function resolveNoteRange(
  fullText: string,
  note: Pick<HighlightNote, 'quote' | 'prefix' | 'suffix' | 'startOffset' | 'endOffset'>,
): OffsetRange | null {
  const { quote, prefix, suffix, startOffset, endOffset } = note;
  if (!quote) return null;

  // 1. Fast path: exact match at stored offsets.
  if (
    startOffset >= 0 &&
    endOffset === startOffset + quote.length &&
    endOffset <= fullText.length &&
    fullText.slice(startOffset, endOffset) === quote
  ) {
    return { startOffset, endOffset };
  }

  // Collect all exact occurrences of `quote`.
  const occurrences: number[] = [];
  let from = 0;
  while (from <= fullText.length - quote.length) {
    const idx = fullText.indexOf(quote, from);
    if (idx === -1) break;
    occurrences.push(idx);
    from = idx + 1;
  }

  if (occurrences.length === 0) return null;
  if (occurrences.length === 1) {
    return { startOffset: occurrences[0], endOffset: occurrences[0] + quote.length };
  }

  // 2. Score each occurrence by matching prefix suffix & suffix prefix.
  let bestIdx = occurrences[0];
  let bestScore = -1;
  let bestDist = Infinity;

  for (const idx of occurrences) {
    const before = prefix
      ? fullText.slice(Math.max(0, idx - prefix.length), idx)
      : '';
    const after = suffix
      ? fullText.slice(idx + quote.length, idx + quote.length + suffix.length)
      : '';
    const score =
      (prefix ? commonSuffixLength(before, prefix) : 0) +
      (suffix ? commonPrefixLength(after, suffix) : 0);
    const dist = Math.abs(idx - startOffset);

    if (score > bestScore || (score === bestScore && dist < bestDist)) {
      bestScore = score;
      bestDist = dist;
      bestIdx = idx;
    }
  }

  // 3. When context offers no signal, fall back to the first exact match.
  const finalIdx = bestScore > 0 ? bestIdx : occurrences[0];
  return { startOffset: finalIdx, endOffset: finalIdx + quote.length };
}

function unwrapMarks(marks: Element[]): void {
  const parents = new Set<Node>();
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    parents.add(parent);
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  }
  for (const parent of parents) {
    parent.normalize();
  }
}

export function unwrapHighlight(root: HTMLElement, noteId: string): void {
  const marks = Array.from(
    root.querySelectorAll(`mark.kr-highlight[data-note-id="${escapeId(noteId)}"]`),
  );
  unwrapMarks(marks);
}

export function unwrapAllHighlights(root: HTMLElement): void {
  const marks = Array.from(root.querySelectorAll('mark.kr-highlight'));
  unwrapMarks(marks);
}

export function wrapTextRange(
  root: HTMLElement,
  startOffset: number,
  endOffset: number,
  note: Pick<HighlightNote, 'id' | 'color'>,
): HTMLElement[] {
  if (endOffset <= startOffset) return [];
  const doc = root.ownerDocument ?? document;
  const textNodes = collectTextNodes(root);
  const slices: Array<{ node: Text; localStart: number; localEnd: number }> = [];

  for (const entry of textNodes) {
    if (entry.end <= startOffset) continue;
    if (entry.start >= endOffset) break;
    const localStart = Math.max(0, startOffset - entry.start);
    const localEnd = Math.min(entry.node.data.length, endOffset - entry.start);
    if (localEnd > localStart) {
      slices.push({ node: entry.node, localStart, localEnd });
    }
  }

  const created: HTMLElement[] = [];
  for (const { node, localStart, localEnd } of slices) {
    if (!node.parentNode) continue;
    if (localEnd < node.data.length) {
      node.splitText(localEnd);
    }
    const target = localStart > 0 ? node.splitText(localStart) : node;
    const mark = doc.createElement('mark');
    mark.className = 'kr-highlight';
    mark.dataset.noteId = note.id;
    mark.dataset.color = note.color;
    target.parentNode!.insertBefore(mark, target);
    mark.appendChild(target);
    created.push(mark);
  }
  return created;
}

/**
 * Idempotently unwraps existing highlight marks and re-applies all highlights
 * belonging to `chapterId`. Returns resolved ranges keyed by note id.
 */
export function applyHighlights(
  root: HTMLElement,
  notes: readonly HighlightNote[],
  chapterId: string,
): Map<string, OffsetRange> {
  unwrapAllHighlights(root);
  const resolved = new Map<string, OffsetRange>();
  const chapterNotes = notes
    .filter((n) => n.chapterId === chapterId)
    .sort((a, b) => a.startOffset - b.startOffset);
  if (chapterNotes.length === 0) return resolved;

  const fullText = root.textContent ?? '';
  for (const note of chapterNotes) {
    const range = resolveNoteRange(fullText, note);
    if (!range) continue;
    resolved.set(note.id, range);
    wrapTextRange(root, range.startOffset, range.endOffset, note);
  }
  return resolved;
}

export function findHighlightMarks(root: HTMLElement, noteId: string): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      `mark.kr-highlight[data-note-id="${escapeId(noteId)}"]`,
    ),
  );
}

export function findHighlightRange(root: HTMLElement, noteId: string): Range | null {
  const marks = findHighlightMarks(root, noteId);
  if (marks.length === 0) return null;
  const doc = root.ownerDocument ?? document;
  const range = doc.createRange();
  range.setStartBefore(marks[0]);
  range.setEndAfter(marks[marks.length - 1]);
  return range;
}
