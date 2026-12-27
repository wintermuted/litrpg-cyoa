// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { compileBestiary, type BookDef, type EnemyDef } from '@litrpg-cyoa/engine';
import { expect, it, vi } from 'vitest';
import i18n from '../i18n/config';
import { engineMessageText } from '../i18n/engineMessages';
import { BattlerPage } from './BattlerPage';
import { BATTLER_RECORDS_KEY } from './battlerRecords';
import { decodeEditedFight, editedFightHref } from './editedEnemy';
import { EnemyEditor } from './EnemyEditor';
import { DEFAULT_PRACTICE_CHARACTER } from './practiceCharacter';
import { STOCK_CHARACTER } from './practiceBattle';

const edited: EnemyDef = {
  id: 'rat',
  name: 'Rat · Éclat',
  hp: 1,
  attack: 0,
  defense: 1,
  damage: { count: 1, sides: 6, modifier: 2 },
  fleeDc: 10,
  weak: ['fire'],
  abilities: [{ kind: 'heavy', every: 2, damageBonus: 3 }],
};
const story: BookDef = {
  ...STOCK_CHARACTER,
  slug: 'story',
  origins: [{ id: 'guard', name: 'Guard', description: '', stats: {}, inventory: {} }],
};

function fightParams(href?: string) {
  if (!href) throw new Error('Missing fight URL');
  return new URLSearchParams(href.slice(href.indexOf('?') + 1));
}

