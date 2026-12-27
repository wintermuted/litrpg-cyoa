// @vitest-environment jsdom

import { act, StrictMode, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  applyStatus,
  combatAction,
  compileBestiary,
  compileBook,
  newGame,
  scaleEnemy,
  type CombatLogEntry,
  type CombatLogLine,
  type GameState,
} from '@litrpg-cyoa/engine';
import { BattlerPage, BattleSetup } from './BattlerPage';
import { summarizeFight } from './fightStats';
import {
  BATTLER_RECORDS_KEY,
  emptyBattlerRecords,
  loadBattlerRecords,
  practiceRecordKey,
  recordPractice,
  saveBattlerRecords,
} from './battlerRecords';
import {
  CombatEncounter,
  CombatFeedback,
  CombatLog,
  healthSteps,
  newCombatLines,
  useCombatFinale,
} from './Combat';
import { combatEvents } from './combatEffects';
import i18n from '../i18n/config';
import { combatLogText } from '../i18n/engineMessages';
import {
  applyGauntletReward,
  gauntletBook,
  gauntletOpponents,
  startGauntletFight,
  summarizeGauntletFight,
} from './gauntlet';
import { estimatePracticeOdds, practiceBook, STOCK_CHARACTER } from './practiceBattle';
import { StoryMap } from './StoryMap';

const logText = (lines: readonly CombatLogLine[] = []) =>
  lines.map((line) => combatLogText(i18n.t, line));
const rat = 'Giant rat';
const escaped: CombatLogEntry = { round: 1, key: 'log.fleeEscaped', params: { roll: 19, dc: 12 } };

const compiled = compileBook(
  'practice',
  `
title: Practice source
start: start
player: { name: Wren }
leveling: { thresholds: [0, 10], pointsPerLevel: 1 }
stats:
  hp: { name: Health, default: 10, min: 0, max: 10 }
  str: { name: Strength, default: 2 }
  dex: { name: Dexterity, default: 2 }
items:
  potion: { name: Potion, heal: 4 }
inventory: { potion: 1 }
origins:
  fighter:
    name: Fighter
    description: Stronger than most.
    stats: { str: 4 }
    inventory: { potion: 2 }
    skills: [heavy_swing]
skills:
  heavy_swing:
    name: Heavy swing
    description: Strike for +2 damage.
    cooldown: 1
    usesPerFight: 2
    effect: { kind: strike, damageBonus: 2 }
enemies:
  rat: { name: Giant rat, hp: 6, attack: 2, defense: 1, damage: 20, fleeDc: 1, xp: 10 }
triggers:
  - if: hp <= 1
    goto: death
`,
  [
    {
      file: 'story.md',
      text: '## start\n{stat: hp -9}\n[[Fight -> fight]]\n[[Conditional fight -> conditional]]\n## fight\n{combat: rat -> won | death}\n## conditional\n{if: str >= 4}\n{combat: rat -> won | death}\n{/if}\n## won\nDone.\n## death\nDead.',
    },
  ],
);
if (!compiled.book) throw new Error(compiled.errors.join('\n'));
const source = compiled.book;

describe('story map practice links', () => {
  function renderMap(book = source, origin?: string) {
    const root = document.createElement('div');
    root.innerHTML = renderToStaticMarkup(
      <StoryMap book={book} state={newGame(book, 1, origin)} onJump={() => {}} />,
    );
    return root;
  }

  it('links combat nodes, including conditional fights, using the current origin', () => {
    const map = renderMap(source, 'fighter');
    for (const id of ['fight', 'conditional']) {
      const link = map
        .querySelector(`[aria-label^="Jump to ${id} ("]`)
        ?.parentElement?.querySelector('a');
      expect(link?.getAttribute('href')).toBe(
        '#/battler/fight?book=practice&enemy=rat&origin=fighter',
      );
      expect(link?.getAttribute('aria-label')).toContain('Giant rat');
      expect(link?.getAttribute('target')).toBe('_blank');
    }
    expect(
      map.querySelector('[aria-label^="Jump to start ("]')?.parentElement?.querySelector('a'),
    ).toBeNull();
    expect(map.querySelectorAll('a')).toHaveLength(2);
  });

  it('omits an unknown origin and does not link to an undefined enemy', () => {
    expect(renderMap().querySelector('a')?.getAttribute('href')).toBe(
      '#/battler/fight?book=practice&enemy=rat',
    );
    expect(renderMap({ ...source, enemies: [] }).querySelector('a')).toBeNull();
  });

  it('opens the full group from the story map as a seeded Battler fight', () => {
    const fight = source.passages.fight;
    const grouped = {
      ...source,
      passages: {
        ...source.passages,
        fight: {
          ...fight,
          body: fight.body.map((node) =>
            node.kind === 'combat'
              ? { ...node, combat: { ...node.combat, enemyGroup: ['rat'] } }
              : node,
          ),
        },
      },
    };
    const map = renderMap(grouped, 'fighter');
    const href = map.querySelector('a[aria-label^="Test group fight"]')?.getAttribute('href');
    expect(href).toBe('#/battler/fight?book=practice&group=rat&group=rat&origin=fighter');
    const params = new URLSearchParams(href?.split('?')[1]);
    params.set('seed', '42');
    const originalUrl = window.location.href;
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      act(() => root.render(<BattlerPage books={[grouped]} battleParams={params} />));
      expect(container.textContent).toContain('Giant rat 1');
      expect(container.textContent).toContain('Giant rat 2');
      expect(container.textContent).toContain('Win odds are only available for solo fights.');
      expect(container.querySelectorAll('input[name="combat-target"]')).toHaveLength(2);
      expect(window.location.hash).toBe(`${href}&seed=42`);
    } finally {
      act(() => root.unmount());
      window.history.replaceState(null, '', originalUrl);
      vi.unstubAllGlobals();
    }
  });

  it.each(['group=rat&group=missing', 'group=rat', 'group=rat&group=rat&enemy=rat'])(
    'rejects malformed or mixed group links (%s)',
    (query) => {
      const params = new URLSearchParams(`book=practice&${query}`);
      const html = renderBattleMarkup(<BattlerPage books={[source]} battleParams={params} />);
      expect(html).toContain('Battle not available');
    },
  );

  it.each(['en', 'en-XA', 'en-Arab'])(
    'lays the map out left to right and keeps passage locations untranslated in %s',
    async (locale) => {
      await i18n.changeLanguage(locale);
      const map = renderMap();
      const labels = [...map.querySelectorAll('svg text')];
      expect(labels.length).toBeGreaterThan(0);
      for (const label of labels) expect(label.closest('[dir]')?.getAttribute('dir')).toBe('ltr');
      const locations = [...map.querySelectorAll('.node-sub tspan')].filter((span) =>
        /^story\.md:\d+$/.test(span.textContent ?? ''),
      );
      expect(locations).toHaveLength(2);
      for (const location of locations) {
        expect(location.getAttribute('translate')).toBe('no');
        expect(location.getAttribute('lang')).toBe('en');
      }
    },
  );
});

function renderBattleMarkup(element: ReactElement) {
  // Keep the static assertions on the server path, without client-only combat portals.
  vi.stubGlobal('document', undefined);
  try {
    return renderToStaticMarkup(element);
  } finally {
    vi.unstubAllGlobals();
  }
}

/** Returns static markup without its tags, so text split across content spans can be matched. */
function plainText(html: string) {
  return html.replace(/<[^>]*>/g, '');
}

function combatItemButton(html: string, label: string) {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  const button = [...wrapper.querySelectorAll<HTMLButtonElement>('fieldset button')].find((entry) =>
    entry.textContent?.startsWith(label),
  );
  if (!button) throw new Error(`Missing item button: ${label}`);
  return button;
}

