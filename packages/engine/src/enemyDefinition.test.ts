import { expect, it } from 'vitest';
import {
  compileBestiary,
  compileBook,
  enemyDefinitionYaml,
  validateEnemyDefinition,
} from './index';
import { ENEMY_DEFINITION_PROBLEMS } from './testFixtures';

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
  expect(errors.map(({ key, params }) => [key, params?.field ?? params?.value])).toEqual([
    ['compile.enemy.abilityWholeNumber', 'abilities[0].every'],
    ['compile.enemy.abilityWholeNumber', 'abilities[0].damageBonus'],
    ['compile.enemy.affinityRepeated', 'fire'],
    ['compile.enemy.damageMinimum', undefined],
  ]);
  const messages = errors.map(({ message }) => message);
  expect(compileStory(yaml).errors).toEqual(
    messages.map((message) => `test/book.yaml: ${message}`),
  );
  expect(compileBestiary(yaml).errors).toEqual(messages);
  const growth = { ...enemy, growth: { hp: Number.MAX_SAFE_INTEGER } };
  const { errors: growthErrors } = validateEnemyDefinition('rat', growth, 'stock');
  expect(growthErrors.map(({ message }) => message)).toEqual(
    compileBestiary(enemyDefinitionYaml('rat', growth)).errors,
  );
  expect(growthErrors[0]?.message).toContain('safe integer');
});

it('reports each problem as a message key, with its values as data and its English text', () => {
  for (const { format, id, def, problem } of ENEMY_DEFINITION_PROBLEMS) {
    const result =
      format === 'story'
        ? validateEnemyDefinition(id, def, 'story')
        : validateEnemyDefinition(id, def, 'stock');
    expect(result).toEqual({ errors: [problem] });
  }
});
