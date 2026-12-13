import { describe, expect, it } from 'vitest';
import { checkSave, choose, newGame, rollCheck } from './engine';
import { testBook } from './testFixtures';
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
