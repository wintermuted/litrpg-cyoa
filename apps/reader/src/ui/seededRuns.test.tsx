import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { choose, compileBook, newGame, rollCheck } from '@litrpg-cyoa/engine';
import { clearSeededRunLink, readSeededRun, runLink, validateSeededRun } from './seededRuns';
import { RunIdentity, SeededRunForm } from './SeededRun';
import { Reader } from './Reader';
import { readLibraryProgress, writeAutosave, writeSave } from './storage';

const result = compileBook(
  'seed-book',
  'title: Seed book\nstart: start\norigins:\n  scout: { name: Scout, description: A keen eye., stats: {}, inventory: {} }',
  [
    {
      file: 'story.md',
      text: '## start\n[[Walk -> road]]\n## road\n{check: 1d6 > 3 -> done | done | Leap}\n## done\nDone.',
    },
  ],
);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;
const baseUrl = 'https://example.com/adventures/';

afterEach(() => vi.unstubAllGlobals());

describe('seeded run input', () => {
  it.each(['0', '42', '4294967295'])('accepts unsigned decimal seed %s', (seed) => {
    expect(validateSeededRun(book, seed, 'scout')).toEqual({
      kind: 'valid',
      run: { seed: Number(seed), origin: 'scout' },
    });
  });

  it.each([
    '',
    '-1',
    '+42',
    ' 42',
    '42 ',
    '1.5',
    '1e3',
    '0x10',
    'Infinity',
    'NaN',
    '4294967296',
    '12345678901234567890',
    '<script>',
  ])('rejects untrusted seed %s without coercion', (seed) =>
    expect(validateSeededRun(book, seed, '').kind).toBe('invalid'),
  );

  it('rejects unknown origins and does not treat prototype names as origins', () => {
    for (const origin of ['missing', '__proto__', '<script>']) {
      expect(validateSeededRun(book, '42', origin).kind).toBe('invalid');
    }
    expect(validateSeededRun(book, '42', '')).toEqual({ kind: 'valid', run: { seed: 42 } });
  });

  it('accepts search or hash parameters, but rejects ambiguous or origin-only links', () => {
    for (const url of [
      `${baseUrl}#/book/seed-book?seed=42&origin=scout`,
      `${baseUrl}?seed=42&origin=scout#/book/seed-book`,
    ]) {
      expect(readSeededRun(book, new URL(url))).toEqual({
        kind: 'valid',
        run: { seed: 42, origin: 'scout' },
      });
    }
    for (const query of ['seed=1&seed=2', 'origin=scout', 'seed=1&origin=scout&origin=scout']) {
      expect(readSeededRun(book, new URL(`${baseUrl}#/book/seed-book?${query}`)).kind).toBe(
        'invalid',
      );
    }
    expect(readSeededRun(book, new URL(`${baseUrl}?seed=1#/book/seed-book?seed=2`)).kind).toBe(
      'invalid',
    );
    expect(readSeededRun(book, new URL(`${baseUrl}#/book/seed-book?slot=1`))).toEqual({
      kind: 'none',
    });
  });

  it('shares the original seed, not the current RNG, and replays the same choices and rolls', () => {
    const start = newGame(book, 42, 'scout');
    const road = choose(book, start, 0);
    const rolled = rollCheck(book, road, 0);
    const url = runLink(book, rolled, `${baseUrl}?debug&private=value#/book/seed-book?slot=2`);
    expect(url).toBe(`${baseUrl}#/book/seed-book?seed=42&origin=scout`);
    const parsed = readSeededRun(book, new URL(url!));
    if (parsed.kind !== 'valid') throw new Error('Expected shared seed');
    const replay = choose(book, newGame(book, parsed.run.seed, parsed.run.origin), 0);
    expect(rollCheck(book, replay, 0)).toEqual(rolled);
  });

  it('does not fabricate a link for a legacy save, and strips consumed starts without dropping debug', () => {
    const state = newGame(book, 42);
    delete state.runSeed;
    expect(runLink(book, state, baseUrl)).toBeUndefined();
    expect(
      clearSeededRunLink(
        new URL(`${baseUrl}?debug&seed=42&origin=scout#/book/seed-book?seed=42&new&slot=1`),
      ),
    ).toBe(`${baseUrl}?debug=#/book/seed-book`);
  });
});

