import './styles/reader.css';
import { ChapterLoader, loadManifest } from './engine/loader';
import {
  MOBILE_BREAKPOINT,
  captureVisibleAnchorOffset,
  clampPageStart,
  computeColumnLayout,
  computeGlobalProgress,
  computePageCount,
  computeTranslateX,
  detectSwipeAction,
  estimateChapterPages,
  findNodeAtOffset,
  findPageForRect,
  getColumnsPerSpread,
  getMaxStartPage,
  measureContentExtent,
  percentToChapterPosition,
  resolveEffectiveSpread,
  resolveNavigationKey,
  stepPage,
} from './engine/paginator';
import { formatNumber, resolveStrings } from './locales';
import {
  DEFAULT_STORAGE_PREFIX,
  createSafeStorage,
  loadProgress,
  loadSettings,
  saveProgress,
  saveSettings,
} from './storage';
import type {
  LocationState,
  ReaderInstance,
  ReaderOptions,
  ReaderSettings,
  SpreadMode,
} from './types';
import {
  createFootnotePopover,
  findFootnoteLink,
  findFootnoteTarget,
} from './ui/footnote-popover';
import { createIcon } from './ui/icons';
import {
  createSettingsPopover,
  normalizeSettings,
  resolveFonts,
} from './ui/settings-popover';

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function escapeId(id: string): string {
  if (typeof globalThis.CSS !== 'undefined' && typeof globalThis.CSS.escape === 'function') {
    return globalThis.CSS.escape(id);
  }
  return id.replace(/([^\w-])/g, '\\$1');
}

function hasTextSelection(): boolean {
  const sel = typeof globalThis.getSelection === 'function' ? globalThis.getSelection() : null;
  return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0);
}

function isInteractiveClickTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  return Boolean(
    (target as Element).closest(
      'a, button, input, select, textarea, summary, [role="button"], [role="doc-noteref"]',
    ),
  );
}

