import { describe, expect, it } from 'vitest';
import { combatAction, compileBestiary, compileBook, newGame, scaleEnemy } from './index';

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

function story(enemy: string) {
  return compileBook(
    'test',
    `title: Test\nstart: arena\nstats: { hp: { default: 20, min: 0, max: 20 } }\nenemies:\n  guard: ${enemy}`,
    [{ file: 'story.md', text: '## arena\n{combat: guard -> end | end}\n## end\nDone.' }],
    stockEnemies,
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
    expect(next.stats.hp).toBe(14);
    expect(next.combat?.log.at(-1)).toContain('Gate guard attack 24 vs 15: dealt 6 damage');
    expect(story('{ stock: goblin }').book?.enemies[0]).toMatchObject({ hp: 8, level: 1 });
    expect(story('{ hp: 5 }').book?.enemies[0]).not.toHaveProperty('level');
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