describe('seeded run reader', () => {
  it('restores autosave undo on mount but never attaches it to a manual slot or debug session', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    const start = newGame(book, 42, 'scout');
    const road = choose(book, start, 0);
    writeAutosave(book.slug, road, [start]);
    writeSave(book.slug, '1', newGame(book, 123));
    vi.stubGlobal('window', { location: new URL(`${baseUrl}#/book/seed-book`) });
    const html = renderToStaticMarkup(<Reader book={book} reducedMotion={false} />);
    expect(html).toMatch(/<button class="ghost" title="Undo your last move">/);
    const manual = renderToStaticMarkup(
      <Reader book={book} resumeSlot="1" reducedMotion={false} />,
    );
    expect(manual).toMatch(/disabled="" title="Undo your last move"/);
    writeAutosave(book.slug, road, [start]);
    const before = [...storage];
    vi.stubGlobal('window', { location: new URL(`${baseUrl}?debug#/book/seed-book`) });
    const debug = renderToStaticMarkup(<Reader book={book} reducedMotion={false} />);
    expect(debug).toMatch(/disabled="" title="Undo your last move"/);
    expect([...storage]).toEqual(before);
  });

  it('starts a new run without origins with empty undo rather than restoring the previous run', () => {
    const storage = new Map<string, string>();
    const setItem = (key: string, value: string) => storage.set(key, value);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem,
    });
    vi.stubGlobal('window', { location: new URL(`${baseUrl}#/book/seed-book`) });
    const start = newGame(book, 42);
    writeAutosave(book.slug, choose(book, start, 0), [start]);
    const html = renderToStaticMarkup(
      <Reader book={{ ...book, origins: undefined }} startNew reducedMotion={false} />,
    );
    expect(html).toMatch(/disabled="" title="Undo your last move"/);
    expect(html).toContain('Default (no origin)');
  });

  it.each(['seed=0&origin=scout', 'seed=invalid', 'origin=missing'])(
    'previews linked input %s without changing autosave, slots or collections',
    (query) => {
      const storage = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      });
      writeSave(book.slug, 'auto', choose(book, newGame(book, 123, 'scout'), 0));
      writeSave(book.slug, '1', newGame(book, 456));
      storage.set(`litrpg-cyoa:${book.slug}:endings`, '["done"]');
      const before = [...storage];
      vi.stubGlobal('window', { location: new URL(`${baseUrl}#/book/seed-book?${query}`) });
      const html = renderToStaticMarkup(<Reader book={book} reducedMotion={false} />);
      expect(html).toContain('Start seeded run');
      expect(html).toContain('until you confirm a new run');
      expect(html).not.toContain('Run seed and sharing');
      expect([...storage]).toEqual(before);
      expect(readLibraryProgress(book).resume?.state.runSeed).toBe(123);
    },
  );

  it('shows a seed and named origin, and explains sharing is unavailable for older saves', () => {
    vi.stubGlobal('window', { location: new URL(baseUrl) });
    const state = newGame(book, 0, 'scout');
    const html = renderToStaticMarkup(
      <RunIdentity book={book} state={state} onEnterSeed={() => {}} />,
    );
    expect(html).toContain('<strong>Seed:</strong> 0');
    expect(html).toContain('Scout');
    expect(html).not.toContain('disabled');
    delete state.runSeed;
    const legacy = renderToStaticMarkup(
      <RunIdentity book={book} state={state} onEnterSeed={() => {}} />,
    );
    expect(legacy).toContain('Unavailable for this older save');
    expect(legacy).toMatch(/disabled="">Copy run link/);
  });

  it('prefills a valid linked seed and exposes invalid links as accessible errors', () => {
    const html = renderToStaticMarkup(
      <SeededRunForm
        book={book}
        input={{ kind: 'valid', run: { seed: 0, origin: 'scout' } }}
        onStart={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('value="0"');
    expect(html).toMatch(/value="scout" selected/);
    const error = renderToStaticMarkup(
      <SeededRunForm
        book={book}
        input={{ kind: 'invalid', error: 'Invalid seed link.' }}
        onStart={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(error).toContain('role="alert">Invalid seed link.');
  });
});
