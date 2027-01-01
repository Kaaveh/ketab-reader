# 004 — Highlights, notes, export/import & v0.1.0 release

## Context

In Taaghche's reader, highlights and notes are one unified entity: selecting text opens a compact RTL popover containing `[انصراف] [eraser][color swatches…] [ثبت]` and a `<textarea>` for optional note text, with a confirmation modal before erasing because deleting a highlight removes its attached note. Because `ketab-reader` renders real DOM text instead of `<canvas>`, highlights remain crisp under zoom, survive theme/font reflows via text-quote anchoring, and persist locally in `localStorage` with JSON export/import backup.

## Goal

Implement resilient highlights & notes with Taaghche's popover and erase-confirm UX on both desktop and mobile, wire the Notes tab inside the unified drawer, add JSON export/import, prepare community repository docs (`README.md`, `LICENSE`), and ready `ketab-reader` for the `v0.1.0` tag.

## Dependencies

003 (unified drawer: TOC, bookmarks & full-text search).

## Detailed requirements

### 1. Highlight & Note data model (`src/types.ts`)

```ts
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
```

- Storage key: `${storagePrefix}:notes:${manifest.id}` (JSON array).
- Color palette (tuned for legibility under text in both light and dark themes):
  - `yellow`: `#e6c84f` (alpha `0.35` on light, `0.28` on dark)
  - `green`: `#5bb974`
  - `blue`: `#5aa9e6`
  - `pink`: `#e882a6`
  - `olive`: `#a09656` (seen in Taaghche live capture)

### 2. Text selection & Highlight/Note popover (`src/ui/note-dialog.ts`)

