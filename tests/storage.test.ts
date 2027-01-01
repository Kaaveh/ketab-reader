import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STORAGE_PREFIX,
  createSafeStorage,
  loadProgress,
  loadSettings,
  progressKey,
  saveProgress,
  saveSettings,
} from '../src/storage';

describe('storage', () => {
  it('falls back to memory when backing storage throws', () => {
    const throwing = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    } as unknown as Storage;

    const store = createSafeStorage(throwing);
    store.set('k', 'v');
    expect(store.get('k')).toBe('v');
    store.remove('k');
    expect(store.get('k')).toBeNull();
  });

  it('persists and validates reading progress under prefixed key', () => {
    const store = createSafeStorage(null);
    const entry = { chapterId: 'ch-2', anchorOffset: 120, percent: 45, updatedAt: 1000 };
    saveProgress(store, DEFAULT_STORAGE_PREFIX, 'book-1', entry);
    expect(store.get(progressKey(DEFAULT_STORAGE_PREFIX, 'book-1'))).toBeTruthy();
    expect(loadProgress(store, DEFAULT_STORAGE_PREFIX, 'book-1')).toEqual(entry);
  });

  it('returns null for malformed progress JSON or missing chapterId', () => {
    const store = createSafeStorage(null);
    store.set(progressKey('kr', 'bad1'), '{not json');
    store.set(progressKey('kr', 'bad2'), JSON.stringify({ percent: 50 }));
    expect(loadProgress(store, 'kr', 'bad1')).toBeNull();
    expect(loadProgress(store, 'kr', 'bad2')).toBeNull();
  });

  it('roundtrips settings and tolerates corrupted values', () => {
    const store = createSafeStorage(null);
    const settings = {
      theme: 'cream' as const,
      fontSize: 20,
      lineHeight: 1.8,
      align: 'start' as const,
      spread: 'single' as const,
      fontId: 'sans',
    };
    saveSettings(store, 'kr', settings);
    expect(loadSettings(store, 'kr')).toEqual(settings);
    store.set('kr2:settings', 'nope');
    expect(loadSettings(store, 'kr2')).toEqual({});
  });
});
