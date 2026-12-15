// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileBestiary } from '@litrpg-cyoa/engine';
import { BattlerPage } from './BattlerPage';
import { BATTLER_RECORDS_KEY, loadBattlerRecords } from './battlerRecords';
import { gauntletOpponents } from './gauntlet';

describe('Battler Gauntlet', () => {
  const { stockEnemies } = compileBestiary(`
enemies:
  rat: { name: Cave rat, hp: 1, attack: 0, defense: 2, damage: 1 }
  wolf: { name: Wolf, hp: 1, attack: 0, defense: 2, damage: 1 }
`);
  const seed = 41;
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.removeItem(BATTLER_RECORDS_KEY);
    vi.unstubAllGlobals();
  });

  function button(label: string) {
    const target = Array.from(container.querySelectorAll('button')).find(
      (entry) =>
        entry.textContent === label ||
        (entry.closest('fieldset') && entry.textContent?.startsWith(label)),
    );
    if (!target) throw new Error(`Missing button: ${label}`);
    return target;
  }

  function fightToResult(command: string) {
    let rounds = 0;
    while (container.querySelector('[aria-label="Combat encounter"]') && rounds < 15) {
      act(() => button(command).click());
      rounds++;
    }
    expect(container.querySelector('[aria-label="Combat encounter"]')).toBeNull();
    return rounds;
  }

  function start(stock = stockEnemies) {
    act(() => root.render(<BattlerPage books={[]} stockEnemies={stock} />));
    const link = container.querySelector<HTMLAnchorElement>('.gauntlet-entry a');
    expect(link?.textContent?.trim()).toBe('Start Gauntlet');
    const battleParams = new URLSearchParams(link?.href.split('?')[1]);
    expect(battleParams.get('gauntlet')).toMatch(/^\d+$/);
    battleParams.set('gauntlet', String(seed));
    act(() =>
      root.render(<BattlerPage books={[]} stockEnemies={stock} battleParams={battleParams} />),
    );
  }

  it('advances after a reward, carries inventory, and summarizes the final win', () => {
    start();
    expect(button('Flee').disabled).toBe(true);
    let rounds = fightToResult('Attack');
    expect(document.activeElement?.textContent).toBe('Fight won');
    act(() => button('Gain a healing potion').click());
    expect(document.activeElement?.textContent).toBe('Gauntlet: Fight 2 of 5');
    expect(container.textContent).toContain(gauntletOpponents(stockEnemies, seed)[1].name);
    expect(button('Healing potion (2)').disabled).toBe(false);
    for (let fight = 2; fight <= 5; fight++) {
      rounds += fightToResult('Attack');
      if (fight < 5) act(() => button('Gain +1 Strength for this run').click());
    }
    expect(document.activeElement?.textContent).toBe('Gauntlet victory');
    expect(container.querySelector('.battle-result dl')?.textContent).toContain('Fights won5 / 5');
    expect(container.querySelector('.battle-result dl')?.textContent).toContain(`Rounds${rounds}`);
    expect(container.textContent).not.toContain('Choose one reward');
    expect(container.textContent).toContain('New Gauntlet best!');
    expect(loadBattlerRecords().gauntlet).toEqual({
      runs: 1,
      completed: 1,
      best: { seed, wins: 5, rounds },
    });
    expect(loadBattlerRecords().practice).toEqual({});
    act(() => root.render(<BattlerPage books={[]} stockEnemies={stockEnemies} />));
    expect(container.querySelector('.gauntlet-entry')?.textContent).toContain('Best run: 5/5 wins');
  });

  it('ends a defeated run without offering a reward', () => {
    start([{ ...stockEnemies[0], attack: 100, damage: 40 }]);
    const rounds = fightToResult('Defend');
    expect(document.activeElement?.textContent).toBe('Gauntlet defeat');
    expect(container.querySelector('.battle-result dl')?.textContent).toContain('Fights won0 / 5');
    expect(container.querySelector('.battle-result dl')?.textContent).toContain(`Rounds${rounds}`);
    expect(container.textContent).not.toContain('Choose one reward');
    expect(loadBattlerRecords().gauntlet).toEqual({
      runs: 1,
      completed: 0,
      best: { seed, wins: 0, rounds },
    });
  });
});
