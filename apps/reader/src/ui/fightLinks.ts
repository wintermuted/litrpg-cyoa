import type { BookDef, EnemyDef } from '@litrpg-cyoa/engine';
import {
  encodePracticeCharacter,
  PRACTICE_CHARACTER_PARAM,
  type PracticeCharacter,
} from './practiceCharacter';

export function storyFightHref(book: BookDef, enemy: EnemyDef, origin?: string) {
  const params = new URLSearchParams({ book: book.slug, enemy: enemy.id });
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  return `#/battler/fight?${params}`;
}

export function stockFightHref(stock: string, level: number, character?: PracticeCharacter) {
  const params = new URLSearchParams({ stock, level: String(level) });
  const token = character && encodePracticeCharacter(character);
  if (token) params.set(PRACTICE_CHARACTER_PARAM, token);
  return `#/battler/fight?${params}`;
}
