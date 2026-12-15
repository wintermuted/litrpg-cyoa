import { GAUNTLET_FIGHTS } from './gauntlet';

export const BATTLER_RECORDS_KEY = 'litrpg-cyoa-battler-records:v1';

export type PracticeOutcome = 'victory' | 'defeat' | 'fled';

export type PracticeRecord = {
  fights: number;
  wins: number;
  losses: number;
  escapes: number;
  fastestWin: number | null;
  bestHealth: number | null;
  lastFought: number;
};

type RunRecord = { seed: number; wins: number; rounds: number };

export type BattlerRecords = {
  practice: Record<string, PracticeRecord>;
  gauntlet: { runs: number; completed: number; best: RunRecord | null };
};

export function emptyBattlerRecords(): BattlerRecords {
  return { practice: {}, gauntlet: { runs: 0, completed: 0, best: null } };
}

function practiceOpponentScope(bookSlug: string, enemyId: string, stock: boolean) {
  return stock ? ['stock', enemyId] : ['book', bookSlug, enemyId];
}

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

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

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

export function loadBattlerRecords(
  getStorage: () => Pick<Storage, 'getItem'> = () => window.localStorage,
): BattlerRecords {
  try {
    return parseBattlerRecords(getStorage().getItem(BATTLER_RECORDS_KEY));
  } catch {
    return emptyBattlerRecords();
  }
}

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