it('names a new enemy in the reader’s language', async () => {
  await i18n.changeLanguage('en-XA');
  const node = document.createElement('div');
  const root = createRoot(node);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    act(() => root.render(<EnemyEditor books={[]} stockEnemies={[]} />));
    const name = Array.from(node.querySelectorAll('label'))
      .find((label) => label.textContent?.startsWith(i18n.t('battler.editor.name')))
      ?.querySelector('input');
    expect(name?.value).toBe(i18n.t('battler.editor.newEnemyName'));
    expect(name?.value).not.toBe('New enemy');
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each(['en-XA', 'en-Arab'])(
  'shows validation problems in %s, with the id and field as written',
  async (language) => {
    await i18n.changeLanguage(language);
    const node = document.createElement('div');
    const root = createRoot(node);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    try {
      act(() => root.render(<EnemyEditor books={[]} stockEnemies={[]} />));
      const hp = Array.from(node.querySelectorAll('label'))
        .find((label) => label.textContent?.startsWith(i18n.t('battler.editor.stat.hp')))
        ?.querySelector('input');
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(hp, '0');
        hp?.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const problem = node.querySelector('.notice li');
      expect(problem?.textContent).toBe(
        engineMessageText(i18n.t, {
          key: 'compile.enemy.positiveNumber',
          params: { id: 'new_enemy', field: 'hp' },
        }),
      );
      expect(problem?.textContent).not.toContain('must be a positive whole number');
      const written = Array.from(
        problem?.querySelectorAll('[lang="en"][dir="ltr"][translate="no"]') ?? [],
        (span) => span.textContent?.replace(/[\u{E007B}\u{E007D}]/gu, ''),
      );
      expect(written).toEqual(['new_enemy', 'hp']);
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it('round-trips an edited opponent with custom stats or a story origin', () => {
  const character = { ...DEFAULT_PRACTICE_CHARACTER, hp: 30, element: 'fire' as const };
  const custom = fightParams(editedFightHref(edited, STOCK_CHARACTER, undefined, character));
  expect(decodeEditedFight(custom, [])).toMatchObject({ enemy: edited, character });
  expect(custom.get('edit')).toMatch(/^[\w-]+$/);
  const origin = fightParams(editedFightHref(edited, story, 'guard'));
  expect(decodeEditedFight(origin, [story])).toMatchObject({
    enemy: edited,
    origin: 'guard',
    source: story,
  });
  expect(decodeEditedFight(origin, [])).toBeNull();
  origin.set('origin', 'missing');
  expect(decodeEditedFight(origin, [story])).toBeNull();
});

it('rejects invalid stats, malformed or oversized payloads and mixed fight modes', () => {
  expect(
    decodeEditedFight(fightParams(editedFightHref({ ...edited, hp: 0 }, STOCK_CHARACTER)), []),
  ).toBeNull();
  for (const token of ['!!', 'a', 'a'.repeat(2049)]) {
    expect(decodeEditedFight(new URLSearchParams({ edit: token }), [])).toBeNull();
  }
  const params = fightParams(editedFightHref(edited, STOCK_CHARACTER));
  params.set('stock', 'rat');
  expect(decodeEditedFight(params, [])).toBeNull();
});

it('debounces updated odds and disables invalid drafts before exporting stock YAML', async () => {
  const { stockEnemies } = compileBestiary(`
enemies:
  rat: { name: Rat, hp: 1, attack: 0, defense: 1, damage: 1, growth: { hp: 2 } }
`);
  const node = document.createElement('div');
  const root = createRoot(node);
  const writeText = vi.fn().mockResolvedValue(undefined);
  const oldClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    act(() => root.render(<EnemyEditor books={[]} stockEnemies={stockEnemies} />));
    const change = (select: HTMLSelectElement, value: string) =>
      act(() => {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    change(node.querySelector('.hero select')!, 'stock:rat');
    const win = () => node.querySelector('.battle-odds dd')?.textContent;
    act(() => vi.runAllTimers());
    const initial = win();
    expect(initial).toMatch(/\d+%/);
    const setHp = (value: string) =>
      act(() => {
        const input = Array.from(node.querySelectorAll('label'))
          .find((label) => label.textContent?.startsWith('Health (HP)'))
          ?.querySelector('input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          input,
          value,
        );
        input?.dispatchEvent(new Event('input', { bubbles: true }));
      });
    setHp('0');
    expect(node.textContent).toContain('hp must be a positive whole number');
    expect(node.querySelector('a[href*="fight?"]')).toBeNull();
    setHp('1000');
    expect(node.textContent).toContain('Calculating win odds');
    expect(win()).toBeUndefined();
    act(() => vi.runAllTimers());
    expect(win()).toBe('0%');
    expect(win()).not.toBe(initial);
    const previewLevel = Array.from(node.querySelectorAll('label'))
      .find((label) => label.textContent?.startsWith('Preview level'))
      ?.querySelector('select');
    change(previewLevel!, '3');
    const fight = node.querySelector<HTMLAnchorElement>('a[href*="fight?"]');
    expect(decodeEditedFight(fightParams(fight?.href), [])?.enemy.hp).toBe(1004);
    const copy = Array.from(node.querySelectorAll('button')).find(
      ({ textContent }) => textContent === 'Copy YAML',
    );
    await act(async () => copy?.click());
    const yaml = node.querySelector('textarea')!.value;
    expect(writeText).toHaveBeenCalledWith(yaml);
    expect(compileBestiary(yaml)).toMatchObject({
      errors: [],
      stockEnemies: [{ id: 'rat', hp: 1000, growth: { hp: 2 } }],
    });
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (oldClipboard) Object.defineProperty(navigator, 'clipboard', oldClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('shares and rematches an edited fight without writing bestiary records', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const node = document.createElement('div');
  const root = createRoot(node);
  const originalUrl = window.location.href;
  const originalRecords = localStorage.getItem(BATTLER_RECORDS_KEY);
  const oldClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const random = vi.spyOn(Math, 'random').mockReturnValue(41 / 2 ** 32);
  const button = (text: string) =>
    Array.from(node.querySelectorAll('button')).find(({ textContent }) => textContent === text)!;
  const win = () => {
    for (
      let round = 0;
      round < 10 && node.querySelector('[aria-label="Battle commands"]');
      round++
    ) {
      act(() => button('Attack').click());
    }
    expect(node.querySelector('h1')?.textContent).toBe('Victory');
    return Array.from(
      node.querySelectorAll('.battle-result .combat-log li'),
      ({ textContent }) => textContent,
    );
  };
  try {
    localStorage.removeItem(BATTLER_RECORDS_KEY);
    const params = fightParams(editedFightHref(edited, STOCK_CHARACTER));
    act(() => root.render(<BattlerPage books={[]} battleParams={params} />));
    expect(window.location.hash).toContain('seed=41');
    await act(async () => button('Copy link').click());
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(decodeEditedFight(fightParams(window.location.hash), [])?.enemy).toEqual(edited);
    const rolls = win();
    expect(rolls.length).toBeGreaterThan(0);
    act(() => button('Rematch (same dice)').click());
    expect(window.location.hash).toContain('seed=41');
    expect(win()).toEqual(rolls);
    expect(localStorage.getItem(BATTLER_RECORDS_KEY)).toBeNull();
  } finally {
    act(() => root.unmount());
    window.history.replaceState(null, '', originalUrl);
    if (originalRecords !== null) localStorage.setItem(BATTLER_RECORDS_KEY, originalRecords);
    if (oldClipboard) Object.defineProperty(navigator, 'clipboard', oldClipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
    random.mockRestore();
    vi.unstubAllGlobals();
  }
});
