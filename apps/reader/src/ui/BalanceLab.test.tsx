// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { compileBestiary, MAX_ENEMY_LEVEL, scaleEnemy, type BookDef } from '@litrpg-cyoa/engine';
import { expect, it, vi } from 'vitest';
import { BalanceLab } from './BalanceLab';
import { balanceFlag, balanceGroups, LAB_RUNS, measureMatchup } from './balanceMatchups';
import { estimatePracticeOdds, practiceBook, STOCK_CHARACTER } from './practiceBattle';

const { stockEnemies } = compileBestiary(`
enemies:
  rat: { name: Cave rat, hp: 1, attack: 0, defense: 2, damage: 1 }
`);
const story: BookDef = {
  ...STOCK_CHARACTER,
  slug: 'story',
  title: 'Rat stories',
  enemies: [{ ...scaleEnemy(stockEnemies[0], 1), name: 'Story rat', damage: 100 }],
  origins: [
    { id: 'scout', name: 'Scout', description: '', stats: { dex: 6 }, inventory: {} },
    { id: 'guard', name: 'Guard', description: '', stats: { str: 6 }, inventory: {} },
  ],
};

it('flags the inclusive win-rate cutoffs', () => {
  expect([0, 5, 6, 97, 98, 100].map(balanceFlag)).toEqual([
    'Near-impossible',
    'Near-impossible',
    undefined,
    undefined,
    'Too easy',
    'Too easy',
  ]);
});

it('aggregates the same seeded practice fights for each matching setup', () => {
  const [stock, authored, defaultStory] = balanceGroups(
    [story, { ...story, slug: 'default', origins: [] }],
    stockEnemies,
  );
  expect(stock.rows[0].matchups).toHaveLength(MAX_ENEMY_LEVEL);
  const matchup = authored.rows[0].matchups[1];
  const { source, enemy } = matchup;
  expect(measureMatchup(matchup)).toEqual(
    estimatePracticeOdds(practiceBook(source, enemy.id), 'guard', undefined, LAB_RUNS),
  );
  expect(defaultStory.columns).toEqual(['Default character']);
  expect(defaultStory.rows[0].matchups[0].href).toBe('#/battler/fight?book=default&enemy=rat');
});

it('renders incremental results with links to the exact stock level and story origin', () => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const node = document.createElement('div');
  const root = createRoot(node);
  try {
    act(() => root.render(<BalanceLab books={[story]} stockEnemies={stockEnemies} />));
    const stock = node.querySelector('[aria-label="Stock bestiary matchups"] table');
    const storyTable = node.querySelector('[aria-label="Rat stories matchups"] table');
    expect(stock?.querySelectorAll('td')).toHaveLength(MAX_ENEMY_LEVEL);
    expect(storyTable?.querySelectorAll('td')).toHaveLength(2);
    expect(stock?.querySelector('td')?.textContent).toContain('Calculating');

    act(() => vi.advanceTimersToNextTimer());
    expect(stock?.querySelector('td')?.textContent).toContain('avg rounds');
    expect(storyTable?.querySelector('td')?.textContent).toContain('Calculating');
    act(() => vi.runAllTimers());

    const stockFight = stock?.querySelector(`a[href$="stock=rat&level=${MAX_ENEMY_LEVEL}"]`);
    const storyFight = storyTable?.querySelector('a[href$="book=story&enemy=rat&origin=guard"]');
    for (const link of [stockFight, storyFight]) {
      expect(link?.textContent).toMatch(/\d+% wins/);
      expect(link?.textContent).toMatch(/\d+\.\d avg rounds/);
    }
    expect(stock?.textContent).toContain('Too easy');
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
