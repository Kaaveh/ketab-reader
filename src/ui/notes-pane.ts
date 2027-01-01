import { formatDate, formatNumber } from '../locales';
import { sanitizeBookmark, sanitizeNote } from '../storage';
import type { Bookmark, ChapterRef, HighlightNote, LocaleStrings } from '../types';
import { extractExcerpt } from './bookmarks-pane';
import { createIcon } from './icons';

export interface ExportPayload {
  version: 1;
  bookId: string;
  bookmarks: Bookmark[];
  notes: HighlightNote[];
}

export interface ParsedImportPayload {
  bookmarks: Bookmark[];
  notes: HighlightNote[];
}

export function sortNotes(
  notes: readonly HighlightNote[],
  chapters: readonly Pick<ChapterRef, 'id'>[],
): HighlightNote[] {
  const order = new Map<string, number>();
  chapters.forEach((ch, idx) => order.set(ch.id, idx));
  return [...notes].sort((a, b) => {
    const ia = order.get(a.chapterId) ?? Number.MAX_SAFE_INTEGER;
    const ib = order.get(b.chapterId) ?? Number.MAX_SAFE_INTEGER;
    if (ia !== ib) return ia - ib;
    if (a.startOffset !== b.startOffset) return a.startOffset - b.startOffset;
    return a.createdAt - b.createdAt;
  });
}

export function buildExportPayload(
  bookId: string,
  bookmarks: readonly Bookmark[],
  notes: readonly HighlightNote[],
): ExportPayload {
  return {
    version: 1,
    bookId,
    bookmarks: [...bookmarks],
    notes: [...notes],
  };
}

export function parseImportPayload(raw: string): ParsedImportPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON file.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid export format: expected a JSON object.');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error('Unsupported export version.');
  }
  if (typeof obj.bookId !== 'string' || !obj.bookId) {
    throw new Error('Invalid export format: missing bookId.');
  }
  if (!Array.isArray(obj.bookmarks) || !Array.isArray(obj.notes)) {
    throw new Error('Invalid export format: bookmarks and notes must be arrays.');
  }

  const bookmarks: Bookmark[] = [];
  for (const item of obj.bookmarks) {
    const bm = sanitizeBookmark(item);
    if (!bm) {
      throw new Error('Invalid bookmark entry in import file.');
    }
    bookmarks.push(bm);
  }

  const notes: HighlightNote[] = [];
  for (const item of obj.notes) {
    const note = sanitizeNote(item);
    if (!note) {
      throw new Error('Invalid note entry in import file.');
    }
    notes.push(note);
  }

  return { bookmarks, notes };
}

export function mergeById<T extends { id: string; createdAt?: number; updatedAt?: number }>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      continue;
    }
    const prevTs = prev.updatedAt ?? prev.createdAt ?? 0;
    const nextTs = item.updatedAt ?? item.createdAt ?? 0;
    if (nextTs >= prevTs) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

function triggerJsonDownload(filename: string, data: ExportPayload): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface NotesPaneOptions {
  bookId: string;
  lang: string;
  strings: LocaleStrings;
  chapters: readonly Pick<ChapterRef, 'id'>[];
  getExportData: () => { bookmarks: readonly Bookmark[]; notes: readonly HighlightNote[] };
  onNavigate: (note: HighlightNote) => void;
  onEdit: (note: HighlightNote) => void;
  onImport: (rawJson: string) => { addedNotes: number; addedBookmarks: number };
}

export interface NotesPaneController {
  el: HTMLDivElement;
  render: (notes: readonly HighlightNote[]) => void;
  setStatus: (message: string, isError?: boolean) => void;
}

