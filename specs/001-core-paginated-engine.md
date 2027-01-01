# 001 — Core paginated engine & public API

## Context

`ketab-reader` is a clean-room, open-source, zero-runtime-dependency TypeScript + CSS book reader inspired by the reading experience of Taaghche's web reader (`reader.taaghche.com`), designed for both Persian/RTL and English/LTR books on desktop and mobile.

Unlike Taaghche's web reader (which draws words onto `<canvas>` solely for DRM copy protection on paid books), `ketab-reader` renders real DOM content using CSS multi-column pagination. This preserves native text selection, crisp Persian/Arabic/CJK shaping, full screen-reader accessibility, crisp scaling at every DPR, and real DOM highlights — while delivering the same paginated 2-page spread feel.

## Goal

Scaffold the `ketab-reader` package, define its public manifest & API types, and build the DOM + CSS multi-column pagination engine with 2-page spread / 1-page switching, cross-chapter navigation, RTL/LTR seekbar with chapter preview tooltip, localized page counter, keyboard & touch swipe navigation, `localStorage` position persistence, and both `mountReader()` and `<ketab-reader>` exports.

## Dependencies

None (first spec in `ketab-reader`).

## Detailed requirements

### 1. Project scaffold & build outputs

- `package.json`:
  - `"name": "ketab-reader"`, `"type": "module"`, `"version": "0.1.0"`.
  - Zero runtime `dependencies`.
  - `devDependencies`: `typescript` (strict), `vite`, `vite-plugin-dts`, `vitest`, `happy-dom`.
  - `exports`:
    - `"."`: ESM (`./dist/ketab-reader.js`), types (`./dist/index.d.ts`).
    - `"./style.css"`: `./dist/ketab-reader.css`.
  - Scripts: `dev`, `build`, `test` (`vitest run`), `typecheck` (`tsc --noEmit`).
- `tsconfig.json`: `strict: true`, `target: "ES2022"`, `moduleResolution: "Bundler"`, `noUnusedLocals: true`, `noUnusedParameters: true`.
- `vite.config.ts`: library build outputting ESM (`dist/ketab-reader.js`), single extracted CSS bundle (`dist/ketab-reader.css`), and `.d.ts` files (`vite-plugin-dts`).
- Dev demo (`index.html` + `demo/`): serves two minimal fixture books — one Persian RTL (`demo/fixtures/fa-book/`) and one English LTR (`demo/fixtures/en-book/`) — with a toggle link between them so every feature is testable in both directions.

### 2. Book Manifest & Public API schema (`src/types.ts`)

```ts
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
```

### 3. Exports

- `mountReader(container: HTMLElement, options: ReaderOptions): Promise<ReaderInstance>`
- `registerCustomElement(tagName = 'ketab-reader'): void` (and side-effect-safe `KetabReaderElement` class extending `HTMLElement` observing `src`, `default-theme`, `back-url`, `storage-prefix` attributes, tearing down via `destroy()` in `disconnectedCallback`).
- Built-in locales: `faStrings` and `enStrings` (in `src/locales.ts`), plus `formatNumber(n, lang)` and `formatDate(timestamp, lang)` helpers using `Intl.NumberFormat` and `Intl.DateTimeFormat` (`fa-IR-u-ca-persian` for Persian Jalali dates, Gregorian for `en`).

### 4. Pagination engine (`src/engine/paginator.ts`)

- Renders active chapter HTML inside a scroll-locked viewport container using CSS multi-column layout:
  - **Double mode** (desktop `>= 768px` and `spread === 'double'`): `column-count: 2`, `column-gap: var(--kr-col-gap, 4rem)`, `column-fill: auto`, container height equal to viewport reading area height.
  - **Single mode** (mobile `< 768px` or `spread === 'single'`): `column-count: 1`, `column-gap: var(--kr-col-gap, 2rem)`, `column-fill: auto`, readable max measure (`max-width: 68ch`).
  - Horizontal translation (`transform: translate3d(...)`) moves cleanly by exact column stride (`stride = pageWidth + columnGap`, multiplied by `2` in double mode) with direction sign matching `dir` (`+` offset in RTL, `-` offset in LTR).
  - Images and `<figure>` / `<blockquote>` / `<pre>` blocks get `break-inside: avoid; max-width: 100%; max-height: 100%;` so nothing clips vertically across page boundaries.
- **Exact page count & stepping**:
  - Measures `scrollWidth` (or Range end rect for cross-browser RTL accuracy where Chromium/Safari/Firefox differ on `scrollWidth` with CSS columns) after fonts/images settle.
  - Clamps `pageInChapter` to `[0, maxStartPage]` in steps of `columnsPerSpread` (`1` or `2`).
  - Calling `nextPage()` at the end of a chapter fetches and opens the next chapter at page `0`.
  - Calling `prevPage()` at the start of a chapter fetches and opens the previous chapter at its last spread.
  - Prefetches adjacent chapters (`chapterIndex + 1`, `chapterIndex - 1`) in idle time after the current chapter renders.
