import { GAUNTLET_FIGHTS } from './gauntlet';

/** The local storage key that holds the Battler's practice and Gauntlet records. */
export const BATTLER_RECORDS_KEY = 'litrpg-cyoa-battler-records:v1';

/** How a practice fight ended: the player won, lost or fled. */
export type PracticeOutcome = 'victory' | 'defeat' | 'fled';

/** The player's practice history against one opponent at one level or origin. */
export type PracticeRecord = {
  /** The number of finished fights. Always `wins + losses + escapes`. */
  fights: number;
  /** The number of fights the player won. */
  wins: number;
  /** The number of fights the player lost. */
  losses: number;
  /** The number of fights the player fled. */
  escapes: number;
  /** The fewest rounds a win took, or `null` before the first win. */
  fastestWin: number | null;
  /** The most health the player had left after a win, or `null` before the first win. */
  bestHealth: number | null;
  /** When the last fight finished, in milliseconds since the Unix epoch. */
  lastFought: number;
};

/** The result of one finished Gauntlet run. */
type RunRecord = {
  /** The seed the run's opponents and dice were drawn from. */
  seed: number;
  /** The number of fights won, from `0` to {@link GAUNTLET_FIGHTS}. */
  wins: number;
  /** The total number of rounds fought across the run. */
  rounds: number;
};

/** All of the Battler's saved records, as stored under {@link BATTLER_RECORDS_KEY}. */
export type BattlerRecords = {
  /** The practice records, keyed by {@link practiceRecordKey}. */
  practice: Record<string, PracticeRecord>;
  /**
   * The Gauntlet totals: the number of finished runs, how many of them won every fight, and the
   * best run so far (most wins, then fewest rounds), or `null` before the first run.
   */
  gauntlet: { runs: number; completed: number; best: RunRecord | null };
};

/** Returns a fresh set of records with no practice fights or Gauntlet runs. */
export function emptyBattlerRecords(): BattlerRecords {
  return { practice: {}, gauntlet: { runs: 0, completed: 0, best: null } };
}

/**
 * Returns the leading parts of a practice record key that identify an opponent, without its
 * level or origin.
 */
function practiceOpponentScope(bookSlug: string, enemyId: string, stock: boolean) {
  return stock ? ['stock', enemyId] : ['book', bookSlug, enemyId];
}

/**
 * Returns the key a practice record is stored under in {@link BattlerRecords}.
 *
 * Stock opponents are keyed by enemy and level. Story opponents are keyed by book, enemy and
 * origin, plus the level when it overrides the authored one.
 *
 * @param bookSlug - The slug of the book the enemy comes from. Ignored for stock enemies.
 * @param enemyId - The enemy's id.
 * @param stockLevel - The level of a stock enemy, or `undefined` for a story enemy.
 * @param origin - The id of the player's origin, for story enemies. Defaults to `''`, the
 *   default character.
 * @param storyLevel - The level a stock-based story enemy was scaled to, when it differs from
 *   its authored level. Leave it out for the authored level.
 * @returns A JSON array encoded as a string.
 */
export function practiceRecordKey(
  bookSlug: string,
  enemyId: string,
  stockLevel: number | undefined,
  origin = '',
  storyLevel?: number,
) {
  return JSON.stringify([
    ...practiceOpponentScope(bookSlug, enemyId, stockLevel !== undefined),
    stockLevel ?? origin,
    ...(stockLevel === undefined && storyLevel !== undefined ? [storyLevel] : []),
  ]);
}

/**
 * Returns the number of practice fights and losses against an opponent, summed across every
 * level and origin it has been fought at, including origins the book no longer has.
 *
 * @param practice - The stored practice records.
 * @param bookSlug - The slug of the book the enemy comes from. Ignored for stock enemies.
 * @param enemyId - The enemy's id.
 * @param stock - Whether the opponent is a stock enemy rather than a story enemy.
 */
export function practiceOpponentTotals(
  practice: BattlerRecords['practice'],
  bookSlug: string,
  enemyId: string,
  stock: boolean,
) {
  // Match the exact opponent across all stored levels or origins, including retired origins.
  const prefix = `${JSON.stringify(practiceOpponentScope(bookSlug, enemyId, stock)).slice(0, -1)},`;
  let fights = 0;
  let losses = 0;
  for (const [key, record] of Object.entries(practice)) {
    if (key.startsWith(prefix)) {
      fights += record.fights;
      losses += record.losses;
    }
  }
  return { fights, losses };
}

/**
 * Returns a copy of the records with one more finished practice fight added. Doesn't save it.
 *
 * @param records - The current records. Not changed.
 * @param key - The record's key, from {@link practiceRecordKey}.
 * @param outcome - How the fight ended.
 * @param rounds - The number of rounds the fight took.
 * @param health - The player's health when the fight ended.
 * @param foughtAt - When the fight ended, in milliseconds since the Unix epoch.
 */
