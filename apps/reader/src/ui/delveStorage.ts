import { checkSave, type BookDef, type GameState, type StockEnemy } from '@litrpg-cyoa/engine';
import { DELVE_FLOORS, delveDepth, generateDelve } from './delve';

export const DELVE_STORAGE_KEY = 'litrpg-cyoa-delve:v1';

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
  run?: { book: BookDef; state: GameState };
  error?: string;
};

const emptyRecords: DelveRecords = { runs: 0, cleared: 0, best: null };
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
): DelveSession {
  let records = emptyRecords;
  try {
    const raw = getStorage().getItem(DELVE_STORAGE_KEY);
    if (raw === null) return { records };
    const data: unknown = JSON.parse(raw);
    if (!object(data)) throw new Error('The Delve save is damaged.');
    records = readRecords(data.records);
    if (!object(data.state) || !validSeed(data.state.runSeed)) {
      throw new Error('The Delve save has an invalid seed.');
    }
    const book = generateDelve(stock, data.state.runSeed);
    if (data.state.bookVersion !== book.version) {
      throw new Error('The Delve save was created with a different version of the dungeon.');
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
      throw new Error('The Delve save is damaged.');
    }
    return { records, run: { book, state } };
  } catch (error) {
    return {
      records,
      error: `Could not resume Delve: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export function saveDelve(
  state: GameState,
  records: DelveRecords,
  getStorage: () => Pick<Storage, 'setItem'> = () => window.localStorage,
): string | undefined {
  try {
    getStorage().setItem(DELVE_STORAGE_KEY, JSON.stringify({ state, records }));
  } catch {
    return 'Delve could not be saved in this browser. Reloading may lose your latest progress.';
  }
}
