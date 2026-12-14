import { describe, expect, it } from 'vitest';
import {
  checkSave,
  combatAction,
  compileBestiary,
  compileBook,
  createRng,
  formatEnemyDamage,
  newGame,
  scaleEnemy,
} from './index';

const yaml = `
enemies:
  goblin:
    name: Goblin
    hp: 8
    attack: 2
    defense: 11
    damage: 2
    fleeDc: 10
    growth: { hp: 3, attack: 1, defense: 1, damage: 2 }
`;
const { stockEnemies, errors } = compileBestiary(yaml);

function story(enemy: string, templates = stockEnemies) {
  return compileBook(
    'test',
    `title: Test\nstart: arena\nstats: { hp: { default: 20, min: 0, max: 20 } }\nenemies:\n  guard: ${enemy}`,
    [{ file: 'story.md', text: '## arena\n{combat: guard -> end | end}\n## end\nDone.' }],
    templates,
  );
}

describe('stock enemies', () => {
  it('resolves reusable level-1 stats and grows each configured stat without changing the template', () => {
    expect(errors).toEqual([]);
    const stock = stockEnemies[0];
    expect(scaleEnemy(stock, 1)).toMatchObject({
      hp: 8,
      attack: 2,
      defense: 11,
      damage: 2,
      fleeDc: 10,
    });
    expect(scaleEnemy(stock, 3)).toEqual({
      id: 'goblin',
      name: 'Goblin',
      level: 3,
      hp: 14,
      attack: 4,
      defense: 13,
      damage: 6,
      fleeDc: 10,
    });
    expect(scaleEnemy(stock, 1).hp).toBe(8);
  });

  it('uses the fixed authored level in combat, independently of player level', () => {
    const { book, errors: bookErrors } = story('{ stock: goblin, level: 3, name: Gate guard }');
    expect(bookErrors).toEqual([]);
    if (!book) throw new Error('Expected compiled book');
    const state = newGame(book, 1, undefined, (player) => {
      player.level = 8;
    });
    expect(state.combat?.hp).toBe(14);
    const next = combatAction(book, state, { kind: 'defend' }, 'max');
    const rng = createRng(state.rng, 'max');
    rng.int(1, 20);
    expect(next.rng).toBe(rng.seed);
    expect(next.stats.hp).toBe(8);
    expect(next.combat?.log.at(-1)).toContain(
      'Gate guard attack 24 vs 15: critical hit, dealt 12 damage',
    );
    expect(story('{ stock: goblin }').book?.enemies[0]).toMatchObject({ hp: 8, level: 1 });
    expect(story('{ hp: 5 }').book?.enemies[0]).not.toHaveProperty('level');
  });

  it('adds stock growth to the dice modifier without mutating the template', () => {
    const result = compileBestiary(yaml.replace('damage: 2\n', 'damage: 2d4-1\n'));
    expect(result.errors).toEqual([]);
    const stock = result.stockEnemies[0];
    expect(formatEnemyDamage(scaleEnemy(stock, 2).damage)).toBe('2d4+1');
    expect(formatEnemyDamage(scaleEnemy(stock, 1).damage)).toBe('2d4-1');
    expect(
      story('{ stock: goblin, level: 3 }', result.stockEnemies).book?.enemies[0].damage,
    ).toEqual({ count: 2, sides: 4, modifier: 3 });
  });

  it('rejects growth that would make the highest possible damage unsafe', () => {
    const result = compileBestiary(yaml.replace('damage: 2\n', 'damage: 1d8+9007199254740983\n'));
    expect(result.errors).toEqual([
      "Enemy 'goblin' damage exceeds the safe integer range at level 10",
    ]);
    expect(result.stockEnemies).toEqual([]);
  });

  it.each([
    ['{ stock: missing, level: 2 }', /unknown stock enemy/],
    ['{ stock: goblin, level: 11 }', /level must be/],
    ['{ stock: goblin, level: 1.5 }', /level must be/],
    ['{ stock: goblin, hp: 20 }', /does not support 'hp'/],
  ])('rejects invalid book references %s', (input, message) => {
    expect(story(input).errors.join('\n')).toMatch(message);
  });

  it.each([
    ['hp: -1', /growth.hp must be/],
    ['unknown: 1', /unknown growth stat/],
    ['hp: 9007199254740991', /exceeds the safe integer range/],
  ])('rejects invalid growth %s', (growth, message) => {
    const result = compileBestiary(
      `enemies:\n  goblin: { name: Goblin, hp: 8, growth: { ${growth} } }`,
    );
    expect(result.errors.join('\n')).toMatch(message);
    expect(result.stockEnemies).toEqual([]);
  });
});

describe('enemy damage dice', () => {
  it.each([
    ['0', /positive whole number or dice expression/],
    ['1.5', /positive whole number or dice expression/],
    ['1d8+1d4', /positive whole number or dice expression/],
    ['1d8+str', /positive whole number or dice expression/],
    ['0d8', /1 to 100 dice/],
    ['101d8', /1 to 100 dice/],
    ['1d1', /2 to 1000 sides/],
    ['1d1001', /2 to 1000 sides/],
    ['2d4-2', /must roll at least 1/],
    ['1d8+9007199254740984', /safe integer range/],
  ])('rejects invalid damage %s in inline and stock enemies', (damage, message) => {
    const inline = story(`{ hp: 8, damage: ${damage} }`);
    const stock = compileBestiary(yaml.replace('damage: 2\n', `damage: ${damage}\n`));
    expect(inline.book).toBeUndefined();
    expect(inline.errors.join('\n')).toMatch(message);
    expect(stock.stockEnemies).toEqual([]);
    expect(stock.errors.join('\n')).toMatch(message);
  });

  it('rolls only on a hit and persists exactly the seeded rolls across save and replay', () => {
    const { book } = story('{ hp: 8, attack: 14, damage: 2d4-1 }');
    if (!book) throw new Error('Expected compiled book');
    const action = { kind: 'defend' } as const;
    const state = newGame(book, 23);
    const rng = createRng(state.rng);
    const attack = rng.int(1, 20) + 14;
    const damage = rng.int(1, 4) + rng.int(1, 4) - 1;
    const next = combatAction(book, state, action);
    expect(next.stats.hp).toBe(20 - damage);
    expect(next.rng).toBe(rng.seed);
    expect(next.combat?.log.at(-1)).toBe(
      `Round 1: guard attack ${attack} vs 15: dealt ${damage} damage.`,
    );
    const restored = checkSave(book, JSON.parse(JSON.stringify(state)));
    if (!restored.ok) throw new Error(restored.reason);
    expect(combatAction(book, restored.state, action)).toEqual(next);
    // Forced 'min' is a fumble; forced 'max' crits and rolls 4d4-1.
    expect(combatAction(book, state, action, 'min').stats.hp).toBe(20);
    expect(combatAction(book, state, action, 'max').stats.hp).toBe(5);
    expect(combatAction(book, state, action, 3).stats.hp).toBe(15);
    expect(() => combatAction(book, state, action, 5)).toThrow('between 1 and 4');
    expect(state.stats.hp).toBe(20);

    const miss = story('{ hp: 8, damage: 2d4-1 }').book;
    if (!miss) throw new Error('Expected compiled book');
    const missState = newGame(miss, 23);
    const missRng = createRng(missState.rng);
    missRng.int(1, 20);
    const missed = combatAction(miss, missState, action, 5);
    expect(missed.stats.hp).toBe(20);
    expect(missed.rng).toBe(missRng.seed);
  });
});