describe('gauntlet', () => {
  const { stockEnemies } = compileBestiary(`
enemies:
  rat: { name: Cave rat, hp: 1, attack: 0, defense: 2, damage: 1 }
  wolf: { name: Wolf, hp: 1, attack: 0, defense: 2, damage: 1 }
`);
  const seed = 41;

  it('scales a repeatable lineup and starts fresh combat with the rewarded character', () => {
    const lineup = gauntletOpponents(stockEnemies, seed);
    expect(lineup.map(({ level }) => level)).toEqual([1, 2, 3, 4, 5]);
    expect(lineup).toEqual(gauntletOpponents(stockEnemies, seed));
    const book = gauntletBook(lineup[0]);
    const initial = startGauntletFight(book, seed);
    expect(initial.combat?.flee).toBeUndefined();
    const hurt = { ...initial, stats: { ...initial.stats, hp: 17 } };
    const usedPotion = combatAction(book, hurt, { kind: 'item', item: 'potion' }, 'min');
    const won = combatAction(book, usedPotion, { kind: 'attack' }, 'max');
    const carried = applyGauntletReward(won, 'strength');
    const next = startGauntletFight(gauntletBook(lineup[1]), seed, carried);
    expect(next.stats).toMatchObject({ hp: 18, str: 3 });
    expect(next.inventory.potion).toBe(0);
    expect(next.rng).toBe(won.rng);
    expect(next.combat).toMatchObject({ enemy: lineup[1].id, hp: lineup[1].hp, round: 0 });
    expect(next.visited).toEqual({ arena: 1 });
    expect(won.stats.str).toBe(2);
    expect(applyGauntletReward(hurt, 'heal').stats.hp).toBe(18);
    expect(applyGauntletReward({ ...hurt, stats: { ...hurt.stats, hp: 4 } }, 'heal').stats.hp).toBe(
      10,
    );
    expect(applyGauntletReward(won, 'potion').inventory.potion).toBe(1);
  });
});

describe('practice battles', () => {
  it('summarizes forced rolls, healing and damage from the finished fight report', () => {
    const rat = { ...source.enemies[0], hp: 20, damage: 2 };
    const book = practiceBook(
      { ...source, items: [{ id: 'herb', name: 'Healing herb', heal: 4 }], inventory: { herb: 1 } },
      rat.id,
      rat,
    );
    const missed = combatAction(book, newGame(book, 41), { kind: 'attack' }, 'min');
    const critical = combatAction(book, missed, { kind: 'attack' }, 'max');
    const healed = combatAction(book, critical, { kind: 'item', item: 'herb' }, 'min');
    const won = combatAction(book, healed, { kind: 'attack' }, 6);

    expect(won.scene.passageId).toBe('victory');
    expect(summarizeFight(won.scene.combatReport!)).toEqual({
      rounds: 4,
      damageDealt: 22,
      damageTaken: 4,
      attacks: 3,
      hits: 2,
      playerCrits: 1,
      playerFumbles: 1,
      enemyCrits: 1,
      enemyFumbles: 2,
      healingItemsUsed: 1,
      bestRoll: 20,
      worstRoll: 1,
    });
  });

  it('counts an immediate escape as one round without attack rolls', () => {
    const book = practiceBook(source, 'rat');
    const escaped = combatAction(book, newGame(book, 41), { kind: 'flee' }, 'max');
    expect(escaped.scene.passageId).toBe('fled');
    expect(summarizeFight(escaped.scene.combatReport!)).toMatchObject({
      rounds: 1,
      attacks: 0,
      hits: 0,
      bestRoll: null,
      worstRoll: null,
    });
  });

  it('uses starting stats, origin and inventory without running story effects or mutating the source', () => {
    const original = JSON.stringify(source);
    const book = practiceBook(source, 'rat');
    const state = newGame(book, 1, 'fighter');
    expect(newGame(source, 1).stats.hp).toBe(1);
    expect(state.stats).toMatchObject({ hp: 10, str: 4 });
    expect(state.inventory.potion).toBe(2);
    expect(state.player.origin).toBe('fighter');
    expect(state.combat).toMatchObject({ enemy: 'rat', hp: 6, round: 0 });
    expect(state.visited).toEqual({ arena: 1 });
    expect(JSON.stringify(source)).toBe(original);
  });

  it.each([
    ['attack', 'victory'],
    ['defend', 'defeat'],
    ['flee', 'fled'],
  ] as const)(
    'resolves %s through real combat into an isolated %s result with a final log',
    (kind, target) => {
      const book = practiceBook(source, 'rat');
      const result = combatAction(book, newGame(book, 1), { kind }, 'max');
      expect(result.combat).toBeUndefined();
      expect(result.scene.passageId).toBe(target);
      expect(result.scene.combatLog?.length).toBeGreaterThan(1);
      expect(result.scene.ending).toBe(true);
      expect(Object.keys(result.visited)).toEqual(['arena', target]);
    },
  );

  it('consumes healing items normally and restores the entire character on a rematch', () => {
    const book = practiceBook(source, 'rat');
    const fresh = newGame(book, 1, 'fighter');
    const hurt = { ...fresh, stats: { ...fresh.stats, hp: 5 } };
    const healed = combatAction(book, hurt, { kind: 'item', item: 'potion' }, 'min');
    expect(healed.stats.hp).toBe(9);
    expect(healed.inventory.potion).toBe(1);
    expect(healed.combat?.round).toBe(1);
    const rematch = newGame(book, 2, 'fighter');
    expect(rematch.stats.hp).toBe(10);
    expect(rematch.inventory.potion).toBe(2);
    expect(rematch.combat?.round).toBe(0);
    expect(rematch.combat?.hp).toBe(6);
    expect(fresh.inventory.potion).toBe(2);
  });

  it('rejects unknown monsters rather than starting an unrelated story', () => {
    expect(() => practiceBook(source, 'missing')).toThrow("Unknown practice enemy 'missing'");
  });

  it('repeats seeded estimates and uses the selected origin', () => {
    const book = practiceBook(source, 'rat');
    const odds = estimatePracticeOdds(book, 'fighter');
    expect(estimatePracticeOdds(book, 'fighter')).toEqual(odds);
    expect(odds.winPercent).toBeGreaterThan(estimatePracticeOdds(book).winPercent);
  });

  it('distinguishes easy wins, lethal losses, and fights that reach the round cap', () => {
    const rat = source.enemies[0];
    const harmless = { ...rat, hp: 1, damage: 0 };
    const lethal = { ...rat, hp: 1_000_000, attack: 100 };
    const stalemate = { ...lethal, damage: 0 };

    expect(estimatePracticeOdds(practiceBook(source, rat.id, harmless))).toMatchObject({
      winPercent: 100,
      lossPercent: 0,
      unfinishedPercent: 0,
    });
    expect(estimatePracticeOdds(practiceBook(source, rat.id, lethal))).toMatchObject({
      winPercent: 0,
      lossPercent: 100,
      unfinishedPercent: 0,
    });
    expect(estimatePracticeOdds(practiceBook(source, rat.id, stalemate))).toEqual({
      winPercent: 0,
      lossPercent: 0,
      unfinishedPercent: 100,
      averageRounds: 40,
    });
  });
});

