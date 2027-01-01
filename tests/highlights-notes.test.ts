import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyHighlights,
  extractSelectionAnchor,
  findHighlightRange,
  resolveNoteRange,
  unwrapHighlight,
  wrapTextRange,
} from '../src/engine/highlights';
import { enStrings, faStrings } from '../src/locales';
import {
  createSafeStorage,
  loadNotes,
  notesKey,
  saveNotes,
} from '../src/storage';
import type { Bookmark, HighlightNote } from '../src/types';
import { createNoteDialog } from '../src/ui/note-dialog';
import {
  buildExportPayload,
  createNotesPane,
  mergeById,
  parseImportPayload,
  sortNotes,
} from '../src/ui/notes-pane';

function makeNote(overrides: Partial<HighlightNote> = {}): HighlightNote {
  return {
    id: 'n1',
    chapterId: 'ch1',
    chapterTitle: 'Chapter 1',
    quote: 'hello world',
    prefix: '',
    suffix: '',
    startOffset: 0,
    endOffset: 11,
    color: 'yellow',
    note: '',
    pageLabel: 1,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeBookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return {
    id: 'b1',
    chapterId: 'ch1',
    chapterTitle: 'Chapter 1',
    anchorOffset: 0,
    pageLabel: 1,
    excerpt: 'hello',
    createdAt: 1000,
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  globalThis.getSelection?.()?.removeAllRanges();
});

describe('highlights engine', () => {
  it('wraps and unwraps highlights cleanly across inline and paragraph elements', () => {
    const content = document.createElement('article');
    content.innerHTML = '<p>Start <em>bold <strong>and</strong> italic</em> end.</p><p>Next line.</p>';
    document.body.append(content);

    const originalText = content.textContent ?? '';
    const start = originalText.indexOf('bold');
    const end = originalText.indexOf('Next') + 4;

    const marks = wrapTextRange(content, start, end, { id: 'h1', color: 'olive' });
    expect(marks.length).toBeGreaterThanOrEqual(4);
    expect(marks.every((m) => m.dataset.noteId === 'h1' && m.dataset.color === 'olive')).toBe(true);
    expect(content.textContent).toBe(originalText);

    const range = findHighlightRange(content, 'h1');
    expect(range?.toString()).toBe(originalText.slice(start, end));

    unwrapHighlight(content, 'h1');
    expect(content.querySelectorAll('mark.kr-highlight').length).toBe(0);
    expect(content.textContent).toBe(originalText);
    // Adjacent text nodes normalized back into one node inside <p>
    expect(content.querySelector('p')?.firstChild?.nodeType).toBe(Node.TEXT_NODE);
  });

  it('re-applies highlights idempotently without duplicating mark nodes', () => {
    const content = document.createElement('article');
    content.innerHTML = '<p>Alpha beta gamma delta.</p>';
    const text = content.textContent ?? '';
    const note = makeNote({
      id: 'h-idem',
      quote: 'beta gamma',
      startOffset: text.indexOf('beta'),
      endOffset: text.indexOf('beta') + 'beta gamma'.length,
    });

    applyHighlights(content, [note], 'ch1');
    const count1 = content.querySelectorAll('mark.kr-highlight').length;
    applyHighlights(content, [note], 'ch1');
    const count2 = content.querySelectorAll('mark.kr-highlight').length;
    expect(count1).toBe(1);
    expect(count2).toBe(1);
    expect(content.textContent).toBe(text);
  });

  it('re-anchors via prefix/suffix after simulated text insertion and disambiguates duplicates', () => {
    const original = 'First target word here. Second target word there.';
    const secondStart = original.indexOf('target', 10);
    const note = makeNote({
      quote: 'target',
      prefix: original.slice(secondStart - 10, secondStart),
      suffix: original.slice(secondStart + 6, secondStart + 16),
      startOffset: secondStart,
      endOffset: secondStart + 6,
    });

    // Simulate prepending a new paragraph before the original text.
    const shifted = 'NEW INTRO PARAGRAPH. ' + original;
    const resolved = resolveNoteRange(shifted, note);
    expect(resolved).not.toBeNull();
    expect(resolved!.startOffset).toBe(shifted.indexOf('Second target') + 'Second '.length);
    expect(shifted.slice(resolved!.startOffset, resolved!.endOffset)).toBe('target');

    // Without context, falls back to first exact match.
    const noContext = makeNote({ quote: 'target', startOffset: 999, endOffset: 1005 });
    expect(resolveNoteRange(shifted, noContext)).toEqual({
      startOffset: shifted.indexOf('target'),
      endOffset: shifted.indexOf('target') + 6,
    });
  });

  it('extracts trimmed selection anchor with prefix and suffix', () => {
    const content = document.createElement('article');
    content.innerHTML = '<p>Before <strong>chosen words</strong> after.</p>';
    document.body.append(content);
    const full = content.textContent ?? '';
    const strongText = content.querySelector('strong')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(strongText, 0);
    range.setEnd(strongText, strongText.data.length);

    const anchor = extractSelectionAnchor(content, range);
    expect(anchor).not.toBeNull();
    expect(anchor!.quote).toBe('chosen words');
    expect(anchor!.prefix).toBe('Before ');
    expect(anchor!.suffix).toBe(' after.');
    expect(full.slice(anchor!.startOffset, anchor!.endOffset)).toBe('chosen words');
  });
});

describe('notes storage', () => {
  it('roundtrips notes and drops invalid entries', () => {
    const storage = createSafeStorage(null);
    const valid = makeNote({ id: 'n-ok', color: 'pink', note: 'My note' });
    saveNotes(storage, 'kr', 'book-1', [valid]);
    expect(storage.get(notesKey('kr', 'book-1'))).toBeTruthy();
    expect(loadNotes(storage, 'kr', 'book-1')).toEqual([valid]);

    storage.set(
      notesKey('kr', 'book-bad'),
      JSON.stringify([valid, { id: 'missing-quote', chapterId: 'ch1' }, 'junk']),
    );
    expect(loadNotes(storage, 'kr', 'book-bad')).toEqual([valid]);

    storage.set(notesKey('kr', 'book-corrupt'), '{bad json');
    expect(loadNotes(storage, 'kr', 'book-corrupt')).toEqual([]);
  });
});

describe('note dialog & erase confirmation flow', () => {
  function setupDialog(width = 1280) {
    Object.defineProperty(globalThis, 'innerWidth', { value: width, configurable: true });
    const root = document.createElement('div');
    const content = document.createElement('article');
    content.innerHTML = '<p>One two three four five.</p>';
    root.append(content);
    document.body.append(root);

    const onSubmit = vi.fn();
    const onDelete = vi.fn();
    const dialog = createNoteDialog({
      root,
      content,
      strings: enStrings,
      canOpen: () => true,
      onSubmit,
      onDelete,
    });
    root.append(dialog.el, dialog.confirmBackdrop, dialog.confirmEl);
    return { root, content, dialog, onSubmit, onDelete };
  }

  it('opens on desktop mouseup, supports highlight-only submit, and hides eraser in new mode', () => {
    const { content, dialog, onSubmit } = setupDialog(1280);
    const textNode = content.querySelector('p')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 4);
    range.setEnd(textNode, 13);
    const sel = globalThis.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    content.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    expect(dialog.isOpen()).toBe(true);
    const eraserBtn = dialog.el.querySelector('.kr-note-eraser') as HTMLButtonElement;
    expect(eraserBtn.hidden).toBe(true);

    // Select green swatch and submit with empty note (highlight-only)
    (dialog.el.querySelector('.kr-note-swatch[data-color="green"]') as HTMLButtonElement).click();
    (dialog.el.querySelector('.kr-note-submit') as HTMLButtonElement).click();

    expect(dialog.isOpen()).toBe(false);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        existingId: undefined,
        color: 'green',
        note: '',
        anchor: expect.objectContaining({ quote: 'two three' }),
      }),
    );
  });

  it('keeps note dialog open when canceling erase confirm and deletes when confirming', () => {
    const { dialog, onDelete } = setupDialog(1280);
    const note = makeNote({ id: 'edit-1', color: 'blue', note: 'Keep me' });
    dialog.openForEdit(note);

    const eraserBtn = dialog.el.querySelector('.kr-note-eraser') as HTMLButtonElement;
    expect(eraserBtn.hidden).toBe(false);

    eraserBtn.click();
    expect(dialog.isConfirmOpen()).toBe(true);
    expect(dialog.isOpen()).toBe(true);
    expect(dialog.confirmEl.getAttribute('aria-modal')).toBe('true');

    // Cancel keeps edit dialog alive and does not delete
    (dialog.confirmEl.querySelector('.kr-confirm-cancel') as HTMLButtonElement).click();
    expect(dialog.isConfirmOpen()).toBe(false);
    expect(dialog.isOpen()).toBe(true);
    expect(onDelete).not.toHaveBeenCalled();

    // Open again and confirm delete
    eraserBtn.click();
    (dialog.confirmEl.querySelector('.kr-confirm-delete') as HTMLButtonElement).click();
    expect(dialog.isConfirmOpen()).toBe(false);
    expect(dialog.isOpen()).toBe(false);
    expect(onDelete).toHaveBeenCalledWith('edit-1');
  });

  it('opens on mobile debounced selectionchange without immediate popup', () => {
    vi.useFakeTimers();
    const { content, dialog } = setupDialog(390);
    const textNode = content.querySelector('p')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 7);
    const sel = globalThis.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    document.dispatchEvent(new Event('selectionchange'));
    expect(dialog.isOpen()).toBe(false);
    vi.advanceTimersByTime(360);
    expect(dialog.isOpen()).toBe(true);
    dialog.destroy();
  });

  it('submits on Ctrl+Enter and cancels confirm before dialog on Escape', () => {
    const { dialog, onSubmit } = setupDialog(1280);
    dialog.openForEdit(makeNote({ id: 'kbd-1', note: 'Original' }));
    const textarea = dialog.el.querySelector('.kr-note-textarea') as HTMLTextAreaElement;
    textarea.value = 'Updated';

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ existingId: 'kbd-1', note: 'Updated' }),
    );

    dialog.openForEdit(makeNote({ id: 'kbd-2' }));
    dialog.openConfirm();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog.isConfirmOpen()).toBe(false);
    expect(dialog.isOpen()).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog.isOpen()).toBe(false);
    dialog.destroy();
  });

  it('ignores Text-node selections inside links and footnotes', () => {
    vi.useFakeTimers();
    const { content, dialog } = setupDialog(390);
    content.innerHTML =
      '<p><a href="#fn1">link text</a></p><section class="footnotes"><p>footnote body</p></section>';

    for (const selector of ['a', '.footnotes p']) {
      const textNode = content.querySelector(selector)!.firstChild as Text;
      const range = document.createRange();
      range.setStart(textNode, 0);
      range.setEnd(textNode, textNode.data.length);
      const sel = globalThis.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);

      content.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      expect(dialog.isOpen()).toBe(false);

      document.dispatchEvent(new Event('selectionchange'));
      vi.advanceTimersByTime(360);
      expect(dialog.isOpen()).toBe(false);
    }
    dialog.destroy();
  });

  it('wires aria-describedby and traps Tab focus inside the confirm modal', () => {
    const { dialog } = setupDialog(1280);
    dialog.openForEdit(makeNote({ id: 'trap-1' }));
    dialog.openConfirm();

    const descId = dialog.confirmEl.getAttribute('aria-describedby');
    expect(descId).toBeTruthy();
    expect(dialog.confirmEl.querySelector(`#${descId}`)?.textContent).toBe(
      enStrings.eraseConfirmText,
    );

    const cancelBtn = dialog.confirmEl.querySelector('.kr-confirm-cancel') as HTMLButtonElement;
    const deleteBtn = dialog.confirmEl.querySelector('.kr-confirm-delete') as HTMLButtonElement;
    expect(document.activeElement).toBe(cancelBtn);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(deleteBtn);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    expect(document.activeElement).toBe(cancelBtn);
    dialog.destroy();
  });
});

