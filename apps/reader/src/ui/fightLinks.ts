import {
  isEnemyLevel,
  MAX_ENCOUNTER_ENEMIES,
  type BookDef,
  type EnemyDef,
} from '@litrpg-cyoa/engine';
import {
  encodePracticeCharacter,
  PRACTICE_CHARACTER_PARAM,
  type PracticeCharacter,
} from './practiceCharacter';

/**
 * Returns the level to put in a story fight link, or `undefined` when the enemy keeps its
 * authored level: because it isn't based on a stock enemy, `level` isn't a valid enemy level, or
 * `level` is its authored level.
 */
export function storyLevelOverride(enemy: EnemyDef, level?: number) {
  return enemy.stockId && isEnemyLevel(level) && level !== enemy.level ? level : undefined;
}

/**
 * Returns the Battler link for a practice fight against a story enemy.
 *
 * @param book - The book the enemy and player character come from.
 * @param enemy - The enemy, as authored in the book.
 * @param origin - The id of the player's origin. Left out of the link when it isn't one of the
 *   book's origins.
 * @param level - The level to rescale a stock-based enemy to. See {@link storyLevelOverride}.
 */
export function storyFightHref(book: BookDef, enemy: EnemyDef, origin?: string, level?: number) {
  const params = new URLSearchParams({ book: book.slug, enemy: enemy.id });
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  const override = storyLevelOverride(enemy, level);
  if (override !== undefined) params.set('level', String(override));
  return `#/battler/fight?${params}`;
}

/**
 * Returns the Battler link for a practice fight against a stock enemy.
 *
 * @param stock - The stock enemy's id.
 * @param level - The enemy's level.
 * @param character - A custom practice character. Leave it out, or pass the default character,
 *   to fight as the stock character.
 */
export function stockFightHref(stock: string, level: number, character?: PracticeCharacter) {
  const params = new URLSearchParams({ stock, level: String(level) });
  const token = character && encodePracticeCharacter(character);
  if (token) params.set(PRACTICE_CHARACTER_PARAM, token);
  return `#/battler/fight?${params}`;
}

/**
 * Returns the Battler link for a practice fight against a group of a book's enemies.
 *
 * @param book - The book the enemies and player character come from.
 * @param enemies - The enemy ids. The first is the main opponent.
 * @param origin - The id of the player's origin. Left out of the link when it isn't one of the
 *   book's origins.
 */
export function groupFightHref(book: BookDef, enemies: readonly string[], origin?: string) {
  const params = new URLSearchParams({ book: book.slug });
  for (const id of enemies) params.append('group', id);
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  return `#/battler/fight?${params}`;
}

/**
 * Reads a group fight from the query parameters of a Battler fight link.
 *
 * @param params - The link's query parameters.
 * @param books - The books the group's book can come from.
 * @returns The book, origin, main enemy and companions, or `undefined` when the link isn't a
 *   valid group fight: it has fewer than 2 or more than `MAX_ENCOUNTER_ENEMIES` enemies, mixes in
 *   other fight parameters, or names a book, origin or enemy that doesn't exist.
 */
export function decodeGroupFight(params: URLSearchParams, books: readonly BookDef[]) {
  const ids = params.getAll('group');
  if (
    ids.length < 2 ||
    ids.length > MAX_ENCOUNTER_ENEMIES ||
    params.getAll('book').length !== 1 ||
    params.getAll('origin').length > 1 ||
    ['stock', 'enemy', 'level', 'gauntlet', PRACTICE_CHARACTER_PARAM].some((key) => params.has(key))
  ) {
    return undefined;
  }
  const source = books.find(({ slug }) => slug === params.get('book'));
  const origin = params.get('origin') ?? undefined;
  if (!source || (origin !== undefined && !source.origins?.some(({ id }) => id === origin)))
    return undefined;
  const members: EnemyDef[] = [];
  for (const id of ids) {
    const enemy = source.enemies.find((entry) => entry.id === id);
    if (!enemy) return undefined;
    members.push(enemy);
  }
  const [enemy, ...companions] = members;
  return { source, origin, enemy, companions };
}
