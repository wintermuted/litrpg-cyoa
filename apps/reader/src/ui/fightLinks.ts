import { isEnemyLevel, type BookDef, type EnemyDef } from '@litrpg-cyoa/engine';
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