export function createNotesPane(opts: NotesPaneOptions): NotesPaneController {
  const { bookId, lang, strings, chapters, getExportData, onNavigate, onEdit, onImport } = opts;

  const el = document.createElement('div');
  el.className = 'kr-notes-pane';

  const listWrap = document.createElement('div');
  listWrap.className = 'kr-notes-list-wrap';

  const toolbar = document.createElement('div');
  toolbar.className = 'kr-notes-toolbar';

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'kr-notes-tool-btn';
  exportBtn.textContent = strings.exportNotes;

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'kr-notes-tool-btn';
  importBtn.textContent = strings.importNotes;

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'application/json,.json';
  fileInput.className = 'kr-notes-file-input';
  fileInput.hidden = true;

  const statusEl = document.createElement('p');
  statusEl.className = 'kr-notes-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.hidden = true;

  toolbar.append(exportBtn, importBtn, fileInput);
  el.append(listWrap, statusEl, toolbar);

  function setStatus(message: string, isError = false): void {
    statusEl.textContent = message;
    statusEl.dataset.error = String(isError);
    statusEl.hidden = !message;
  }

  exportBtn.addEventListener('click', () => {
    const { bookmarks, notes } = getExportData();
    const payload = buildExportPayload(bookId, bookmarks, notes);
    const safeId = bookId.replace(/[^a-zA-Z0-9._-]+/g, '-') || 'book';
    triggerJsonDownload(`ketab-notes-${safeId}.json`, payload);
    setStatus('', false);
  });

  importBtn.addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    void file
      .text()
      .then((text) => {
        const result = onImport(text);
        const total = result.addedNotes + result.addedBookmarks;
        const msg = lang.toLowerCase().startsWith('fa')
          ? `${formatNumber(total, lang)} مورد همگام‌سازی شد.`
          : `Synced ${formatNumber(total, lang)} item${total === 1 ? '' : 's'}.`;
        setStatus(msg, false);
      })
      .catch((err: unknown) => {
        const fallback = lang.toLowerCase().startsWith('fa')
          ? 'فایل JSON نامعتبر است.'
          : 'Invalid JSON file.';
        setStatus(err instanceof Error && err.message ? `${fallback} (${err.message})` : fallback, true);
      });
  });

  function render(notes: readonly HighlightNote[]): void {
    listWrap.replaceChildren();
    const sorted = sortNotes(notes, chapters);
    if (sorted.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'kr-drawer-empty';
      empty.textContent = strings.noNotes;
      listWrap.append(empty);
      return;
    }

    const list = document.createElement('ul');
    list.className = 'kr-note-list';

    for (const item of sorted) {
      const li = document.createElement('li');
      li.className = 'kr-note-item';
      li.dataset.color = item.color;

      const bar = document.createElement('span');
      bar.className = 'kr-note-color-bar';
      bar.setAttribute('aria-hidden', 'true');

      const rowBtn = document.createElement('button');
      rowBtn.type = 'button';
      rowBtn.className = 'kr-note-row';
      rowBtn.addEventListener('click', () => onNavigate(item));

      const body = document.createElement('p');
      body.className = item.note ? 'kr-note-body' : 'kr-note-body is-empty';
      body.textContent = item.note || `(${strings.emptyNoteLabel})`;

      const quote = document.createElement('p');
      quote.className = 'kr-note-quote';
      quote.textContent = extractExcerpt(item.quote, 100);

      const meta = document.createElement('div');
      meta.className = 'kr-note-meta';

      const ch = document.createElement('span');
      ch.className = 'kr-note-chapter';
      ch.textContent = item.chapterTitle;

      const page = document.createElement('span');
      page.className = 'kr-note-page';
      page.textContent = `${strings.pageLabel} ${formatNumber(item.pageLabel, lang)}`;

      const date = document.createElement('span');
      date.className = 'kr-note-date';
      date.textContent = formatDate(item.updatedAt || item.createdAt, lang, 'numeric');

      meta.append(ch, page, date);
      rowBtn.append(body, quote, meta);

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'kr-note-edit-btn';
      editBtn.setAttribute('aria-label', strings.notes);
      editBtn.append(createIcon('note'));
      editBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        onEdit(item);
      });

      li.append(bar, rowBtn, editBtn);
      list.append(li);
    }

    listWrap.append(list);
  }

  return { el, render, setStatus };
}
