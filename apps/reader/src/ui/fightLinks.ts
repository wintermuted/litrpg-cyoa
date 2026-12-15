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

export function storyLevelOverride(enemy: EnemyDef, level?: number) {
  return enemy.stockId && isEnemyLevel(level) && level !== enemy.level ? level : undefined;
}

export function storyFightHref(book: BookDef, enemy: EnemyDef, origin?: string, level?: number) {
  const params = new URLSearchParams({ book: book.slug, enemy: enemy.id });
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  const override = storyLevelOverride(enemy, level);
  if (override !== undefined) params.set('level', String(override));
  return `#/battler/fight?${params}`;
}

export function stockFightHref(stock: string, level: number, character?: PracticeCharacter) {
  const params = new URLSearchParams({ stock, level: String(level) });
  const token = character && encodePracticeCharacter(character);
  if (token) params.set(PRACTICE_CHARACTER_PARAM, token);
  return `#/battler/fight?${params}`;
}

export function groupFightHref(book: BookDef, enemies: readonly string[], origin?: string) {
  const params = new URLSearchParams({ book: book.slug });
  for (const id of enemies) params.append('group', id);
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  return `#/battler/fight?${params}`;
}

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