describe('notes pane & JSON export/import', () => {
  it('sorts notes by chapter order then offset and renders empty-note placeholder in fa', () => {
    const chapters = [{ id: 'ch1' }, { id: 'ch2' }];
    const n1 = makeNote({ id: 'n-ch2', chapterId: 'ch2', startOffset: 5, note: 'Later chapter' });
    const n2 = makeNote({ id: 'n-ch1-b', chapterId: 'ch1', startOffset: 20, note: '' });
    const n3 = makeNote({ id: 'n-ch1-a', chapterId: 'ch1', startOffset: 2, note: 'First' });

    expect(sortNotes([n1, n2, n3], chapters).map((n) => n.id)).toEqual([
      'n-ch1-a',
      'n-ch1-b',
      'n-ch2',
    ]);

    const pane = createNotesPane({
      bookId: 'fa-book',
      lang: 'fa',
      strings: faStrings,
      chapters,
      getExportData: () => ({ bookmarks: [], notes: [n1, n2, n3] }),
      onNavigate: vi.fn(),
      onEdit: vi.fn(),
      onImport: () => ({ syncedNotes: 0, syncedBookmarks: 0 }),
    });
    pane.render([n1, n2, n3]);
    expect(pane.el.textContent).toContain('(بدون یادداشت)');
  });

  it('validates JSON import schema strictly and rejects malformed payloads', () => {
    const payload = buildExportPayload('book-1', [makeBookmark()], [makeNote({ note: 'Saved' })]);
    const parsed = parseImportPayload(JSON.stringify(payload), 'book-1');
    expect(parsed.bookmarks).toHaveLength(1);
    expect(parsed.notes).toHaveLength(1);

    expect(() => parseImportPayload(JSON.stringify(payload), 'book-2')).toThrow(/book-1/);
    expect(() => parseImportPayload('{bad')).toThrow();
    expect(() => parseImportPayload('[]')).toThrow();
    expect(() => parseImportPayload(JSON.stringify({ ...payload, version: 2 }))).toThrow();
    expect(() => parseImportPayload(JSON.stringify({ ...payload, bookId: '' }))).toThrow();
    expect(() => parseImportPayload(JSON.stringify({ ...payload, notes: 'not-array' }))).toThrow();
    expect(() =>
      parseImportPayload(JSON.stringify({ ...payload, notes: [{ id: 'x', chapterId: 'ch1' }] })),
    ).toThrow();
    expect(() =>
      parseImportPayload(
        JSON.stringify({ ...payload, notes: [makeNote({ color: 'purple' as never })] }),
      ),
    ).toThrow();
    expect(() =>
      parseImportPayload(
        JSON.stringify({ ...payload, notes: [makeNote({ startOffset: 'bad' as never })] }),
      ),
    ).toThrow();
    expect(() =>
      parseImportPayload(
        JSON.stringify({ ...payload, notes: [makeNote({ note: 123 as never })] }),
      ),
    ).toThrow();
  });

  it('merges imported entries by id without wiping existing items', () => {
    const existing = [
      makeNote({ id: 'a', note: 'Old A', updatedAt: 100 }),
      makeNote({ id: 'b', note: 'Keep B', updatedAt: 200 }),
    ];
    const incoming = [
      makeNote({ id: 'a', note: 'New A', updatedAt: 300 }),
      makeNote({ id: 'c', note: 'Added C', updatedAt: 150 }),
    ];
    const merged = mergeById(existing, incoming);
    expect(merged.map((n) => [n.id, n.note])).toEqual([
      ['a', 'New A'],
      ['b', 'Keep B'],
      ['c', 'Added C'],
    ]);
  });
});
