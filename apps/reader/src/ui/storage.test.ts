import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { choose, compileBook, newGame } from '@litrpg-cyoa/engine';
import { readEndings, readLibraryProgress, recordEnding, writeSave } from './storage';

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

describe('library progress', () => {
  const result = compileBook(
    'test',
    'title: Test\nstart: start\nendings:\n  done: Home\n  lost: Lost',
    [
      {
        file: 'story.md',
        text: '## start\n[[Walk -> road]]\n## road\n[[Finish -> done]]\n[[Lose -> lost]]\n## done\nHome.\n## lost\nLost.',
      },
    ],
  );
  if (!result.book) throw new Error(result.errors.join('\n'));
  const book = result.book;
  const start = newGame(book, 1);
  const active = choose(book, start, start.scene.choices[0].id);
  const ended = choose(book, active, active.scene.choices[0].id);
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
  });

  it('counts unique current endings without writing or revealing their names', () => {
    recordEnding(book.slug, 'done', ['done', 'removed-ending']);
    const before = [...storage];
    expect(readLibraryProgress(book)).toMatchObject({
      resume: undefined,
      found: 1,
      total: 2,
    });
    expect([...storage]).toEqual(before);
  });

  it('continues a first-turn run and prefers autosave over newer slots', () => {
    writeSave(book.slug, 'auto', start);
    writeSave(book.slug, '1', active);
    expect(readLibraryProgress(book).resume).toMatchObject({ slot: 'auto', state: start });
  });

  it('finds the newest active slot when autosave ended, ignoring finished slots and backup', () => {
    writeSave(book.slug, 'auto', ended);
    writeSave(book.slug, 'auto-backup', active);
    writeSave(book.slug, '3', ended);
    storage.set('litrpg-cyoa:test:1', JSON.stringify({ savedAt: '2026-01-01', state: start }));
    storage.set('litrpg-cyoa:test:2', JSON.stringify({ savedAt: '2026-02-01', state: active }));
    expect(readLibraryProgress(book).resume).toMatchObject({ slot: '2', state: active });
  });

  it('offers Start when every saved run ended, including books without named endings', () => {
    writeSave(book.slug, 'auto', ended);
    writeSave(book.slug, '1', ended);
    expect(readLibraryProgress({ ...book, endings: undefined })).toMatchObject({
      resume: undefined,
      found: 0,
      total: 0,
    });
  });

  it('continues compatible older versions without altering the stored data', () => {
    writeSave(book.slug, 'auto', { ...active, bookVersion: 'old' });
    const before = [...storage];
    expect(readLibraryProgress(book).resume?.state.bookVersion).toBe(book.version);
    expect([...storage]).toEqual(before);
  });

  it('skips incompatible and malformed saves, preserves them, and still finds a valid slot', () => {
    writeSave(book.slug, 'auto', {
      ...active,
      bookVersion: 'old',
      scene: { ...active.scene, passageId: 'removed' },
    });
    storage.set(
      'litrpg-cyoa:test:1',
      JSON.stringify({
        state: { ...active, scene: { ...active.scene, choices: [null] } },
      }),
    );
    writeSave(book.slug, '2', active);
    const before = [...storage];
    expect(readLibraryProgress(book)).toMatchObject({
      unavailableSave: true,
      resume: { slot: '2' },
    });
    expect([...storage]).toEqual(before);
  });

  it('reports damaged collections and handles unavailable storage', () => {
    storage.set('litrpg-cyoa:test:endings', 'not json');
    expect(readLibraryProgress(book)).toMatchObject({ found: 0, error: expect.any(String) });
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Storage disabled');
      },
    });
    expect(readLibraryProgress(book)).toMatchObject({
      resume: undefined,
      found: 0,
      error: expect.stringContaining('unavailable'),
    });
  });
});
