import type { BookDef, GameState } from '@litrpg-cyoa/engine';

export interface SeededRun {
  seed: number;
  origin?: string;
}

export type SeededRunInput =
  | { kind: 'none' }
  | { kind: 'invalid'; error: string }
  | { kind: 'valid'; run: SeededRun };

export function validateSeededRun(book: BookDef, seed: string, origin: string): SeededRunInput {
  if (!/^\d{1,10}$/.test(seed) || Number(seed) > 0xffffffff)
    return { kind: 'invalid', error: 'Enter a whole-number seed from 0 to 4294967295.' };
  if (origin && !book.origins?.some((entry) => entry.id === origin))
    return { kind: 'invalid', error: 'That origin is not available in this book.' };
  return { kind: 'valid', run: { seed: Number(seed), ...(origin ? { origin } : {}) } };
}

export function readSeededRun(book: BookDef, url: URL): SeededRunInput {
  const hashParams = new URLSearchParams(url.hash.split('?')[1]);
  const params = new URLSearchParams(url.search);
  for (const [key, value] of hashParams) params.append(key, value);
  if (!params.has('seed') && !params.has('origin')) return { kind: 'none' };
  if (params.getAll('seed').length !== 1 || params.getAll('origin').length > 1)
    return { kind: 'invalid', error: 'A run link needs one seed and at most one origin.' };
  return validateSeededRun(book, params.get('seed')!, params.get('origin') ?? '');
}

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

/** Consume run-start parameters without triggering a reader remount. */
export function clearSeededRunLink(url: URL): string {
  url.searchParams.delete('seed');
  url.searchParams.delete('origin');
  const [route, query] = url.hash.split('?');
  const params = new URLSearchParams(query);
  for (const key of ['seed', 'origin', 'new', 'slot']) params.delete(key);
  url.hash = `${route}${params.size ? `?${params}` : ''}`;
  return url.href;
}
