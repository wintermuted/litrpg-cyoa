import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  choose,
  compileBook,
  newGame,
  submitLearningAnswer,
} from '@litrpg-cyoa/engine';
import {
  AUTOSAVE,
  MAX_UNDO,
  MAX_UNDO_BYTES,
  boundUndo,
  createAutosaver,
  readEndings,
  readLibraryProgress,
  readSave,
  recordEnding,
  restoreUndo,
  writeAutosave,
  writeSave,
} from './storage';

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
  const kidsResult = compileBook(
    'kids-learning',
    'title: Kids Learning\naudience: kids\nstart: start\nendings:\n  done: Done',
    [
      {
        file: 'story.md',
        text: [
          '## start',
          'Mina points to the animal.',
          '{spell: cat -> done | tiles: t a c | distractors: m s | hint: Listen for /k/. | reveal: Mina arranges the letters.}',
          '## done',
          'The path opens!',
        ].join('\n'),
      },
    ],
  );
  if (!kidsResult.book) throw new Error(kidsResult.errors.join('\n'));
  const kidsBook = kidsResult.book;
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

  describe('persisted undo', () => {
    const result = compileBook('undo-book', 'title: Undo\nstart: start', [
      { file: 'story.md', text: '## start\n[[Walk -> road]]\n## road\n[[Return -> start]]' },
    ]);
    if (!result.book) throw new Error(result.errors.join('\n'));
    const book = result.book;
    const start = newGame(book, 42);
    const road = choose(book, start, 0);
    let storage: Map<string, string>;

    beforeEach(() => {
      storage = new Map();
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      });
    });

    it('round-trips the state and snapshots atomically per book without changing save format', () => {
      expect(writeAutosave(book.slug, road, [start])).toBeUndefined();
      const saved = readSave(book.slug, AUTOSAVE)!;
      expect(saved.state).toEqual(road);
      expect(saved.state.format).toBe(1);
      expect(restoreUndo(book, saved.undo)).toEqual([start]);
      expect(readSave('other', AUTOSAVE)).toBeNull();
      writeSave(book.slug, '1', road);
      expect(readSave(book.slug, '1')?.undo).toBeUndefined();
      writeAutosave(book.slug, start, []);
      expect(readSave(book.slug, AUTOSAVE)?.undo).toEqual([]);
    });

    it('accepts legacy saves and drops damaged, wrong-book and incompatible snapshots independently', () => {
      writeSave(book.slug, AUTOSAVE, road);
      expect(restoreUndo(book, readSave(book.slug, AUTOSAVE)?.undo)).toEqual([]);
      expect(restoreUndo(book, {})).toEqual([]);
      const invalid = [
        null,
        { ...start, bookSlug: 'other' },
        { ...start, scene: { ...start.scene, choices: [null] } },
        { ...start, bookVersion: 'old', scene: { ...start.scene, passageId: 'removed' } },
      ];
      expect(restoreUndo(book, [start, ...invalid, road])).toEqual([start, road]);
      expect(restoreUndo(book, [{ ...start, bookVersion: 'old' }])).toEqual([start]);
    });

    it('retains the newest 50 moves and bounds serialized UTF-8 bytes on write and restore', () => {
      const history = Array.from({ length: MAX_UNDO + 5 }, (_, turn) => ({ ...start, turn }));
      expect(boundUndo(history)).toEqual(history.slice(5));
      const large = {
        ...start,
        scene: { ...start.scene, markdown: '😀'.repeat(MAX_UNDO_BYTES / 8) },
      };
      const bounded = boundUndo([start, large, large, road]);
      expect(new TextEncoder().encode(JSON.stringify(bounded)).length).toBeLessThanOrEqual(
        MAX_UNDO_BYTES,
      );
      expect(bounded.at(-1)).toEqual(road);
      expect(history).toHaveLength(MAX_UNDO + 5);
      expect(restoreUndo(book, history)).toHaveLength(MAX_UNDO);
      writeAutosave(book.slug, road, history);
      expect(readSave(book.slug, AUTOSAVE)?.undo).toHaveLength(MAX_UNDO);
      expect(
        boundUndo([{ ...large, scene: { ...large.scene, markdown: 'x'.repeat(MAX_UNDO_BYTES) } }]),
      ).toEqual([]);
    });

    it('falls back to a current-state-only save on quota failure, removing stale history', () => {
      writeAutosave(book.slug, road, [start]);
      const setItem = vi.fn((key: string, value: string) => {
        if (JSON.parse(value).undo) throw new DOMException('Full', 'QuotaExceededError');
        storage.set(key, value);
      });
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem,
      });
      expect(writeAutosave(book.slug, start, [road])).toContain('undo history could not be saved');
      expect(setItem).toHaveBeenCalledTimes(2);
      expect(readSave(book.slug, AUTOSAVE)?.state).toEqual(start);
      expect(readSave(book.slug, AUTOSAVE)?.undo).toBeUndefined();
    });

    it('preserves the previous atomic save and reports failure when storage is unavailable', () => {
      writeAutosave(book.slug, road, [start]);
      const before = [...storage];
      vi.stubGlobal('localStorage', {
        setItem: () => {
          throw new Error('Storage disabled');
        },
      });
      expect(writeAutosave(book.slug, start, [])).toContain('Export a save before closing');
      expect([...storage]).toEqual(before);
    });

    it('notifies subscribers of save failures and recovery without leaking errors between readers', () => {
      const autosaver = createAutosaver(book.slug);
      const listener = vi.fn();
      const unsubscribe = autosaver.subscribe(listener);
      vi.stubGlobal('localStorage', {
        setItem: () => {
          throw new Error('Storage disabled');
        },
      });
      autosaver.write(road, [start]);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(autosaver.getSnapshot()).toContain('Could not autosave');
      expect(createAutosaver(book.slug).getSnapshot()).toBeUndefined();
      vi.stubGlobal('localStorage', {
        setItem: (key: string, value: string) => storage.set(key, value),
      });
      autosaver.write(road, [start]);
      expect(listener).toHaveBeenCalledTimes(2);
      expect(autosaver.getSnapshot()).toBeUndefined();
      unsubscribe();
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

  it('stores only kids story progress, never submitted answers or ending collections', () => {
    const start = newGame(kidsBook, 42);
    const retry = submitLearningAnswer(kidsBook, start, 'wrong answer');
    expect(writeAutosave(kidsBook.slug, retry, [start])).toBeUndefined();
    const serialized = storage.get(`litrpg-cyoa:${kidsBook.slug}:${AUTOSAVE}`)!;
    const saved = JSON.parse(serialized);
    expect(Object.keys(saved).sort()).toEqual(['savedAt', 'state', 'undo']);
    expect(saved.state.scene.learning).toMatchObject({
      kind: 'spell',
      length: 3,
      attempts: 1,
    });
    expect(Object.keys(saved.state.scene.learning).sort()).toEqual(
      ['attempts', 'kind', 'length', 'tiles'].sort(),
    );
    expect(serialized).not.toContain('wrong answer');
    expect(serialized).not.toContain('"cat"');
    expect(serialized).not.toContain('"solution"');

    recordEnding(kidsBook.slug, 'done', []);
    const before = [...storage];
    expect(readLibraryProgress(kidsBook)).toMatchObject({ found: 0, total: 0 });
    expect([...storage]).toEqual(before);
  });

  it('reads only the kids autosave, ignoring manual slots and ending records', () => {
    const getItem = vi.fn((key: string) => storage.get(key) ?? null);
    vi.stubGlobal('localStorage', {
      getItem,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    writeSave(kidsBook.slug, '1', start);
    storage.set(`litrpg-cyoa:${kidsBook.slug}:endings`, '["done"]');

    expect(readLibraryProgress(kidsBook).resume).toBeUndefined();
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(getItem).toHaveBeenCalledWith(`litrpg-cyoa:${kidsBook.slug}:${AUTOSAVE}`);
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
