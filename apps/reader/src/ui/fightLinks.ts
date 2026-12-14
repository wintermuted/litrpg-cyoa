import type { BookDef, EnemyDef } from '@litrpg-cyoa/engine';

export function storyFightHref(book: BookDef, enemy: EnemyDef, origin?: string) {
  const params = new URLSearchParams({ book: book.slug, enemy: enemy.id });
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  return `#/battler/fight?${params}`;
}

export function stockFightHref(stock: string, level: number) {
  return `#/battler/fight?${new URLSearchParams({ stock, level: String(level) })}`;
}
