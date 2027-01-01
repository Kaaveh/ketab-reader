# 002 — Chrome, themes, typography, footnotes & mobile UX

## Context

Spec 001 delivered the bare paginated reading engine, navigation, seekbar, and API. Now `ketab-reader` needs the visual polish, faithful 4-theme reading palette, typography controls, inline footnote popovers, and intentional mobile experience inspired by `reader.taaghche.com` — observed live via Chrome DevTools and static stylesheet inspection.

## Goal

Implement the top toolbar, bottom footer bar, 4-theme CSS custom property system (`white`, `cream`, `gray`, `black`), Settings popover, inline footnote popovers (supporting both standard Pandoc/Quarto footnotes and custom superscript anchors), and first-class mobile layout (`< 768px`) with full accessibility compliance.

## Dependencies

001 (core paginated engine & public API).

## Detailed requirements

### 1. Theme system (4 Taaghche-faithful themes)

All colors are driven by CSS custom properties scoped on `.kr-root[data-theme="..."]` (never `body` globals, so embedding in any host site is clean):

| Token | `white` | `cream` | `gray` | `black` |
|---|---|---|---|---|
| `--kr-outer-bg` | `#ececec` | `#f2e5cb` | `#505050` | `#000000` |
| `--kr-page-bg` | `#ffffff` | `#f6efde` | `#484848` | `#121212` |
| `--kr-text` | `#2f180e` | `#2f180e` | `#ccccce` | `#a5a5a5` |
| `--kr-muted` | `#9d9d9d` | `#8c7e7c` | `#939391` | `#6e6e6e` |
| `--kr-border` | `rgba(0,0,0,0.08)` | `rgba(0,0,0,0.14)` | `#696969` | `#404040` |
| `--kr-track` | `#dadada` | `#cdc6c6` | `#606060` | `#404040` |
| `--kr-progress` | `#e51c20` | `#e51c20` | `#9f9f9f` | `#6e6e6e` |
| `--kr-popover-bg` | `rgba(53,38,36,0.94)` | `rgba(53,38,36,0.94)` | `rgba(51,51,51,0.95)` | `rgba(51,51,51,0.95)` |
| `--kr-popover-fg` | `#ffffff` | `#f6efde` | `#ececec` | `#d6d6d6` |
| `--kr-surface-bg` | `#f7f7f7` | `#f6efde` | `#505050` | `#121212` |
| `--kr-dialog-bg` | `#ffffff` | `#f6efde` | `#2f3033` | `#121212` |
| `--kr-dialog-border` | `#cfcfcf` | `#d5c7ab` | `#4a4c50` | `#3a3a3a` |
| `--kr-accent` | `#219693` | `#219693` | `#4ecdc4` | `#4ecdc4` |
| `--kr-danger` | `#c0392b` | `#c0392b` | `#ff8a8a` | `#ff6b6b` |

- Note on `black` muted text: lifted from Taaghche's `#404040` to `#6e6e6e` for readable WCAG contrast on `#121212`.
- Default theme resolution: saved `localStorage` settings (`${storagePrefix}:settings`) → `options.defaultTheme` → `'white'`.
- All icons are crisp inline SVGs using `currentColor` (zero external icon fonts or PNG sprite dependencies).

### 2. Top toolbar & footer chrome

- **Top bar** (height `55px` desktop, `50px` mobile, respects `env(safe-area-inset-top)`):
  - Start edge (right in RTL, left in LTR): optional `brand` link/logo (hidden on mobile to preserve title width).
  - Center: single-line ellipsized `Book Title | Current Chapter` (`<h1>` for semantics).
  - End edge (left in RTL, right in LTR): compact icon+label buttons on desktop (icon-only on mobile):
    - Content Drawer toggle (`فهرست` / `Contents`) — opens unified panel (spec 003).
    - Settings toggle (`تنظیمات` / `Settings`).
    - Back button (`backUrl` or `onBack`), rendered only if provided.
- **Footer bar** (respects `env(safe-area-inset-bottom)`):
  - Progress seekbar spanning the reading width, filled from start edge (`right` in RTL, `left` in LTR) with chapter preview tooltip.
  - Page counter row: `۵۱ از ۳۹۴` (`fa`) / `51 of 394` (`en`). On mobile, flanked by `prev` / `next` chevron tap buttons.

### 3. Settings popover

Anchored below the Settings button on desktop (and full-width bottom/top sheet on mobile), closed by outside click or `Escape`:

1. **Theme swatches row**: 4 circular swatches (`white`, `cream`, `gray`, `black`), each rendering a preview `آ` (in `fa`) / `A` (in `en`) inside its page background/text color, with a visible selected ring (`aria-pressed="true"`).
2. **Typography controls row**:
   - Font size increase (`+`) / decrease (`-`), clamped `13px..30px` in `1px` steps.
   - Line spacing increase (`+`) / decrease (`-`), clamped `1.3..2.4` in `0.1` steps.
   - Reset button restoring default typography, alignment, and spread (keeps current theme).
3. **Layout controls row**:
   - Alignment toggle: `start` (right-aligned in RTL, left-aligned in LTR) vs `justify`.
   - Spread toggle: `single` (1 page) vs `double` (2-page spread). Hidden or disabled on narrow viewports (`< 768px`) where single-column is forced.
