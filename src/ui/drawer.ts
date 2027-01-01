import type { Direction, LocaleStrings } from '../types';
import { createIcon } from './icons';

export type DrawerTab = 'toc' | 'bookmarks' | 'notes' | 'search';

export const DRAWER_TABS: readonly DrawerTab[] = ['toc', 'bookmarks', 'notes', 'search'];

let drawerCounter = 0;

export interface DrawerOptions {
  root: HTMLElement;
  dir: Direction;
  strings: LocaleStrings;
  triggerButtons: HTMLButtonElement[];
  onTabChange?: (tab: DrawerTab) => void;
  onOpen?: (tab: DrawerTab) => void;
  onClose?: () => void;
}

export interface DrawerController {
  id: string;
  el: HTMLDivElement;
  backdrop: HTMLDivElement;
  isOpen: () => boolean;
  getActiveTab: () => DrawerTab;
  open: (tab?: DrawerTab, trigger?: HTMLElement) => void;
  close: (restoreFocus?: boolean) => void;
  toggle: (tab?: DrawerTab, trigger?: HTMLElement) => void;
  selectTab: (tab: DrawerTab, focusTab?: boolean) => void;
  setPanelContent: (tab: DrawerTab, content: HTMLElement) => void;
  destroy: () => void;
}

export function resolveTabKey(
  key: string,
  currentIndex: number,
  count: number,
  dir: Direction,
): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowLeft') {
    const delta = dir === 'rtl' ? 1 : -1;
    return (currentIndex + delta + count) % count;
  }
  if (key === 'ArrowRight') {
    const delta = dir === 'rtl' ? -1 : 1;
    return (currentIndex + delta + count) % count;
  }
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export function createDrawer(opts: DrawerOptions): DrawerController {
  const { root, dir, strings, triggerButtons, onTabChange, onOpen, onClose } = opts;
  const id = `kr-drawer-${++drawerCounter}`;

  const tabLabels: Record<DrawerTab, string> = {
    toc: strings.toc,
    bookmarks: strings.bookmarks,
    notes: strings.notes,
    search: strings.search,
  };

  const backdrop = document.createElement('div');
  backdrop.className = 'kr-backdrop kr-drawer-backdrop';
  backdrop.hidden = true;

  const el = document.createElement('div');
  el.id = id;
  el.className = 'kr-drawer';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', strings.toc);
  el.hidden = true;

  const header = document.createElement('div');
  header.className = 'kr-drawer-header';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'kr-drawer-back';
  backBtn.setAttribute('aria-label', strings.back);
  backBtn.append(createIcon(dir === 'rtl' ? 'backRight' : 'backLeft'));

  const tablist = document.createElement('div');
  tablist.className = 'kr-drawer-tabs';
  tablist.setAttribute('role', 'tablist');

  const body = document.createElement('div');
  body.className = 'kr-drawer-body';

  const tabBtns = new Map<DrawerTab, HTMLButtonElement>();
  const panels = new Map<DrawerTab, HTMLDivElement>();

  for (const tab of DRAWER_TABS) {
    const tabId = `${id}-tab-${tab}`;
    const panelId = `${id}-panel-${tab}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = tabId;
    btn.className = 'kr-drawer-tab';
    btn.dataset.drawerTab = tab;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-controls', panelId);
    btn.setAttribute('aria-selected', 'false');
    btn.tabIndex = -1;
    btn.textContent = tabLabels[tab];
    btn.addEventListener('click', () => selectTab(tab, false));
    tabBtns.set(tab, btn);
    tablist.append(btn);

    const panel = document.createElement('div');
    panel.id = panelId;
    panel.className = 'kr-drawer-panel';
    panel.dataset.drawerPanel = tab;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tabId);
    panel.hidden = true;
    panels.set(tab, panel);
    body.append(panel);
  }

  for (const trigger of triggerButtons) {
    trigger.setAttribute('aria-controls', id);
    trigger.setAttribute('aria-expanded', 'false');
  }

  header.append(backBtn, tablist);
  el.append(header, body);

  let openState = false;
  let activeTab: DrawerTab = 'toc';
  let lastTrigger: HTMLElement | null = null;

  function syncTriggers(): void {
    for (const trigger of triggerButtons) {
      const triggerTab = trigger.dataset.drawerTrigger as DrawerTab | undefined;
      const expanded = openState && (!triggerTab || triggerTab === activeTab);
      trigger.setAttribute('aria-expanded', String(expanded));
    }
  }

  function applyActiveTab(tab: DrawerTab, focusTab: boolean): void {
    activeTab = tab;
    el.setAttribute('aria-label', tabLabels[tab]);
    for (const t of DRAWER_TABS) {
      const selected = t === tab;
      const btn = tabBtns.get(t)!;
      const panel = panels.get(t)!;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      panel.hidden = !selected;
    }
    syncTriggers();
    if (focusTab) {
      tabBtns.get(tab)?.focus();
    }
  }

  function selectTab(tab: DrawerTab, focusTab = false): void {
    const changed = activeTab !== tab;
    applyActiveTab(tab, focusTab);
    if (openState && changed) {
      onTabChange?.(tab);
    }
  }

  const onTabKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const currentTab = target.dataset.drawerTab as DrawerTab | undefined;
    if (!currentTab) return;
    const idx = DRAWER_TABS.indexOf(currentTab);
    if (idx === -1) return;
    const nextIdx = resolveTabKey(event.key, idx, DRAWER_TABS.length, dir);
    if (nextIdx === null) return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(DRAWER_TABS[nextIdx], true);
  };
  tablist.addEventListener('keydown', onTabKeyDown);

  function onDocClick(event: MouseEvent): void {
    if (!openState) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (el.contains(target)) return;
    if (triggerButtons.some((btn) => btn.contains(target))) return;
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

  function open(tab?: DrawerTab, trigger?: HTMLElement): void {
    const targetTab = tab ?? activeTab;
    if (trigger) {
      lastTrigger = trigger;
    }
    const wasOpen = openState;
    applyActiveTab(targetTab, false);
    if (!wasOpen) {
      openState = true;
      el.hidden = false;
      backdrop.hidden = false;
      document.addEventListener('click', onDocClick, true);
      document.addEventListener('keydown', onDocKeyDown, true);
      syncTriggers();
      onOpen?.(targetTab);
    }
    onTabChange?.(targetTab);
    if (!wasOpen && targetTab !== 'search') {
      tabBtns.get(targetTab)?.focus();
    }
  }

  function close(restoreFocus = false): void {
    if (!openState) return;
    openState = false;
    el.hidden = true;
    backdrop.hidden = true;
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    syncTriggers();
    onClose?.();
    const triggerToFocus = lastTrigger ?? triggerButtons[0] ?? null;
    lastTrigger = null;
    if (restoreFocus && triggerToFocus && root.contains(triggerToFocus)) {
      triggerToFocus.focus();
    }
  }

  function toggle(tab?: DrawerTab, trigger?: HTMLElement): void {
    if (openState && (!tab || tab === activeTab)) {
      close(true);
    } else {
      open(tab, trigger);
    }
  }

  function setPanelContent(tab: DrawerTab, content: HTMLElement): void {
    const panel = panels.get(tab);
    if (panel) {
      panel.replaceChildren(content);
    }
  }

  const onBackClick = () => close(true);
  backBtn.addEventListener('click', onBackClick);

  applyActiveTab('toc', false);

  return {
    id,
    el,
    backdrop,
    isOpen: () => openState,
    getActiveTab: () => activeTab,
    open,
    close,
    toggle,
    selectTab,
    setPanelContent,
    destroy() {
      close(false);
      backBtn.removeEventListener('click', onBackClick);
      tablist.removeEventListener('keydown', onTabKeyDown);
    },
  };
}
