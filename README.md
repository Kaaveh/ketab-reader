# ketab-reader

Standalone, zero-dependency, paginated book reader library (TypeScript + CSS, ESM + `<ketab-reader>` custom element) built for Persian/RTL and English/LTR reading on desktop and mobile.

## Features

- **Real DOM pagination** via CSS multi-column layout (no `<canvas>` text rendering — native selection, shaping, and accessibility stay intact).
- **RTL & LTR first-class**: logical CSS properties, direction-aware keyboard/swipe/seekbar controls, Persian digits, and Jalali dates via `Intl.DateTimeFormat`.
- **4 reading themes**: `white`, `cream`, `gray`, and `black`, plus font size, line height, alignment, font family, and single/double spread toggles.
- **Unified drawer**: hierarchical Table of Contents, dog-ear Bookmarks, full-text Search (with Persian normalization), and Highlights & Notes.
- **Resilient highlights & notes**: Taaghche-style popover on desktop (`mouseup`) and mobile (`selectionchange`), 5 highlight colors, erase confirmation modal, prefix/suffix re-anchoring across reflows, and JSON export/import backup.
- **Inline footnotes & mobile UX**: bottom-sheet popovers, `100dvh` + `env(safe-area-inset-*)`, edge-tap paging, and distraction-free chrome toggle.
- **Zero runtime dependencies**.

## Install

```bash
npm install github:Kaaveh/ketab-reader#v0.1.0
```

## Usage

### Programmatic API (`mountReader`)

```ts
import { mountReader } from 'ketab-reader';
import 'ketab-reader/style.css';

const reader = await mountReader(document.getElementById('app')!, {
  src: '/book/book.json', // URL or inline BookManifest object
  defaultTheme: 'cream',
  backUrl: '/',
  onLocationChange(loc) {
    console.log(loc.chapterId, loc.globalPage, loc.percent);
  },
});

// Control methods
await reader.goToChapter('ch-2', { anchor: 'section-1' });
await reader.goToPercent(50);
reader.updateSettings({ theme: 'black', fontSize: 20 });
// reader.destroy();
```

### Web Component (`<ketab-reader>`)

```html
<link rel="stylesheet" href="node_modules/ketab-reader/dist/ketab-reader.css" />
<script type="module">
  import { registerCustomElement } from 'ketab-reader';
  registerCustomElement();
</script>

<ketab-reader
  src="/book/book.json"
  default-theme="white"
  back-url="/"
  storage-prefix="my-app"
></ketab-reader>
```

Events: `ketab-ready` (`event.detail` is the `ReaderInstance`) and `ketab-error`.

## `BookManifest` schema

```json
{
  "id": "my-book",
  "title": "عنوان کتاب",
  "subtitle": "Optional subtitle",
  "author": "Author Name",
  "lang": "fa",
  "dir": "rtl",
  "chapters": [
    { "id": "ch1", "title": "فصل اول", "src": "ch1.html", "weight": 1 }
  ],
  "toc": [
    {
      "title": "فصل اول",
      "chapterId": "ch1",
      "anchor": "intro",
      "children": []
    }
  ],
  "searchIndexUrl": "search-index.json",
  "fonts": [
    { "id": "vazir", "label": "وزیرمتن", "family": "'Vazirmatn', sans-serif" }
  ]
}
```

## Controls

| Action | Desktop | Mobile |
|--------|---------|--------|
| Next / Previous page | `ArrowLeft`/`ArrowRight` (direction-aware), `PageDown`/`PageUp`, `Space`/`Shift+Space`, nav buttons | Swipe horizontally, edge taps (15% edges), footer arrows |
| First / Last page | `Home` / `End` | Progress seekbar |
| Toggle chrome | — | Tap center of page |
| Highlight / Note | Drag-select text (`mouseup`), click existing highlight | Select text (`selectionchange`), tap existing highlight |
| Submit / Cancel note | `Ctrl+Enter` / `Cmd+Enter` / `Escape` | Action buttons |
| Close drawer / popover | `Escape` or click outside | Back button or tap outside |

## Theming via CSS variables

Override custom properties on `.kr-root` (or per theme with `.kr-root[data-theme='cream']`):

```css
.kr-root {
  --kr-outer-bg: #ececec;
  --kr-page-bg: #ffffff;
  --kr-text: #2f180e;
  --kr-muted: #9d9d9d;
  --kr-border: rgba(0, 0, 0, 0.08);
  --kr-track: #dadada;
  --kr-progress: #e51c20;
  --kr-surface-bg: #f7f7f7;
  --kr-dialog-bg: #ffffff;
  --kr-dialog-border: #cfcfcf;
  --kr-accent: #219693;
  --kr-danger: #c0392b;
  --kr-hl-yellow: rgba(230, 200, 79, 0.35);
  --kr-hl-green: rgba(91, 185, 116, 0.35);
  --kr-hl-blue: rgba(90, 169, 230, 0.35);
  --kr-hl-pink: rgba(232, 130, 166, 0.35);
  --kr-hl-olive: rgba(160, 150, 86, 0.35);
}
```

## Development

```bash
npm install
npm run dev       # Vite dev server with fa/en fixture books
npx tsc --noEmit  # Strict type check
npm test          # Vitest unit & DOM tests
npm run build     # Build dist/ (ESM + CSS + .d.ts)
```

## Browser support

Modern evergreen browsers (Chromium, Firefox, Safari) supporting ES modules, CSS multi-column layout, `dvh`, `color-mix()`, `env(safe-area-inset-*)`, and `Intl.DateTimeFormat`.

## License

[MIT](./LICENSE) © Kaaveh Mohamedi
