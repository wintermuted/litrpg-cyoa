import { readFileSync } from 'node:fs';
import {
  choose,
  combatAction,
  combatItemUnavailableReason,
  compileBestiary,
  consumeItem,
  newGame,
  rollCheck,
  trade,
  type BookDef,
  type CombatAction,
  type GameState,
} from '@litrpg-cyoa/engine';
import { describe, expect, it } from 'vitest';
import { DELVE_FLOORS, DELVE_HEALTH, delveDepth, generateDelve, parseDelveSeed } from './delve';
import { DELVE_STORAGE_KEY, delveSummary, loadDelve, recordDelve, saveDelve } from './delveStorage';

const bestiary = compileBestiary(
  readFileSync(new URL('../../../../books/bestiary.yaml', import.meta.url), 'utf8'),
);
if (bestiary.errors.length) throw new Error(bestiary.errors.join('\n'));
const stock = bestiary.stockEnemies;
const records = { runs: 0, cleared: 0, best: null };
const findChoice = (state: GameState, target: string) => {
  const choice = state.scene.choices.find((entry) => entry.target === target);
  if (!choice) throw new Error(`Missing choice for ${target}`);
  return choice.id;
};

function findGuardianVictory(book: BookDef, initial: GameState): GameState | undefined {
  let candidates = [initial];
  for (let round = 0; round < 20 && candidates.length; round++) {
    const ongoing: GameState[] = [];
    for (const state of candidates) {
      const actions: CombatAction[] = [{ kind: 'attack' }, { kind: 'defend' }];
      for (const item of book.items) {
        if (!combatItemUnavailableReason(item, state))
          actions.push({ kind: 'item', item: item.id });
      }
      for (const action of actions) {
        const next = combatAction(book, state, action);
        if (next.scene.passageId === 'cleared') return next;
        if (next.combat) ongoing.push(next);
      }
    }
    // Keep promising paths without exhaustively enumerating combat action sequences.
    candidates = ongoing
      .sort((a, b) => (a.combat?.hp ?? 0) - (b.combat?.hp ?? 0) || b.stats.hp - a.stats.hp)
      .slice(0, 16);
  }
}

describe('Delve', () => {
  it('creates a repeatable, seed-dependent layout with increasing opponent levels', () => {
    const book = generateDelve(stock, 42);
    expect(generateDelve(stock, 42)).toEqual(book);
    expect(generateDelve(stock, 43).passages).not.toEqual(book.passages);
    expect(book.enemies.map((enemy) => enemy.level)).toEqual([1, 2, 3, 4, 5]);
    expect(book.enemies.at(-1)?.name).toContain('guardian');
    expect(parseDelveSeed('0')).toBe(0);
    expect(parseDelveSeed('4294967295')).toBe(4294967295);
    expect(parseDelveSeed('4294967296')).toBeUndefined();
    expect(parseDelveSeed('')).toBeUndefined();
  });

  it('simulates a route through every floor and clears sampled seeds using legal moves', () => {
    for (const seed of [0, ...Array.from({ length: 64 }, (_, i) => i + 1), 0xffffffff]) {
      const book = generateDelve(stock, seed);
      let state = newGame(book, seed);
      for (let floor = 1; floor < DELVE_FLOORS; floor++) {
        expect(delveDepth(state)).toBe(floor);
        expect(state.scene.choices).toHaveLength(2);
        state = choose(book, state, findChoice(state, `floor_${floor}_room`));
        if (state.scene.shop) state = trade(book, state, 'buy', 'potion');
        state = choose(book, state, findChoice(state, `floor_${floor + 1}`));
      }
      expect(state.scene.choices).toHaveLength(2);
      state = choose(book, state, findChoice(state, 'guardian_rest'));
      expect(state.stats.hp).toBe(DELVE_HEALTH);
      state = choose(book, state, findChoice(state, 'guardian'));
      const victory = findGuardianVictory(book, state);
      if (!victory) throw new Error(`No winning path found for seed ${seed}`);
      expect(delveSummary(victory, seed)).toEqual({
        seed,
        depth: 5,
        enemies: 1,
        gold: 18,
        cleared: true,
      });
    }
  });

  it('handles both check outcomes, including defeat when the trap costs the last HP', () => {
    const book = generateDelve(stock, 19);
    const trap = Object.values(book.passages).find((passage) =>
      passage.body.some((node) => node.kind === 'check'),
    );
    if (!trap) throw new Error('No coffer found');
    const start = { ...book, start: trap.id };
    const room = newGame(start, 19, undefined, (initial) => {
      initial.stats.hp = 3;
    });
    const check = room.scene.checks[0];
    const success = rollCheck(start, room, check.id, 'max');
    expect(success.stats.gold_found).toBe(9);
    expect(success.scene.choices).toEqual(room.scene.choices);
    expect(rollCheck(start, room, check.id, 'min').scene.passageId).toBe('defeat');
    expect(rollCheck(start, newGame(start, 19), check.id, 'min').stats.hp).toBe(DELVE_HEALTH - 3);
  });

  it('resumes mid-fight with the same inventory, health and next roll', () => {
    const seed = 42;
    const book = generateDelve(stock, seed);
    const initial = newGame(book, seed, undefined, (state) => {
      state.stats.hp -= 4;
    });
    const healed = consumeItem(book, initial, 'potion');
    const fight = choose(book, healed, findChoice(healed, 'floor_1_fight'));
    const state = combatAction(book, fight, { kind: 'defend' });
    let raw: string | null = null;
    const storage = {
      setItem(key: string, value: string) {
        expect(key).toBe(DELVE_STORAGE_KEY);
        raw = value;
      },
      getItem() {
        return raw;
      },
    };
    expect(saveDelve(state, records, () => storage)).toBeUndefined();
    const loaded = loadDelve(stock, () => storage);
    if (!loaded.run) throw new Error(loaded.error ?? 'No saved run');
    expect(loaded.run.state).toMatchObject({
      scene: state.scene,
      stats: state.stats,
      inventory: { ...state.inventory, potion: 0 },
      combat: state.combat,
      rng: state.rng,
    });
    expect(combatAction(loaded.run.book, loaded.run.state, { kind: 'attack' })).toEqual(
      combatAction(book, state, { kind: 'attack' }),
    );
  });

  it('keeps finished totals on reload and ranks wins above defeats', () => {
    const book = generateDelve(stock, 2);
    const start = newGame(book, 2, undefined, (state) => {
      state.stats.hp = 0;
    });
    const defeat = delveSummary(start, 2);
    expect(start.scene.passageId).toBe('defeat');
    const afterLoss = recordDelve(records, defeat);
    const win = { seed: 1, depth: 5, enemies: 1, gold: 18, cleared: true };
    const afterWin = recordDelve(afterLoss, win);
    const final = recordDelve(afterWin, { ...defeat, depth: 5, enemies: 4, gold: 30 });
    const raw = JSON.stringify({ state: start, records: final });
    expect(loadDelve(stock, () => ({ getItem: () => raw }))).toMatchObject({
      run: { state: { scene: { passageId: 'defeat' } } },
      records: { runs: 3, cleared: 1, best: win },
    });
  });
});
