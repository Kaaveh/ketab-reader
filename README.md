# ketab-reader

**A zero-dependency, real-DOM paginated book reader for Persian/RTL and English/LTR books.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/runtime%20deps-0-219693.svg)](#quick-start)
[![RTL + LTR](https://img.shields.io/badge/bidi-RTL%20%2B%20LTR-e51c20.svg)](#features)

Built on native CSS multi-column pagination — no `<canvas>` text, no bloated frameworks, native text selection and Persian shaping intact. **[Read the live demo →](https://kaavehdev.ir/translations/record-of-linji/)**

<table>
  <tr>
    <td width="74%" valign="top">
      <img src="./docs/screenshot-desktop.png" alt="ketab-reader desktop 2-page RTL spread showing Record of Linji in Cream theme with highlight and TOC drawer" />
    </td>
    <td width="26%" valign="top">
      <img src="./docs/screenshot-mobile.png" alt="ketab-reader mobile single-page RTL view showing Record of Linji in Cream theme" />
    </td>
  </tr>
</table>

*Live Persian edition of **The Record of Linji** (`سخنان لین‌جی`), rendered with `ketab-reader` v0.1.2 in the Cream theme.*

## Features

- **Real-DOM pagination** — smooth 1- or 2-page spreads with native selection, screen readers, and Persian/Arabic shaping.
- **RTL & LTR first-class** — direction-aware arrows, swipe, seekbar, chevrons, Persian digits, and Jalali dates via `Intl.DateTimeFormat`.
- **4 reading themes** — `white`, `cream`, `gray`, and `black`, plus font size, line spacing, alignment, font picker, and spread controls.
- **Unified drawer** — collapsible hierarchical TOC, dog-ear bookmarks, Persian-normalized full-text search (Quarto `search.json` or lazy fallback), and Notes manager.
- **Resilient highlights & notes** — 5 colors, inline popover, erase confirmation modal, prefix/suffix re-anchoring across reflows, and strict JSON export/import.
- **Inline footnotes & mobile UX** — handles Pandoc/Quarto and custom `#nX-Y` anchors (including empty inline targets), `100dvh`, safe-area insets, edge-tap paging, and chrome toggle.

## Quick start

```bash
npm install git+https://github.com/Kaaveh/ketab-reader.git#v0.1.3
```

```ts
import { mountReader } from 'ketab-reader';
import 'ketab-reader/style.css';

const reader = await mountReader(document.getElementById('app')!, {
  src: '/book/book.json', // URL or inline BookManifest
  defaultTheme: 'cream',
  backUrl: '/',
  onLocationChange: (loc) => console.log(loc.chapterId, loc.pageInChapter, loc.percent),
});

await reader.goToChapter('ch-2', { anchor: 'section-1' });
reader.updateSettings({ theme: 'black', fontSize: 20 });
```

### Web Component

```html
<link rel="stylesheet" href="node_modules/ketab-reader/dist/ketab-reader.css" />
<script type="module">
  import { registerCustomElement } from 'ketab-reader';
  registerCustomElement();
</script>

<ketab-reader src="/book/book.json" default-theme="cream" back-url="/"></ketab-reader>
```

Events: `ketab-ready` (`event.detail` is `ReaderInstance`) and `ketab-error`.

## `BookManifest`

```json
{
  "id": "my-book",
  "title": "عنوان کتاب",
  "author": "Author Name",
  "lang": "fa",
  "dir": "rtl",
  "chapters": [{ "id": "ch1", "title": "فصل اول", "src": "chapters/ch1.html", "weight": 1 }],
  "toc": [{ "title": "فصل اول", "chapterId": "ch1", "anchor": "intro", "children": [] }],
  "searchIndexUrl": "search.json"
}
```

## Development

```bash
npm install
npm run dev       # Vite dev server with RTL & LTR demo fixtures
npx tsc --noEmit  # Strict type check
npm test          # Vitest unit & DOM tests
npm run build     # Emit dist/ (ESM + CSS + .d.ts)
```

Design notes and specs live in [`specs/`](./specs/README.md). Released under the [MIT License](./LICENSE) © Kaaveh Mohamedi.