- **Desktop trigger**: `mouseup` inside the reading container when a non-collapsed selection exists inside a single chapter (ignores clicks inside links, buttons, popovers, and footnotes). Shows the popover positioned near the selection rect, clamped inside the viewport.
- **Mobile trigger**: listens to debounced `selectionchange` (`~350ms` after user finishes dragging OS selection handles) when a non-collapsed selection exists inside the reading container. Shows a floating action bar / popover anchored safely above the viewport bottom (`max-width: 88vw`, clear of the OS selection handles and virtual keyboard) without breaking native Copy/Share!
- **Popover layout** (faithful to Taaghche's single unified dialog):
  - Row 1 (logical RTL order: first child at start edge):
    - `Submit` (`ثبت` / `Save`) — accent color (`--kr-accent`); disabled only while pending/invalid.
    - Color swatch circles (5 circular swatches, `28px` desktop, `min-width: 24px` shrinkable row on narrow phones, active swatch gets ring using `--kr-dialog-bg` + `--kr-accent`).
    - Eraser circle icon button — shown **only** when editing an already-saved highlight/note.
    - `Cancel` (`انصراف` / `Cancel`) — muted foreground.
  - Row 2: `<textarea>` (`rows="2"`, placeholder `متن یادداشت` / `Write a note…`, `user-select: text !important`).
  - `Ctrl+Enter` / `Cmd+Enter` submits; `Escape` cancels cleanly.
  - Clicking an existing highlighted `<mark class="kr-highlight">` in the text reopens the popover in edit mode for that note.
  - Submitting a new highlight with an empty note saves a highlight-only entry (displayed as `(بدون یادداشت)` / `(No note)` in the Notes tab, matching Taaghche).

### 3. Erase confirmation modal

- Clicking the eraser button opens a dedicated modal with a full-screen backdrop (`role="dialog"`, `aria-modal="true"`) keeping the note dialog underneath so canceling returns cleanly to editing:
  - Message (`fa`): `با پاک کردن علامت، یادداشت همراه آن نیز حذف می‌شود.`
  - Message (`en`): `Removing this highlight will also delete its attached note.`
  - Actions: `حذف` / `Delete` (`--kr-danger`) and `انصراف` / `Cancel`.
- Clicking Delete removes the highlight mark from the DOM, deletes the record from `localStorage`, and refreshes the Notes tab.

### 4. Resilient DOM highlight anchoring (`src/engine/highlights.ts`)

- **Painting**: wraps matching text-node ranges in `<mark class="kr-highlight" data-note-id="..." data-color="...">`. Splits cleanly across inline tags (`<em>`, `<strong>`, `<p>`, `<span>`) so highlighting across a paragraph or inline formatting never breaks the DOM tree.
- **Re-anchoring priority**:
  1. Exact match at `[startOffset, endOffset]` in the chapter's concatenated text nodes.
  2. Nearest match where `quote` + `prefix` + `suffix` score highest (survives minor typo/content edits in future book releases!).
  3. First exact match of `quote` inside the chapter.
- Re-applies cleanly every time a chapter loads or reflows without duplicating `<mark>` nodes (unwraps existing marks before re-applying if needed).
- **Unwrapping**: restores and normalizes adjacent text nodes cleanly when a highlight is erased.

### 5. Notes tab & Export/Import (`src/ui/notes-pane.ts`)

- Replaces the placeholder Notes tab in the unified Content Drawer (spec 003).
- Lists all highlights & notes sorted by chapter order then `startOffset`.
- Each row shows:
  - Vertical color swatch bar (`--note-color`).
  - Note text (or muted `(بدون یادداشت)` / `(No note)` if highlight-only).
  - Short quoted excerpt.
  - Footer meta row: chapter title, localized page number (`صفحه ۲۴` / `Page 24`), localized date (`۱۴۰۵/۱۰/۰۷` / Gregorian).
- Clicking a row jumps to the chapter + highlight offset, closes the drawer, and opens the highlight briefly focused/pulsed (with a quick edit option).
- **Export / Import toolbar** at the bottom of the Notes pane:
  - `Export JSON` (`خروجی JSON`): downloads `ketab-notes-<bookId>.json` containing `{ version: 1, bookId, bookmarks, notes }`.
  - `Import JSON` (`ورود JSON`): validates schema strictly, merges by `id` (never silently wipes existing entries), persists to `localStorage`, and re-paints active chapter highlights.

### 6. Community repo polish & `v0.1.0` readiness

- `README.md`: crisp overview, install instructions (`npm install` / GitHub tag), `mountReader()` + `<ketab-reader>` usage examples, `BookManifest` JSON schema, keyboard/touch controls table, theming via CSS variables, and browser support note.
- `LICENSE`: MIT license (copyright Kaaveh Mohamedi).
- `package.json`: `"version": "0.1.0"`, clean `"files": ["dist", "README.md", "LICENSE"]`.

## Build order

1. Extend `src/types.ts` with `HighlightColorId` and `HighlightNote` and add storage helpers in `src/storage.ts`.
2. Build `src/engine/highlights.ts` (text-node offset mapping, cross-element `<mark>` wrapping, unwrapping, `prefix`/`suffix` fuzzy re-anchoring).
3. Build `src/ui/note-dialog.ts` (floating popover, swatch row, eraser, `<textarea>`, erase-confirm modal, desktop `mouseup` + mobile `selectionchange` handling).
4. Build `src/ui/notes-pane.ts` (sorted list, localized dates/pages, click-to-jump, JSON export/import with schema validation) and wire into `src/ui/drawer.ts` and `src/reader.ts`.
5. Add `README.md` and `LICENSE`, verify `package.json` metadata.
6. Write Vitest tests covering cross-element highlighting/unwrapping, prefix/suffix re-anchoring after simulated text insertion, highlight-only notes, erase confirmation flow, and JSON import validation/merge.

## Acceptance criteria

- [x] Selecting text on desktop (`mouseup`) or mobile (`selectionchange`) opens the unified Highlight & Note popover clamped cleanly inside the viewport without blocking native copy.
- [x] All 5 color swatches apply cleanly across paragraphs and inline formatting (`<em>`/`<strong>`) and remain legible in all 4 themes (`white`, `cream`, `gray`, `black`).
- [x] Clicking an existing highlight reopens edit mode with the eraser button visible; erasing requires confirmation and cleanly unwraps DOM `<mark>` nodes.
- [x] Highlights survive page reload, font size/line spacing changes, spread toggles, and minor prefix text shifts.
- [x] Notes tab lists highlights & notes sorted by book order with localized page numbers and Jalali/Gregorian dates; clicking jumps directly to the highlight.
- [x] Export downloads valid JSON and Import validates + merges without losing existing notes or bookmarks.
- [x] `README.md` and MIT `LICENSE` are complete; `npx tsc --noEmit && npm test && npm run build` pass cleanly.
- [x] Ready to tag `v0.1.0` after merge.
