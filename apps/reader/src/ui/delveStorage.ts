import { checkSave, type BookDef, type GameState, type StockEnemy } from '@litrpg-cyoa/engine';
import i18n from '../i18n/config';
import { engineMessageText, errorText } from '../i18n/engineMessages';
import { DELVE_FLOORS, delveDepth, generateDelve } from './delve';

/** The local storage key for the seeded Delve's run and records. */
export const DELVE_STORAGE_KEY = 'litrpg-cyoa-delve:v1';
/** The local storage key for the Daily Delve's run and records. */
export const DAILY_DELVE_STORAGE_KEY = 'litrpg-cyoa-daily-delve:v1';

/** Returns the Daily Delve date, in UTC as `YYYY-MM-DD`. Defaults to now. */
export const dailyDelveDate = (now = new Date()) => now.toISOString().slice(0, 10);
/** Returns the dungeon seed for a Daily Delve date, such as `20261219` for `2026-12-19`. */
export const dailyDelveSeed = (date: string) => Number(date.replaceAll('-', ''));

/** The outcome of one finished Delve run. */
type Summary = {
  /** The dungeon seed. */
  seed: number;
  /** The deepest floor reached, from 1 to {@link DELVE_FLOORS}. */
  depth: number;
  /** The number of enemies defeated. */
  enemies: number;
  /** The gold found. */
  gold: number;
  /** Whether the run cleared the final floor. */
  cleared: boolean;
};

/** The reader's Delve history. */
export type DelveRecords = {
  /** The number of finished runs. */
  runs: number;
  /** The number of runs that cleared the dungeon. */
  cleared: number;
  /** The best run so far, or `null` before the first finished run. */
  best: Summary | null;
};
/** The saved Delve progress loaded at startup. */
export type DelveSession = {
  /** The finished-run records. For the Daily Delve, empty when the save couldn't be resumed. */
  records: DelveRecords;
  /**
   * The run in progress, with its generated dungeon and, for the Daily Delve, the challenge
   * date. Left out when there is no run to resume.
   */
  run?: { book: BookDef; state: GameState; challengeDate?: string };
  /** A message to show when the save couldn't be resumed. Left out otherwise. */
  error?: string;
};

/** The records of a reader who hasn't finished a run. */
export const emptyDelveRecords: DelveRecords = { runs: 0, cleared: 0, best: null };
/** Returns whether a value is a plain object, not `null` or an array. */
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
/** Returns whether a value is a non-negative safe integer. */
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
/** Returns whether a value is a valid 32-bit unsigned dungeon seed. */
const validSeed = (value: unknown): value is number => count(value) && value <= 0xffffffff;

/** Returns the summary of a finished run for the records. */
export function delveSummary(state: GameState, seed: number): Summary {
  return {
    seed,
    depth: delveDepth(state),
    enemies: state.stats.enemies_defeated,
    gold: state.stats.gold_found,
    cleared: state.scene.passageId === 'cleared',
  };
}

/**
 * Returns the records with one more finished run. The run becomes the best one if it beats the
 * previous best, comparing clearing the dungeon, then depth, then enemies defeated, then gold.
 */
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

/** Returns whether a stored value is a consistent run summary. */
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

/** An error that says why a saved Delve can't be resumed, already in the reader's language. */
class DelveSaveError extends Error {}

/** Returns the name of the seeded Delve or, when `daily`, the Daily Delve, for use in a message. */
const modeName = (daily: boolean) =>
  daily ? i18n.t('engine.delve.mode.daily') : i18n.t('engine.delve.mode.delve');

/**
 * Returns validated records from stored data.
 *
 * @throws `DelveSaveError` if the records are missing, inconsistent or damaged.
 */
function readRecords(value: unknown): DelveRecords {
  if (!object(value)) throw new DelveSaveError(i18n.t('engine.delve.recordsDamaged'));
  const { runs, cleared, best } = value;
  if (
    !count(runs) ||
    !count(cleared) ||
    cleared > runs ||
    (runs === 0 ? best !== null : !isSummary(best) || best.cleared !== cleared > 0)
  ) {
    throw new DelveSaveError(i18n.t('engine.delve.recordsDamaged'));
  }
  return { runs, cleared, best: isSummary(best) ? best : null };
}

