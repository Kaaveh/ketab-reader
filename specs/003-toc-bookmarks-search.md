# 003 — Unified drawer: TOC, bookmarks & full-text search

## Context

Taaghche's reader provides a single unified Content Panel (`#content-panel`) opened from the top toolbar that swaps between tabs instead of cluttering the toolbar with multiple separate panels. On desktop it opens as a generous floating panel; on mobile it becomes a full-viewport sheet with a back button in the tab strip.

## Goal

Add the unified tabbed Content Drawer with four tabs — **TOC**, **Bookmarks**, **Notes** (placeholder slot populated by spec 004), and **Search** — along with a page dog-ear bookmark toggle and Persian-aware full-text search.

## Dependencies

002 (chrome, themes, typography, footnotes & mobile UX).

## Detailed requirements

### 1. Unified Content Drawer (`src/ui/drawer.ts`)

- Single panel element anchored to the Drawer toolbar button:
  - **Desktop (`>= 768px`)**: width `min(380px, 90vw)`, max-height `calc(100dvh - 110px)`, themed with `--kr-surface-bg` / `--kr-border` / subtle shadow, scrollable body with themed thin scrollbars (`scrollbar-color` + `::-webkit-scrollbar`).
  - **Mobile (`< 768px`)**: full-viewport overlay (`inset: 0; height: 100dvh; width: 100%`) with safe-area padding and a clear Back/Close button in the tab header row.
- Tab strip (`role="tablist"`):
  - `TOC` (`فهرست`)
  - `Bookmarks` (`نشانک‌ها`)
  - `Notes` (`یادداشت‌ها`) — wired to empty state in 003, replaced by full list in 004.
  - `Search` (`جستجو`)
- Keyboard support: `ArrowLeft`/`ArrowRight` switches tabs (direction-aware), `Escape` closes drawer and returns focus to the trigger button.
- Desktop convenience: optionally expose a secondary quick-open toolbar icon for Notes and Search (opening the same single panel pre-selected to that tab, matching Taaghche's `#notes-icon` pattern); hidden on mobile where the tab strip serves all switching.

### 2. Hierarchical Table of Contents (`src/ui/toc-pane.ts`)

- Renders `manifest.toc` recursively as an indented tree (`.kr-toc-depth-0` through `.kr-toc-depth-4` using logical `padding-inline-start`).
- Section nodes without `chapterId` render as collapsible group headers (direction-aware chevron: points toward reading direction when collapsed — left in RTL, right in LTR — and down when expanded).
- Leaf nodes (and section nodes with a `chapterId`) jump to that chapter (and optional `anchor`), close the drawer, and update focus to the reading area.
- Highlights the currently active chapter and auto-scrolls it into view when opening the TOC tab.
- Empty/missing anchor gracefully opens page `0` of the chapter.

### 3. Bookmarks (`src/ui/bookmarks-pane.ts` + dog-ear toggle)

Data schema:
```ts
export interface Bookmark {
  id: string;
  chapterId: string;
  chapterTitle: string;
  anchorOffset: number;
  pageLabel: number; // estimated global page at time of creation
  excerpt: string; // first ~80 chars of visible page text
  createdAt: number; // epoch ms
}
```

- Storage key: `${storagePrefix}:bookmarks:${manifest.id}` (JSON array).
- **Dog-ear toggle button**: positioned in the top-end corner of the reading page frame (styled cleanly in all 4 themes with subtle ribbon/bookmark SVG). Filled when any bookmark matches the current chapter + visible page range; clicking toggles add/remove.
- **Bookmarks pane**:
  - Lists saved bookmarks sorted by chapter order then `anchorOffset`.
  - Each row shows: chapter title, localized page number (`صفحه ۲۴` / `Page 24`), localized date (Jalali `۱۴۰۵/۱۰/۰۷` in `fa`, Gregorian in `en`), short text excerpt, and a delete icon button.
  - Clicking a row jumps to `chapterId` + `anchorOffset` and closes the drawer.
  - Clean empty state message when no bookmarks exist.

### 4. Full-text Search (`src/engine/search.ts` + `src/ui/search-pane.ts`)

- **Persian & Arabic text normalization** (`normalizeForSearch(text)`):
  - Fold Arabic Yeh `ي`/`ى` → Persian `ی`, Arabic Kaf `ك` → Persian `ک`, Ta Marbuta `ة` → `ه`, Alef variants `أ`/`إ`/`آ` → `ا`.
  - Strip Arabic diacritics/tashkeel (`\u064B-\u065F`, `\u0670`) and normalize ZWNJ (`\u200C`) / repeated whitespace for forgiving matching (so typing `توجه آگاهی` matches `توجه‌آگاهی`).
  - Lowercase Latin text.
- **Index source (two modes)**:
  1. **Prebuilt `searchIndexUrl`** (primary, zero chapter fetch cost): accepts BOTH Quarto's native `search.json` array (`{ objectID, href, title, section, text, crumbs }[]`) AND `ketab-reader`'s normalized schema (`{ chapterId, title, section?, text, anchor? }[]`). Maps Quarto `href` (stripping `#hash`) cleanly to `manifest.chapters[].id` via optional `src` matching.
  2. **Lazy fallback** (when `searchIndexUrl` is omitted): fetches chapters sequentially in the background while searching, caching stripped plain text in memory.
- **UI**:
  - Debounced search input (`200ms`) with clear button; `user-select: text` enabled.
  - Displays match count (localized digits) and up to 50 ranked results (title match weighted above body match).
  - Each result row displays chapter title, section heading (if any), and a ~120-char context snippet with `<mark>` around matched term(s).
  - Clicking a result navigates to the chapter (and `anchor` if present), finds the matched phrase via `TreeWalker` / normalized offset lookup, flips to the exact containing page, and flashes a temporary subtle highlight ring (`1.8s`, static under `prefers-reduced-motion`).
  - Clean loading, empty-query, and no-results states.

## Build order

1. Build `src/ui/drawer.ts` (unified panel, desktop popover + mobile full-viewport sheet, tab strip, keyboard navigation, focus restoration).
2. Build `src/ui/toc-pane.ts` (recursive tree, collapsible groups with direction-aware chevron, active highlight).
3. Build `src/ui/bookmarks-pane.ts` + dog-ear toggle button in the reading frame, persisted in `localStorage`.
4. Build `src/engine/search.ts` (normalization, Quarto + normalized index adapter, lazy fallback, snippet generator) and `src/ui/search-pane.ts`.
5. Wire drawer, toolbar buttons, dog-ear bookmark button, and search jump-to-match into `src/reader.ts`.
6. Add Vitest tests covering Persian/Arabic search normalization (`ي`/`ك`/ZWNJ/tashkeel), Quarto `search.json` mapping, snippet extraction, bookmark add/remove/sort/dedupe, and TOC depth rendering.

## Acceptance criteria

- [x] Single Content Drawer opens cleanly on desktop (`<= 380px` panel) and mobile (full-viewport `100dvh` sheet with back button).
- [x] Hierarchical TOC expands/collapses with direction-correct chevrons, highlights active chapter, and jumps accurately.
- [x] Dog-ear bookmark toggle reflects current page state, persists across reloads, and lists entries with localized page numbers and Jalali/Gregorian dates.
- [x] Full-text search matches Persian variants (`ي`/`ی`, `ك`/`ک`, ZWNJ, diacritics), renders `<mark>` snippets, and jumps to the exact page containing the match.
- [x] Works seamlessly with both Quarto's native `search.json` format and the lazy chapter fallback.
- [x] `npx tsc --noEmit && npm test && npm run build` pass cleanly.
