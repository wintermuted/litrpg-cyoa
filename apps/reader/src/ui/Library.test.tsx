// @vitest-environment jsdom

import { act, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import {
  choose,
  commitAdventure,
  compileBook,
  compileCampaign,
  newCampaign,
  newGame,
  startAdventure,
  updateAdventure,
} from '@litrpg-cyoa/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import stockEnemies from 'virtual:bestiary';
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

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderLibrary(props: Partial<ComponentProps<typeof Library>> = {}) {
  act(() =>
    root.render(
      <Library books={books} campaigns={[campaign]} stockEnemies={stockEnemies} {...props} />,
    ),
  );
  return container.innerHTML;
}

const shelf = (html: string) =>
  /<section aria-labelledby="continue-playing-heading">.*?<\/section>/.exec(html)?.[0];

it('renders decorative jackets without replacing the shelf links or legacy covers', () => {
  renderLibrary({
    books: [{ ...book, cover: { ...book.cover, artwork: 'desolation' } }, otherBook],
    campaigns: [{ ...campaign, cover: { ...campaign.cover, artwork: 'moonrise' } }],
  });
  const story = container.querySelector('a[href="#/book/trail?new"]');
  const series = container.querySelector('a[href="#/campaign/journey"]');
  expect(story?.querySelector('h2')?.textContent).toBe(book.title);
  expect(story?.querySelector('.pulp-cover[aria-hidden="true"] img')?.getAttribute('src')).toMatch(
    /covers\/desolation\.webp$/,
  );
  expect(series?.querySelector('.pulp-cover-title')?.textContent).toBe(campaign.title);
  expect(series?.querySelector('.pulp-cover img')?.getAttribute('src')).toMatch(
    /covers\/moonrise\.webp$/,
  );
  expect(container.querySelector('a[href="#/book/river?new"] .cover')?.textContent).toBe(
    otherBook.cover.emoji,
  );
});

describe('Library filters', () => {
  const tagged = {
    ...book,
    catalog: { genres: ['mystery', 'dark-fantasy'], length: 'short' as const },
  };
  const kidsBook = {
    ...makeBook('fox', 'The Fox'),
    audience: 'kids' as const,
    catalog: { genres: ['cozy'] },
  };

  it('combines filters, preserves resume links, and restores both shelves when cleared', () => {
    writeSave(book.slug, '2', road);
    writeCampaign(campaign.slug, updateAdventure(started, crossing));
    const taggedCampaign = {
      ...campaign,
      catalog: { genres: ['mystery'], length: 'medium' as const, difficulty: 'easy' as const },
    };
    renderLibrary({ books: [tagged, otherBook, adventure], campaigns: [taggedCampaign] });
    function select(name: string, value: string) {
      const control = container.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
      act(() => {
        control.value = value;
        control.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    const status = () => container.querySelector('[role="status"]')?.textContent;
    const untaggedLink = () => container.querySelector('[href="#/book/river?new"]');
    const campaignLink = () => container.querySelector('[href="#/campaign/journey"]');

    select('type', 'book');
    expect(untaggedLink()).not.toBeNull();
    expect(campaignLink()).toBeNull();
    select('genre', 'dark-fantasy');
    expect(untaggedLink()).toBeNull();
    expect(status()).toBe('1 title');
    select('length', 'medium');
    expect(status()).toContain('No books or campaigns match');
    select('length', 'short');
    expect(status()).toBe('1 title');
    select('difficulty', 'easy');
    expect(status()).toContain('No books or campaigns match');
    expect(shelf(container.innerHTML)).toContain('href="#/book/trail?slot=2"');
    expect(shelf(container.innerHTML)).toContain('href="#/campaign/journey/play"');

    act(() => container.querySelector<HTMLButtonElement>('.library-filters button')!.click());
    expect(status()).toBe('3 titles');
    expect(untaggedLink()).not.toBeNull();
    expect(campaignLink()).not.toBeNull();
  });

  it('offers only main-shelf metadata and keeps untagged books and campaigns visible initially', () => {
    const html = renderLibrary({
      books: [tagged, otherBook, kidsBook, { ...adventure, catalog: { genres: ['hidden'] } }],
    });
    expect(html).toContain('value="dark-fantasy"');
    expect(html).toContain('value="campaign"');
    expect(html).toContain('href="#/book/river?new"');
    expect(html).toContain('href="#/campaign/journey"');
    expect(html).toContain('Clear filters');
    expect(html).not.toContain('value="cozy"');
    expect(html).not.toContain('value="hidden"');
    expect(html).not.toContain('href="#/book/fox');

    const kidsHtml = renderLibrary({ books: [tagged, kidsBook], kids: true });
    expect(kidsHtml).toContain('href="#/book/fox?new"');
    expect(kidsHtml).not.toContain('Browse the Library');
    expect(kidsHtml).not.toContain('href="#/campaign/journey"');
  });
});

describe('Continue playing shelf', () => {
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
    localStorage.setItem(DELVE_STORAGE_KEY, '{bad json');
    const before = Object.entries(localStorage);
    expect(shelf(renderLibrary())).toBeUndefined();
    expect(Object.entries(localStorage)).toEqual(before);
  });
});
