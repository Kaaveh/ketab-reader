import type { Direction, LocaleStrings, TocNode } from '../types';
import { createIcon } from './icons';

export interface TocPaneOptions {
  toc: readonly TocNode[];
  dir: Direction;
  strings: LocaleStrings;
  onNavigate: (chapterId: string, anchor?: string) => void;
}

export interface TocPaneController {
  el: HTMLDivElement;
  setActiveChapter: (chapterId: string, scrollIntoView?: boolean) => void;
  scrollToActive: () => void;
}

interface AncestorRef {
  toggleBtn: HTMLButtonElement;
  childList: HTMLUListElement | null;
}

interface ItemEntry {
  li: HTMLLIElement;
  chapterId: string;
  hasAnchor: boolean;
  linkEl: HTMLButtonElement;
  ancestorToggles: AncestorRef[];
}

let tocGroupCounter = 0;

function clampDepth(depth: number): number {
  return Math.min(4, Math.max(0, depth));
}

export function createTocPane(opts: TocPaneOptions): TocPaneController {
  const { toc, dir, strings, onNavigate } = opts;

  const el = document.createElement('div');
  el.className = 'kr-toc-pane';

  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', strings.toc);

  const items: ItemEntry[] = [];

  function wireCollapsible(
    toggleBtn: HTMLButtonElement,
    children: readonly TocNode[],
    depth: number,
    ancestors: AncestorRef[],
  ): HTMLUListElement {
    const ref: AncestorRef = { toggleBtn, childList: null };
    const childList = buildList(children, depth + 1, [...ancestors, ref]);
    ref.childList = childList;

    const listId = `kr-toc-group-${++tocGroupCounter}`;
    childList.id = listId;
    toggleBtn.setAttribute('aria-controls', listId);
    toggleBtn.addEventListener('click', () => {
      const expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
      toggleBtn.setAttribute('aria-expanded', String(!expanded));
      childList.hidden = expanded;
    });
    return childList;
  }

  function buildList(
    nodes: readonly TocNode[],
    depth: number,
    ancestors: AncestorRef[],
  ): HTMLUListElement {
    const ul = document.createElement('ul');
    ul.className = `kr-toc-list kr-toc-depth-${clampDepth(depth)}`;

    for (const node of nodes) {
      const li = document.createElement('li');
      li.className = `kr-toc-item kr-toc-depth-${clampDepth(depth)}`;

      const hasChildren = Boolean(node.children && node.children.length > 0);
      const hasChapter = typeof node.chapterId === 'string' && node.chapterId.length > 0;
      const chevronIconName = dir === 'rtl' ? 'chevronLeft' : 'chevronRight';

      if (!hasChapter && hasChildren) {
        const groupBtn = document.createElement('button');
        groupBtn.type = 'button';
        groupBtn.className = 'kr-toc-row kr-toc-group-btn';
        groupBtn.setAttribute('aria-expanded', 'true');

        const chevron = createIcon(chevronIconName);
        chevron.classList.add('kr-toc-chevron');
        chevron.dataset.chevron = dir === 'rtl' ? 'left' : 'right';

        const label = document.createElement('span');
        label.className = 'kr-toc-label';
        label.textContent = node.title;

        groupBtn.append(chevron, label);
        const childList = wireCollapsible(groupBtn, node.children!, depth, ancestors);
        li.append(groupBtn, childList);
      } else if (hasChapter) {
        const row = document.createElement('div');
        row.className = 'kr-toc-link-row';

        let toggleBtn: HTMLButtonElement | null = null;
        if (hasChildren) {
          toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'kr-toc-toggle-btn';
          toggleBtn.setAttribute('aria-expanded', 'true');
          toggleBtn.setAttribute('aria-label', node.title);

          const chevron = createIcon(chevronIconName);
          chevron.classList.add('kr-toc-chevron');
          chevron.dataset.chevron = dir === 'rtl' ? 'left' : 'right';
          toggleBtn.append(chevron);
          row.append(toggleBtn);
        }

        const linkBtn = document.createElement('button');
        linkBtn.type = 'button';
        linkBtn.className = 'kr-toc-row kr-toc-link';
        linkBtn.dataset.chapterId = node.chapterId!;
        if (node.anchor) {
          linkBtn.dataset.anchor = node.anchor;
        }

        const label = document.createElement('span');
        label.className = 'kr-toc-label';
        label.textContent = node.title;
        linkBtn.append(label);

        linkBtn.addEventListener('click', () => {
          onNavigate(node.chapterId!, node.anchor || undefined);
        });

        row.append(linkBtn);
        li.append(row);

        items.push({
          li,
          chapterId: node.chapterId!,
          hasAnchor: Boolean(node.anchor),
          linkEl: linkBtn,
          ancestorToggles: [...ancestors],
        });

        if (hasChildren && toggleBtn) {
          const childList = wireCollapsible(toggleBtn, node.children!, depth, ancestors);
          li.append(childList);
        }
      } else {
        // Group header without children or chapterId
        const heading = document.createElement('div');
        heading.className = 'kr-toc-row kr-toc-heading';
        heading.textContent = node.title;
        li.append(heading);
      }

      ul.append(li);
    }

    return ul;
  }

  nav.append(buildList(toc, 0, []));
  el.append(nav);

  let activeEl: HTMLButtonElement | null = null;

  function scrollToActive(): void {
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function setActiveChapter(chapterId: string, shouldScroll = false): void {
    const matches = items.filter((item) => item.chapterId === chapterId);
    const primaryMatches = matches.filter((item) => !item.hasAnchor);
    const activeSet = new Set(
      (primaryMatches.length > 0 ? primaryMatches : matches.slice(0, 1)).map((m) => m.linkEl),
    );

    activeEl = null;
    for (const item of items) {
      const isActive = activeSet.has(item.linkEl);
      item.linkEl.classList.toggle('is-active', isActive);
      if (isActive) {
        item.linkEl.setAttribute('aria-current', 'true');
        if (!activeEl) activeEl = item.linkEl;
        for (const anc of item.ancestorToggles) {
          if (anc.childList) {
            anc.toggleBtn.setAttribute('aria-expanded', 'true');
            anc.childList.hidden = false;
          }
        }
      } else {
        item.linkEl.removeAttribute('aria-current');
      }
    }

    if (shouldScroll) {
      scrollToActive();
    }
  }

  return {
    el,
    setActiveChapter,
    scrollToActive,
  };
}
