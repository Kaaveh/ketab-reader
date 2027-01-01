export type Direction = 'rtl' | 'ltr';
export type ThemeId = 'white' | 'cream' | 'gray' | 'black';
export type TextAlignMode = 'start' | 'justify';
export type SpreadMode = 'single' | 'double';

export interface ChapterRef {
  /** Stable unique ID within the book (used in URLs, storage, highlights). */
  id: string;
  /** Plain-text chapter title (shown in top bar, seekbar tooltip, lists). */
  title: string;
  /** Relative or absolute URL to a sanitized HTML fragment for this chapter. */
  src: string;
  /** Optional relative weight for global progress & estimated page counts (defaults to 1). */
  weight?: number;
}

export interface TocNode {
  title: string;
  /** Optional chapter ID; section headers without their own page omit this. */
  chapterId?: string;
  /** Optional element ID anchor inside the target chapter. */
  anchor?: string;
  /** Child nodes (rendered indented up to 4 levels deep). */
  children?: TocNode[];
}

export interface BookManifest {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  lang: string; // BCP 47, e.g. 'fa', 'en'
  dir: Direction;
  chapters: ChapterRef[];
  toc: TocNode[];
  /** Optional prebuilt search index JSON URL. */
  searchIndexUrl?: string;
  /** Optional font list overriding reader defaults. */
  fonts?: FontOption[];
}

export interface FontOption {
  id: string;
  label: string;
  family: string;
}

export interface LocationState {
  chapterId: string;
  chapterIndex: number;
  pageInChapter: number; // 0-indexed column/spread start page
  pagesInChapter: number;
  globalPage: number; // 1-indexed estimated book page
  totalPages: number; // estimated total book pages
  percent: number; // 0..100
  /** Character offset of the first visible text node in the chapter for reflow anchoring. */
  anchorOffset: number;
}

export interface ReaderSettings {
  theme: ThemeId;
  fontSize: number; // px, clamped 13..30, default 18
  lineHeight: number; // multiplier, clamped 1.3..2.4, default 1.9
  align: TextAlignMode; // default 'justify'
  spread: SpreadMode; // default 'double' (auto-forced 'single' when viewport < 768px)
  fontId: string; // matches FontOption.id
}

export interface LocaleStrings {
  settings: string;
  toc: string;
  bookmarks: string;
  notes: string;
  search: string;
  back: string;
  of: string;
  prevPage: string;
  nextPage: string;
  resetSettings: string;
  fontSize: string;
  lineSpacing: string;
  fontFamily: string;
  alignStart: string;
  alignJustify: string;
  singlePage: string;
  doublePage: string;
  save: string;
  cancel: string;
  delete: string;
  notePlaceholder: string;
  emptyNoteLabel: string;
  eraseConfirmText: string;
  noBookmarks: string;
  noNotes: string;
  searchPlaceholder: string;
  noSearchResults: string;
  addBookmark: string;
  removeBookmark: string;
  exportNotes: string;
  importNotes: string;
  loadError: string;
  retry: string;
  pageLabel: string;
  close: string;
}

export interface ReaderOptions {
  /** URL to `book.json` OR an inline `BookManifest` object. */
  src: string | BookManifest;
  /** Initial location override (e.g. parsed from URL query params). */
  initialLocation?: { chapterId: string; page?: number; anchor?: string };
  /** Default theme used ONLY when no theme is saved in localStorage for this reader. */
  defaultTheme?: ThemeId;
  /** Override UI strings; defaults to `fa` when `manifest.lang` starts with `fa`, else `en`. */
  strings?: Partial<LocaleStrings>;
  /** Back button destination URL or click handler. */
  backUrl?: string;
  onBack?: () => void;
  /** Optional brand link/logo rendered on the start edge of the top bar (desktop). */
  brand?: { label: string; href: string; logoUrl?: string };
  /** Fired whenever chapter/page changes (debounced), suitable for `history.replaceState`. */
  onLocationChange?: (location: LocationState) => void;
  /** Override localStorage key prefix (default: `ketab-reader`). */
  storagePrefix?: string;
  /** Optional sanitizer hook applied to fetched chapter HTML before injection. */
  sanitizeHtml?: (html: string) => string;
}

export interface ReaderInstance {
  goToChapter(chapterId: string, options?: { page?: number; anchor?: string }): Promise<void>;
  goToPercent(percent: number): Promise<void>;
  nextPage(): Promise<void>;
  prevPage(): Promise<void>;
  getLocation(): LocationState;
  getSettings(): ReaderSettings;
  updateSettings(patch: Partial<ReaderSettings>): void;
  destroy(): void;
}

export interface SavedProgress {
  chapterId: string;
  anchorOffset: number;
  percent: number;
  updatedAt: number;
}

export interface Bookmark {
  id: string;
  chapterId: string;
  chapterTitle: string;
  anchorOffset: number;
  pageLabel: number; // estimated global page at time of creation
  excerpt: string; // first ~80 chars of visible page text
  createdAt: number; // epoch ms
}

export type HighlightColorId = 'yellow' | 'green' | 'blue' | 'pink' | 'olive';

export interface HighlightNote {
  id: string;
  chapterId: string;
  chapterTitle: string;
  /** Exact selected plain text. */
  quote: string;
  /** Up to 32 chars immediately before the quote for disambiguation. */
  prefix: string;
  /** Up to 32 chars immediately after the quote for disambiguation. */
  suffix: string;
  /** Start character offset within the chapter's normalized plain text (fast path). */
  startOffset: number;
  endOffset: number;
  color: HighlightColorId;
  /** Optional note body; empty string means highlight-only. */
  note: string;
  /** Estimated global page at creation (updated when chapter renders). */
  pageLabel: number;
  createdAt: number;
  updatedAt: number;
}
