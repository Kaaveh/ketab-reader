import type { LocaleStrings } from '../types';
import { createIcon } from './icons';

const BACKLINK_TEXT_RE = /^[\u21a9\ufe0e\ufe0f\s]+$/;

export function escapeId(id: string): string {
  if (typeof globalThis.CSS !== 'undefined' && typeof globalThis.CSS.escape === 'function') {
    return globalThis.CSS.escape(id);
  }
  return id.replace(/([^\w-])/g, '\\$1');
}

export function isFootnoteLink(link: HTMLAnchorElement): boolean {
  const href = link.getAttribute('href') ?? '';
  if (!href.startsWith('#') || href.length < 2) return false;
  if (link.classList.contains('footnote-ref')) return true;
  if (link.getAttribute('role') === 'doc-noteref') return true;
  if (link.querySelector('sup') !== null) return true;
  return false;
}

export function findFootnoteLink(
  target: EventTarget | null,
  scope?: HTMLElement,
): HTMLAnchorElement | null {
  if (!target || typeof (target as Element).closest !== 'function') return null;
  const link = (target as Element).closest('a[href^="#"]') as HTMLAnchorElement | null;
  if (!link) return null;
  if (scope && !scope.contains(link)) return null;
  return isFootnoteLink(link) ? link : null;
}

export function extractFootnoteTargetId(link: HTMLAnchorElement): string | null {
  const href = link.getAttribute('href') ?? '';
  if (!href.startsWith('#') || href.length < 2) return null;
  const raw = href.slice(1);
  try {
    return decodeURIComponent(raw) || null;
  } catch {
    return raw || null;
  }
}

export function extractFootnoteHtml(
  targetEl: Element,
  sanitizeHtml?: (html: string) => string,
): string {
  const clone = targetEl.cloneNode(true) as Element;
  for (const back of Array.from(
    clone.querySelectorAll('.footnote-back, a[role="doc-backlink"]'),
  )) {
    back.remove();
  }
  for (const anchor of Array.from(clone.querySelectorAll('a'))) {
    if (BACKLINK_TEXT_RE.test(anchor.textContent ?? '')) {
      anchor.remove();
    }
  }
  const html = clone.innerHTML.trim();
  return sanitizeHtml ? sanitizeHtml(html) : html;
}

export function findFootnoteTarget(
  contentEl: HTMLElement,
  link: HTMLAnchorElement,
): Element | null {
  const id = extractFootnoteTargetId(link);
  if (!id) return null;
  const target = contentEl.querySelector(`#${escapeId(id)}`);
  if (!target || target === link) return null;
  // Books like linji-lu place an empty <a id="n2-2"></a> inside the footnote paragraph.
  if (!target.textContent?.trim()) {
    const block = target.closest('p, li, dd, aside, div');
    if (block && contentEl.contains(block) && block !== contentEl && block.textContent?.trim()) {
      return block;
    }
  }
  return target;
}

export interface FootnotePopoverOptions {
  root: HTMLElement;
  strings: LocaleStrings;
  sanitizeHtml?: (html: string) => string;
}

export interface FootnotePopoverController {
  el: HTMLDivElement;
  backdrop: HTMLDivElement;
  isOpen: () => boolean;
  open: (trigger: HTMLAnchorElement, targetEl: Element) => void;
  close: (restoreFocus?: boolean) => void;
  destroy: () => void;
}

export function createFootnotePopover(
  opts: FootnotePopoverOptions,
): FootnotePopoverController {
  const { root, strings, sanitizeHtml } = opts;

  const backdrop = document.createElement('div');
  backdrop.className = 'kr-backdrop';
  backdrop.hidden = true;

  const el = document.createElement('div');
  el.className = 'kr-footnote-popover';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', strings.notes);
  el.hidden = true;

  const head = document.createElement('div');
  head.className = 'kr-footnote-head';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'kr-popover-close';
  closeBtn.setAttribute('aria-label', strings.close);
  closeBtn.append(createIcon('close'));
  head.append(closeBtn);

  const body = document.createElement('div');
  body.className = 'kr-footnote-body';

  el.append(head, body);

  let openState = false;
  let lastTrigger: HTMLAnchorElement | null = null;

  function positionNear(trigger: HTMLAnchorElement): void {
    const vpWidth =
      (typeof globalThis.innerWidth === 'number' && globalThis.innerWidth) ||
      root.clientWidth ||
      1024;
    const vpHeight =
      (typeof globalThis.innerHeight === 'number' && globalThis.innerHeight) ||
      root.clientHeight ||
      768;

    // Mobile (< 640px) uses bottom sheet CSS rules.
    if (vpWidth < 640) {
      el.style.left = '';
      el.style.top = '';
      return;
    }

    const margin = 12;
    const gap = 8;
    const triggerRect = trigger.getBoundingClientRect();
    const popRect = el.getBoundingClientRect();
    const width = popRect.width || Math.min(360, vpWidth * 0.92);
    const height = popRect.height || 120;

    let left = triggerRect.left + triggerRect.width / 2 - width / 2;
    left = Math.max(margin, Math.min(vpWidth - width - margin, left));

    let top = triggerRect.bottom + gap;
    if (top + height > vpHeight - margin) {
      const above = triggerRect.top - height - gap;
      top = above >= margin ? above : Math.max(margin, vpHeight - height - margin);
    }

    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  function onDocClick(event: MouseEvent): void {
    if (!openState) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (el.contains(target) || lastTrigger?.contains(target)) return;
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

  function open(trigger: HTMLAnchorElement, targetEl: Element): void {
    lastTrigger = trigger;
    body.innerHTML = extractFootnoteHtml(targetEl, sanitizeHtml);
    if (!openState) {
      openState = true;
      document.addEventListener('click', onDocClick, true);
      document.addEventListener('keydown', onDocKeyDown, true);
    }
    el.hidden = false;
    backdrop.hidden = false;
    positionNear(trigger);
    closeBtn.focus();
  }

  function close(restoreFocus = false): void {
    if (!openState) return;
    openState = false;
    el.hidden = true;
    backdrop.hidden = true;
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    const triggerToFocus = lastTrigger;
    lastTrigger = null;
    if (restoreFocus && triggerToFocus && root.contains(triggerToFocus)) {
      triggerToFocus.focus();
    }
  }

  const onCloseClick = () => close(true);
  closeBtn.addEventListener('click', onCloseClick);

  return {
    el,
    backdrop,
    isOpen: () => openState,
    open,
    close,
    destroy() {
      close(false);
      closeBtn.removeEventListener('click', onCloseClick);
    },
  };
}