4. **Font family selector**:
   - Clean compact row/select populated from `manifest.fonts` or built-in defaults:
     - For `fa`/RTL: `Vazirmatn` (`'Vazirmatn', system-ui, sans-serif`), `Nazanin / Serif` (`'BNazanin', 'B Nazanin', 'Noto Naskh Arabic', serif`), `System` (`system-ui, sans-serif`).
     - For `en`/LTR: `Serif` (`Georgia, 'Times New Roman', serif`), `Sans` (`system-ui, -apple-system, sans-serif`), `Mono` (`ui-monospace, monospace`).
- All setting changes persist immediately to `${storagePrefix}:settings` and trigger an anchor-preserving reflow (from spec 001).

### 4. First-class mobile UX (`< 768px`)

- Uses `height: 100dvh` (not `100vh`) with `padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)`.
- Forces single-column layout regardless of saved desktop `spread` preference (does **not** overwrite the saved desktop preference).
- Hides desktop side gutter chevrons; provides prev/next chevron buttons flanking the page counter in the footer AND comfortable edge tap zones (outer `15%` width, disabled when clicking links, footnotes, or when text is selected).
- Swipe gesture tuned with `touch-action: pan-y` on the reading viewport (or prevented strictly during horizontal swipe detection) so OS pinch-zoom and browser selection handles still work smoothly.
- Mobile toolbar is single-row, icon-only with `>= 44×44px` tap targets (`aria-label` on every button).
- Popovers (Settings, Footnote) render as viewport-clamped sheets (`max-width: min(360px, 92vw)` / bottom sheet on `< 640px`).
- Optional distraction-free tap: tapping the center `50%` of the page on mobile toggles chrome visibility smoothly (`aria-hidden` state respected, fades gently, disabled under `prefers-reduced-motion`).

### 5. Inline footnote popovers

Must support both common HTML conventions observed in real books (including `KaavehDev`'s 5 Quarto books):

1. **Standard Pandoc / Quarto / EPUB footnotes**: `a.footnote-ref`, `a[role="doc-noteref"]`, linking to `#fn1` / `li#fn1` inside `section.footnotes` (strips the `↩︎` backlink inside the popover copy).
2. **Custom superscript anchor links** (observed in `linji-lu`): `a[href^="#"]` containing `<sup>` (e.g. `<a href="#n2-2"><sup>۲</sup></a>`), resolving to any element matching that `id` (e.g. `<p id="n2-2">…</p>` or `<li id="n2-2">…</li>`).

Behavior:
- Intercept clicks on matching footnote links; prevent jumping away from the current page.
- Extract target element HTML (cloned, stripped of backlink arrows, sanitized if `sanitizeHtml` is provided).
- If the target exists in the same chapter, display it in:
  - **Desktop**: floating popover clamped cleanly inside the reader viewport near the trigger.
  - **Mobile**: bottom sheet with backdrop and close button.
- Include keyboard focus management: `Escape` closes and returns focus to the trigger link.
- If the footnote target is missing from the current chapter (e.g. endnotes in another chapter), fall back gracefully to normal in-book navigation.
- Style note-section content at the end of chapters subtly so footnotes remain readable even when reached directly.

### 6. Accessibility & reduced motion

- Visible `:focus-visible` outlines using `--kr-accent`.
- Proper ARIA: `role="dialog"` on popovers/sheets, `aria-expanded`, `aria-controls`, `aria-label`, `aria-pressed` on toggle buttons.
- `@media (prefers-reduced-motion: reduce)` disables all slide/fade/turn transitions cleanly.
- Verified keyboard tab order across top bar → reading area → footer seekbar.

## Build order

1. Create `src/styles/tokens.css` (all 4 theme token maps + spacing/radius/z-index scale) and `src/styles/chrome.css` (toolbar, footer, responsive mobile rules, safe-area insets, reduced-motion overrides).
2. Build `src/ui/icons.ts` (minimal inline SVG icon factory) and `src/ui/settings-popover.ts` (theme swatches, font/line controls, reset, align, spread, font selector + persistence).
3. Build `src/ui/footnote-popover.ts` (detection for Pandoc/Quarto + custom `#nX-Y` superscript links, viewport-clamped popover + mobile bottom sheet, focus restoration).
4. Wire top bar, footer mobile arrows, edge tap zones, center-tap chrome toggle (mobile), and settings/theme hydration into `src/reader.ts`.
5. Write Vitest tests for theme resolution precedence, settings clamping/reset/persistence, mobile single-column override without mutating saved desktop `spread`, and footnote selector matching (both Pandoc and `linji-lu` `#n2-2` markup).

## Acceptance criteria

- [x] All 4 themes (`white`, `cream`, `gray`, `black`) switch instantaneously and persist across reloads.
- [x] `defaultTheme` is honored on first visit only and never overrides a user's saved theme.
- [x] Font size, line spacing, alignment, spread toggle, font family, and Reset all work with anchor preservation.
- [x] Footnote popover opens on both `a.footnote-ref` and custom `a[href^="#n"] > sup` links, closes on `Escape` / outside tap, and restores focus.
- [x] Mobile viewport (`390×844` and `320×568`) uses `100dvh`, shows compact `>= 44×44px` controls, forces single column, renders bottom page arrows, and displays footnote popovers as a readable bottom sheet with no horizontal overflow.
- [x] `npx tsc --noEmit && npm test && npm run build` pass cleanly.