export function recordPractice(
  records: BattlerRecords,
  key: string,
  outcome: PracticeOutcome,
  rounds: number,
  health: number,
  foughtAt: number,
): BattlerRecords {
  const prior = records.practice[key];
  const won = outcome === 'victory';
  return {
    ...records,
    practice: {
      ...records.practice,
      [key]: {
        fights: (prior?.fights ?? 0) + 1,
        wins: (prior?.wins ?? 0) + Number(won),
        losses: (prior?.losses ?? 0) + Number(outcome === 'defeat'),
        escapes: (prior?.escapes ?? 0) + Number(outcome === 'fled'),
        fastestWin: won
          ? Math.min(prior?.fastestWin ?? rounds, rounds)
          : (prior?.fastestWin ?? null),
        bestHealth: won
          ? Math.max(prior?.bestHealth ?? health, health)
          : (prior?.bestHealth ?? null),
        lastFought: foughtAt,
      },
    },
  };
}

/**
 * Adds a finished Gauntlet run to the records. Doesn't save them or change `records`.
 *
 * @returns The updated records, and whether the run is the new best: more wins than the old
 *   best, or as many wins in fewer rounds.
 */
export function recordGauntlet(records: BattlerRecords, run: RunRecord) {
  const { runs, completed, best } = records.gauntlet;
  const newBest =
    best === null || run.wins > best.wins || (run.wins === best.wins && run.rounds < best.rounds);
  return {
    newBest,
    records: {
      ...records,
      gauntlet: {
        runs: runs + 1,
        completed: completed + Number(run.wins === GAUNTLET_FIGHTS),
        best: newBest ? run : best,
      },
    },
  };
}

/** Returns whether a value is a plain object, not `null` or an array. */
function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Returns whether a value is a whole number that is zero or more. */
function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Returns whether a stored value is a consistent {@link PracticeRecord} with any fights. */
function isPracticeRecord(value: unknown): value is PracticeRecord {
  if (!isObject(value)) return false;
  const { fights, wins, losses, escapes, fastestWin, bestHealth, lastFought } = value;
  return (
    isCount(fights) &&
    fights > 0 &&
    isCount(wins) &&
    isCount(losses) &&
    isCount(escapes) &&
    fights === wins + losses + escapes &&
    (wins > 0
      ? isCount(fastestWin) &&
        typeof bestHealth === 'number' &&
        Number.isFinite(bestHealth) &&
        bestHealth >= 0
      : fastestWin === null && bestHealth === null) &&
    isCount(lastFought) &&
    lastFought <= 8.64e15
  );
}

/** Returns whether a stored value is a valid Gauntlet {@link RunRecord}. */
function isRunRecord(value: unknown): value is RunRecord {
  return (
    isObject(value) &&
    isCount(value.seed) &&
    value.seed <= 0xffffffff &&
    isCount(value.wins) &&
    value.wins <= GAUNTLET_FIGHTS &&
    isCount(value.rounds)
  );
}

/**
 * Parses stored Battler records.
 *
 * @param raw - The stored JSON, or `null` when nothing is stored.
 * @returns The records, or empty records when `raw` is `null`, isn't valid JSON or holds any
 *   invalid or inconsistent record.
 */
export function parseBattlerRecords(raw: string | null): BattlerRecords {
  if (raw === null) return emptyBattlerRecords();
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return emptyBattlerRecords();
  }
  if (!isObject(value) || !isObject(value.practice) || !isObject(value.gauntlet)) {
    return emptyBattlerRecords();
  }
  const { runs, completed, best: rawBest } = value.gauntlet;
  const best = isRunRecord(rawBest) ? rawBest : null;
  if (
    !isCount(runs) ||
    !isCount(completed) ||
    completed > runs ||
    (rawBest !== null && best === null) ||
    (best === null) !== (runs === 0) ||
    (best?.wins === GAUNTLET_FIGHTS) !== completed > 0
  ) {
    return emptyBattlerRecords();
  }
  const practice = Object.entries(value.practice);
  if (!practice.every((entry): entry is [string, PracticeRecord] => isPracticeRecord(entry[1]))) {
    return emptyBattlerRecords();
  }
  return { practice: Object.fromEntries(practice), gauntlet: { runs, completed, best } };
}

/**
 * Loads the Battler records from storage.
 *
 * @param getStorage - Returns the storage to read. Defaults to `window.localStorage`.
 * @returns The stored records, or empty records when there are none, they are invalid or the
 *   storage can't be read.
 */
export function loadBattlerRecords(
  getStorage: () => Pick<Storage, 'getItem'> = () => window.localStorage,
): BattlerRecords {
  try {
    return parseBattlerRecords(getStorage().getItem(BATTLER_RECORDS_KEY));
  } catch {
    return emptyBattlerRecords();
  }
}

/**
 * Saves the Battler records to storage under {@link BATTLER_RECORDS_KEY}.
 *
 * @param records - The records to save.
 * @param getStorage - Returns the storage to write. Defaults to `window.localStorage`.
 * @returns `true` if the records were saved, `false` if the storage can't be written, for
 *   example because it is full or blocked.
 */
export function saveBattlerRecords(
  records: BattlerRecords,
  getStorage: () => Pick<Storage, 'setItem'> = () => window.localStorage,
) {
  try {
    getStorage().setItem(BATTLER_RECORDS_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}
