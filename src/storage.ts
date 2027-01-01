import type {
  Bookmark,
  HighlightColorId,
  HighlightNote,
  ReaderSettings,
  SavedProgress,
} from './types';

export const DEFAULT_STORAGE_PREFIX = 'ketab-reader';

export const HIGHLIGHT_COLORS: readonly HighlightColorId[] = [
  'yellow',
  'green',
  'blue',
  'pink',
  'olive',
];

const VALID_HIGHLIGHT_COLORS = new Set<string>(HIGHLIGHT_COLORS);

export interface SafeStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export function createSafeStorage(backing?: Storage | null): SafeStorage {
  const memory = new Map<string, string>();
  const getStore = (): Storage | null => {
    if (backing !== undefined) return backing;
    try {
      return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
        ? globalThis.localStorage
        : null;
    } catch {
      return null;
    }
  };

  return {
    get(key) {
      const store = getStore();
      if (store) {
        try {
          return store.getItem(key);
        } catch {
          // Fall through to in-memory fallback when storage is blocked.
        }
      }
      return memory.get(key) ?? null;
    },
    set(key, value) {
      const store = getStore();
      if (store) {
        try {
          store.setItem(key, value);
          return;
        } catch {
          // Fall through on QuotaExceededError / SecurityError.
        }
      }
      memory.set(key, value);
    },
    remove(key) {
      const store = getStore();
      if (store) {
        try {
          store.removeItem(key);
        } catch {
          // Ignore removal errors on blocked storage.
        }
      }
      memory.delete(key);
    },
  };
}

export function progressKey(prefix: string, bookId: string): string {
  return `${prefix}:progress:${bookId}`;
}

export function settingsKey(prefix: string): string {
  return `${prefix}:settings`;
}

export function bookmarksKey(prefix: string, bookId: string): string {
  return `${prefix}:bookmarks:${bookId}`;
}

export function notesKey(prefix: string, bookId: string): string {
  return `${prefix}:notes:${bookId}`;
}

export function loadProgress(
  storage: SafeStorage,
  prefix: string,
  bookId: string,
): SavedProgress | null {
  const raw = storage.get(progressKey(prefix, bookId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    if (typeof parsed.chapterId !== 'string' || !parsed.chapterId) return null;
    return {
      chapterId: parsed.chapterId,
      anchorOffset:
        typeof parsed.anchorOffset === 'number' && Number.isFinite(parsed.anchorOffset)
          ? Math.max(0, parsed.anchorOffset)
          : 0,
      percent:
        typeof parsed.percent === 'number' && Number.isFinite(parsed.percent)
          ? Math.min(100, Math.max(0, parsed.percent))
          : 0,
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : 0,
    };
  } catch {
    return null;
  }
}

export function saveProgress(
  storage: SafeStorage,
  prefix: string,
  bookId: string,
  progress: SavedProgress,
): void {
  storage.set(progressKey(prefix, bookId), JSON.stringify(progress));
}

export function loadSettings(
  storage: SafeStorage,
  prefix: string,
): Partial<ReaderSettings> {
  const raw = storage.get(settingsKey(prefix));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<ReaderSettings>) : {};
  } catch {
    return {};
  }
}

export function saveSettings(
  storage: SafeStorage,
  prefix: string,
  settings: ReaderSettings,
): void {
  storage.set(settingsKey(prefix), JSON.stringify(settings));
}

export function sanitizeBookmark(item: unknown): Bookmark | null {
  if (!item || typeof item !== 'object') return null;
  const b = item as Partial<Bookmark>;
  if (typeof b.id !== 'string' || !b.id) return null;
  if (typeof b.chapterId !== 'string' || !b.chapterId) return null;
  return {
    id: b.id,
    chapterId: b.chapterId,
    chapterTitle: typeof b.chapterTitle === 'string' ? b.chapterTitle : '',
    anchorOffset:
      typeof b.anchorOffset === 'number' && Number.isFinite(b.anchorOffset)
        ? Math.max(0, b.anchorOffset)
        : 0,
    pageLabel:
      typeof b.pageLabel === 'number' && Number.isFinite(b.pageLabel)
        ? Math.max(1, Math.round(b.pageLabel))
        : 1,
    excerpt: typeof b.excerpt === 'string' ? b.excerpt : '',
    createdAt:
      typeof b.createdAt === 'number' && Number.isFinite(b.createdAt)
        ? b.createdAt
        : 0,
  };
}

export function loadBookmarks(
  storage: SafeStorage,
  prefix: string,
  bookId: string,
): Bookmark[] {
  const raw = storage.get(bookmarksKey(prefix, bookId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: Bookmark[] = [];
    for (const item of parsed) {
      const bm = sanitizeBookmark(item);
      if (bm) result.push(bm);
    }
    return result;
  } catch {
    return [];
  }
}

export function saveBookmarks(
  storage: SafeStorage,
  prefix: string,
  bookId: string,
  bookmarks: readonly Bookmark[],
): void {
  storage.set(bookmarksKey(prefix, bookId), JSON.stringify(bookmarks));
}

export function sanitizeNote(item: unknown): HighlightNote | null {
  if (!item || typeof item !== 'object') return null;
  const n = item as Partial<HighlightNote>;
  if (typeof n.id !== 'string' || !n.id) return null;
  if (typeof n.chapterId !== 'string' || !n.chapterId) return null;
  if (typeof n.quote !== 'string' || !n.quote) return null;
  const startOffset =
    typeof n.startOffset === 'number' && Number.isFinite(n.startOffset)
      ? Math.max(0, Math.floor(n.startOffset))
      : 0;
  const rawEnd =
    typeof n.endOffset === 'number' && Number.isFinite(n.endOffset)
      ? Math.max(startOffset, Math.floor(n.endOffset))
      : startOffset + n.quote.length;
  const color: HighlightColorId =
    typeof n.color === 'string' && VALID_HIGHLIGHT_COLORS.has(n.color)
      ? (n.color as HighlightColorId)
      : 'yellow';
  const createdAt =
    typeof n.createdAt === 'number' && Number.isFinite(n.createdAt)
      ? n.createdAt
      : 0;
  const updatedAt =
    typeof n.updatedAt === 'number' && Number.isFinite(n.updatedAt)
      ? n.updatedAt
      : createdAt;
  return {
    id: n.id,
    chapterId: n.chapterId,
    chapterTitle: typeof n.chapterTitle === 'string' ? n.chapterTitle : '',
    quote: n.quote,
    prefix: typeof n.prefix === 'string' ? n.prefix : '',
    suffix: typeof n.suffix === 'string' ? n.suffix : '',
    startOffset,
    endOffset: rawEnd,
    color,
    note: typeof n.note === 'string' ? n.note : '',
    pageLabel:
      typeof n.pageLabel === 'number' && Number.isFinite(n.pageLabel)
        ? Math.max(1, Math.round(n.pageLabel))
        : 1,
    createdAt,
    updatedAt,
  };
}

export function loadNotes(
  storage: SafeStorage,
  prefix: string,
  bookId: string,
): HighlightNote[] {
  const raw = storage.get(notesKey(prefix, bookId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: HighlightNote[] = [];
    for (const item of parsed) {
      const note = sanitizeNote(item);
      if (note) result.push(note);
    }
    return result;
  } catch {
    return [];
  }
}

export function saveNotes(
  storage: SafeStorage,
  prefix: string,
  bookId: string,
  notes: readonly HighlightNote[],
): void {
  storage.set(notesKey(prefix, bookId), JSON.stringify(notes));
}
