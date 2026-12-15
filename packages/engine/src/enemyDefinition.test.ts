import { expect, it } from 'vitest';
import {
  compileBestiary,
  compileBook,
  enemyDefinitionYaml,
  validateEnemyDefinition,
} from './index';

const enemy = {
  name: 'Frost rat',
  hp: 6,
  damage: '2d6-1',
  portrait: 'enemies/rat.webp',
  abilities: [{ kind: 'inflict', status: 'poison', chance: 0.25, rounds: 2, amount: 1 }],
  weak: ['fire'],
  resist: ['frost'],
};

function compileStory(snippet: string) {
  return compileBook(
    'test',
    `title: Test
start: start
stats:
  hp: { default: 10, min: 0, max: 10 }
leveling: { thresholds: [0, 10], pointsPerLevel: 1 }
${snippet}`,
    [
      {
        file: 'story.md',
        text: '## start\n{combat: rat -> win | loss}\n## win\nWon.\n## loss\nLost.',
      },
    ],
  );
}

it('round-trips an exported inline enemy with XP and a stock template with growth', () => {
  const story = { ...enemy, xp: 3 };
  const stock = { ...enemy, growth: { hp: 4, damage: 2 } };
  const compiledStory = compileStory(enemyDefinitionYaml('rat', story));
  const compiledStock = compileBestiary(enemyDefinitionYaml('rat', stock));
  expect(compiledStory.errors).toEqual([]);
  expect(compiledStory.book?.enemies).toEqual([
    validateEnemyDefinition('rat', story, 'story').enemy,
  ]);
  expect(compiledStock.errors).toEqual([]);
  expect(compiledStock.stockEnemies).toEqual([
    validateEnemyDefinition('rat', stock, 'stock').enemy,
  ]);
});

it('reports the same damage, ability and affinity errors as the authoring compilers', () => {
  const invalid = {
    ...enemy,
    damage: '1d6-1',
    immune: ['fire'],
    abilities: [{ kind: 'heavy', every: 1, damageBonus: 0 }],
  };
  const yaml = enemyDefinitionYaml('rat', invalid);
  const { errors } = validateEnemyDefinition('rat', invalid, 'story');
  expect(errors).toEqual([
    expect.stringContaining('every'),
    expect.stringContaining('damageBonus'),
    expect.stringContaining('more than one'),
    expect.stringContaining('must roll at least 1'),
  ]);
  expect(compileStory(yaml).errors).toEqual(errors.map((error) => `test/book.yaml: ${error}`));
  expect(compileBestiary(yaml).errors).toEqual(errors);
  const growth = { ...enemy, growth: { hp: Number.MAX_SAFE_INTEGER } };
  expect(validateEnemyDefinition('rat', growth, 'stock')).toEqual({
    errors: compileBestiary(enemyDefinitionYaml('rat', growth)).errors,
  });
  expect(validateEnemyDefinition('rat', growth, 'stock').errors[0]).toContain('safe integer');
});
