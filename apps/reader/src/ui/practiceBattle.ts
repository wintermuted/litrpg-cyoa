import {
  combatAction,
  newGame,
  type BookDef,
  type EnemyDef,
  type GameState,
  type Passage,
} from '@litrpg-cyoa/engine';

export const PRACTICE_ODDS_RUNS = 500;
export const PRACTICE_ODDS_ROUND_LIMIT = 40;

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
  items: [
    { id: 'potion', name: 'Healing potion', heal: 4 },
    { id: 'antidote', name: 'Antidote', cures: ['poison'] },
    {
      id: 'battle-tonic',
      name: 'Battle tonic',
      buffs: { kind: 'strengthened', rounds: 2, amount: 2 },
    },
  ],
  inventory: { potion: 1, antidote: 1, 'battle-tonic': 1 },
  enemies: [],
  flags: {},
  triggers: [],
  passages: {},
};

export function practiceBook(
  source: BookDef,
  enemyId: string,
  opponent?: BookDef['enemies'][number],
  options?: { allowFlee?: boolean; companions?: readonly EnemyDef[] },
): BookDef {
  const enemy = opponent ?? source.enemies.find((entry) => entry.id === enemyId);
  if (enemy?.id !== enemyId) throw new Error(`Unknown practice enemy '${enemyId}'`);

  const ending = (id: string): Passage => ({ id, body: [], file: 'battler', line: 1 });
  // Use real combat entry and outcome rules, without running any story passages or triggers.
  return {
    ...source,
    enemies: [...new Set([enemy, ...(options?.companions ?? [])])],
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
            combat: {
              enemy: enemyId,
              ...(options?.companions?.length
                ? { enemyGroup: options.companions.map(({ id }) => id) }
                : {}),
              victory: 'victory',
              defeat: 'defeat',
              ...(options?.allowFlee !== false ? { flee: 'fled' } : {}),
            },
          },
        ],
      },
      victory: ending('victory'),
      defeat: ending('defeat'),
      fled: ending('fled'),
    },
  };
}

/** Estimates the outcome of attacking every round in a practice battle. */
export function estimatePracticeOdds(
  book: BookDef,
  origin?: string,
  startingState?: GameState,
  runs = PRACTICE_ODDS_RUNS,
) {
  if (!Number.isSafeInteger(runs) || runs < 1) {
    throw new Error('Practice odds require a positive whole number of runs');
  }
  let wins = 0;
  let losses = 0;
  let unfinished = 0;
  let totalRounds = 0;

  for (let seed = 1; seed <= runs; seed++) {
    let state = startingState ? { ...startingState, rng: seed } : newGame(book, seed, origin);
    for (let round = 0; state.combat && round < PRACTICE_ODDS_ROUND_LIMIT; round++) {
      state = combatAction(book, state, { kind: 'attack' });
      totalRounds++;
    }
    if (state.combat) unfinished++;
    else if (state.scene.passageId === 'victory') wins++;
    else if (state.scene.passageId === 'defeat') losses++;
    else throw new Error(`Unexpected practice outcome '${state.scene.passageId}'`);
  }

  return {
    winPercent: (wins * 100) / runs,
    lossPercent: (losses * 100) / runs,
    unfinishedPercent: (unfinished * 100) / runs,
    averageRounds: totalRounds / runs,
  };
}
