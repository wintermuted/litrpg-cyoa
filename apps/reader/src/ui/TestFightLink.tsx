import type { BookDef, EnemyDef } from '@litrpg-cyoa/engine';

export function TestFightLink({
  book,
  enemy,
  origin,
}: {
  book: BookDef;
  enemy: EnemyDef;
  origin?: string;
}) {
  const params = new URLSearchParams({ book: book.slug, enemy: enemy.id });
  if (origin && book.origins?.some((option) => option.id === origin)) {
    params.set('origin', origin);
  }
  return (
    <a
      href={`#/battler/fight?${params}`}
      target="_blank"
      rel="noopener"
      aria-label={`Test this fight: ${enemy.name} (opens in a new tab)`}
    >
      Test this fight
    </a>
  );
}
