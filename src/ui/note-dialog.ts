import type { TextAnchor } from '../engine/highlights';
import { extractSelectionAnchor } from '../engine/highlights';
import { MOBILE_BREAKPOINT } from '../engine/paginator';
import { HIGHLIGHT_COLORS } from '../storage';
import type { HighlightColorId, HighlightNote, LocaleStrings } from '../types';
import { createIcon } from './icons';

const SELECTION_DEBOUNCE_MS = 350;
let confirmMsgSeq = 0;

export interface NoteSubmitPayload {
  existingId?: string;
  anchor: TextAnchor;
  color: HighlightColorId;
  note: string;
}

export interface NoteDialogOptions {
  root: HTMLElement;
  content: HTMLElement;
  strings: LocaleStrings;
  canOpen: () => boolean;
  onBeforeOpen?: () => void;
  onSubmit: (payload: NoteSubmitPayload) => void;
  onDelete: (noteId: string) => void;
}

export interface NoteDialogController {
  el: HTMLDivElement;
  confirmBackdrop: HTMLDivElement;
  confirmEl: HTMLDivElement;
  isOpen: () => boolean;
  isConfirmOpen: () => boolean;
  openForNew: (anchor: TextAnchor, anchorRect?: DOMRect | null) => void;
  openForEdit: (note: HighlightNote, anchorRect?: DOMRect | null) => void;
  openConfirm: () => void;
  closeConfirm: (restoreFocus?: boolean) => void;
  close: (restoreFocus?: boolean) => void;
  destroy: () => void;
}

function isIgnoredSelectionTarget(target: EventTarget | null): boolean {
  if (!target) return false;
  const el =
    target instanceof Element
      ? target
      : typeof (target as Node).parentElement !== 'undefined'
        ? (target as Node).parentElement
        : null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest(
      'a, button, input, textarea, select, [role="dialog"], [role="doc-noteref"], .footnotes, section.footnotes',
    ),
  );
}

function isCoarsePointer(): boolean {
  return Boolean(globalThis.matchMedia?.('(pointer: coarse)')?.matches);
}

function isMobileViewport(root: HTMLElement): boolean {
  const width =
    root.clientWidth || (typeof globalThis.innerWidth === 'number' ? globalThis.innerWidth : 1024);
  return width < MOBILE_BREAKPOINT;
}

