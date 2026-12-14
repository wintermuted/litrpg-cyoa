import type { BookDef, EnemyDef } from '@litrpg-cyoa/engine';
import { storyFightHref } from './fightLinks';

export function TestFightLink({
  book,
  enemy,
  origin,
}: {
  book: BookDef;
  enemy: EnemyDef;
  origin?: string;
}) {
  return (
    <a
      href={storyFightHref(book, enemy, origin)}
      target="_blank"
      rel="noopener"
      aria-label={`Test this fight: ${enemy.name} (opens in a new tab)`}
    >
      Test this fight
    </a>
  );
}
