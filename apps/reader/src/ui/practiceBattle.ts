import type { BookDef, Passage } from '@litrpg-cyoa/engine';

export const STOCK_CHARACTER: BookDef = {
  slug: 'stock-practice',
  title: 'Stock bestiary',
  author: '',
  description: '',
  cover: { emoji: '', color: '' },
  version: '1',
  start: 'arena',
  player: { name: 'Adventurer' },
  stats: [
    { id: 'hp', name: 'Health', default: 10, min: 0, max: 10 },
    { id: 'str', name: 'Strength', default: 2 },
    { id: 'dex', name: 'Dexterity', default: 3 },
  ],
  items: [{ id: 'potion', name: 'Healing potion', heal: 4 }],
  inventory: { potion: 1 },
  enemies: [],
  flags: {},
  triggers: [],
  passages: {},
};

export function practiceBook(
  source: BookDef,
  enemyId: string,
  opponent?: BookDef['enemies'][number],
): BookDef {
  const enemy = opponent ?? source.enemies.find((entry) => entry.id === enemyId);
  if (enemy?.id !== enemyId) throw new Error(`Unknown practice enemy '${enemyId}'`);

  const ending = (id: string): Passage => ({ id, body: [], file: 'battler', line: 1 });
  // Use real combat entry and outcome rules, without running any story passages or triggers.
  return {
    ...source,
    enemies: [enemy],
    start: 'arena',
    triggers: [],
    endings: [],
    journal: undefined,
    passages: {
      arena: {
        id: 'arena',
        file: 'battler',
        line: 1,
        body: [
          {
            kind: 'combat',
            combat: { enemy: enemyId, victory: 'victory', defeat: 'defeat', flee: 'fled' },
          },
        ],
      },
      victory: ending('victory'),
      defeat: ending('defeat'),
      fled: ending('fled'),
    },
  };
}
