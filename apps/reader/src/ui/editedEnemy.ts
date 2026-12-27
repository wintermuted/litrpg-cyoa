import {
  formatEnemyDamage,
  validateEnemyDefinition,
  type BookDef,
  type EnemyDef,
} from '@litrpg-cyoa/engine';
import { STOCK_CHARACTER } from './practiceBattle';
import {
  decodePracticeCharacter,
  encodePracticeCharacter,
  practiceCharacterBook,
  PRACTICE_CHARACTER_PARAM,
  type PracticeCharacter,
} from './practiceCharacter';

const ENEMY_PARAM = 'edit';
const MAX_TOKEN_LENGTH = 2048;

/**
 * Returns the authored fields of an enemy that an edited fight link carries, leaving out its id,
 * stock template and level, and any empty optional fields. Dice damage is written as text, such
 * as `1d8+1`.
 */
export function authoredEnemyStats(enemy: EnemyDef) {
  const {
    name,
    hp,
    attack,
    defense,
    damage,
    fleeDc,
    portrait,
    abilities,
    weak,
    resist,
    immune,
    xp,
  } = enemy;
  return {
    name,
    hp,
    attack,
    defense,
    damage: typeof damage === 'number' ? damage : formatEnemyDamage(damage),
    fleeDc,
    ...(portrait ? { portrait } : {}),
    ...(abilities?.length ? { abilities } : {}),
    ...(weak ? { weak } : {}),
    ...(resist ? { resist } : {}),
    ...(immune ? { immune } : {}),
    ...(xp !== undefined ? { xp } : {}),
  };
}

/**
 * Returns the Battler link for a practice fight against an enemy from the live enemy editor. The
 * enemy is stored in the link as URL-safe base64 JSON.
 *
 * @param enemy - The edited enemy.
 * @param source - The book that provides the player character, or {@link STOCK_CHARACTER}.
 * @param origin - The id of one of `source`'s origins. Leave it out for the default character.
 * @param character - A custom practice character, only with {@link STOCK_CHARACTER} as `source`
 *   and no `origin`; Battler refuses links that combine it with a book or an origin. Leave it
 *   out, or pass the default character, to fight as `source`'s character.
 * @returns The link, or `undefined` when the enemy is too large to fit in it.
 */
export function editedFightHref(
  enemy: EnemyDef,
  source: BookDef,
  origin?: string,
  character?: PracticeCharacter,
): string | undefined {
  const bytes = new TextEncoder().encode(JSON.stringify([1, enemy.id, authoredEnemyStats(enemy)]));
  if (bytes.length > (MAX_TOKEN_LENGTH * 3) / 4) return undefined;
  const token = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  const params = new URLSearchParams({ [ENEMY_PARAM]: token });
  if (source !== STOCK_CHARACTER) params.set('book', source.slug);
  if (origin) params.set('origin', origin);
  const pc = character && encodePracticeCharacter(character);
  if (pc) params.set(PRACTICE_CHARACTER_PARAM, pc);
  return `#/battler/fight?${params}`;
}

/**
 * Reads an edited-enemy fight from the query parameters of a Battler fight link.
 *
 * @param params - The link's query parameters.
 * @param books - The books the player character can come from.
 * @returns The enemy, the book providing the player character, the origin and any custom
 *   practice character; `undefined` when the link isn't an edited fight; or `null` when the
 *   edited fight URL is invalid or its book or origin is unavailable.
 */
export function decodeEditedFight(params: URLSearchParams, books: readonly BookDef[]) {
  const tokens = params.getAll(ENEMY_PARAM);
  if (!tokens.length) return undefined;
  if (
    tokens.length !== 1 ||
    tokens[0].length > MAX_TOKEN_LENGTH ||
    !/^[\w-]+$/.test(tokens[0]) ||
    ['stock', 'enemy', 'level', 'gauntlet'].some((key) => params.has(key)) ||
    params.getAll('book').length > 1 ||
    params.getAll('origin').length > 1 ||
    (params.has('book') && params.has(PRACTICE_CHARACTER_PARAM))
  ) {
    return null;
  }
  let payload: unknown;
  try {
    const binary = atob(tokens[0].replaceAll('-', '+').replaceAll('_', '/'));
    payload = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        Uint8Array.from(binary, (char) => char.charCodeAt(0)),
      ),
    );
  } catch {
    return null;
  }
  if (
    !Array.isArray(payload) ||
    payload.length !== 3 ||
    payload[0] !== 1 ||
    typeof payload[1] !== 'string'
  )
    return null;
  const { enemy } = validateEnemyDefinition(payload[1], payload[2], 'story');
  if (!enemy) return null;
  const character = decodePracticeCharacter(params);
  if (character === null) return null;
  const source = params.has('book')
    ? books.find(({ slug }) => slug === params.get('book'))
    : practiceCharacterBook(character);
  const origin = params.get('origin') ?? undefined;
  if (!source || (origin !== undefined && !source.origins?.some(({ id }) => id === origin)))
    return null;
  return { enemy, source, origin, character };
}
