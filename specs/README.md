# Specs Roadmap — ketab-reader

Standalone, zero-dependency, open-source paginated book reader library (TypeScript + CSS, ESM + `<ketab-reader>` custom element) built for Persian/RTL and English/LTR reading on desktop and mobile.

One spec = one implementation session. Update the **Status** column when starting (`🟨 In progress`) and when finished (`✅ Done`).

## Status table

| #   | Spec | Depends on | Status |
|-----|------|------------|--------|
| 001 | [Core paginated engine & public API](./001-core-paginated-engine.md) | — | ⬜ Not started |
| 002 | [Chrome, themes, typography, footnotes & mobile UX](./002-chrome-themes-typography-mobile.md) | 001 | ⬜ Not started |
| 003 | [Unified drawer: TOC, bookmarks & full-text search](./003-toc-bookmarks-search.md) | 002 | ⬜ Not started |
| 004 | [Highlights, notes, export/import & v0.1.0 release](./004-highlights-and-notes.md) | 003 | ⬜ Not started |

Recommended order: `001` → `002` → `003` → `004`, then tag `v0.1.0` after `004` merges.

## Commands

- `npm install` — install dev dependencies (`vite`, `typescript`, `vitest`, `happy-dom`, `vite-plugin-dts`).
- `npm run dev` — start Vite dev server with RTL (Persian) and LTR (English) demo fixture books.
- `npx tsc --noEmit` — strict TypeScript check.
- `npm test` — run Vitest unit/DOM tests (`happy-dom`).
- `npm run build` — emit ESM bundle, CSS stylesheet, and `.d.ts` declarations into `dist/`.

## Design invariants

- **Zero runtime dependencies.** All formatting (including Persian digits and Jalali dates via `Intl.DateTimeFormat('fa-IR-u-ca-persian')`), DOM manipulation, search normalization, and storage use standard Web APIs.
- **No `<canvas>` text rendering.** Pages render real DOM text via CSS multi-column pagination so text selection, screen readers, keyboard navigation, and Persian/Arabic shaping remain native.
- **RTL and LTR are first-class.** CSS uses logical properties wherever possible; keyboard arrows, swipe directions, seekbar fill, and chevrons invert cleanly based on `manifest.dir`.
- **Mobile is first-class.** Every control, popover, drawer, and gesture must be designed and tested at mobile widths (`320px–767px`) using `100dvh` and `env(safe-area-inset-*)`.
- **Clean-room open source.** Inspired by Taaghche's reader UX patterns without copying proprietary code, images, fonts, or trademarks.

## Definition of done (every spec)

- [ ] Every item in the spec's **Acceptance criteria** is checked and true.
- [ ] `npx tsc --noEmit && npm test && npm run build` succeed with zero errors.
- [ ] Verified in browser at both desktop (`1280×800`) and mobile (`390×844`) viewports, in both RTL and LTR demo fixtures.
- [ ] `prefers-reduced-motion`, keyboard navigation, and ARIA roles verified for any UI change.
- [ ] Status table above updated; branch committed and merged via PR.