describe('battler and shared combat controls', () => {
  const { stockEnemies } = compileBestiary(
    'enemies:\n  wolf: { name: Wolf, hp: 7, damage: 1d8+1, growth: { hp: 3, damage: 1 } }',
  );

  it('renders each group member and accessible target choices', () => {
    const fight = source.passages.fight;
    const grouped = {
      ...source,
      start: 'fight',
      passages: {
        ...source.passages,
        fight: {
          ...fight,
          body: fight.body.map((node) =>
            node.kind === 'combat'
              ? { ...node, combat: { ...node.combat, enemyGroup: ['rat'] } }
              : node,
          ),
        },
      },
    };
    const state = newGame(grouped, 1);
    const html = renderBattleMarkup(
      <CombatEncounter book={grouped} state={state} onAction={() => undefined} />,
    );
    expect(html).toContain('Giant rat 1');
    expect(html).toContain('Giant rat 2');
    expect(html).toContain('aria-label="Choose an enemy target"');
    expect(html.match(/type="radio" name="combat-target"/g)).toHaveLength(2);
    expect(html).toContain('Enemy 1 health');
    expect(html).toContain('Enemy 2 health');
    expect(
      combatEvents([
        {
          round: 1,
          target: 1,
          targetName: 'Giant rat 2',
          key: 'log.playerHit',
          params: { hit: 20, defense: 1, damage: 3 },
        },
        {
          round: 1,
          target: 1,
          targetName: 'Giant rat 2',
          key: 'log.enemyPoisonDamage',
          params: { name: 'Giant rat 2', damage: 1 },
        },
      ]),
    ).toEqual([
      { kind: 'enemy-hit', amount: 3, target: 1 },
      { kind: 'status-damage', side: 'enemy', amount: 1, status: 'poison', target: 1 },
    ]);

    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const onAction = vi.fn();
    act(() => root.render(<CombatEncounter book={grouped} state={state} onAction={onAction} />));
    act(() => container.querySelector<HTMLInputElement>('input[value="1"]')!.click());
    act(() => container.querySelector<HTMLButtonElement>('.toolbar-actions button')!.click());
    expect(onAction).toHaveBeenLastCalledWith({ kind: 'attack', target: 1 });
    act(() => root.unmount());
  });

  it('lists abilities in setup and shows a pending heavy attack after the wind-up', () => {
    const enemy = {
      ...scaleEnemy(stockEnemies[0], 1),
      abilities: [{ kind: 'heavy' as const, every: 2, damageBonus: 4 }],
    };
    const setup = renderToStaticMarkup(
      <BattleSetup source={STOCK_CHARACTER} enemy={enemy} origin="" stock />,
    );
    expect(setup).toContain('Abilities: Heavy attack');
    const book = practiceBook(STOCK_CHARACTER, enemy.id, enemy);
    const first = combatAction(book, newGame(book, 1), { kind: 'defend' }, 'min');
    const pending = combatAction(book, first, { kind: 'defend' }, 'min');
    const html = renderBattleMarkup(
      <CombatEncounter book={book} state={pending} onAction={() => undefined} />,
    );
    expect(html).toContain('Heavy attack incoming.');
    expect(combatEvents(newCombatLines(first.combat?.log, pending.combat?.log))).toEqual([
      { kind: 'defend' },
      { kind: 'enemy-ability', ability: 'heavy' },
    ]);
  });

  it('describes on-hit statuses and displays both sides with their remaining rounds', () => {
    const enemy = {
      ...scaleEnemy(stockEnemies[0], 1),
      damage: 1,
      abilities: [
        { kind: 'inflict' as const, status: 'poison' as const, chance: 1, rounds: 2, amount: 1 },
      ],
    };
    const setup = renderToStaticMarkup(
      <BattleSetup source={STOCK_CHARACTER} enemy={enemy} origin="" stock />,
    );
    expect(setup).toContain('Poison (100% on hit, 2 rounds, 1 damage/round)');
    const book = practiceBook(STOCK_CHARACTER, enemy.id, enemy);
    const poisoned = combatAction(book, newGame(book, 1), { kind: 'defend' }, 'max');
    if (!poisoned.combat) throw new Error('Expected combat');
    applyStatus(poisoned.combat, 'enemy', { kind: 'bleed', rounds: 2, amount: 1 });
    const tick = combatAction(book, poisoned, { kind: 'defend' }, 'min');
    const html = renderBattleMarkup(
      <CombatEncounter book={book} state={tick} onAction={() => undefined} />,
    );
    expect(html).toContain('aria-label="Your status effects"');
    expect(html).toContain('Poison · 1 round');
    expect(html).toContain('aria-label="Enemy status effects"');
    expect(html).toContain('Bleed · 1 round');
    const events = combatEvents(newCombatLines(poisoned.combat.log, tick.combat?.log));
    expect(events.slice(0, 2)).toEqual([
      { kind: 'status-damage', side: 'player', amount: 1, status: 'poison' },
      { kind: 'status-damage', side: 'enemy', amount: 1, status: 'bleed' },
    ]);
    expect(healthSteps(poisoned.stats.hp, events, 10)).toEqual([tick.stats.hp]);
    const statusLines = newCombatLines(poisoned.combat.log, tick.combat?.log).filter((line) =>
      combatLogText(i18n.t, line).includes('Status:'),
    );
    const totals = summarizeGauntletFight(
      { wins: 0, rounds: 0, damageDealt: 0, damageTaken: 0 },
      { ...tick, scene: { ...tick.scene, combatLog: statusLines } },
    );
    expect(totals).toMatchObject({ damageDealt: 1, damageTaken: 1 });

    const finished = combatAction(book, tick, { kind: 'flee' }, 'max');
    expect(finished.scene.passageId).toBe('fled');
    expect(summarizeFight(finished.scene.combatReport!)).toMatchObject({
      rounds: 3,
      damageDealt: 2,
      damageTaken: 4,
      attacks: 0,
    });
    expect(
      summarizeGauntletFight({ wins: 0, rounds: 0, damageDealt: 0, damageTaken: 0 }, finished),
    ).toEqual({ wins: 0, rounds: 3, damageDealt: 2, damageTaken: 4 });
  });

  it('explains unavailable cures and describes enemy-targeted items', () => {
    const enemy = scaleEnemy(stockEnemies[0], 1);
    const book = practiceBook(
      {
        ...STOCK_CHARACTER,
        items: [
          { id: 'antidote', name: 'Antidote', cures: ['poison'] },
          { id: 'bomb', name: 'Stun bomb', inflicts: { kind: 'stun', rounds: 1 } },
        ],
        inventory: { antidote: 1, bomb: 1 },
      },
      enemy.id,
      enemy,
    );
    const state = newGame(book, 1);
    const itemButton = (name: string) =>
      combatItemButton(
        renderBattleMarkup(
          <CombatEncounter book={book} state={state} onAction={() => undefined} />,
        ),
        name,
      );
    expect(itemButton('Antidote').hasAttribute('disabled')).toBe(true);
    expect(itemButton('Antidote').textContent).toContain('No matching status to cure');
    expect(itemButton('Stun bomb').textContent).toContain('Inflicts Stun on enemy (1 round)');
    if (!state.combat) throw new Error('Expected combat');
    applyStatus(state.combat, 'player', { kind: 'poison', rounds: 1, amount: 1 });
    expect(itemButton('Antidote').hasAttribute('disabled')).toBe(false);
    expect(itemButton('Antidote').textContent).toContain('Cures Poison');
    applyStatus(state.combat, 'player', { kind: 'stun', rounds: 1 });
    expect(itemButton('Antidote').hasAttribute('disabled')).toBe(true);
    expect(itemButton('Antidote').textContent).toContain('Stunned: only a stun cure can be used');
  });

  it('counts enemy retreat as a win in the attack-only simulator', () => {
    const enemy = {
      ...source.enemies[0],
      hp: 100,
      attack: -100,
      damage: 0,
      abilities: [{ kind: 'flee' as const, below: 0.99 }],
    };
    expect(estimatePracticeOdds(practiceBook(source, enemy.id, enemy))).toMatchObject({
      winPercent: 100,
      lossPercent: 0,
      unfinishedPercent: 0,
    });
  });

  it('shows a stock buff item and labels its active duration and combat log entry', () => {
    const enemy = scaleEnemy(stockEnemies[0], 1);
    const book = practiceBook(STOCK_CHARACTER, enemy.id, enemy);
    const start = newGame(book, 1);
    const markup = (state: typeof start) =>
      renderBattleMarkup(<CombatEncounter book={book} state={state} onAction={() => undefined} />);
    const tonic = combatItemButton(markup(start), 'Battle tonic');
    expect(tonic.hasAttribute('disabled')).toBe(false);
    expect(tonic.textContent).toContain('Grants Strengthened (2 rounds, +2 attack and damage)');
    const buffed = combatAction(book, start, { kind: 'item', item: 'battle-tonic' }, 'min');
    expect(markup(buffed)).toContain('Buff: Strengthened · 2 rounds');
    expect(logText(newCombatLines(start.combat?.log, buffed.combat?.log))).toContain(
      'Round 1: Status: Battle tonic granted the Strengthened buff (2 rounds remaining).',
    );
    const healing = combatEvents([
      { round: 2, key: 'log.regen', params: { status: 'regen', amount: 3 } },
    ]);
    expect(healthSteps(4, healing, 10)).toEqual([7]);
  });

  it('shows origin skills in setup and dispatches only an available skill in combat', () => {
    const enemy = source.enemies[0];
    expect(
      plainText(
        renderBattleMarkup(
          <BattleSetup source={source} enemy={enemy} origin="fighter" stock={false} />,
        ),
      ),
    ).toContain('Starting skills: Heavy swing');
    const book = practiceBook(source, enemy.id);
    const start = newGame(book, 1, 'fighter');
    const used = combatAction(book, start, { kind: 'skill', skill: 'heavy_swing' }, 'min');
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const onAction = vi.fn();
    const render = (state: typeof start) =>
      act(() => root.render(<CombatEncounter book={book} state={state} onAction={onAction} />));
    const button = () =>
      container.querySelector<HTMLButtonElement>('fieldset[aria-label="Skills"] button')!;
    try {
      render(start);
      expect(button().textContent).toContain('2 uses left');
      act(() => button().click());
      expect(onAction).toHaveBeenCalledWith({
        kind: 'skill',
        skill: 'heavy_swing',
        target: 0,
      });
      render(used);
      expect(button().textContent).toContain('1 use left · Ready in 1 round');
      expect(button().disabled).toBe(true);
      act(() => button().click());
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(logText(used.combat?.log)).toContain('Round 1: Skill: Used Heavy swing.');
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });

  it('describes every skill effect in resolution order and animates skill healing', () => {
    const book = practiceBook(source, source.enemies[0].id);
    book.skills = [
      {
        id: 'heavy_swing',
        name: 'Heavy swing',
        description: 'Regain your footing, then swing.',
        effects: [
          { kind: 'inflict', status: { kind: 'stun', rounds: 1 } },
          { kind: 'strike', attackBonus: 0, damageBonus: 2, element: 'frost' },
          { kind: 'buff', status: { kind: 'fortified', rounds: 2, amount: 3 } },
          { kind: 'heal', amount: 4 },
        ],
      },
    ];
    const start = newGame(book, 1, 'fighter');
    start.stats.hp = 5;
    const html = renderBattleMarkup(
      <CombatEncounter book={book} state={start} onAction={() => undefined} />,
    );
    const container = document.createElement('div');
    container.innerHTML = html;
    expect(container.querySelector('fieldset[aria-label="Skills"] button')?.textContent).toContain(
      'Heals 4 HP · Grants Fortified (2 rounds, +3 defense) · Strike: +2 damage (Frost damage) · On hit: Inflicts Stun on enemy (1 round)',
    );
    const next = combatAction(book, start, { kind: 'skill', skill: 'heavy_swing' }, 'min');
    const events = combatEvents(newCombatLines(start.combat?.log, next.combat?.log));
    expect(healthSteps(start.stats.hp, events, 10)).toEqual([9]);
    expect(next.combat?.events?.map(({ kind }) => kind)).toEqual(['attack', 'attack']);
  });

  it('describes weakened as a penalty to attack and damage, as the engine applies it', () => {
    const book = practiceBook(source, source.enemies[0].id);
    book.skills = [
      {
        id: 'heavy_swing',
        name: 'Cheap shot',
        description: 'Weaken the enemy.',
        effects: [{ kind: 'inflict', status: { kind: 'weakened', rounds: 2, amount: 2 } }],
      },
    ];
    const container = document.createElement('div');
    container.innerHTML = renderBattleMarkup(
      <CombatEncounter
        book={book}
        state={newGame(book, 1, 'fighter')}
        onAction={() => undefined}
      />,
    );
    expect(container.querySelector('fieldset[aria-label="Skills"] button')?.textContent).toContain(
      'Inflicts Weakened on enemy (2 rounds, −2 attack and damage)',
    );
  });

  it('hides elemental weaknesses until fought and calls out super-effective and resisted hits', () => {
    const enemy = {
      id: 'imp',
      name: 'Imp',
      hp: 100,
      attack: 0,
      defense: 2,
      damage: 1,
      fleeDc: 10,
      weak: ['fire' as const],
      resist: ['frost' as const],
    };
    const setup = (fought: boolean) =>
      renderToStaticMarkup(
        <BattleSetup source={STOCK_CHARACTER} enemy={enemy} origin="" stock fought={fought} />,
      );
    expect(setup(false)).not.toContain('Weak to');
    expect(setup(true)).toContain('Elements: Weak to Fire · Resists Frost');

    const book = practiceBook(
      {
        ...STOCK_CHARACTER,
        items: [
          ...STOCK_CHARACTER.items,
          { id: 'brand', name: 'Brand', equip: { str: 1 }, element: 'fire' },
        ],
      },
      enemy.id,
      enemy,
    );
    const start = { ...newGame(book, 1), inventory: { brand: 1 }, equipment: 'brand' };
    const hit = combatAction(book, start, { kind: 'attack' }, 'max');
    const lines = newCombatLines(start.combat?.log, hit.combat?.log);
    expect(logText(lines)[0]).toBe(
      'Round 1: Attack 23 vs 2: critical hit, dealt 23 fire damage (super effective).',
    );
    expect(combatEvents(lines)[0]).toEqual({
      kind: 'enemy-hit',
      amount: 23,
      critical: true,
      affinity: 'weak',
    });
    expect(
      combatEvents([
        {
          round: 2,
          key: 'log.playerHitAffinity',
          params: { hit: 12, defense: 11, damage: 1, element: 'frost', affinity: 'resist' },
        },
      ]),
    ).toEqual([{ kind: 'enemy-hit', amount: 1, affinity: 'resist' }]);
    expect(
      renderBattleMarkup(<CombatEncounter book={book} state={start} onAction={() => undefined} />),
    ).toMatch(/Attack(<!-- -->)?<small> · (<!-- -->)?Fire<\/small>/);

    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const root = createRoot(document.createElement('div'));
    try {
      act(() => root.render(<CombatFeedback state={hit} announceInitial />));
      const toasts = [...document.querySelectorAll('.combat-toast')];
      expect(
        toasts.find((toast) => toast.textContent?.includes('super effective'))?.className,
      ).toContain('combat-toast-weak');
    } finally {
      act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  });

  it('offers stock battles even with no books and applies the chosen level in the arena', () => {
    const home = renderToStaticMarkup(<BattlerPage books={[]} stockEnemies={stockEnemies} />);
    expect(home).toContain('Opponent level');
    expect(home).toContain('Estimated battle odds');
    expect(home).toContain('Damage 1d8+1');
    expect(home).toContain('href="#/battler/fight?stock=wolf&amp;level=1"');
    const battleParams = new URLSearchParams({ stock: 'wolf', level: '4' });
    const html = renderBattleMarkup(
      <BattlerPage books={[]} stockEnemies={stockEnemies} battleParams={battleParams} />,
    );
    expect(plainText(html)).toContain('Adventurer vs. Wolf');
    expect(html).toContain('Level 4 · Enemy health: 16 / 16');
    expect(html).toContain('Damage 1d8+4');
    expect(html).toContain('Healing potion (1)');
    expect(html).toContain('class="combat-silhouette"');
  });

  it('renders different win odds for different stock opponent levels', () => {
    const renderSetup = (level: number) =>
      renderToStaticMarkup(
        <BattleSetup
          source={STOCK_CHARACTER}
          enemy={scaleEnemy(stockEnemies[0], level)}
          origin=""
          stock
        />,
      );
    const winPercent = (html: string) => Number(html.match(/<dt>Win<\/dt><dd>([\d.]+)%/)?.[1]);
    const lowLevel = renderSetup(1);
    const highLevel = renderSetup(4);
    expect(lowLevel).toContain('Average rounds');
    expect(lowLevel).toContain('without skills, items or fleeing');
    expect(winPercent(lowLevel)).toBeGreaterThan(winPercent(highLevel));
  });

  it('updates the odds and restores a customized stock character from its fight link', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const originalUrl = window.location.href;
    const render = (battleParams?: URLSearchParams) =>
      act(() =>
        root.render(
          <BattlerPage books={[]} stockEnemies={stockEnemies} battleParams={battleParams} />,
        ),
      );
    const winOdds = () =>
      container.querySelector('.battle-odds dt')?.nextElementSibling?.textContent;
    const fightLink = () =>
      container.querySelector('.battle-ready a[href*="stock=wolf"]')?.getAttribute('href');
    try {
      render();
      const defaultOdds = winOdds();
      const input = container.querySelector<HTMLInputElement>(
        '.practice-editor input[type="number"]',
      )!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          input,
          '100',
        );
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(winOdds()).not.toBe(defaultOdds);
      expect(fightLink()).toBe('#/battler/fight?stock=wolf&level=1&pc=1.100.2.3.1.1.1.0.physical');
      const customHref = fightLink()!;
      const reset = container.querySelector<HTMLButtonElement>('.practice-editor button')!;
      act(() => reset.click());
      expect(input.value).toBe('10');
      expect(fightLink()).toBe('#/battler/fight?stock=wolf&level=1');

      render(new URLSearchParams(`${customHref.split('?')[1]}&seed=41`));
      expect(container.querySelector('.combat-player-health')?.textContent).toContain('100 / 100');
      expect(window.location.hash).toBe(`${customHref}&seed=41`);
    } finally {
      act(() => root.unmount());
      container.remove();
      window.history.replaceState(null, '', originalUrl);
      vi.unstubAllGlobals();
    }
  });

  it('uses the selected template-backed story level in previews, seeded links, and records', () => {
    const { stockEnemies: templates, errors } = compileBestiary(`
enemies:
  rat: { name: Cave rat, hp: 2, attack: 0, defense: 1, damage: 1, fleeDc: 1, growth: { hp: 10, defense: 4 } }
`);
    expect(errors).toEqual([]);
    const books = [
      {
        ...source,
        enemies: [
          { ...scaleEnemy(templates[0], 2), id: 'guard', name: 'Story guard', stockId: 'rat' },
          source.enemies[0],
        ],
      },
    ];
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const container = document.createElement('div');
    const root = createRoot(container);
    const originalUrl = window.location.href;
    const originalRecords = localStorage.getItem(BATTLER_RECORDS_KEY);
    const render = (battleParams?: URLSearchParams) =>
      act(() =>
        root.render(
          <BattlerPage books={books} stockEnemies={templates} battleParams={battleParams} />,
        ),
      );
    const link = () =>
      container.querySelector('.battle-ready a[href*="enemy=guard"]')?.getAttribute('href');
    const odds = () => container.querySelector('.battle-odds dt')?.nextElementSibling?.textContent;
    const authoredHref = '#/battler/fight?book=practice&enemy=guard';
    try {
      localStorage.removeItem(BATTLER_RECORDS_KEY);
      render();
      const authoredOdds = odds();
      expect(link()).toBe(authoredHref);
      expect(container.textContent).toContain('Level 2 · 12 HP');
      const picker = [...container.querySelectorAll('select')].find((select) =>
        select.closest('label')?.textContent?.startsWith('Opponent level'),
      )!;
      expect(picker.value).toBe('2');
      act(() => {
        picker.value = '5';
        picker.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(container.textContent).toContain('Level 5 · 42 HP');
      expect(odds()).not.toBe(authoredOdds);
      const alternateHref = `${authoredHref}&level=5`;
      expect(link()).toBe(alternateHref);

      for (const [input, canonical] of [
        [alternateHref, alternateHref],
        [`${authoredHref}&level=2`, authoredHref],
      ]) {
        render(new URLSearchParams(`${input.split('?')[1]}&seed=41`));
        expect(window.location.hash).toBe(`${canonical}&seed=41`);
        expect(container.textContent).toContain(input === alternateHref ? '42 / 42' : '12 / 12');
        const flee = [...container.querySelectorAll('button')].find(
          (button) => button.textContent === 'Flee',
        )!;
        act(() => flee.click());
        expect(container.querySelector('.fight-stats')?.textContent).toContain('Fight stats');
      }
      expect(loadBattlerRecords().practice).toMatchObject({
        '["book","practice","guard",""]': { fights: 1, escapes: 1 },
        '["book","practice","guard","",5]': { fights: 1, escapes: 1 },
      });
      for (const level of ['0', '11', '2.5', '2&level=5']) {
        render(new URLSearchParams(`book=practice&enemy=guard&level=${level}`));
        expect(container.textContent).toContain('Battle not available');
      }
    } finally {
      act(() => root.unmount());
      window.history.replaceState(null, '', originalUrl);
      if (originalRecords === null) localStorage.removeItem(BATTLER_RECORDS_KEY);
      else localStorage.setItem(BATTLER_RECORDS_KEY, originalRecords);
      vi.unstubAllGlobals();
    }
  });

  it('keeps inline story enemies fixed and rejects explicit levels for them', () => {
    const setup = renderToStaticMarkup(<BattlerPage books={[source]} />);
    expect(setup).not.toContain('Opponent level');
    expect(setup).toContain('fixed stats and no adjustable level');
    expect(setup).toContain('href="#/battler/fight?book=practice&amp;enemy=rat"');
    const html = renderToStaticMarkup(
      <BattlerPage
        books={[source]}
        battleParams={new URLSearchParams('book=practice&enemy=rat&level=1')}
      />,
    );
    expect(html).toContain('Battle not available');
  });

  it('rejects a malformed stock character without affecting story fight links', () => {
    const stock = new URLSearchParams('stock=wolf&pc=invalid');
    expect(
      renderToStaticMarkup(
        <BattlerPage books={[]} stockEnemies={stockEnemies} battleParams={stock} />,
      ),
    ).toContain('Battle not available');
    const story = new URLSearchParams('book=practice&enemy=rat&pc=invalid');
    expect(renderBattleMarkup(<BattlerPage books={[source]} battleParams={story} />)).toContain(
      'aria-label="Combat encounter"',
    );
  });

  it('rejects an unsupported stock battle level instead of starting another fight', () => {
    const battleParams = new URLSearchParams({ stock: 'wolf', level: '0' });
    const html = renderToStaticMarkup(
      <BattlerPage books={[]} stockEnemies={stockEnemies} battleParams={battleParams} />,
    );
    expect(html).toContain('Battle not available');
    expect(html).not.toContain('aria-label="Combat encounter"');
  });

  it('lists book monsters and origins and handles an empty bestiary', () => {
    const html = renderToStaticMarkup(<BattlerPage books={[source]} />);
    expect(html).toContain('Giant rat');
    expect(html).toContain('Practice source');
    expect(html).toContain('Fighter');
    expect(plainText(html)).toContain('Battle Giant rat');
    expect(html).toContain('href="#/battler/fight?book=practice&amp;enemy=rat"');
    expect(html).not.toContain('aria-label="Combat encounter"');
    expect(html).toContain('Your adventures and saves stay untouched.');
    expect(renderToStaticMarkup(<BattlerPage books={[]} />)).toContain('The bestiary is empty');
    expect(renderToStaticMarkup(<BattlerPage books={[{ ...source, enemies: [] }]} />)).toContain(
      'The bestiary is empty',
    );
  });

  it('filters and sorts opponents by aggregated fight history without hiding setup stats', () => {
    const portrait = 'portraits/enemy.webp';
    const rat = { ...source.enemies[0], portrait };
    const otherBook = {
      ...source,
      slug: 'other',
      title: 'Second source',
      enemies: [{ ...rat, name: 'Cave rat', hp: 15 }],
    };
    const books = [{ ...source, enemies: [rat] }, otherBook];
    const stock = [{ ...stockEnemies[0], portrait }];
    const attempts = [
      [practiceRecordKey(source.slug, rat.id, undefined, 'fighter'), 'victory'],
      [practiceRecordKey(source.slug, rat.id, undefined), 'defeat'],
      [practiceRecordKey('', stock[0].id, 3), 'victory'],
      [practiceRecordKey('', stock[0].id, 4), 'victory'],
      [practiceRecordKey('', stock[0].id, 4), 'fled'],
    ] as const;
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const container = document.createElement('div');
    const root = createRoot(container);
    const rows = () => [...container.querySelectorAll<HTMLButtonElement>('.bestiary-monster')];
    const names = () => rows().map((row) => row.querySelector('strong')?.textContent);
    const setup = () => container.querySelector('[aria-labelledby="setup-heading"]');
    function choose(label: string, value: string) {
      const select = [...container.querySelectorAll('label')]
        .find((control) => control.firstChild?.textContent === label)
        ?.querySelector('select');
      if (!select) throw new Error(`Missing select: ${label}`);
      act(() => {
        select.value = value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    try {
      saveBattlerRecords(
        attempts.reduce(
          (records, [key, outcome]) => recordPractice(records, key, outcome, 1, 5, 1),
          emptyBattlerRecords(),
        ),
      );
      act(() => root.render(<BattlerPage books={books} stockEnemies={stock} />));
      expect(names()).toEqual(['Giant rat', 'Cave rat', 'Wolf']);
      expect(rows().map((row) => !!row.querySelector('img.bestiary-silhouette'))).toEqual([
        false,
        true,
        false,
      ]);
      expect(rows()[1].textContent).toContain('Unknown');
      expect(rows()[1].textContent).not.toContain('15 HP');
      expect(rows()[0].textContent).toContain('6 HP');
      expect(rows()[2].textContent).toContain('3 fights across setups');

      choose('Sort by', 'name');
      expect(names()).toEqual(['Cave rat', 'Giant rat', 'Wolf']);
      choose('Sort by', 'difficulty');
      expect(names()).toEqual(['Cave rat', 'Wolf', 'Giant rat']);
      choose('Sort by', 'fights');
      expect(names()).toEqual(['Wolf', 'Giant rat', 'Cave rat']);
      expect(rows()[1].getAttribute('aria-pressed')).toBe('true');

      choose('Fight status', 'fought');
      expect(names()).toEqual(['Wolf', 'Giant rat']);
      choose('Fight status', 'undefeated');
      expect(names()).toEqual(['Wolf']);
      expect(rows()[0].getAttribute('aria-pressed')).toBe('true');
      expect(setup()?.textContent).toContain('Battle Wolf');

      choose('Source', 'books');
      expect(names()).toEqual([]);
      expect(setup()).toBeNull();
      expect(container.querySelector('.bestiary [role="status"]')?.textContent).toContain(
        '0 of 3 opponents — No opponents match these filters.',
      );
      choose('Fight status', 'unfought');
      choose('Source', 'book:other');
      expect(names()).toEqual(['Cave rat']);
      expect(setup()?.textContent).toContain('15 HP');
      choose('Source', 'stock');
      expect(names()).toEqual([]);
      choose('Fight status', 'all');
      expect(names()).toEqual(['Wolf']);

      const fight = new URLSearchParams({ stock: stock[0].id, level: '1' });
      act(() =>
        root.render(<BattlerPage books={books} stockEnemies={stock} battleParams={fight} />),
      );
      expect(rows()).toEqual([]);
      act(() => root.render(<BattlerPage books={books} stockEnemies={stock} />));
      expect(names()).toEqual(['Wolf']);
    } finally {
      act(() => root.unmount());
      localStorage.removeItem(BATTLER_RECORDS_KEY);
      vi.unstubAllGlobals();
    }
  });

  it('shares and replays practice dice, records each attempt once, and resets only Battler records', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const storyKey = 'litrpg-cyoa:practice:auto';
    const books = [
      { ...source, enemies: [{ ...source.enemies[0], hp: 1, attack: -100, damage: 0 }] },
    ];
    const battleParams = new URLSearchParams({ book: 'practice', enemy: 'rat' });
    const render = (params?: URLSearchParams) =>
      act(() =>
        root.render(
          <StrictMode>
            <BattlerPage books={books} battleParams={params} />
          </StrictMode>,
        ),
      );
    const button = (label: string) => {
      const target = Array.from(container.querySelectorAll('button')).find(
        (entry) => entry.textContent === label,
      );
      if (!target) throw new Error(`Missing button: ${label}`);
      return target;
    };
    const win = () => {
      for (
        let round = 0;
        round < 20 && container.querySelector('[aria-label="Battle commands"]');
        round++
      ) {
        const attack = button('Attack');
        act(() => {
          attack.click();
          attack.click();
        });
      }
      expect(container.querySelector('h1')?.textContent).toBe('Victory');
      return [...container.querySelectorAll('.battle-result .combat-log li')].map(
        (entry) => entry.textContent,
      );
    };
    const confirm = vi
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const random = vi.spyOn(Math, 'random').mockReturnValue(41 / 2 ** 32);
    const originalUrl = window.location.href;
    try {
      localStorage.setItem(storyKey, 'story save');
      render();
      expect(container.querySelector('.bestiary')?.textContent).toContain('Not yet fought');
      window.history.replaceState(null, '', `#/battler/fight?${battleParams}`);
      const historyLength = window.history.length;
      render(battleParams);
      expect(window.location.hash).toBe(`#/battler/fight?${battleParams}&seed=41`);
      expect(window.history.length).toBe(historyLength);
      const sharedParams = new URLSearchParams(window.location.hash.split('?')[1]);
      expect(container.querySelector('.fight-stats')).toBeNull();
      const rolls = win();
      expect(rolls.length).toBeGreaterThan(1);
      expect(container.querySelector('.fight-stats h3')?.textContent).toBe('Fight stats');
      const stats = Object.fromEntries(
        [...container.querySelectorAll('.fight-stats dl > div')].map((row) => [
          row.querySelector('dt')?.textContent,
          row.querySelector('dd')?.textContent,
        ]),
      );
      expect(stats).toMatchObject({
        Rounds: '1',
        'Your hit rate': '100% (1/1)',
        'Damage taken': '0',
        'Healing items used': '0',
      });
      expect(Object.values(loadBattlerRecords().practice)).toEqual([
        expect.objectContaining({ fights: 1, wins: 1 }),
      ]);
      act(() => button('Rematch (same dice)').click());
      expect(win()).toEqual(rolls);
      expect(window.location.hash).toBe(`#/battler/fight?${sharedParams}`);
      act(() => button('New dice').click());
      expect(window.location.hash).toBe(`#/battler/fight?${battleParams}&seed=42`);
      expect(window.history.length).toBe(historyLength);
      expect(win()).not.toEqual(rolls);
      random.mockReturnValue(100 / 2 ** 32);
      render();
      render(sharedParams);
      expect(win()).toEqual(rolls);
      render();
      expect(container.querySelector('.bestiary')?.textContent).toContain('4 wins');
      expect(container.querySelector('.battle-ready:not(.gauntlet-entry)')?.textContent).toContain(
        '4 wins',
      );
      act(() => button('Reset Battler records').click());
      expect(container.querySelector('.bestiary')?.textContent).toContain('4 wins');
      act(() => button('Reset Battler records').click());
      expect(container.querySelector('.bestiary')?.textContent).toContain('Not yet fought');
      expect(loadBattlerRecords().practice).toEqual({});
      expect(localStorage.getItem(storyKey)).toBe('story save');
    } finally {
      act(() => root.unmount());
      window.history.replaceState(null, '', originalUrl);
      container.remove();
      localStorage.removeItem(BATTLER_RECORDS_KEY);
      localStorage.removeItem(storyKey);
      confirm.mockRestore();
      random.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('opens the selected battle without setup controls and lets players return to Battler', () => {
    const battleParams = new URLSearchParams({ book: 'practice', enemy: 'rat', origin: 'fighter' });
    const html = renderBattleMarkup(<BattlerPage books={[source]} battleParams={battleParams} />);
    expect(html).toContain('aria-label="Combat encounter"');
    expect(html).toMatch(
      /class="combat-field"[\s\S]*forest-clearing\.webp[\s\S]*class="combat-hud"[\s\S]*Battle commands/,
    );
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Combat log (1 entry)');
    expect(plainText(html)).toContain('Wren · Fighter');
    expect(html).toContain('Potion (2)');
    expect(html).toContain('href="#/battler"');
    expect(html).not.toContain('<select');
    expect(html).not.toContain('Choose a monster');
  });

  it.each<Record<string, string>>([
    { enemy: 'missing' },
    { origin: 'missing' },
    { seed: '' },
    { seed: '-1' },
    { seed: '1.5' },
    { seed: '4294967296' },
  ])('recovers from an unavailable battle link (%j)', (invalid) => {
    const battleParams = new URLSearchParams({ book: 'practice', enemy: 'rat', ...invalid });
    const html = renderToStaticMarkup(<BattlerPage books={[source]} battleParams={battleParams} />);
    expect(html).toContain('Battle not available');
    expect(html).toContain('href="#/battler"');
    expect(html).not.toContain('aria-label="Combat encounter"');
  });

  it('shows both health bars, unavailable items, and story-specific flee restrictions', () => {
    const book = practiceBook(source, 'rat');
    const state = newGame(book, 1);
    delete state.combat!.flee;
    state.inventory.potion = 0;
    const html = renderToStaticMarkup(
      <CombatEncounter book={book} state={state} onAction={() => {}} />,
    );
    expect(html).toContain('aria-label="Enemy health"');
    expect(html).toContain('aria-label="Your health"');
    expect(html).toContain('forest-clearing.webp');
    expect(html).toContain('aria-label="Battle commands"');
    expect(html).toMatch(/<button disabled=""><svg[^]*?<\/svg>Flee<\/button>/);
    expect(combatItemButton(html, 'Potion (0)').disabled).toBe(true);
    expect(renderToStaticMarkup(<CombatLog state={state} />)).toContain(
      'Giant rat blocks your path.',
    );
    const ended = combatAction(book, state, { kind: 'attack' }, 'max');
    expect(renderToStaticMarkup(<CombatLog state={ended} />)).toContain('Defeated Giant rat.');
    expect(
      renderToStaticMarkup(<CombatEncounter book={book} state={ended} onAction={() => {}} />),
    ).toBe('');
  });

  it('counts combat log entries with a plural message', () => {
    const book = practiceBook(source, 'rat');
    const start = newGame(book, 1);
    const toggle = (state: GameState) =>
      plainText(
        renderToStaticMarkup(<CombatEncounter book={book} state={state} onAction={() => {}} />),
      ).match(/Combat log \([^)]*\)/)?.[0];
    expect(toggle(start)).toBe('Combat log (1 entry)');
    const next = combatAction(book, start, { kind: 'attack' }, 'min');
    const entries = next.combat?.log.length ?? 0;
    expect(entries).toBeGreaterThan(1);
    expect(toggle(next)).toBe(`Combat log (${entries} entries)`);
  });

  it('steps the health bar through a heal then a hit, and locks commands during the finale', () => {
    expect(
      healthSteps(
        5,
        [{ kind: 'heal', amount: 4 }, { kind: 'dodge' }, { kind: 'player-hit', amount: 6 }],
        8,
      ),
    ).toEqual([8, 2]);
    const book = practiceBook(source, 'rat');
    const start = newGame(book, 1);
    const hurt = { ...start, stats: { ...start.stats, hp: 5 } };
    const healed = combatAction(book, hurt, { kind: 'item', item: 'potion' }, 'min');
    const events = combatEvents(newCombatLines(hurt.combat!.log, healed.combat!.log));
    expect(healthSteps(5, events, 10)).toEqual([9]);
    const html = renderToStaticMarkup(
      <CombatEncounter book={book} state={healed} previous={hurt} ended onAction={() => {}} />,
    );
    expect(html).toMatch(/<button disabled=""><svg[^]*?<\/svg>Attack<\/button>/);
    expect(combatItemButton(html, 'Potion (0)').disabled).toBe(true);
  });

  it('toasts only combat log lines that are new since the last render', () => {
    const book = practiceBook(source, 'rat');
    const start = newGame(book, 1);
    const ended = combatAction(book, start, { kind: 'attack' }, 'max');
    const startLog = start.combat!.log;
    const endLog = ended.scene.combatLog!;
    expect(logText(newCombatLines(undefined, startLog))).toEqual(['Giant rat blocks your path.']);
    expect(newCombatLines(startLog, startLog)).toEqual([]);
    expect(newCombatLines(startLog, endLog)).toEqual(endLog.slice(1));
    expect(newCombatLines(endLog, [...endLog])).toEqual([]);
    expect(newCombatLines(endLog, startLog)).toEqual(startLog);
    expect(newCombatLines(endLog, undefined)).toEqual([]);
  });

  it('turns combat log lines into on-screen battle events in order', () => {
    expect(
      combatEvents([
        { key: 'log.blocks', params: { names: ['Giant rat'], count: 1 } },
        { round: 1, key: 'log.playerMiss', params: { hit: 4, defense: 13 } },
        { round: 1, key: 'log.enemyHit', params: { name: rat, hit: 15, defense: 13, damage: 4 } },
        { round: 2, key: 'log.defended' },
        { round: 2, key: 'log.enemyMiss', params: { name: rat, hit: 3, defense: 18 } },
        { round: 3, key: 'log.itemHealed', params: { item: 'Potion', amount: 4 } },
        { round: 3, key: 'log.enemyMiss', params: { name: rat, hit: 9, defense: 13 } },
        { round: 4, key: 'log.fleeFailed', params: { roll: 2, dc: 12 } },
        { round: 4, key: 'log.enemyMiss', params: { name: rat, hit: 9, defense: 13 } },
        { round: 5, key: 'log.playerHit', params: { hit: 18, defense: 13, damage: 7 } },
        { round: 5, key: 'log.enemyDefeated', params: { name: rat } },
        { round: 5, key: 'log.gainedXp', params: { xp: 10 } },
      ]),
    ).toEqual([
      { kind: 'player-miss' },
      { kind: 'player-hit', amount: 4 },
      { kind: 'defend' },
      { kind: 'dodge' },
      { kind: 'heal', amount: 4 },
      { kind: 'dodge' },
      { kind: 'flee-failed' },
      { kind: 'dodge' },
      { kind: 'enemy-hit', amount: 7 },
      { kind: 'victory', xp: 10 },
    ]);
    expect(combatEvents([escaped])).toEqual([{ kind: 'fled' }]);
    expect(combatEvents([{ round: 2, key: 'log.playerDefeated' }])).toEqual([{ kind: 'defeat' }]);
    expect(
      combatEvents([
        { round: 3, key: 'log.enemyRetreated', params: { name: 'Goblin' } },
        { round: 3, key: 'log.gainedXp', params: { xp: 5 } },
      ]),
    ).toEqual([
      { kind: 'enemy-ability', ability: 'flee' },
      { kind: 'victory', retreat: true, xp: 5 },
    ]);
    expect(combatEvents(['Round 1: Flee 19 vs 12: escaped.'])).toEqual([]);
  });

  it('only emits group victory at the end of the encounter', () => {
    const knockedOut: CombatLogEntry = {
      round: 1,
      target: 0,
      targetName: 'Giant rat 1',
      key: 'log.enemyDefeated',
      params: { name: 'Giant rat 1' },
    };
    const gained: CombatLogEntry = { round: 1, key: 'log.gainedXp', params: { xp: 10 } };
    expect(combatEvents([knockedOut, gained])).toEqual([]);
    expect(combatEvents([knockedOut, { round: 1, key: 'log.playerDefeated' }])).toEqual([
      { kind: 'defeat' },
    ]);
    expect(combatEvents([knockedOut, escaped])).toEqual([{ kind: 'fled' }]);
    expect(
      combatEvents([
        knockedOut,
        gained,
        {
          round: 1,
          target: 1,
          targetName: 'Giant rat 2',
          key: 'log.enemyRetreatedOthersRemain',
          params: { name: 'Giant rat 2' },
        },
        { round: 1, key: 'log.allDefeatedOrRetreated' },
      ]),
    ).toEqual([
      { kind: 'enemy-ability', ability: 'flee' },
      { kind: 'enemy-retreat', target: 1 },
      { kind: 'victory', group: true, xp: 10 },
    ]);
  });

  it('shows the XP of the whole fight after a group win over several turns', () => {
    const [enemy] = source.enemies;
    const book = practiceBook(
      source,
      enemy.id,
      { ...enemy, hp: 1, damage: 1 },
      { companions: [{ ...enemy, id: 'companion', name: 'Rat king', hp: 1, damage: 1, xp: 25 }] },
    );
    const start = newGame(book, 1);
    const first = combatAction(book, start, { kind: 'attack', target: 0 }, 'max');
    const won = combatAction(book, first, { kind: 'attack', target: 1 }, 'max');
    expect(won.combat).toBeUndefined();
    expect(won.xp - start.xp).toBe(35);
    const log = won.scene.combatLog;
    expect(combatEvents(newCombatLines(first.combat?.log, log), log).at(-1)).toEqual({
      kind: 'victory',
      group: true,
      xp: 35,
    });

    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    document.documentElement.dataset.reducedMotion = 'false';
    const root = createRoot(document.createElement('div'));
    try {
      act(() => root.render(<CombatFeedback state={first} />));
      act(() => root.render(<CombatFeedback state={won} />));
      expect(document.querySelector('.combat-fx-xp')?.textContent).toBe('+35 XP');
    } finally {
      act(() => root.unmount());
      delete document.documentElement.dataset.reducedMotion;
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it.each(['loss', 'solo retreat', 'group retreat'] as const)(
    'preserves surviving enemy HP in the finale after %s',
    (outcome) => {
      const rat = source.enemies[0];
      const runner = {
        ...rat,
        hp: 20,
        damage: 0,
        abilities: [{ kind: 'flee' as const, below: 0.9 }],
      };
      const solo = outcome === 'solo retreat';
      const first = solo ? runner : { ...rat, hp: 1 };
      const companion = outcome === 'loss' ? { ...rat, hp: 20 } : runner;
      const book = practiceBook(source, first.id, first, {
        companions: solo ? [] : [{ ...companion, id: 'companion' }],
      });
      const start = newGame(book, 1);
      const before =
        outcome === 'group retreat'
          ? combatAction(book, start, { kind: 'attack', target: 0 }, 'max')
          : start;
      const after = combatAction(
        book,
        before,
        { kind: 'attack', target: outcome === 'group retreat' ? 1 : 0 },
        'max',
      );
      expect(after.scene.passageId).toBe(outcome === 'loss' ? 'defeat' : 'victory');
      if (outcome === 'group retreat')
        expect(logText(after.scene.combatLog).at(-1)).toContain(
          'All enemies defeated or retreated.',
        );

      function Finale({ state }: { state: GameState }) {
        const combat = useCombatFinale(book, state)?.state.combat;
        const survivor = solo ? combat : combat?.additionalEnemies?.[0];
        return <output>{survivor?.hp}</output>;
      }

      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
      const container = document.createElement('div');
      const root = createRoot(container);
      try {
        act(() => root.render(<Finale state={before} />));
        act(() => root.render(<Finale state={after} />));
        const hp = Number(container.textContent);
        expect(hp).toBeGreaterThan(0);
        if (outcome === 'loss') expect(hp).toBe(20);
        else expect(hp).toBeLessThan(20);
      } finally {
        act(() => root.unmount());
        vi.unstubAllGlobals();
      }
    },
  );

  it('marks critical hits and fumbles from real combat rounds', () => {
    const book = practiceBook(source, 'rat');
    const start = newGame(book, 1);
    const crit = combatAction(book, start, { kind: 'defend' }, 'max');
    const fumble = combatAction(book, start, { kind: 'attack' }, 'min');
    expect(
      combatEvents(
        newCombatLines(start.combat!.log, crit.combat?.log ?? crit.scene.combatLog),
      ).slice(0, 2),
    ).toEqual([
      { kind: 'defend' },
      { kind: 'player-hit', amount: expect.any(Number), critical: true },
    ]);
    expect(combatEvents(newCombatLines(start.combat!.log, fumble.combat!.log))).toEqual([
      { kind: 'player-miss', fumble: true },
      { kind: 'dodge', fumble: true },
    ]);
    expect(
      combatEvents([
        { round: 1, key: 'log.playerCritical', params: { hit: 22, defense: 13, damage: 9 } },
      ])[0],
    ).toEqual({
      kind: 'enemy-hit',
      amount: 9,
      critical: true,
    });
  });
});
