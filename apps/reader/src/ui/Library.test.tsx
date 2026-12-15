import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  choose,
  commitAdventure,
  compileBestiary,
  compileBook,
  compileCampaign,
  newCampaign,
  newGame,
  startAdventure,
  updateAdventure,
} from '@litrpg-cyoa/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Library } from './Library';
import { generateDelve } from './delve';
import { DELVE_STORAGE_KEY, delveSummary, recordDelve, saveDelve } from './delveStorage';
import { AUTOSAVE, writeCampaign, writeSave } from './storage';

function makeBook(slug: string, title: string) {
  const result = compileBook(slug, `title: ${title}\nstart: start`, [
    {
      file: 'story.md',
      text: '## start\n[[Walk -> road]]\n## road\n[[Finish -> done]]\n## done\nDone.',
    },
  ]);
  if (!result.book) throw new Error(result.errors.join('\n'));
  return result.book;
}

const book = makeBook('trail', 'The Trail');
const otherBook = makeBook('river', 'The River');
const adventure = { ...makeBook('crossing', 'The Crossing'), campaignOnly: true };
const books = [book, otherBook, adventure];
const compiled = compileCampaign(
  'journey',
  'title: The Journey\nstart: crossing\nadventures:\n  crossing: { book: crossing }',
  books,
);
if (!compiled.campaign) throw new Error(compiled.errors.join('\n'));
const campaign = compiled.campaign;
const { stockEnemies, errors } = compileBestiary(
  readFileSync(new URL('../../../../books/bestiary.yaml', import.meta.url), 'utf8'),
);
if (errors.length) throw new Error(errors.join('\n'));

const move = (definition: typeof book, state: ReturnType<typeof newGame>) =>
  choose(definition, state, state.scene.choices[0].id);
const road = move(book, newGame(book, 7));
const done = move(book, road);
const begun = newCampaign(campaign, books);
const started = startAdventure(campaign, books, begun, 'crossing', 9);
const crossing = move(adventure, started.current!.game);
const pending = updateAdventure(started, move(adventure, crossing));
const records = { runs: 0, cleared: 0, best: null };
const dungeon = generateDelve(stockEnemies, 0);

const renderLibrary = () =>
  renderToStaticMarkup(
    <Library books={books} campaigns={[campaign]} stockEnemies={stockEnemies} />,
  );
const shelf = (html: string) =>
  /<section aria-labelledby="continue-playing-heading">.*?<\/section>/.exec(html)?.[0];

describe('Continue playing shelf', () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    const localStorage = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    };
    vi.stubGlobal('localStorage', localStorage);
    vi.stubGlobal('window', { localStorage });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('links to the saved book slot, current campaign adventure, and matching Delve seed', () => {
    writeSave(book.slug, AUTOSAVE, done);
    writeSave(book.slug, '2', road);
    writeSave(otherBook.slug, AUTOSAVE, newGame(otherBook, 8));
    writeSave(adventure.slug, AUTOSAVE, crossing);
    writeCampaign(campaign.slug, updateAdventure(started, crossing));
    let delve = newGame(dungeon, 0);
    for (const target of ['floor_1_room', 'floor_2']) {
      const choice = delve.scene.choices.find((entry) => entry.target === target);
      if (!choice) throw new Error(`Missing Delve choice for ${target}`);
      delve = choose(dungeon, delve, choice.id);
    }
    saveDelve(delve, records);

    const html = renderLibrary();
    const resume = shelf(html);
    expect(resume).toContain('href="#/book/trail?slot=2"');
    expect(resume).toContain('Turn 2 · Slot 2');
    expect(resume).toContain('href="#/book/river"');
    expect(resume).not.toContain('href="#/book/crossing');
    expect(resume).toContain('href="#/campaign/journey/play"');
    expect(resume).toContain('The Crossing · Turn 2');
    expect(resume).toContain('href="#/delve?seed=0"');
    expect(resume).toContain('Floor 2 of 5 · Seed 0');
    expect(html).toContain('id="campaigns-heading"');
    expect(html).toContain('<h2>Books</h2>');
  });

  it('links to campaign endings that still need to be recorded, but not after they are committed', () => {
    writeCampaign(campaign.slug, pending);
    expect(shelf(renderLibrary())).toContain('The Crossing · Ending to confirm');
    writeCampaign(campaign.slug, commitAdventure(campaign, books, pending));
    expect(shelf(renderLibrary())).toBeUndefined();
  });

  it('hides the shelf when saves are absent, inactive, completed, or unrestorable without writing', () => {
    expect(shelf(renderLibrary())).toBeUndefined();

    writeSave(book.slug, AUTOSAVE, done);
    writeCampaign(campaign.slug, begun);
    const defeated = newGame(dungeon, 0, undefined, (state) => {
      state.stats.hp = 0;
    });
    saveDelve(defeated, recordDelve(records, delveSummary(defeated, 0)));
    expect(shelf(renderLibrary())).toBeUndefined();

    const missingPassage = (state: typeof road) => ({
      ...state,
      scene: { ...state.scene, passageId: 'missing' },
    });
    writeSave(book.slug, '2', missingPassage(road));
    writeCampaign(campaign.slug, updateAdventure(started, missingPassage(crossing)));
    storage.set(DELVE_STORAGE_KEY, '{bad json');
    const before = [...storage];
    expect(shelf(renderLibrary())).toBeUndefined();
    expect([...storage]).toEqual(before);
  });
});