export function createNoteDialog(opts: NoteDialogOptions): NoteDialogController {
  const { root, content, strings, canOpen, onBeforeOpen, onSubmit, onDelete } = opts;

  const el = document.createElement('div');
  el.className = 'kr-note-dialog';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', strings.notes);
  el.hidden = true;

  // Row 1 (logical RTL order: Submit, swatches, eraser (edit-only), Cancel)
  const toolbar = document.createElement('div');
  toolbar.className = 'kr-note-toolbar';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.className = 'kr-note-submit';
  submitBtn.textContent = strings.save;

  const swatchesWrap = document.createElement('div');
  swatchesWrap.className = 'kr-note-swatches';
  swatchesWrap.setAttribute('role', 'group');

  const swatchBtns = new Map<HighlightColorId, HTMLButtonElement>();
  for (const color of HIGHLIGHT_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kr-note-swatch';
    btn.dataset.color = color;
    btn.setAttribute('aria-label', color);
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => setColor(color));
    swatchBtns.set(color, btn);
    swatchesWrap.append(btn);
  }

  const eraserBtn = document.createElement('button');
  eraserBtn.type = 'button';
  eraserBtn.className = 'kr-note-eraser';
  eraserBtn.setAttribute('aria-label', strings.delete);
  eraserBtn.hidden = true;
  eraserBtn.append(createIcon('eraser'));

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'kr-note-cancel';
  cancelBtn.textContent = strings.cancel;

  toolbar.append(submitBtn, swatchesWrap, eraserBtn, cancelBtn);

  // Row 2: note textarea
  const textarea = document.createElement('textarea');
  textarea.className = 'kr-note-textarea';
  textarea.rows = 2;
  textarea.placeholder = strings.notePlaceholder;
  textarea.setAttribute('aria-label', strings.notePlaceholder);

  el.append(toolbar, textarea);

  // Erase confirmation modal (full-screen backdrop, sits above note dialog)
  const confirmBackdrop = document.createElement('div');
  confirmBackdrop.className = 'kr-confirm-backdrop';
  confirmBackdrop.hidden = true;

  const confirmEl = document.createElement('div');
  confirmEl.className = 'kr-confirm-dialog';
  confirmEl.setAttribute('role', 'dialog');
  confirmEl.setAttribute('aria-modal', 'true');
  confirmEl.setAttribute('aria-label', strings.delete);
  confirmEl.hidden = true;

  const confirmMsg = document.createElement('p');
  confirmMsg.id = `kr-confirm-msg-${++confirmMsgSeq}`;
  confirmMsg.className = 'kr-confirm-text';
  confirmMsg.textContent = strings.eraseConfirmText;
  confirmEl.setAttribute('aria-describedby', confirmMsg.id);

  const confirmActions = document.createElement('div');
  confirmActions.className = 'kr-confirm-actions';

  const confirmCancelBtn = document.createElement('button');
  confirmCancelBtn.type = 'button';
  confirmCancelBtn.className = 'kr-confirm-btn kr-confirm-cancel';
  confirmCancelBtn.textContent = strings.cancel;

  const confirmDeleteBtn = document.createElement('button');
  confirmDeleteBtn.type = 'button';
  confirmDeleteBtn.className = 'kr-confirm-btn kr-confirm-delete';
  confirmDeleteBtn.textContent = strings.delete;

  confirmActions.append(confirmDeleteBtn, confirmCancelBtn);
  confirmEl.append(confirmMsg, confirmActions);

  let openState = false;
  let confirmOpen = false;
  let editingNoteId: string | undefined;
  let currentAnchor: TextAnchor | null = null;
  let selectedColor: HighlightColorId = 'yellow';
  let lastTriggerEl: HTMLElement | null = null;
  let selectionTimer: ReturnType<typeof setTimeout> | null = null;
  let lastTouchAt = 0;
  let lastMouseUpOpenAt = 0;

  function setColor(color: HighlightColorId): void {
    selectedColor = color;
    for (const [id, btn] of swatchBtns) {
      btn.setAttribute('aria-pressed', String(id === color));
    }
  }

  function syncSubmitEnabled(): void {
    submitBtn.disabled = !currentAnchor || !currentAnchor.quote;
  }

  function positionPopover(rect?: DOMRect | null): void {
    const vpWidth =
      (typeof globalThis.innerWidth === 'number' && globalThis.innerWidth) ||
      root.clientWidth ||
      1024;
    const vpHeight =
      (typeof globalThis.innerHeight === 'number' && globalThis.innerHeight) ||
      root.clientHeight ||
      768;

    // Mobile (< 768px) uses safe bottom floating layout via CSS.
    if (vpWidth < MOBILE_BREAKPOINT || !rect || (rect.width === 0 && rect.height === 0)) {
      el.style.left = '';
      el.style.top = '';
      return;
    }

    const margin = 12;
    const gap = 10;
    const popRect = el.getBoundingClientRect();
    const width = popRect.width || Math.min(340, vpWidth - margin * 2);
    const height = popRect.height || 130;

    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(margin, Math.min(vpWidth - width - margin, left));

    let top = rect.top - height - gap;
    if (top < margin) {
      const below = rect.bottom + gap;
      top =
        below + height <= vpHeight - margin
          ? below
          : Math.max(margin, vpHeight - height - margin);
    }

    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  function clearSelection(): void {
    try {
      globalThis.getSelection?.()?.removeAllRanges();
    } catch {
      // Ignore selection clear failures in minimal DOM environments.
    }
  }

  function openDialog(
    mode: 'new' | 'edit',
    anchor: TextAnchor,
    color: HighlightColorId,
    noteText: string,
    rect?: DOMRect | null,
    existingId?: string,
  ): void {
    onBeforeOpen?.();
    editingNoteId = mode === 'edit' ? existingId : undefined;
    currentAnchor = anchor;
    setColor(color);
    textarea.value = noteText;
    eraserBtn.hidden = mode !== 'edit';
    syncSubmitEnabled();

    if (!openState) {
      openState = true;
      document.addEventListener('click', onDocClick, true);
      document.addEventListener('keydown', onDocKeyDown, true);
    }
    el.hidden = false;
    positionPopover(rect);
    if (mode === 'edit' || !isMobileViewport(root)) {
      textarea.focus();
    }
  }

  function openForNew(anchor: TextAnchor, anchorRect?: DOMRect | null): void {
    lastTriggerEl = null;
    openDialog('new', anchor, selectedColor, '', anchorRect);
  }

  function openForEdit(note: HighlightNote, anchorRect?: DOMRect | null): void {
    const active = document.activeElement;
    lastTriggerEl = active instanceof HTMLElement && content.contains(active) ? active : null;
    openDialog(
      'edit',
      {
        startOffset: note.startOffset,
        endOffset: note.endOffset,
        quote: note.quote,
        prefix: note.prefix,
        suffix: note.suffix,
      },
      note.color,
      note.note,
      anchorRect,
      note.id,
    );
  }

  function openConfirm(): void {
    if (!openState || !editingNoteId || confirmOpen) return;
    confirmOpen = true;
    confirmBackdrop.hidden = false;
    confirmEl.hidden = false;
    confirmCancelBtn.focus();
  }

  function closeConfirm(restoreFocus = true): void {
    if (!confirmOpen) return;
    confirmOpen = false;
    confirmBackdrop.hidden = true;
    confirmEl.hidden = true;
    if (restoreFocus && openState && root.contains(eraserBtn)) {
      eraserBtn.focus();
    }
  }

  function close(restoreFocus = false): void {
    closeConfirm(false);
    if (!openState) return;
    openState = false;
    el.hidden = true;
    editingNoteId = undefined;
    currentAnchor = null;
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    const trigger = lastTriggerEl;
    lastTriggerEl = null;
    if (restoreFocus && trigger && root.contains(trigger)) {
      trigger.focus();
    }
  }

  function handleSubmit(): void {
    if (!currentAnchor || !currentAnchor.quote) return;
    const payload: NoteSubmitPayload = {
      existingId: editingNoteId,
      anchor: currentAnchor,
      color: selectedColor,
      note: textarea.value.trim(),
    };
    close(false);
    clearSelection();
    onSubmit(payload);
  }

  function handleConfirmDelete(): void {
    const id = editingNoteId;
    closeConfirm(false);
    close(false);
    clearSelection();
    if (id) onDelete(id);
  }

  function readActiveSelection(): { anchor: TextAnchor; rect: DOMRect | null } | null {
    const sel = globalThis.getSelection?.();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    if (!content.contains(range.startContainer) || !content.contains(range.endContainer)) {
      return null;
    }
    if (isIgnoredSelectionTarget(range.commonAncestorContainer)) return null;
    const anchor = extractSelectionAnchor(content, range);
    if (!anchor) return null;
    const rect =
      typeof range.getBoundingClientRect === 'function' ? range.getBoundingClientRect() : null;
    return { anchor, rect };
  }

  function onDocClick(event: MouseEvent): void {
    if (!openState) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (confirmOpen) {
      if (confirmEl.contains(target)) return;
      event.preventDefault();
      event.stopPropagation();
      closeConfirm(true);
      return;
    }
    if (el.contains(target)) return;
    // Ignore the trailing click event fired right after a desktop drag-selection mouseup.
    if (Date.now() - lastMouseUpOpenAt < 80 && content.contains(target)) {
      lastMouseUpOpenAt = 0;
      return;
    }
    // Let clicks on existing highlights re-open directly via content handler.
    if (
      typeof (target as Element).closest === 'function' &&
      (target as Element).closest('mark.kr-highlight[data-note-id]')
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    close(false);
  }

  function onDocKeyDown(event: KeyboardEvent): void {
    if (!openState) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (confirmOpen) {
        closeConfirm(true);
      } else {
        close(true);
      }
      return;
    }
    if (confirmOpen && event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      const active = document.activeElement;
      if (event.shiftKey) {
        (active === confirmDeleteBtn ? confirmCancelBtn : confirmDeleteBtn).focus();
      } else {
        (active === confirmCancelBtn ? confirmDeleteBtn : confirmCancelBtn).focus();
      }
      return;
    }
    if (!confirmOpen && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      handleSubmit();
    }
  }

  const onMouseUp = (event: MouseEvent): void => {
    if (Date.now() - lastTouchAt < 500) return;
    if (!canOpen()) return;
    if (isIgnoredSelectionTarget(event.target)) return;
    const active = readActiveSelection();
    if (!active) return;
    lastMouseUpOpenAt = Date.now();
    openForNew(active.anchor, active.rect);
  };

  const onTouchEnd = (): void => {
    lastTouchAt = Date.now();
  };

  const onSelectionChange = (): void => {
    if (!isMobileViewport(root) && !isCoarsePointer()) return;
    if (selectionTimer !== null) clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      selectionTimer = null;
      if (!canOpen()) return;
      if (openState) {
        // Keep the open dialog stable when the user focuses the textarea.
        return;
      }
      const active = readActiveSelection();
      if (!active) return;
      openForNew(active.anchor, active.rect);
    }, SELECTION_DEBOUNCE_MS);
  };

  const onCancelClick = () => close(true);
  const onSubmitClick = () => handleSubmit();
  const onEraserClick = () => openConfirm();
  const onConfirmCancelClick = () => closeConfirm(true);
  const onConfirmDeleteClick = () => handleConfirmDelete();

  submitBtn.addEventListener('click', onSubmitClick);
  cancelBtn.addEventListener('click', onCancelClick);
  eraserBtn.addEventListener('click', onEraserClick);
  confirmCancelBtn.addEventListener('click', onConfirmCancelClick);
  confirmDeleteBtn.addEventListener('click', onConfirmDeleteClick);
  content.addEventListener('mouseup', onMouseUp);
  content.addEventListener('touchend', onTouchEnd, { passive: true });
  document.addEventListener('selectionchange', onSelectionChange);

  setColor(selectedColor);

  return {
    el,
    confirmBackdrop,
    confirmEl,
    isOpen: () => openState,
    isConfirmOpen: () => confirmOpen,
    openForNew,
    openForEdit,
    openConfirm,
    closeConfirm,
    close,
    destroy() {
      if (selectionTimer !== null) {
        clearTimeout(selectionTimer);
        selectionTimer = null;
      }
      close(false);
      submitBtn.removeEventListener('click', onSubmitClick);
      cancelBtn.removeEventListener('click', onCancelClick);
      eraserBtn.removeEventListener('click', onEraserClick);
      confirmCancelBtn.removeEventListener('click', onConfirmCancelClick);
      confirmDeleteBtn.removeEventListener('click', onConfirmDeleteClick);
      content.removeEventListener('mouseup', onMouseUp);
      content.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('selectionchange', onSelectionChange);
    },
  };
}
