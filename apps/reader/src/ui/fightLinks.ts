import type { BookDef, EnemyDef } from '@litrpg-cyoa/engine';

export function storyFightHref(book: BookDef, enemy: EnemyDef, origin?: string) {
  const params = new URLSearchParams({ book: book.slug, enemy: enemy.id });
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  return `#/battler/fight?${params}`;
}

export function stockFightHref(stock: string, level: number, loadout?: string) {
  const params = new URLSearchParams({ stock, level: String(level) });
  if (loadout) params.set('loadout', loadout);
  return `#/battler/fight?${params}`;
}
