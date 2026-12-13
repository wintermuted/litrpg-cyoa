import { describe, expect, it } from 'vitest';
import { checkSave, choose, combatAction, newGame, rollCheck } from './engine';
import { combatBook, COMBAT_YAML, COMBAT_MD, testBook } from './testFixtures';
import type { GameState } from './types';

const book = testBook();
const choiceId = (s: GameState, text: string) => {
  const c = s.scene.choices.find((x) => x.text === text);
  if (!c) throw new Error(`No choice "${text}"`);
  return c.id;
};
const checkId = (s: GameState, label: string) => s.scene.checks.find((c) => c.label === label)!.id;

describe('engine', () => {
  it('starts a game, applying effects in order and evaluating choices', () => {
    const s = newGame(book, 1);
    expect(s.scene.passageId).toBe('start');
    expect(s.scene.markdown).toContain('You have 2 gold.');
    expect(s.inventory).toEqual({ gold: 2, key: 1 });
    expect(s.scene.choices.map((c) => [c.text, c.locked])).toEqual([
      ['Open the door', false],
      ['Buy a sword', true],
      ['Get hurt', false],
    ]);
    expect(s.scene.choices[1].requirement).toBe('gold >= 5');
  });

  describe('combat', () => {
    const book = combatBook();
    it('starts combat and blocks passage actions', () => {
      const state = newGame(book, 1);
      expect(state.combat).toMatchObject({ enemy: 'goblin', hp: 20, round: 0 });
      expect(state.scene.ending).toBe(false);
      expect(() => choose(book, state, 0)).toThrow(/Finish combat/);
      expect(() => rollCheck(book, state, 0)).toThrow(/Finish combat/);
    });

    it('persists rounds and RNG without replaying effects, and leaves undo snapshots untouched', () => {
      const initial = newGame(book, 42);
      const snapshot = structuredClone(initial);
      const next = combatAction(book, initial, { kind: 'attack' });
      expect(initial).toEqual(snapshot);
      expect(next.combat!.round).toBe(1);
      expect(next.inventory.potion).toBe(2);
      expect(next.rng).not.toBe(initial.rng);
      const loaded = checkSave(book, JSON.parse(JSON.stringify(next)));
      expect(loaded).toEqual({ ok: true, state: next });
      if (!loaded.ok) throw new Error(loaded.reason);
      expect(combatAction(book, loaded.state, { kind: 'defend' })).toEqual(combatAction(book, next, { kind: 'defend' }));
      expect(combatAction(book, snapshot, { kind: 'attack' })).toEqual(next);
    });

    it('heals with a consumable, clamps health and rejects unavailable items', () => {
      const state = newGame(book, 1);
      state.stats.hp = 9;
      const next = combatAction(book, state, { kind: 'item', item: 'potion' });
      expect(next.inventory.potion).toBe(1);
      expect(next.combat!.log.join('\n')).toContain('restored 1 health');
      expect(() => combatAction(book, state, { kind: 'item', item: 'gold' })).toThrow(/not available/);
      state.inventory.potion = 0;
      expect(() => combatAction(book, state, { kind: 'item', item: 'potion' })).toThrow(/not available/);
    });

    it('routes victory without retaliation and preserves the outcome log', () => {
      const easy = combatBook(COMBAT_YAML.replace('hp: 20', 'hp: 1').replace('defense: 10', 'defense: 0'));
      const next = combatAction(easy, newGame(easy, 1), { kind: 'attack' });
      expect(next.scene.passageId).toBe('win');
      expect(next.combat).toBeUndefined();
      expect(next.stats.hp).toBe(10);
      expect(next.scene.combatLog!.at(-1)).toContain('Defeated Goblin');
    });

    it('routes defeat and resolves failed and successful fleeing', () => {
      const deadly = combatBook(COMBAT_YAML.replace('attack: 0', 'attack: 100').replace('damage: 2', 'damage: 20').replace('fleeDc: 10', 'fleeDc: 100'));
      const defeated = combatAction(deadly, newGame(deadly, 1), { kind: 'flee' });
      expect(defeated.scene.passageId).toBe('lose');
      expect(defeated.stats.hp).toBe(0);
      expect(defeated.scene.combatLog!.join('\n')).toContain('failed');
      const easy = combatBook(COMBAT_YAML.replace('fleeDc: 10', 'fleeDc: 0'));
      expect(combatAction(easy, newGame(easy, 1), { kind: 'flee' }).scene.passageId).toBe('escape');
      const trapped = combatBook(COMBAT_YAML, COMBAT_MD.replace(' | escape}', '}'));
      expect(() => combatAction(trapped, newGame(trapped, 1), { kind: 'flee' })).toThrow(/cannot flee/);
    });

    it('defending raises defense for only that round', () => {
      const state = newGame(book, 10);
      const defend = combatAction(book, state, { kind: 'defend' });
      expect(defend.combat!.log.join('\n')).toContain('vs 18');
      const item = combatAction(book, defend, { kind: 'item', item: 'potion' });
      expect(item.combat!.log.at(-1)).toContain('vs 13');
    });

    it('rejects damaged combat saves and accepts noncombat legacy saves', () => {
      const state = newGame(book, 1);
      for (const patch of [{ hp: 0 }, { hp: NaN }, { enemy: 'missing' }, { victory: 'escape' }, { round: -1 }, { log: [42] }]) {
        expect(checkSave(book, { ...state, combat: { ...state.combat, ...patch } })).toMatchObject({ ok: false });
      }
      expect(checkSave(book, { ...state, combat: null })).toMatchObject({ ok: false });
      expect(checkSave(book, { ...state, scene: { ...state.scene, passageId: undefined } })).toMatchObject({ ok: false });
      expect(checkSave(book, { ...state, combat: { ...state.combat, hp: 16.5 } })).toMatchObject({ ok: true, state: { combat: { hp: 16.5 } } });
      const legacy = newGame(testBook(), 1);
      expect(checkSave(testBook(), legacy)).toMatchObject({ ok: true });
    });

    it('migrates mid-fight saves after a book update', () => {
      const old = { ...newGame(book, 1), bookVersion: 'old' };
      const saved = { ...old, combat: { ...old.combat!, victory: 'escape', flee: undefined, hp: 20 } };
      const weaker = combatBook(COMBAT_YAML.replace('hp: 20', 'hp: 12'));
      const loaded = checkSave(weaker, saved);
      expect(loaded).toMatchObject({ ok: true, warning: expect.any(String), state: { combat: { victory: 'win', flee: 'escape', hp: 12 } } });
      expect(checkSave(book, { ...saved, bookVersion: book.version })).toMatchObject({ ok: false });
    });

    it('clears a prior check result once combat rounds begin', () => {
      const state = { ...newGame(book, 1), scene: { ...newGame(book, 1).scene, lastRoll: { label: 'x', source: 'x', rolls: [], success: true } } };
      expect(combatAction(book, state, { kind: 'defend' }).scene.lastRoll).toBeUndefined();
    });

    it('honors conditional encounters and prevents zero-health defeat loops', () => {
      const conditional = combatBook(COMBAT_YAML, COMBAT_MD.replace('{combat: goblin -> win | lose | escape}', '{if: hp < 5}{combat: goblin -> win | lose | escape}{/if}'));
      expect(newGame(conditional, 1).combat).toBeUndefined();
      const loop = combatBook(COMBAT_YAML.replace('default: 10', 'default: 0'), COMBAT_MD.replace('win | lose | escape}', 'win | fight | escape}'));
      expect(() => newGame(loop, 1)).toThrow(/defeat passages form a loop/);
    });
  });

  it('follows choices, sets flags and renders conditional text', () => {
    const door = choose(book, newGame(book, 1), 0);
    expect(door.flags.opened).toBe(true);
    expect(door.scene.markdown).toBe('Opened.');
    const back = choose(book, door, choiceId(door, 'Back'));
    expect(back.scene.choices.some((c) => c.text === 'Secret path')).toBe(true);
    expect(back.visited.start).toBe(2);
  });

  it('refuses locked choices', () => {
    const s = newGame(book, 1);
    expect(() => choose(book, s, choiceId(s, 'Buy a sword'))).toThrow(/locked/);
  });

  it('rolls checks and branches on the result', () => {
    const s = newGame(book, 1);
    const won = rollCheck(book, s, checkId(s, 'Leap the gap'));
    expect(won.scene.passageId).toBe('win');
    expect(won.scene.lastRoll).toMatchObject({ success: true, op: '>=', right: 4 });
    expect(won.scene.lastRoll!.rolls).toHaveLength(1);
    expect(won.scene.lastRoll!.left).toBe(3 + won.scene.lastRoll!.rolls[0].total);
    expect(won.scene.ending).toBe(true);
    expect(rollCheck(book, s, checkId(s, 'Impossible')).scene.passageId).toBe('lose');
  });

  it('is deterministic for a given seed', () => {
    const a = rollCheck(book, newGame(book, 99), 0).scene.lastRoll;
    const b = rollCheck(book, newGame(book, 99), 0).scene.lastRoll;
    expect(a).toEqual(b);
  });

  it('clamps stats and fires triggers', () => {
    const s = newGame(book, 1);
    const hurt = choose(book, s, choiceId(s, 'Get hurt'));
    expect(hurt.stats.hp).toBe(0);
    expect(hurt.scene.passageId).toBe('dead');
    expect(hurt.scene.ending).toBe(true);
  });

  it('round-trips saves and rejects incompatible ones', () => {
    const s = choose(book, newGame(book, 1), 0);
    const loaded = checkSave(book, JSON.parse(JSON.stringify(s)));
    expect(loaded).toEqual({ ok: true, state: s });
    expect(checkSave(book, { ...s, bookSlug: 'other' })).toMatchObject({ ok: false });
    expect(checkSave(book, { ...s, scene: { ...s.scene, passageId: 'gone' } })).toMatchObject({ ok: false });
    expect(checkSave(book, 'nonsense')).toMatchObject({ ok: false });
    expect(checkSave(book, { ...s, bookVersion: 'old' })).toMatchObject({ ok: true, warning: expect.any(String) });
  });
});