export async function mountReader(
  container: HTMLElement,
  options: ReaderOptions,
): Promise<ReaderInstance> {
  const { manifest, baseUrl } = await loadManifest(options.src);
  const strings = resolveStrings(manifest.lang, options.strings);
  const prefix = options.storagePrefix ?? DEFAULT_STORAGE_PREFIX;
  const storage = createSafeStorage();
  const loader = new ChapterLoader(manifest, baseUrl, {
    sanitizeHtml: options.sanitizeHtml,
  });

  const fonts = resolveFonts(manifest);
  const defaultFontId = fonts[0]?.id ?? 'default';
  let settings = normalizeSettings(
    loadSettings(storage, prefix),
    options.defaultTheme,
    defaultFontId,
  );

  // Build DOM shell
  const root = document.createElement('div');
  root.className = 'kr-root';
  root.dir = manifest.dir;
  root.lang = manifest.lang;
  root.tabIndex = 0;

  // Header (start / center title / end controls)
  const header = document.createElement('header');
  header.className = 'kr-header';

  const headerStart = document.createElement('div');
  headerStart.className = 'kr-header-start';
  if (options.brand) {
    const brandLink = document.createElement('a');
    brandLink.className = 'kr-brand';
    brandLink.href = options.brand.href;
    if (options.brand.logoUrl) {
      const img = document.createElement('img');
      img.src = options.brand.logoUrl;
      img.alt = options.brand.label;
      brandLink.append(img);
    } else {
      brandLink.textContent = options.brand.label;
    }
    headerStart.append(brandLink);
  }

  const titleEl = document.createElement('h1');
  titleEl.className = 'kr-title';
  titleEl.textContent = manifest.title;

  const headerEnd = document.createElement('div');
  headerEnd.className = 'kr-header-end';

  // shortcut: wired to unified drawer in spec 003
  const tocBtn = document.createElement('button');
  tocBtn.type = 'button';
  tocBtn.className = 'kr-header-btn kr-toc-btn';
  tocBtn.setAttribute('aria-label', strings.toc);
  tocBtn.setAttribute('aria-expanded', 'false');
  tocBtn.disabled = true;
  const tocLabel = document.createElement('span');
  tocLabel.className = 'kr-btn-label';
  tocLabel.textContent = strings.toc;
  tocBtn.append(createIcon('contents'), tocLabel);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'kr-header-btn kr-settings-btn';
  settingsBtn.setAttribute('aria-label', strings.settings);
  const settingsLabel = document.createElement('span');
  settingsLabel.className = 'kr-btn-label';
  settingsLabel.textContent = strings.settings;
  settingsBtn.append(createIcon('settings'), settingsLabel);

  headerEnd.append(tocBtn, settingsBtn);

  if (options.onBack || options.backUrl) {
    const backIcon = createIcon(manifest.dir === 'rtl' ? 'backRight' : 'backLeft');
    const backLabel = document.createElement('span');
    backLabel.className = 'kr-btn-label';
    backLabel.textContent = strings.back;
    if (options.onBack) {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'kr-header-btn kr-back';
      backBtn.setAttribute('aria-label', strings.back);
      backBtn.append(backIcon, backLabel);
      backBtn.addEventListener('click', () => options.onBack?.());
      headerEnd.append(backBtn);
    } else if (options.backUrl) {
      const backLink = document.createElement('a');
      backLink.className = 'kr-header-btn kr-back';
      backLink.href = options.backUrl;
      backLink.setAttribute('aria-label', strings.back);
      backLink.append(backIcon, backLabel);
      headerEnd.append(backLink);
    }
  }

  header.append(headerStart, titleEl, headerEnd);

  // Stage, paper surface & viewport
  const stage = document.createElement('main');
  stage.className = 'kr-stage';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'kr-nav-btn kr-nav-prev';
  prevBtn.setAttribute('aria-label', strings.prevPage);
  prevBtn.append(createIcon(manifest.dir === 'rtl' ? 'chevronRight' : 'chevronLeft'));

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'kr-nav-btn kr-nav-next';
  nextBtn.setAttribute('aria-label', strings.nextPage);
  nextBtn.append(createIcon(manifest.dir === 'rtl' ? 'chevronLeft' : 'chevronRight'));

  const paper = document.createElement('div');
  paper.className = 'kr-paper';

  const viewport = document.createElement('div');
  viewport.className = 'kr-viewport';

  const content = document.createElement('article');
  content.className = 'kr-content';
  content.setAttribute('aria-live', 'off');
  viewport.append(content);
  paper.append(viewport);

  const statusEl = document.createElement('div');
  statusEl.className = 'kr-status';
  statusEl.hidden = true;
  statusEl.setAttribute('role', 'alert');

  stage.append(prevBtn, paper, nextBtn, statusEl);

  // Footer & seekbar with mobile page arrows
  const footer = document.createElement('footer');
  footer.className = 'kr-footer';

  const seekWrap = document.createElement('div');
  seekWrap.className = 'kr-seek-wrap';

  const seekTooltip = document.createElement('div');
  seekTooltip.className = 'kr-seek-tooltip';
  seekTooltip.hidden = true;
  seekTooltip.setAttribute('role', 'tooltip');

  const seekbar = document.createElement('input');
  seekbar.type = 'range';
  seekbar.className = 'kr-seekbar';
  seekbar.min = '0';
  seekbar.max = '100';
  seekbar.step = '1';
  seekbar.value = '0';
  seekbar.setAttribute('aria-label', strings.pageLabel);

  seekWrap.append(seekTooltip, seekbar);

  const footerNav = document.createElement('div');
  footerNav.className = 'kr-footer-nav';

  const footerPrevBtn = document.createElement('button');
  footerPrevBtn.type = 'button';
  footerPrevBtn.className = 'kr-footer-btn kr-footer-prev';
  footerPrevBtn.setAttribute('aria-label', strings.prevPage);
  footerPrevBtn.append(createIcon(manifest.dir === 'rtl' ? 'chevronRight' : 'chevronLeft'));

  const counter = document.createElement('div');
  counter.className = 'kr-counter';
  counter.setAttribute('aria-live', 'polite');

  const footerNextBtn = document.createElement('button');
  footerNextBtn.type = 'button';
  footerNextBtn.className = 'kr-footer-btn kr-footer-next';
  footerNextBtn.setAttribute('aria-label', strings.nextPage);
  footerNextBtn.append(createIcon(manifest.dir === 'rtl' ? 'chevronLeft' : 'chevronRight'));

  footerNav.append(footerPrevBtn, counter, footerNextBtn);
  footer.append(seekWrap, footerNav);

  root.append(header, stage, footer);

  // Popovers (mounted inside root so theme custom properties apply)
  const settingsPopover = createSettingsPopover({
    root,
    triggerBtn: settingsBtn,
    lang: manifest.lang,
    strings,
    fonts,
    defaultFontId,
    getSettings: () => ({ ...settings }),
    onUpdate: (patch) => updateSettings(patch),
  });

  const footnotePopover = createFootnotePopover({
    root,
    strings,
    sanitizeHtml: options.sanitizeHtml,
  });

  root.append(
    settingsPopover.backdrop,
    settingsPopover.el,
    footnotePopover.backdrop,
    footnotePopover.el,
  );
  container.replaceChildren(root);

  // Reader state
  const measuredPages = new Map<string, number>();
  let chapterIndex = 0;
  let pageInChapter = 0;
  let pagesInChapter = 1;
  let currentStride = 1;
  let currentAnchorOffset = 0;
  let destroyed = false;
  let hasRendered = false;
  let loadSeq = 0;
  let navSeq = 0;
  let locationTimer: ReturnType<typeof setTimeout> | null = null;
  let resizeFrame: number | null = null;
  let isSeeking = false;
  let chromeHidden = false;
  let lastViewportWidth = viewport.clientWidth;

  function getReaderWidth(): number {
    return (
      root.clientWidth || (typeof globalThis.innerWidth === 'number' ? globalThis.innerWidth : 1024)
    );
  }

  function getEffectiveSpread(): SpreadMode {
    return resolveEffectiveSpread(settings.spread, getReaderWidth());
  }

  function getColumnGapPx(): number {
    const raw = globalThis.getComputedStyle?.(content).columnGap ?? '';
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    const remPx = 16;
    return getEffectiveSpread() === 'double' ? 4 * remPx : 2 * remPx;
  }

  function setChromeHidden(hidden: boolean): void {
    chromeHidden = hidden;
    root.dataset.chromeHidden = String(hidden);
    header.setAttribute('aria-hidden', String(hidden));
    footer.setAttribute('aria-hidden', String(hidden));
  }

  function applySettingsToDom(): void {
    root.dataset.theme = settings.theme;
    root.dataset.spread = getEffectiveSpread();
    root.style.setProperty('--kr-font-size', `${settings.fontSize}px`);
    root.style.setProperty('--kr-line-height', String(settings.lineHeight));
    root.style.setProperty('--kr-text-align', settings.align);
    const chosenFont = fonts.find((f) => f.id === settings.fontId);
    if (chosenFont) {
      root.style.setProperty('--kr-font-family', chosenFont.family);
    } else {
      root.style.removeProperty('--kr-font-family');
    }
  }

  function getEstimatedPages(): number[] {
    return estimateChapterPages(manifest.chapters, measuredPages);
  }

  function buildLocationState(): LocationState {
    const chapter = manifest.chapters[chapterIndex];
    const cols = getColumnsPerSpread(getEffectiveSpread());
    const estimated = getEstimatedPages();
    const { globalPage, totalPages, percent } = computeGlobalProgress(
      estimated,
      chapterIndex,
      pageInChapter,
      cols,
    );
    return {
      chapterId: chapter.id,
      chapterIndex,
      pageInChapter,
      pagesInChapter,
      globalPage,
      totalPages,
      percent,
      anchorOffset: currentAnchorOffset,
    };
  }

  function syncSeekFill(percent: number): void {
    seekbar.style.setProperty('--kr-progress-pct', `${clamp(percent, 0, 100)}%`);
  }

  function updateChrome(): void {
    const loc = buildLocationState();
    const chapter = manifest.chapters[chapterIndex];
    titleEl.textContent = chapter?.title ? `${manifest.title} | ${chapter.title}` : manifest.title;

    if (!isSeeking) {
      seekbar.value = String(loc.percent);
      syncSeekFill(loc.percent);
    }

    const formattedPage = formatNumber(loc.globalPage, manifest.lang);
    const formattedTotal = formatNumber(loc.totalPages, manifest.lang);
    counter.textContent = `${formattedPage} ${strings.of} ${formattedTotal}`;

    const cols = getColumnsPerSpread(getEffectiveSpread());
    const atStart = chapterIndex === 0 && pageInChapter === 0;
    const atEnd =
      chapterIndex === manifest.chapters.length - 1 &&
      pageInChapter >= getMaxStartPage(pagesInChapter, cols);
    prevBtn.disabled = atStart;
    nextBtn.disabled = atEnd;
    footerPrevBtn.disabled = atStart;
    footerNextBtn.disabled = atEnd;
  }

  function applyTransform(): void {
    const tx = computeTranslateX(pageInChapter, currentStride, manifest.dir);
    content.style.transform = `translate3d(${tx}px, 0, 0)`;
  }

  function measureAndApplyLayout(target?: {
    page?: number;
    anchor?: string;
    anchorOffset?: number;
    lastSpread?: boolean;
    ratio?: number;
  }): void {
    const spread = getEffectiveSpread();
    root.dataset.spread = spread;
    if (chromeHidden && getReaderWidth() >= MOBILE_BREAKPOINT) {
      setChromeHidden(false);
    }
    const cols = getColumnsPerSpread(spread);
    const gap = getColumnGapPx();
    const viewportWidth = viewport.clientWidth || lastViewportWidth || 800;
    lastViewportWidth = viewportWidth;

    const layout = computeColumnLayout(viewportWidth, spread, gap);
    currentStride = layout.stride;

    const extent = measureContentExtent(content, manifest.dir);
    pagesInChapter = computePageCount(extent, layout.columnWidth, layout.columnGap);
    measuredPages.set(manifest.chapters[chapterIndex].id, pagesInChapter);

    let desiredPage = pageInChapter;
    if (target?.anchor) {
      const anchorPage = findPageForElementId(target.anchor);
      if (anchorPage !== null) desiredPage = anchorPage;
    } else if (target?.lastSpread) {
      desiredPage = getMaxStartPage(pagesInChapter, cols);
    } else if (typeof target?.page === 'number') {
      desiredPage = target.page;
    } else if (typeof target?.ratio === 'number') {
      desiredPage = Math.round(target.ratio * Math.max(0, pagesInChapter - 1));
    } else if (typeof target?.anchorOffset === 'number') {
      desiredPage = findPageForOffset(target.anchorOffset);
    }

    pageInChapter = clampPageStart(desiredPage, pagesInChapter, cols);
    applyTransform();
    currentAnchorOffset =
      typeof target?.anchorOffset === 'number' && !target.anchor && target.page === undefined
        ? target.anchorOffset
        : captureAnchor();
    updateChrome();
  }

  function captureAnchor(): number {
    const vpRect = viewport.getBoundingClientRect();
    return captureVisibleAnchorOffset(
      content,
      vpRect,
      manifest.dir,
      pageInChapter,
      pagesInChapter,
    );
  }

  function findPageForElementId(id: string): number | null {
    const el = content.querySelector(`#${escapeId(id)}`);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return 0;
    return findPageForRect(rect, contentRect, currentStride, manifest.dir, pagesInChapter);
  }

  function findPageForOffset(charOffset: number): number {
    const pos = findNodeAtOffset(content, charOffset);
    if (!pos) return 0;
    try {
      const range = document.createRange();
      range.setStart(pos.node, pos.offset);
      range.setEnd(pos.node, Math.min(pos.node.data.length, pos.offset + 1));
      const rect = range.getBoundingClientRect();
      const contentRect = content.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        const total = (content.textContent ?? '').length;
        if (total === 0 || pagesInChapter <= 1) return 0;
        return Math.round((charOffset / total) * (pagesInChapter - 1));
      }
      return findPageForRect(rect, contentRect, currentStride, manifest.dir, pagesInChapter);
    } catch {
      return 0;
    }
  }

  function persistAndNotify(): void {
    const loc = buildLocationState();
    saveProgress(storage, prefix, manifest.id, {
      chapterId: loc.chapterId,
      anchorOffset: loc.anchorOffset,
      percent: loc.percent,
      updatedAt: Date.now(),
    });
    if (locationTimer !== null) {
      clearTimeout(locationTimer);
    }
    if (options.onLocationChange) {
      locationTimer = setTimeout(() => {
        locationTimer = null;
        if (!destroyed) {
          options.onLocationChange?.(buildLocationState());
        }
      }, 150);
    }
  }

  function updateSettings(patch: Partial<ReaderSettings>): void {
    if (destroyed) return;
    settings = normalizeSettings(
      { ...settings, ...patch },
      options.defaultTheme,
      defaultFontId,
    );
    saveSettings(storage, prefix, settings);
    applySettingsToDom();
    settingsPopover.sync(settings);
    handleReflow();
  }

  function showLoadError(onRetry: () => void): void {
    statusEl.replaceChildren();
    const msg = document.createElement('p');
    msg.textContent = strings.loadError;
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'kr-retry-btn';
    retryBtn.textContent = strings.retry;
    retryBtn.addEventListener('click', () => {
      statusEl.hidden = true;
      onRetry();
    });
    statusEl.append(msg, retryBtn);
    statusEl.hidden = false;
  }

  async function waitForMediaAndFonts(): Promise<void> {
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise<void>((resolve) => setTimeout(resolve, 400)),
        ]);
      } catch {
        // Ignore font readiness rejections.
      }
    }
    const imgs = Array.from(content.querySelectorAll('img')).filter((img) => !img.complete);
    if (imgs.length > 0) {
      await Promise.race([
        Promise.all(
          imgs.map(
            (img) =>
              new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
              }),
          ),
        ),
        new Promise<void>((resolve) => setTimeout(resolve, 600)),
      ]);
    }
  }

  async function loadAndRenderChapter(
    targetIndex: number,
    target?: {
      page?: number;
      anchor?: string;
      anchorOffset?: number;
      lastSpread?: boolean;
      ratio?: number;
    },
  ): Promise<void> {
    if (destroyed) return;
    const clampedIndex = clamp(targetIndex, 0, manifest.chapters.length - 1);
    const chapter = manifest.chapters[clampedIndex];
    const seq = ++loadSeq;
    statusEl.hidden = true;
    footnotePopover.close(false);

    let html: string;
    try {
      html = await loader.loadChapter(chapter);
    } catch {
      if (destroyed || seq !== loadSeq) return;
      showLoadError(() => {
        void loadAndRenderChapter(clampedIndex, target);
      });
      return;
    }

    if (destroyed || seq !== loadSeq) return;
    chapterIndex = clampedIndex;
    content.innerHTML = html;
    hasRendered = true;
    content.style.transform = 'translate3d(0, 0, 0)';
    pageInChapter = 0;
    measureAndApplyLayout(target);
    persistAndNotify();
    loader.prefetchAdjacent(chapterIndex);

    // Re-measure after fonts/images finish loading while preserving anchor.
    const startNavSeq = navSeq;
    void waitForMediaAndFonts().then(() => {
      if (destroyed || seq !== loadSeq || navSeq !== startNavSeq) return;
      const before = buildLocationState();
      const anchor = target?.anchor;
      measureAndApplyLayout(
        anchor
          ? { anchor }
          : target?.lastSpread
            ? { lastSpread: true }
            : { anchorOffset: currentAnchorOffset },
      );
      const after = buildLocationState();
      if (
        after.pageInChapter !== before.pageInChapter ||
        after.pagesInChapter !== before.pagesInChapter ||
        after.totalPages !== before.totalPages ||
        after.percent !== before.percent
      ) {
        persistAndNotify();
      }
      updateChrome();
    });
  }

  function handleReflow(): void {
    if (destroyed || !hasRendered) return;
    const anchor = currentAnchorOffset;
    measureAndApplyLayout({ anchorOffset: anchor });
    persistAndNotify();
  }

  async function step(delta: 1 | -1): Promise<void> {
    if (destroyed) return;
    const cols = getColumnsPerSpread(getEffectiveSpread());
    const result = stepPage(
      chapterIndex,
      pageInChapter,
      pagesInChapter,
      cols,
      manifest.chapters.length,
      delta,
    );
    if (result.type === 'same-chapter') {
      navSeq++;
      pageInChapter = result.page;
      applyTransform();
      currentAnchorOffset = captureAnchor();
      updateChrome();
      persistAndNotify();
    } else if (result.type === 'next-chapter') {
      await loadAndRenderChapter(result.chapterIndex, { page: 0 });
    } else if (result.type === 'prev-chapter') {
      await loadAndRenderChapter(result.chapterIndex, { lastSpread: true });
    }
  }

  async function goToChapter(
    chapterId: string,
    opts?: { page?: number; anchor?: string },
  ): Promise<void> {
    const idx = loader.getChapterIndex(chapterId);
    if (idx === -1) {
      throw new Error(`Unknown chapter id "${chapterId}"`);
    }
    if (idx === chapterIndex && content.innerHTML) {
      navSeq++;
      measureAndApplyLayout({
        page: opts?.anchor ? undefined : opts?.page ?? 0,
        anchor: opts?.anchor,
      });
      persistAndNotify();
      return;
    }
    await loadAndRenderChapter(idx, {
      page: opts?.anchor ? undefined : opts?.page ?? 0,
      anchor: opts?.anchor,
    });
  }

  async function goToPercent(percent: number): Promise<void> {
    const estimated = getEstimatedPages();
    const target = percentToChapterPosition(percent, estimated);
    if (target.chapterIndex === chapterIndex && content.innerHTML) {
      navSeq++;
      measureAndApplyLayout({ ratio: target.ratio });
      persistAndNotify();
      return;
    }
    await loadAndRenderChapter(target.chapterIndex, { ratio: target.ratio });
  }

  function updateSeekTooltip(percent: number): void {
    const estimated = getEstimatedPages();
    const target = percentToChapterPosition(percent, estimated);
    const ch = manifest.chapters[target.chapterIndex];
    const pageLabel = formatNumber(target.globalPage, manifest.lang);
    seekTooltip.textContent = `${ch.title} — ${strings.pageLabel} ${pageLabel}`;
    const frac = clamp(percent, 0, 100) / 100;
    const visualFrac = manifest.dir === 'rtl' ? 1 - frac : frac;
    seekTooltip.style.left = `${visualFrac * 100}%`;
    seekTooltip.style.transform = `translateX(${-visualFrac * 100}%)`;
    seekTooltip.hidden = false;
  }

  // Event listeners
  const onSettingsToggle = () => {
    footnotePopover.close(false);
    settingsPopover.toggle();
  };
  settingsBtn.addEventListener('click', onSettingsToggle);

  const onPrevClick = () => void step(-1);
  const onNextClick = () => void step(1);
  prevBtn.addEventListener('click', onPrevClick);
  nextBtn.addEventListener('click', onNextClick);
  footerPrevBtn.addEventListener('click', onPrevClick);
  footerNextBtn.addEventListener('click', onNextClick);

  const onContentClick = (event: MouseEvent) => {
    const link = findFootnoteLink(event.target, content);
    if (!link) return;
    const targetEl = findFootnoteTarget(content, link);
    if (!targetEl) return;
    event.preventDefault();
    event.stopPropagation();
    settingsPopover.close(false);
    footnotePopover.open(link, targetEl);
  };
  content.addEventListener('click', onContentClick);

  const onKeyDown = (event: KeyboardEvent) => {
    if (settingsPopover.isOpen() || footnotePopover.isOpen()) return;
    const action = resolveNavigationKey(event, manifest.dir);
    if (!action) return;
    event.preventDefault();
    if (action === 'next') void step(1);
    else if (action === 'prev') void step(-1);
    else if (action === 'first') void loadAndRenderChapter(0, { page: 0 });
    else if (action === 'last') {
      void loadAndRenderChapter(manifest.chapters.length - 1, { lastSpread: true });
    }
  };
  document.addEventListener('keydown', onKeyDown);

  let touchStartX = 0;
  let touchStartY = 0;
  let touchActive = false;
  let lastSwipeAt = 0;

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) return;
    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
    touchActive = true;
  };
  const onTouchEnd = (event: TouchEvent) => {
    if (!touchActive || event.changedTouches.length !== 1) return;
    touchActive = false;
    const dx = event.changedTouches[0].clientX - touchStartX;
    const dy = event.changedTouches[0].clientY - touchStartY;
    if (Math.hypot(dx, dy) > 10) {
      lastSwipeAt = Date.now();
    }
    const action = detectSwipeAction(dx, dy, manifest.dir, hasTextSelection());
    if (action === 'next') void step(1);
    else if (action === 'prev') void step(-1);
  };
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchend', onTouchEnd, { passive: true });

  const onStageClick = (event: MouseEvent) => {
    if (Date.now() - lastSwipeAt < 350) return;
    if (getReaderWidth() >= MOBILE_BREAKPOINT) return;
    if (settingsPopover.isOpen() || footnotePopover.isOpen()) return;
    if (hasTextSelection() || isInteractiveClickTarget(event.target)) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = (event.clientX - rect.left) / rect.width;
    if (frac <= 0.15) {
      void step(manifest.dir === 'rtl' ? 1 : -1);
    } else if (frac >= 0.85) {
      void step(manifest.dir === 'rtl' ? -1 : 1);
    } else if (frac >= 0.25 && frac <= 0.75) {
      setChromeHidden(!chromeHidden);
    }
  };
  stage.addEventListener('click', onStageClick);

  const onSeekInput = () => {
    isSeeking = true;
    const val = Number(seekbar.value);
    syncSeekFill(val);
    updateSeekTooltip(val);
  };
  const onSeekChange = () => {
    const val = Number(seekbar.value);
    isSeeking = false;
    seekTooltip.hidden = true;
    void goToPercent(val);
  };
  const onSeekBlur = () => {
    isSeeking = false;
    seekTooltip.hidden = true;
  };
  const onSeekFocus = () => updateSeekTooltip(Number(seekbar.value));
  seekbar.addEventListener('input', onSeekInput);
  seekbar.addEventListener('change', onSeekChange);
  seekbar.addEventListener('blur', onSeekBlur);
  seekbar.addEventListener('focus', onSeekFocus);

  const scheduleReflow = () => {
    if (resizeFrame !== null) return;
    const run = () => {
      resizeFrame = null;
      handleReflow();
    };
    if (typeof globalThis.requestAnimationFrame === 'function') {
      resizeFrame = globalThis.requestAnimationFrame(run);
    } else {
      handleReflow();
    }
  };

  let resizeObserver: ResizeObserver | null = null;
  if (typeof globalThis.ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => scheduleReflow());
    resizeObserver.observe(viewport);
  }
  const onWindowResize = () => scheduleReflow();
  window.addEventListener('resize', onWindowResize);

  // Apply initial settings and resolve startup location
  applySettingsToDom();

  const saved = loadProgress(storage, prefix, manifest.id);
  const initialIdx =
    options.initialLocation !== undefined
      ? loader.getChapterIndex(options.initialLocation.chapterId)
      : saved
        ? loader.getChapterIndex(saved.chapterId)
        : 0;

  if (options.initialLocation && initialIdx !== -1) {
    await loadAndRenderChapter(initialIdx, {
      page: options.initialLocation.anchor ? undefined : options.initialLocation.page ?? 0,
      anchor: options.initialLocation.anchor,
    });
  } else if (saved && initialIdx !== -1) {
    await loadAndRenderChapter(initialIdx, { anchorOffset: saved.anchorOffset });
  } else {
    await loadAndRenderChapter(0, { page: 0 });
  }

  return {
    goToChapter,
    goToPercent,
    nextPage: () => step(1),
    prevPage: () => step(-1),
    getLocation: buildLocationState,
    getSettings: () => ({ ...settings }),
    updateSettings,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      loader.cancelPendingPrefetch();
      settingsPopover.destroy();
      footnotePopover.destroy();
      if (locationTimer !== null) clearTimeout(locationTimer);
      if (resizeFrame !== null && typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(resizeFrame);
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onWindowResize);
      document.removeEventListener('keydown', onKeyDown);
      settingsBtn.removeEventListener('click', onSettingsToggle);
      prevBtn.removeEventListener('click', onPrevClick);
      nextBtn.removeEventListener('click', onNextClick);
      footerPrevBtn.removeEventListener('click', onPrevClick);
      footerNextBtn.removeEventListener('click', onNextClick);
      content.removeEventListener('click', onContentClick);
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('click', onStageClick);
      seekbar.removeEventListener('input', onSeekInput);
      seekbar.removeEventListener('change', onSeekChange);
      seekbar.removeEventListener('blur', onSeekBlur);
      seekbar.removeEventListener('focus', onSeekFocus);
      root.remove();
    },
  };
}
