import { formatNumber } from '../locales';
import type {
  BookManifest,
  FontOption,
  LocaleStrings,
  ReaderSettings,
  SpreadMode,
  TextAlignMode,
  ThemeId,
} from '../types';

export const FONT_SIZE_MIN = 13;
export const FONT_SIZE_MAX = 30;
export const FONT_SIZE_STEP = 1;
export const LINE_HEIGHT_MIN = 1.3;
export const LINE_HEIGHT_MAX = 2.4;
export const LINE_HEIGHT_STEP = 0.1;

export const DEFAULT_FONT_SIZE = 18;
export const DEFAULT_LINE_HEIGHT = 1.9;
export const DEFAULT_ALIGN: TextAlignMode = 'justify';
export const DEFAULT_SPREAD: SpreadMode = 'double';

export const THEME_SWATCHES: ReadonlyArray<{
  id: ThemeId;
  pageBg: string;
  text: string;
}> = [
  { id: 'white', pageBg: '#ffffff', text: '#2f180e' },
  { id: 'cream', pageBg: '#f6efde', text: '#2f180e' },
  { id: 'gray', pageBg: '#484848', text: '#ccccce' },
  { id: 'black', pageBg: '#121212', text: '#a5a5a5' },
];

const VALID_THEMES = new Set<ThemeId>(THEME_SWATCHES.map((t) => t.id));
const VALID_ALIGNS = new Set<TextAlignMode>(['start', 'justify']);
const VALID_SPREADS = new Set<SpreadMode>(['single', 'double']);

const FA_DEFAULT_FONTS: readonly FontOption[] = [
  { id: 'vazirmatn', label: 'Vazirmatn', family: "'Vazirmatn', system-ui, sans-serif" },
  {
    id: 'nazanin',
    label: 'Nazanin / Serif',
    family: "'BNazanin', 'B Nazanin', 'Noto Naskh Arabic', serif",
  },
  { id: 'system', label: 'System', family: 'system-ui, sans-serif' },
];

const EN_DEFAULT_FONTS: readonly FontOption[] = [
  { id: 'serif', label: 'Serif', family: "Georgia, 'Times New Roman', serif" },
  { id: 'sans', label: 'Sans', family: 'system-ui, -apple-system, sans-serif' },
  { id: 'mono', label: 'Mono', family: 'ui-monospace, monospace' },
];

export function resolveFonts(manifest: Pick<BookManifest, 'lang' | 'fonts'>): FontOption[] {
  if (manifest.fonts && manifest.fonts.length > 0) return [...manifest.fonts];
  return manifest.lang.toLowerCase().startsWith('fa')
    ? [...FA_DEFAULT_FONTS]
    : [...EN_DEFAULT_FONTS];
}

export function clampFontSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_FONT_SIZE;
  return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(value)));
}

export function clampLineHeight(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_LINE_HEIGHT;
  const rounded = Math.round(value * 10) / 10;
  return Math.min(LINE_HEIGHT_MAX, Math.max(LINE_HEIGHT_MIN, rounded));
}

export function normalizeSettings(
  saved: Partial<ReaderSettings>,
  defaultTheme: ThemeId | undefined,
  defaultFontId: string,
): ReaderSettings {
  const theme: ThemeId =
    saved.theme && VALID_THEMES.has(saved.theme)
      ? saved.theme
      : defaultTheme && VALID_THEMES.has(defaultTheme)
        ? defaultTheme
        : 'white';
  const fontSize =
    typeof saved.fontSize === 'number' ? clampFontSize(saved.fontSize) : DEFAULT_FONT_SIZE;
  const lineHeight =
    typeof saved.lineHeight === 'number'
      ? clampLineHeight(saved.lineHeight)
      : DEFAULT_LINE_HEIGHT;
  const align: TextAlignMode =
    saved.align && VALID_ALIGNS.has(saved.align) ? saved.align : DEFAULT_ALIGN;
  const spread: SpreadMode =
    saved.spread && VALID_SPREADS.has(saved.spread) ? saved.spread : DEFAULT_SPREAD;
  const fontId =
    typeof saved.fontId === 'string' && saved.fontId ? saved.fontId : defaultFontId;
  return { theme, fontSize, lineHeight, align, spread, fontId };
}

