import { checkSave, type BookDef, type GameState, type StockEnemy } from '@litrpg-cyoa/engine';
import { DELVE_FLOORS, delveDepth, generateDelve } from './delve';

export const DELVE_STORAGE_KEY = 'litrpg-cyoa-delve:v1';
export const DAILY_DELVE_STORAGE_KEY = 'litrpg-cyoa-daily-delve:v1';

export const dailyDelveDate = (now = new Date()) => now.toISOString().slice(0, 10);
export const dailyDelveSeed = (date: string) => Number(date.replaceAll('-', ''));

type Summary = {
  seed: number;
  depth: number;
  enemies: number;
  gold: number;
  cleared: boolean;
};

export type DelveRecords = { runs: number; cleared: number; best: Summary | null };
export type DelveSession = {
  records: DelveRecords;
  run?: { book: BookDef; state: GameState; challengeDate?: string };
  error?: string;
};

export const emptyDelveRecords: DelveRecords = { runs: 0, cleared: 0, best: null };
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const validSeed = (value: unknown): value is number => count(value) && value <= 0xffffffff;

export function delveSummary(state: GameState, seed: number): Summary {
  return {
    seed,
    depth: delveDepth(state),
    enemies: state.stats.enemies_defeated,
    gold: state.stats.gold_found,
    cleared: state.scene.passageId === 'cleared',
  };
}

export function recordDelve(records: DelveRecords, summary: Summary): DelveRecords {
  const { best } = records;
  const score = (run: Summary) => [Number(run.cleared), run.depth, run.enemies, run.gold];
  const prior = best ? score(best) : [];
  const next = score(summary);
  const difference = next.findIndex((value, i) => value !== prior[i]);
  const better = !best || (difference !== -1 && next[difference] > prior[difference]);
  return {
    runs: records.runs + 1,
    cleared: records.cleared + Number(summary.cleared),
    best: better ? summary : best,
  };
}

function isSummary(value: unknown): value is Summary {
  return (
    object(value) &&
    validSeed(value.seed) &&
    count(value.depth) &&
    value.depth >= 1 &&
    value.depth <= DELVE_FLOORS &&
    count(value.enemies) &&
    value.enemies <= value.depth &&
    count(value.gold) &&
    typeof value.cleared === 'boolean' &&
    (!value.cleared || value.depth === DELVE_FLOORS)
  );
}

function readRecords(value: unknown): DelveRecords {
  if (!object(value)) throw new Error('Delve records are damaged.');
  const { runs, cleared, best } = value;
  if (
    !count(runs) ||
    !count(cleared) ||
    cleared > runs ||
    (runs === 0 ? best !== null : !isSummary(best) || best.cleared !== cleared > 0)
  ) {
    throw new Error('Delve records are damaged.');
  }
  return { runs, cleared, best: isSummary(best) ? best : null };
}

export function loadDelve(
  stock: readonly StockEnemy[],
  getStorage: () => Pick<Storage, 'getItem'> = () => window.localStorage,
  daily = false,
): DelveSession {
  const mode = daily ? 'Daily Delve' : 'Delve';
  let records = emptyDelveRecords;
  try {
    const raw = getStorage().getItem(daily ? DAILY_DELVE_STORAGE_KEY : DELVE_STORAGE_KEY);
    if (raw === null) return { records };
    const data: unknown = JSON.parse(raw);
    if (!object(data)) throw new Error(`The ${mode} save is damaged.`);
    let challengeDate: string | undefined;
    if (daily) {
      const { date } = data;
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error('The save has an invalid challenge date.');
      }
      const midnight = new Date(`${date}T00:00:00Z`);
      if (!Number.isFinite(midnight.getTime()) || dailyDelveDate(midnight) !== date) {
        throw new Error('The save has an invalid challenge date.');
      }
      challengeDate = date;
    }
    const savedRecords = readRecords(data.records);
    if (
      challengeDate &&
      savedRecords.best &&
      savedRecords.best.seed !== dailyDelveSeed(challengeDate)
    ) {
      throw new Error('The records do not match the challenge date.');
    }
    if (!daily) records = savedRecords;
    if (!object(data.state) || !validSeed(data.state.runSeed)) {
      throw new Error(`The ${mode} save has an invalid seed.`);
    }
    if (challengeDate && data.state.runSeed !== dailyDelveSeed(challengeDate)) {
      throw new Error('The saved seed does not match the challenge date.');
    }
    const book = generateDelve(stock, data.state.runSeed);
    if (data.state.bookVersion !== book.version) {
      throw new Error(`The ${mode} save was created with a different version of the dungeon.`);
    }
    const checked = checkSave(book, data.state);
    if (!checked.ok) throw new Error(checked.reason);
    const { state } = checked;
    if (
      !Object.hasOwn(state.visited, book.start) ||
      !book.stats.every(({ id }) => count(state.stats[id])) ||
      !book.items.every(({ id }) => count(state.inventory[id] ?? 0)) ||
      state.scene.ending !== book.endings?.some(({ passage }) => passage === state.scene.passageId)
    ) {
      throw new Error(`The ${mode} save is damaged.`);
    }
    return {
      records: savedRecords,
      run: challengeDate ? { book, state, challengeDate } : { book, state },
    };
  } catch (error) {
    return {
      records,
      error: `Could not resume ${mode}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export function saveDelve(
  state: GameState,
  records: DelveRecords,
  getStorage: () => Pick<Storage, 'setItem'> = () => window.localStorage,
  challengeDate?: string,
): string | undefined {
  try {
    getStorage().setItem(
      challengeDate ? DAILY_DELVE_STORAGE_KEY : DELVE_STORAGE_KEY,
      JSON.stringify({ state, records, date: challengeDate }),
    );
  } catch {
    const mode = challengeDate ? 'Daily Delve' : 'Delve';
    return `${mode} could not be saved in this browser. Reloading may lose your latest progress.`;
  }
}