- **Anchor preservation on resize/reflow**:
  - Before any font size, line height, font family, spread, alignment, or viewport resize reflow, captures the character offset of the first visible text node (via `caretRangeFromPoint` / `caretPositionFromPoint` with fallback to proportional offset).
  - After reflow, restores the page containing that offset (or exact target `anchor` ID if navigating via TOC/footnote).
- **Chapter cache**: In-memory `Map<string, string>` keyed by resolved chapter `src`. Relative URLs inside chapter HTML resolve cleanly against `book.json`'s base URL.
- **Error handling**: Failed chapter fetch shows an inline localized error state with a Retry button; malformed `book.json` throws a descriptive error from `mountReader()`.

### 5. Navigation & seekbar

- Side navigation arrows (`prev`/`next`), mirrored cleanly for RTL vs LTR (in RTL, right chevron = previous, left chevron = next — matching Taaghche).
- Keyboard navigation (ignored when focus is inside `<input>`, `<textarea>`, `<select>`, or `[contenteditable]`):
  - In RTL: `ArrowLeft` = next, `ArrowRight` = prev.
  - In LTR: `ArrowRight` = next, `ArrowLeft` = prev.
  - `PageDown` / `Space` (without Shift) = next; `PageUp` / `Shift+Space` = prev.
  - `Home` = first page of book; `End` = last page of book.
- Touch swipe (horizontal delta `> 50px`, horizontal ratio `> 1.5×` vertical, ignored when a non-empty text selection exists).
- Bottom progress seekbar (`<input type="range">` styled to mirror `dir`):
  - Shows a floating tooltip above the thumb while dragging/focusing with the target chapter title and estimated page number.
  - Dropping the thumb calls `goToPercent(value)`.
- Localized page counter below seekbar: e.g. `۵۱ از ۳۹۴` (`fa`) / `51 of 394` (`en`).
- Global page calculation uses chapter `weight` proportions (if weights are absent, defaults to equal weight `1` per chapter; once a chapter is loaded, its measured `pagesInChapter` updates its local weight estimate seamlessly without jumping the current reading position).

### 6. Persistence & URL sync

- Persists last reading location under `${storagePrefix}:progress:${manifest.id}` (`{ chapterId, anchorOffset, percent, updatedAt }`).
- Precedence on startup: `options.initialLocation` → saved `localStorage` location → first chapter page `0`.
- Invokes `onLocationChange(location)` (debounced ~150ms) so host sites can sync query/hash URLs via `history.replaceState`.

## Build order

1. Scaffold `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, and `src/types.ts`.
2. Add `src/locales.ts` (`faStrings`, `enStrings`, Persian digit + Jalali/Gregorian date formatters) and `src/storage.ts` (safe `localStorage` wrapper that degrades gracefully if storage throws).
3. Add `src/engine/loader.ts` (manifest loader, base-URL resolution, chapter cache, adjacent prefetch) and `src/engine/paginator.ts` (CSS multi-column layout, anchor capture/restore, cross-chapter stepping, seekbar math).
4. Add `src/reader.ts` (`mountReader`), `src/element.ts` (`<ketab-reader>` custom element), `src/index.ts` exports, and minimal `src/styles/reader.css` layout rules.
5. Add `demo/` RTL & LTR fixtures and `tests/` Vitest suites covering manifest loading, pagination math, RTL/LTR key mapping, `localStorage` persistence, and `formatNumber`/`formatDate`.

## Acceptance criteria

- [x] `npx tsc --noEmit`, `npm test`, and `npm run build` pass with zero errors and zero runtime dependencies in `package.json`.
- [x] `dist/` exports ESM JS, single CSS file, and `.d.ts` declarations (`mountReader` and `<ketab-reader>`).
- [x] Demo renders both a Persian RTL fixture (2-page spread on desktop, right-to-left stepping) and an English LTR fixture (2-page spread on desktop, left-to-right stepping).
- [x] `nextPage()` / `prevPage()` step cleanly across chapter boundaries without skipping or duplicating pages.
- [x] Resizing the viewport or changing spread mode keeps the reader anchored to the same paragraph/text offset.
- [x] Seekbar drag previews the target chapter title and jumps cleanly on release; page counter updates with localized digits.
- [x] `localStorage` restores the last position on reload, overridden cleanly when `initialLocation` is passed.
- [x] `onLocationChange` fires with valid `LocationState` on every page turn and chapter jump.
- [x] Unit tests cover pagination stride/clamp math, RTL/LTR keyboard mapping, Persian digit/Jalali formatting, storage fallback, and anchor restoration.