/**
 * Loads the saved Delve run and records, regenerating the dungeon from the saved seed and
 * validating the run against it.
 *
 * @param stock - The stock enemies the dungeon is generated from.
 * @param getStorage - Returns the storage to read. Defaults to local storage.
 * @param daily - Whether to load the Daily Delve rather than the seeded Delve. Defaults to
 *   `false`.
 * @returns The session. When the save can't be resumed, an `error` message and no run.
 */
export function loadDelve(
  stock: readonly StockEnemy[],
  getStorage: () => Pick<Storage, 'getItem'> = () => window.localStorage,
  daily = false,
): DelveSession {
  const mode = modeName(daily);
  const damaged = () => new DelveSaveError(i18n.t('engine.delve.saveDamaged', { mode }));
  let records = emptyDelveRecords;
  try {
    const raw = getStorage().getItem(daily ? DAILY_DELVE_STORAGE_KEY : DELVE_STORAGE_KEY);
    if (raw === null) return { records };
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      throw damaged();
    }
    if (!object(data)) throw damaged();
    let challengeDate: string | undefined;
    if (daily) {
      const { date } = data;
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new DelveSaveError(i18n.t('engine.delve.invalidDate'));
      }
      const midnight = new Date(`${date}T00:00:00Z`);
      if (!Number.isFinite(midnight.getTime()) || dailyDelveDate(midnight) !== date) {
        throw new DelveSaveError(i18n.t('engine.delve.invalidDate'));
      }
      challengeDate = date;
    }
    const savedRecords = readRecords(data.records);
    if (
      challengeDate &&
      savedRecords.best &&
      savedRecords.best.seed !== dailyDelveSeed(challengeDate)
    ) {
      throw new DelveSaveError(i18n.t('engine.delve.recordsDateMismatch'));
    }
    if (!daily) records = savedRecords;
    if (!object(data.state) || !validSeed(data.state.runSeed)) {
      throw new DelveSaveError(i18n.t('engine.delve.invalidSeed', { mode }));
    }
    if (challengeDate && data.state.runSeed !== dailyDelveSeed(challengeDate)) {
      throw new DelveSaveError(i18n.t('engine.delve.seedDateMismatch'));
    }
    const book = generateDelve(stock, data.state.runSeed);
    if (data.state.bookVersion !== book.version) {
      throw new DelveSaveError(i18n.t('engine.delve.differentVersion', { mode }));
    }
    const checked = checkSave(book, data.state);
    if (!checked.ok) throw new DelveSaveError(engineMessageText(i18n.t, checked.reason));
    const { state } = checked;
    if (
      !Object.hasOwn(state.visited, book.start) ||
      !book.stats.every(({ id }) => count(state.stats[id])) ||
      !book.items.every(({ id }) => count(state.inventory[id] ?? 0)) ||
      state.scene.ending !== book.endings?.some(({ passage }) => passage === state.scene.passageId)
    ) {
      throw damaged();
    }
    return {
      records: savedRecords,
      run: challengeDate ? { book, state, challengeDate } : { book, state },
    };
  } catch (error) {
    return {
      records,
      error: i18n.t('engine.delve.resumeFailed', {
        mode,
        reason: error instanceof DelveSaveError ? error.message : errorText(i18n.t, error),
      }),
    };
  }
}

/**
 * Saves the Delve run and records.
 *
 * @param state - The run in progress.
 * @param records - The finished-run records.
 * @param getStorage - Returns the storage to write. Defaults to local storage.
 * @param challengeDate - The Daily Delve date. When left out, saves the seeded Delve instead.
 * @returns A message to show if saving failed, otherwise `undefined`.
 */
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
    return i18n.t('engine.delve.notSaved', { mode: modeName(!!challengeDate) });
  }
}
