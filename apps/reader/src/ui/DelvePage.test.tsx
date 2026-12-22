// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileBestiary, newGame } from '@litrpg-cyoa/engine';
import { createFormatters } from '../i18n/formatters';
import { challengeDay, DelvePage } from './DelvePage';
import { generateDelve } from './delve';
import {
  dailyDelveDate,
  dailyDelveSeed,
  DAILY_DELVE_STORAGE_KEY,
  DELVE_STORAGE_KEY,
  emptyDelveRecords,
  loadDelve,
  recordDelve,
  saveDelve,
} from './delveStorage';

const { stockEnemies } = compileBestiary(`
enemies:
  wolf: { name: Wolf, hp: 100, attack: 100, defense: 100, damage: 100 }
`);
const beforeMidnight = '2026-12-15T23:59:59Z';
const afterMidnight = '2026-12-16T00:00:00Z';

describe('Daily Delve', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(beforeMidnight));
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.removeItem(DAILY_DELVE_STORAGE_KEY);
    localStorage.removeItem(DELVE_STORAGE_KEY);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function open(key = 0) {
    act(() => root.render(<DelvePage key={key} stockEnemies={stockEnemies} rawSeed="42" daily />));
  }

  function click(label: string) {
    const button = Array.from(container.querySelectorAll('button')).find((entry) =>
      entry.textContent?.startsWith(label),
    );
    if (!button) throw new Error(`Missing button: ${label}`);
    act(() => button.click());
  }

  function startFight() {
    const fight = loadDelve(stockEnemies, undefined, true).run?.state.scene.choices.find(
      (choice) => choice.target === 'floor_1_fight',
    );
    if (!fight) throw new Error('Missing first-floor fight');
    click(fight.text);
  }

  function finishFight() {
    for (let round = 0; round < 10; round++) {
      if (loadDelve(stockEnemies, undefined, true).run?.state.scene.ending) break;
      click('Defend');
    }
    expect(container.querySelector('h1')?.textContent).toBe('Daily Delve ended in defeat');
  }

  it('uses the same seed across time zones until midnight UTC', () => {
    const seedAt = (time: string) => dailyDelveSeed(dailyDelveDate(new Date(time)));
    expect(seedAt(beforeMidnight)).toBe(seedAt('2026-12-16T08:59:59+09:00'));
    expect(seedAt(beforeMidnight)).toBe(seedAt('2026-12-15T00:00:00Z'));
    expect(seedAt(afterMidnight)).not.toBe(seedAt(beforeMidnight));

    open();
    click('Start daily challenge');
    expect(loadDelve(stockEnemies, undefined, true).run?.state.runSeed).toBe(
      seedAt(beforeMidnight),
    );
  });

  it('resumes across midnight and records the outcome for the original challenge', () => {
    open();
    click('Start daily challenge');
    startFight();
    const before = loadDelve(stockEnemies, undefined, true).run;
    expect(before?.state.combat).toBeDefined();

    vi.setSystemTime(new Date(afterMidnight));
    open(1);
    expect(container.textContent).toContain('Challenge date: Dec 15, 2026 (UTC)');
    expect(loadDelve(stockEnemies, undefined, true).run).toEqual(before);
    finishFight();
    const finished = loadDelve(stockEnemies, undefined, true);
    expect(finished.run?.challengeDate).toBe('2026-12-15');
    expect(finished.records.best?.seed).toBe(before?.state.runSeed);

    click("Start today's challenge");
    const next = loadDelve(stockEnemies, undefined, true);
    expect(next.run?.challengeDate).toBe('2026-12-16');
    expect(next.run?.state.runSeed).not.toBe(before?.state.runSeed);
    expect(next.records.best).toBeNull();
  });

  it('shows the challenge date in the reader’s locale, on the UTC calendar day', () => {
    // A real second locale, since the pseudo-locales format dates exactly as English does.
    expect(challengeDay('2026-12-15', createFormatters('de'))).toBe('15.12.2026');
    expect(challengeDay('2026-12-15', createFormatters('en'))).toBe('Dec 15, 2026');
    expect(challengeDay('not-a-date', createFormatters('de'))).toBe('not-a-date');
  });

  it('retries the same layout without changing the ordinary save or records', () => {
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    const seed = dailyDelveSeed(dailyDelveDate());
    const ordinary = newGame(generateDelve(stockEnemies, seed), seed);
    const records = recordDelve(emptyDelveRecords, {
      seed,
      depth: 5,
      enemies: 1,
      gold: 18,
      cleared: true,
    });
    expect(saveDelve(ordinary, records)).toBeUndefined();
    const ordinarySave = localStorage.getItem(DELVE_STORAGE_KEY);

    open();
    expect(container.textContent).toContain('No finished attempts for this challenge yet.');
    click('Start daily challenge');
    const first = loadDelve(stockEnemies, undefined, true).run;
    startFight();
    finishFight();
    expect(container.textContent).toContain('Best: Floor 1');
    const best = loadDelve(stockEnemies, undefined, true).records.best;
    click('Retry daily challenge');
    expect(loadDelve(stockEnemies, undefined, true)).toMatchObject({
      run: first,
      records: { runs: 1, best },
    });
    expect(localStorage.getItem(DELVE_STORAGE_KEY)).toBe(ordinarySave);
    expect(loadDelve(stockEnemies).records).toEqual(records);
  });
});
