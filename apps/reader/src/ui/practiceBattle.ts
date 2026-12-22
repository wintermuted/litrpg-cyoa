import {
  combatAction,
  DEFAULT_PLAYER_NAME,
  newGame,
  type BookDef,
  type EnemyDef,
  type GameState,
  type Passage,
} from '@litrpg-cyoa/engine';

/** The default number of simulated fights behind a practice odds estimate. */
export const PRACTICE_ODDS_RUNS = 500;
/** The number of rounds after which a simulated practice fight counts as unfinished. */
export const PRACTICE_ODDS_ROUND_LIMIT = 40;

/**
 * The built-in player character used for stock enemies: 10 health, 2 Strength, 3 Dexterity and
 * one of each consumable. It has no enemies or passages of its own. It stands in for a book's
 * character, so its names are English content like a book's: the reader shows them unchanged in
 * every language and marks them `lang="en"`.
 */
export const STOCK_CHARACTER: BookDef = {
  slug: 'stock-practice',
  title: 'Stock bestiary',
  author: '',
  description: '',
  cover: { emoji: '', color: '' },
  version: '1',
  start: 'arena',
  player: { name: DEFAULT_PLAYER_NAME },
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

/**
 * Returns a copy of a book that starts straight in a fight against one enemy and ends in a
 * `victory`, `defeat` or `fled` passage. The book's character, items and combat rules are kept;
 * its passages, triggers, endings and journal are not.
 *
 * @param source - The book that provides the player character and rules.
 * @param enemyId - The id of the enemy to fight.
 * @param opponent - The enemy to fight, such as a rescaled copy. Defaults to the enemy with
 *   `enemyId` in `source`. Its id must be `enemyId`.
 * @param options - Fight settings. `allowFlee` defaults to `true`. `companions` are extra
 *   enemies fought as a group alongside the main one; leave it out for a solo fight.
 * @throws `Error` if the enemy isn't found or its id isn't `enemyId`.
 */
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

/**
 * Estimates the outcome of attacking every round in a practice battle.
 *
 * Simulates `runs` fights with seeds `1` to `runs`, so the same inputs always give the same
 * estimate. Fights still going after {@link PRACTICE_ODDS_ROUND_LIMIT} rounds count as
 * unfinished.
 *
 * @param book - A practice book, from {@link practiceBook}.
 * @param origin - The id of the player's origin. Leave it out for the default character.
 * @param startingState - The state to start each fight from, with only the dice seed changed.
 *   Leave it out to start a new game each time.
 * @param runs - The number of fights to simulate. Defaults to {@link PRACTICE_ODDS_RUNS}.
 * @returns The win, loss and unfinished rates in percent, and the average rounds per fight.
 * @throws `Error` if `runs` isn't a positive whole number.
 * @throws `Error` if a fight ends in a passage other than `victory` or `defeat`.
 */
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
