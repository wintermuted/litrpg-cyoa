import { afterEach, describe, expect, it, vi } from 'vitest';
import { readEndings, recordEnding } from './storage';

afterEach(() => vi.unstubAllGlobals());

describe('ending collection', () => {
  it('keeps discoveries per book and merges discoveries recorded by another tab', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    expect(recordEnding('vault', 'escape', []).ids).toEqual(['escape']);
    expect(recordEnding('vault', 'death', []).ids).toEqual(['escape', 'death']);
    expect(recordEnding('vault', 'escape', ['escape']).ids).toEqual(['escape', 'death']);
    expect(readEndings('vault').ids).toEqual(['escape', 'death']);
    expect(readEndings('other').ids).toEqual([]);
  });

  it('keeps the in-session discovery and reports a storage write failure', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('Storage full');
      },
    });
    expect(recordEnding('vault', 'escape', ['death'])).toEqual({
      ids: ['death', 'escape'],
      error: 'Could not save your ending collection to browser storage.',
    });
  });
});
