import type { SearchEngine, SearchResult } from '../engine/search';
import { formatNumber } from '../locales';
import type { LocaleStrings } from '../types';
import { createIcon } from './icons';

export const SEARCH_DEBOUNCE_MS = 200;

export interface SearchPaneOptions {
  engine: SearchEngine;
  lang: string;
  strings: LocaleStrings;
  onSelectResult: (result: SearchResult, query: string) => void;
}

export interface SearchPaneController {
  el: HTMLDivElement;
  focusInput: () => void;
  ensureIndex: (forceRetry?: boolean) => void;
  destroy: () => void;
}

export function createSearchPane(opts: SearchPaneOptions): SearchPaneController {
  const { engine, lang, strings, onSelectResult } = opts;

  const el = document.createElement('div');
  el.className = 'kr-search-pane';

  const inputWrap = document.createElement('div');
  inputWrap.className = 'kr-search-input-wrap';

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'kr-search-input';
  input.placeholder = strings.searchPlaceholder;
  input.setAttribute('aria-label', strings.searchPlaceholder);
  input.autocomplete = 'off';
  input.spellcheck = false;

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'kr-search-clear';
  clearBtn.setAttribute('aria-label', strings.close);
  clearBtn.hidden = true;
  clearBtn.append(createIcon('close'));

  inputWrap.append(input, clearBtn);

  const meta = document.createElement('div');
  meta.className = 'kr-search-meta';
  meta.setAttribute('aria-live', 'polite');

  const resultsEl = document.createElement('ul');
  resultsEl.className = 'kr-search-results';

  el.append(inputWrap, meta, resultsEl);

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let loadError = false;
  let destroyed = false;

  function renderEmptyState(text: string): void {
    resultsEl.replaceChildren();
    meta.textContent = text;
  }

  function runSearch(): void {
    if (destroyed) return;
    const query = input.value.trim();
    clearBtn.hidden = input.value.length === 0;

    if (!query) {
      resultsEl.replaceChildren();
      meta.textContent = '';
      return;
    }

    if (loadError && !engine.isReady()) {
      renderEmptyState(strings.loadError);
      return;
    }

    const results = engine.search(query, 50);
    resultsEl.replaceChildren();

    if (results.length === 0) {
      meta.textContent = engine.isLoading() ? '…' : strings.noSearchResults;
      return;
    }

    const countLabel = formatNumber(results.length, lang);
    meta.textContent = engine.isLoading() ? `${countLabel} …` : countLabel;

    for (const res of results) {
      const li = document.createElement('li');
      li.className = 'kr-search-item';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kr-search-row';
      btn.addEventListener('click', () => onSelectResult(res, query));

      const heading = document.createElement('div');
      heading.className = 'kr-search-heading';

      const title = document.createElement('span');
      title.className = 'kr-search-title';
      title.textContent = res.entry.title;
      heading.append(title);

      if (res.entry.section) {
        const section = document.createElement('span');
        section.className = 'kr-search-section';
        section.textContent = res.entry.section;
        heading.append(section);
      }

      const snippet = document.createElement('p');
      snippet.className = 'kr-search-snippet';
      for (const part of res.snippet) {
        if (part.hit) {
          const mark = document.createElement('mark');
          mark.textContent = part.text;
          snippet.append(mark);
        } else {
          snippet.append(document.createTextNode(part.text));
        }
      }

      btn.append(heading, snippet);
      li.append(btn);
      resultsEl.append(li);
    }
  }

  function ensureIndex(forceRetry = false): void {
    if (engine.isReady() || engine.isLoading()) return;
    if (loadError && !forceRetry) return;
    loadError = false;
    void engine.ensureLoaded().catch(() => {
      loadError = true;
      runSearch();
    });
  }

  const onInput = () => {
    ensureIndex(false);
    clearBtn.hidden = input.value.length === 0;
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      runSearch();
    }, SEARCH_DEBOUNCE_MS);
  };

  const onClear = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    input.value = '';
    runSearch();
    input.focus();
  };

  input.addEventListener('input', onInput);
  clearBtn.addEventListener('click', onClear);

  const unsubscribe = engine.onProgress(() => {
    if (input.value.trim()) {
      runSearch();
    }
  });

  return {
    el,
    focusInput() {
      input.focus();
    },
    ensureIndex,
    destroy() {
      destroyed = true;
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      input.removeEventListener('input', onInput);
      clearBtn.removeEventListener('click', onClear);
      unsubscribe();
    },
  };
}