export function resetTypographySettings(
  current: ReaderSettings,
  defaultFontId: string,
): ReaderSettings {
  return {
    theme: current.theme,
    fontSize: DEFAULT_FONT_SIZE,
    lineHeight: DEFAULT_LINE_HEIGHT,
    align: DEFAULT_ALIGN,
    spread: DEFAULT_SPREAD,
    fontId: defaultFontId,
  };
}

let popoverCounter = 0;

export interface SettingsPopoverOptions {
  root: HTMLElement;
  triggerBtn: HTMLButtonElement;
  lang: string;
  strings: LocaleStrings;
  fonts: readonly FontOption[];
  defaultFontId: string;
  getSettings: () => ReaderSettings;
  onUpdate: (patch: Partial<ReaderSettings>) => void;
}

export interface SettingsPopoverController {
  id: string;
  el: HTMLDivElement;
  backdrop: HTMLDivElement;
  isOpen: () => boolean;
  open: () => void;
  close: (restoreFocus?: boolean) => void;
  toggle: () => void;
  sync: (settings: ReaderSettings) => void;
  destroy: () => void;
}

export function createSettingsPopover(
  opts: SettingsPopoverOptions,
): SettingsPopoverController {
  const { root, triggerBtn, lang, strings, fonts, defaultFontId, getSettings, onUpdate } = opts;
  const isFa = lang.toLowerCase().startsWith('fa');
  const id = `kr-settings-${++popoverCounter}`;

  const backdrop = document.createElement('div');
  backdrop.className = 'kr-backdrop';
  backdrop.hidden = true;

  const el = document.createElement('div');
  el.id = id;
  el.className = 'kr-settings-popover';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', strings.settings);
  el.hidden = true;

  triggerBtn.setAttribute('aria-controls', id);
  triggerBtn.setAttribute('aria-expanded', 'false');

  // 1. Theme swatches row
  const swatchRow = document.createElement('div');
  swatchRow.className = 'kr-swatches';
  swatchRow.setAttribute('role', 'group');
  swatchRow.setAttribute('aria-label', strings.settings);
  const swatchBtns = new Map<ThemeId, HTMLButtonElement>();
  const glyph = isFa ? 'آ' : 'A';
  for (const swatch of THEME_SWATCHES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kr-swatch';
    btn.dataset.themeSwatch = swatch.id;
    btn.style.background = swatch.pageBg;
    btn.style.color = swatch.text;
    btn.textContent = glyph;
    btn.setAttribute('aria-label', swatch.id);
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => onUpdate({ theme: swatch.id }));
    swatchBtns.set(swatch.id, btn);
    swatchRow.append(btn);
  }

  // 2. Typography row: font size + line spacing
  const fontRow = document.createElement('div');
  fontRow.className = 'kr-settings-row';
  const fontLabel = document.createElement('span');
  fontLabel.className = 'kr-stepper-label';
  fontLabel.textContent = strings.fontSize;
  const fontStepper = document.createElement('div');
  fontStepper.className = 'kr-stepper';
  const fontDec = document.createElement('button');
  fontDec.type = 'button';
  fontDec.className = 'kr-ctrl-btn';
  fontDec.dataset.action = 'font-dec';
  fontDec.textContent = '−';
  fontDec.setAttribute('aria-label', `${strings.fontSize} −`);
  const fontVal = document.createElement('span');
  fontVal.className = 'kr-stepper-val';
  fontVal.setAttribute('aria-live', 'polite');
  const fontInc = document.createElement('button');
  fontInc.type = 'button';
  fontInc.className = 'kr-ctrl-btn';
  fontInc.dataset.action = 'font-inc';
  fontInc.textContent = '+';
  fontInc.setAttribute('aria-label', `${strings.fontSize} +`);
  fontDec.addEventListener('click', () => {
    onUpdate({ fontSize: clampFontSize(getSettings().fontSize - FONT_SIZE_STEP) });
  });
  fontInc.addEventListener('click', () => {
    onUpdate({ fontSize: clampFontSize(getSettings().fontSize + FONT_SIZE_STEP) });
  });
  fontStepper.append(fontDec, fontVal, fontInc);
  fontRow.append(fontLabel, fontStepper);

  const lineRow = document.createElement('div');
  lineRow.className = 'kr-settings-row';
  const lineLabel = document.createElement('span');
  lineLabel.className = 'kr-stepper-label';
  lineLabel.textContent = strings.lineSpacing;
  const lineStepper = document.createElement('div');
  lineStepper.className = 'kr-stepper';
  const lineDec = document.createElement('button');
  lineDec.type = 'button';
  lineDec.className = 'kr-ctrl-btn';
  lineDec.dataset.action = 'line-dec';
  lineDec.textContent = '−';
  lineDec.setAttribute('aria-label', `${strings.lineSpacing} −`);
  const lineVal = document.createElement('span');
  lineVal.className = 'kr-stepper-val';
  lineVal.setAttribute('aria-live', 'polite');
  const lineInc = document.createElement('button');
  lineInc.type = 'button';
  lineInc.className = 'kr-ctrl-btn';
  lineInc.dataset.action = 'line-inc';
  lineInc.textContent = '+';
  lineInc.setAttribute('aria-label', `${strings.lineSpacing} +`);
  lineDec.addEventListener('click', () => {
    onUpdate({ lineHeight: clampLineHeight(getSettings().lineHeight - LINE_HEIGHT_STEP) });
  });
  lineInc.addEventListener('click', () => {
    onUpdate({ lineHeight: clampLineHeight(getSettings().lineHeight + LINE_HEIGHT_STEP) });
  });
  lineStepper.append(lineDec, lineVal, lineInc);
  lineRow.append(lineLabel, lineStepper);

  // 3. Layout row: alignment + spread (spread hidden on < 768px via CSS)
  const alignRow = document.createElement('div');
  alignRow.className = 'kr-settings-row';
  const alignGroup = document.createElement('div');
  alignGroup.className = 'kr-seg-group';
  const alignStartBtn = document.createElement('button');
  alignStartBtn.type = 'button';
  alignStartBtn.className = 'kr-ctrl-btn';
  alignStartBtn.dataset.align = 'start';
  alignStartBtn.textContent = strings.alignStart;
  const alignJustifyBtn = document.createElement('button');
  alignJustifyBtn.type = 'button';
  alignJustifyBtn.className = 'kr-ctrl-btn';
  alignJustifyBtn.dataset.align = 'justify';
  alignJustifyBtn.textContent = strings.alignJustify;
  alignStartBtn.addEventListener('click', () => onUpdate({ align: 'start' }));
  alignJustifyBtn.addEventListener('click', () => onUpdate({ align: 'justify' }));
  alignGroup.append(alignStartBtn, alignJustifyBtn);

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'kr-reset-btn';
  resetBtn.textContent = strings.resetSettings;
  resetBtn.addEventListener('click', () => {
    onUpdate(resetTypographySettings(getSettings(), defaultFontId));
  });
  alignRow.append(alignGroup, resetBtn);

  const spreadRow = document.createElement('div');
  spreadRow.className = 'kr-settings-row kr-spread-row';
  const spreadGroup = document.createElement('div');
  spreadGroup.className = 'kr-seg-group';
  const singleBtn = document.createElement('button');
  singleBtn.type = 'button';
  singleBtn.className = 'kr-ctrl-btn';
  singleBtn.dataset.spread = 'single';
  singleBtn.textContent = strings.singlePage;
  const doubleBtn = document.createElement('button');
  doubleBtn.type = 'button';
  doubleBtn.className = 'kr-ctrl-btn';
  doubleBtn.dataset.spread = 'double';
  doubleBtn.textContent = strings.doublePage;
  singleBtn.addEventListener('click', () => onUpdate({ spread: 'single' }));
  doubleBtn.addEventListener('click', () => onUpdate({ spread: 'double' }));
  spreadGroup.append(singleBtn, doubleBtn);
  spreadRow.append(spreadGroup);

  // 4. Font family selector
  const fontSelectRow = document.createElement('div');
  fontSelectRow.className = 'kr-settings-row';
  const fontSelect = document.createElement('select');
  fontSelect.className = 'kr-font-select';
  fontSelect.setAttribute('aria-label', strings.fontFamily);
  for (const font of fonts) {
    const opt = document.createElement('option');
    opt.value = font.id;
    opt.textContent = font.label;
    fontSelect.append(opt);
  }
  fontSelect.addEventListener('change', () => onUpdate({ fontId: fontSelect.value }));
  fontSelectRow.append(fontSelect);

  el.append(swatchRow, fontRow, lineRow, alignRow, spreadRow, fontSelectRow);

  function sync(settings: ReaderSettings): void {
    for (const [themeId, btn] of swatchBtns) {
      btn.setAttribute('aria-pressed', String(themeId === settings.theme));
    }
    fontVal.textContent = formatNumber(settings.fontSize, lang);
    fontDec.disabled = settings.fontSize <= FONT_SIZE_MIN;
    fontInc.disabled = settings.fontSize >= FONT_SIZE_MAX;

    lineVal.textContent = formatNumber(settings.lineHeight, lang);
    lineDec.disabled = settings.lineHeight <= LINE_HEIGHT_MIN;
    lineInc.disabled = settings.lineHeight >= LINE_HEIGHT_MAX;

    alignStartBtn.setAttribute('aria-pressed', String(settings.align === 'start'));
    alignJustifyBtn.setAttribute('aria-pressed', String(settings.align === 'justify'));
    singleBtn.setAttribute('aria-pressed', String(settings.spread === 'single'));
    doubleBtn.setAttribute('aria-pressed', String(settings.spread === 'double'));

    if (fonts.some((f) => f.id === settings.fontId)) {
      fontSelect.value = settings.fontId;
    } else if (fonts.length > 0) {
      fontSelect.value = fonts[0].id;
    }
  }

  let openState = false;

  function onDocClick(event: MouseEvent): void {
    if (!openState) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (el.contains(target) || triggerBtn.contains(target)) return;
    // Consume outside tap in capture phase so it cannot fall through to stage clicks.
    event.preventDefault();
    event.stopPropagation();
    close(false);
  }

  function onDocKeyDown(event: KeyboardEvent): void {
    if (!openState) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  }

  function open(): void {
    if (openState) return;
    openState = true;
    sync(getSettings());
    el.hidden = false;
    backdrop.hidden = false;
    triggerBtn.setAttribute('aria-expanded', 'true');
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('keydown', onDocKeyDown, true);
    const activeSwatch = swatchBtns.get(getSettings().theme) ?? swatchBtns.values().next().value;
    activeSwatch?.focus();
  }

  function close(restoreFocus = false): void {
    if (!openState) return;
    openState = false;
    el.hidden = true;
    backdrop.hidden = true;
    triggerBtn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    if (restoreFocus && root.contains(triggerBtn)) {
      triggerBtn.focus();
    }
  }

  function toggle(): void {
    if (openState) close(true);
    else open();
  }

  sync(getSettings());

  return {
    id,
    el,
    backdrop,
    isOpen: () => openState,
    open,
    close,
    toggle,
    sync,
    destroy() {
      close(false);
    },
  };
}
