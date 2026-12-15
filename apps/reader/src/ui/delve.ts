import {
  createRng,
  parseExpr,
  scaleEnemy,
  type BookDef,
  type Effect,
  type EnemyDef,
  type GameState,
  type StockEnemy,
  type StoryNode,
} from '@litrpg-cyoa/engine';
import { STOCK_CHARACTER } from './practiceBattle';

export const DELVE_FLOORS = 5;
export const DELVE_HEALTH = 28;
const DELVE_VERSION = '1';

export const delveSeedLink = (seed: number) => `#/delve?seed=${seed}`;

export function parseDelveSeed(raw: string): number | undefined {
  if (!/^\d+$/.test(raw)) return undefined;
  const seed = Number(raw);
  return seed === seed >>> 0 ? seed : undefined;
}

const floorId = (floor: number) => `floor_${floor}`;
const text = (value: string): StoryNode => ({ kind: 'text', text: value });
const choice = (label: string, target: string): StoryNode => ({
  kind: 'choice',
  choice: { text: label, target },
});
const amount = (value: number): Extract<Effect, { kind: 'give' }>['amount'] => ({
  kind: 'num',
  value,
});
const give = (item: string, count: number): StoryNode => ({
  kind: 'effect',
  effect: { kind: 'give', item, amount: amount(count) },
});
const addStat = (stat: string, delta: number): StoryNode => ({
  kind: 'effect',
  effect: { kind: 'stat', stat, op: '+', amount: amount(delta) },
});
const gold = (count: number) => [give('gold', count), addStat('gold_found', count)];

const rest = {
  label: 'Rest at a campfire',
  body: [text('You tend your wounds by the fire and recover up to 10 HP.'), addStat('hp', 10)],
};
const merchant = {
  label: 'Visit the travelling merchant',
  body: [
    text('A travelling merchant has stocked a small stall.'),
    { kind: 'shop', merchant: 'supplies' } satisfies StoryNode,
  ],
};
const quietRooms = [
  {
    label: 'Open a supply cache',
    body: [text('The cache holds 6 gold and a healing potion.'), ...gold(6), give('potion', 1)],
  },
  rest,
  merchant,
  {
    label: 'Investigate a trapped coffer',
    body: [
      text('You can try to disarm the coffer for 9 gold, but the trap can deal 3 damage.'),
      {
        kind: 'check',
        check: {
          label: 'Disarm the trap',
          source: '1d20 + dex >= 12',
          expr: parseExpr('1d20 + dex >= 12'),
          success: 'trap_success',
          failure: 'trap_failure',
        },
      } satisfies StoryNode,
    ],
  },
];

export function generateDelve(stock: readonly StockEnemy[], seed: number): BookDef {
  if (!stock.length) throw new Error('Delve requires at least one stock enemy.');
  const rng = createRng(seed);
  const pool = [...quietRooms];
  const passages: BookDef['passages'] = {};
  const enemies: EnemyDef[] = [];
  const addPassage = (id: string, body: StoryNode[]) => {
    passages[id] = { id, body, file: 'delve', line: 1 };
  };
  const fight = (id: string, floor: number, boss = false) => {
    const stockEnemy = stock[rng.int(0, stock.length - 1)];
    const scaled = scaleEnemy(stockEnemy, floor);
    const enemy = {
      ...scaled,
      id,
      name: boss ? `${scaled.name}, the depths guardian` : scaled.name,
      hp: scaled.hp + (boss ? 4 : 0),
    };
    enemies.push(enemy);
    const victory = boss ? 'cleared' : `${id}_victory`;
    addPassage(id, [{ kind: 'combat', combat: { enemy: id, victory, defeat: 'defeat' } }]);
    const reward = boss ? 12 : 3 + floor;
    addPassage(victory, [
      text(`${boss ? 'The guardian falls.' : 'You win the fight.'} You find ${reward} gold.`),
      ...gold(reward),
      addStat('enemies_defeated', 1),
      ...(boss ? [] : [choice('Descend', floorId(floor + 1))]),
    ]);
    return choice(`Fight ${enemy.name} (level ${floor})`, id);
  };

  for (let floor = 1; floor < DELVE_FLOORS; floor++) {
    const id = floorId(floor);
    const next = floorId(floor + 1);
    const descend = choice('Descend', next);
    const encounter = fight(`${id}_fight`, floor);
    const [room] = pool.splice(rng.int(0, pool.length - 1), 1);
    addPassage(`${id}_room`, [...room.body, descend]);
    const options = [encounter, choice(room.label, `${id}_room`)];
    if (rng.int(0, 1)) options.reverse();
    addPassage(id, [text('Two paths lead deeper. Choose one room before descending.'), ...options]);
    if (room.body.some((node) => node.kind === 'check')) {
      addPassage('trap_success', [
        text('You disarm the trap and take 9 gold.'),
        ...gold(9),
        descend,
      ]);
      addPassage('trap_failure', [text('The trap deals 3 damage.'), addStat('hp', -3), descend]);
    }
  }

  const boss = fight('guardian', DELVE_FLOORS, true);
  addPassage(floorId(DELVE_FLOORS), [
    text('The guardian bars the exit. Choose one room to prepare for the final fight.'),
    choice(rest.label, 'guardian_rest'),
    choice(merchant.label, 'guardian_shop'),
  ]);
  addPassage('guardian_rest', [...rest.body, boss]);
  addPassage('guardian_shop', [...merchant.body, boss]);
  addPassage('defeat', [text('Your run ends here.')]);

  return {
    ...STOCK_CHARACTER,
    slug: `delve-${seed}`,
    title: 'Delve',
    version: DELVE_VERSION,
    start: floorId(1),
    stats: STOCK_CHARACTER.stats
      .map((stat) => {
        if (stat.id === 'hp') return { ...stat, default: DELVE_HEALTH, max: DELVE_HEALTH };
        if (stat.id === 'str') return { ...stat, default: 4 };
        return stat;
      })
      .concat([
        { id: 'gold_found', name: 'Gold found', default: 0, hidden: true },
        { id: 'enemies_defeated', name: 'Enemies defeated', default: 0, hidden: true },
      ]),
    items: [...STOCK_CHARACTER.items, { id: 'gold', name: 'Gold' }],
    inventory: { ...STOCK_CHARACTER.inventory, gold: 3 },
    merchants: [
      {
        id: 'supplies',
        name: 'Travelling merchant',
        currency: 'gold',
        inventory: [
          { item: 'potion', price: 3, stock: 3 },
          { item: 'battle-tonic', price: 4, stock: 1 },
        ],
      },
    ],
    enemies,
    passages,
    triggers: [{ cond: parseExpr('hp <= 0'), source: 'hp <= 0', goto: 'defeat' }],
    endings: [
      { passage: 'cleared', title: 'Delve cleared' },
      { passage: 'defeat', title: 'Delve ended in defeat' },
    ],
  };
}

export function delveDepth(state: GameState): number {
  for (let floor = DELVE_FLOORS; floor > 1; floor--) {
    if (state.visited[floorId(floor)]) return floor;
  }
  return 1;
}
