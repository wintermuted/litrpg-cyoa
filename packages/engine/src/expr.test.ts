import { describe, expect, it } from 'vitest';
import { evaluate, ExprError, parseExpr, type EvalContext } from './expr';
import { EngineError, type EngineMessage } from './messages';
import { createRng } from './rng';

const ctx = (): EvalContext => ({
  book: {
    items: [
      { id: 'gold', name: 'Gold' },
      { id: 'lockpick', name: 'Lockpick' },
    ],
  },
  state: {
    stats: { dex: 3, hp: 7 },
    flags: { met_guard: true, mood: 'grim' },
    inventory: { gold: 5 },
    visited: { start: 1 },
    player: { name: 'Wren' },
  },
});

const run = (src: string, c = ctx()) => evaluate(parseExpr(src), c);

describe('expressions', () => {
  it('respects operator precedence and parentheses', () => {
    expect(run('1 + 2 * 3')).toBe(7);
    expect(run('(1 + 2) * 3')).toBe(9);
    expect(run('7 / 2')).toBe(3);
    expect(run('-dex + 10')).toBe(7);
  });

  it('resolves stats, flags, items and namespaced references', () => {
    expect(run('dex >= 3 && met_guard')).toBe(true);
    expect(run('gold == 5 and stat.hp > 6')).toBe(true);
    expect(run('flag.met_guard and not flag.unknown')).toBe(true);
    expect(run('player.name + " the bold"')).toBe('Wren the bold');
    expect(run('visited.start == 1 && visited(start)')).toBe(true);
    expect(run('mood == "grim"')).toBe(true);
  });

  it('supports has(), count(), min(), max() and abs()', () => {
    expect(run('has(gold, 5) && !has(lockpick)')).toBe(true);
    expect(run('count(gold) + max(1, 4) - min(2, 9) + abs(-1)')).toBe(8);
  });

  it('rolls dice within range and records each roll', () => {
    const c = { ...ctx(), rng: createRng(7), rolls: [] as never[] };
    for (let i = 0; i < 50; i++) {
      const v = evaluate(parseExpr('2d6'), c) as number;
      expect(v).toBeGreaterThanOrEqual(2);
      expect(v).toBeLessThanOrEqual(12);
    }
    expect(c.rolls).toHaveLength(50);
  });

  it('refuses to roll dice without an rng', () => {
    expect(() => run('1d20')).toThrow(/Dice/);
  });

  it('reports helpful syntax errors', () => {
    expect(() => parseExpr('hp = 3')).toThrow(/use '=='/);
    expect(() => parseExpr('launch(missiles)')).toThrow(/Unknown function 'launch'/);
    expect(() => parseExpr('dex >=')).toThrow(/Unexpected end/);
    expect(() => parseExpr('(dex')).toThrow(/Expected '\)'/);
  });

  it('gives each syntax error a key and values, located by expression and column', () => {
    const cases: [string, EngineMessage, number][] = [
      ['3d1', { key: 'expr.invalidDice', params: { dice: '3d1' } }, 1],
      ['"open', { key: 'expr.unterminatedString' }, 1],
      ['hp = 3', { key: 'expr.singleEquals' }, 4],
      ['dex # 2', { key: 'expr.unexpectedCharacter', params: { character: '#' } }, 5],
      ['(dex', { key: 'expr.expected', params: { token: ')' } }, 5],
      ['launch(missiles)', { key: 'expr.unknownFunction', params: { name: 'launch' } }, 1],
      ['dex >=', { key: 'expr.unexpectedEnd' }, 7],
      ['dex )', { key: 'expr.unexpectedToken' }, 5],
      [')', { key: 'expr.unexpectedToken' }, 1],
      ['  ', { key: 'expr.empty' }, 1],
    ];
    for (const [source, problem, column] of cases) {
      let error: unknown;
      try {
        parseExpr(source);
      } catch (cause) {
        error = cause;
      }
      expect(error, source).toBeInstanceOf(ExprError);
      expect((error as ExprError).engineMessage, source).toEqual({
        key: 'expr.at',
        params: { problem, source, column },
      });
    }
  });

  it('gives evaluation errors a key and values', () => {
    const fail = (thunk: () => unknown) => {
      try {
        thunk();
      } catch (cause) {
        return (cause as EngineError).engineMessage;
      }
    };
    expect(fail(() => run('1d20'))).toEqual({ key: 'expr.diceNotAllowed' });
    expect(fail(() => run('player.age'))).toEqual({
      key: 'expr.unknownReference',
      params: { name: 'player.age' },
    });
    expect(fail(() => evaluate({ kind: 'call', name: 'launch', args: [] }, ctx()))).toEqual({
      key: 'expr.unknownFunction',
      params: { name: 'launch' },
    });
    expect(
      fail(() =>
        evaluate(
          {
            kind: 'binary',
            op: '^' as never,
            left: { kind: 'num', value: 1 },
            right: { kind: 'num', value: 2 },
          },
          ctx(),
        ),
      ),
    ).toEqual({ key: 'expr.unknownOperator', params: { operator: '^' } });
  });
});
