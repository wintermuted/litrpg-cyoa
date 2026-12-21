import type { BookDef, GameState } from '@litrpg-cyoa/engine';
import i18n from '../i18n/config';

/** A run started from a fixed seed, as shared in a run link. */
export interface SeededRun {
  /** The random seed for the run, from `0` to `4294967295`. */
  seed: number;
  /** The id of the origin the run starts with. The player picks one as usual when unset. */
  origin?: string;
}

/**
 * The result of reading a seeded run from user input or a link.
 *
 * - `none`: no seed or origin was given.
 * - `invalid`: the input can't start a run; `error` is a message to show the user, in the
 *   language that was active when the input was checked.
 * - `valid`: the input describes `run`.
 */
export type SeededRunInput =
  | { kind: 'none' }
  | { kind: 'invalid'; error: string }
  | { kind: 'valid'; run: SeededRun };

/**
 * Checks a seed and origin typed by the user or read from a link.
 *
 * @param book - The book the run is for.
 * @param seed - The seed as text. Must be a whole number from `0` to `4294967295`.
 * @param origin - The id of one of the book's origins, or an empty string for none.
 * @returns The run, or `invalid` with a message for the user in the current language. Never
 * `none`.
 */
export function validateSeededRun(book: BookDef, seed: string, origin: string): SeededRunInput {
  if (!/^\d{1,10}$/.test(seed) || Number(seed) > 0xffffffff)
    return { kind: 'invalid', error: i18n.t('battler.seededRun.errors.seed') };
  if (origin && !book.origins?.some((entry) => entry.id === origin))
    return { kind: 'invalid', error: i18n.t('battler.seededRun.errors.origin') };
  return { kind: 'valid', run: { seed: Number(seed), ...(origin ? { origin } : {}) } };
}

/**
 * Reads the `seed` and `origin` parameters of a run link from a URL's query string or from the
 * query string inside its hash route.
 *
 * @returns `none` when neither parameter is present, `invalid` when there isn't exactly one
 * seed and at most one origin or they fail {@link validateSeededRun}, and the run otherwise.
 */
export function readSeededRun(book: BookDef, url: URL): SeededRunInput {
  const hashParams = new URLSearchParams(url.hash.split('?')[1]);
  const params = new URLSearchParams(url.search);
  for (const [key, value] of hashParams) params.append(key, value);
  if (!params.has('seed') && !params.has('origin')) return { kind: 'none' };
  if (params.getAll('seed').length !== 1 || params.getAll('origin').length > 1)
    return { kind: 'invalid', error: i18n.t('battler.seededRun.errors.link') };
  return validateSeededRun(book, params.get('seed')!, params.get('origin') ?? '');
}

/**
 * Returns a link that starts a new run of a book with the same seed and origin as a game.
 *
 * @param book - The book being played.
 * @param state - The game to share.
 * @param currentUrl - The page's current URL, used as the base of the link.
 * @returns The link, or `undefined` if the game has no run seed or its seed or origin is not
 * valid for the book.
 */
export function runLink(book: BookDef, state: GameState, currentUrl: string): string | undefined {
  if (state.runSeed === undefined) return undefined;
  const input = validateSeededRun(book, String(state.runSeed), state.player.origin ?? '');
  if (input.kind !== 'valid') return undefined;
  const url = new URL(currentUrl);
  url.search = '';
  const params = new URLSearchParams({ seed: String(input.run.seed) });
  if (input.run.origin) params.set('origin', input.run.origin);
  url.hash = `/book/${book.slug}?${params}`;
  return url.href;
}

/**
 * Removes the run-start parameters from a URL, so they can be consumed without triggering a
 * reader remount.
 *
 * Removes `seed` and `origin` from the query string, and `seed`, `origin`, `new` and `slot` from
 * the query string inside the hash route. Modifies `url` in place.
 *
 * @returns The cleaned URL as a string.
 */
export function clearSeededRunLink(url: URL): string {
  url.searchParams.delete('seed');
  url.searchParams.delete('origin');
  const [route, query] = url.hash.split('?');
  const params = new URLSearchParams(query);
  for (const key of ['seed', 'origin', 'new', 'slot']) params.delete(key);
  url.hash = `${route}${params.size ? `?${params}` : ''}`;
  return url.href;
}
