import type { BookDef, EnemyDef } from '@litrpg-cyoa/engine';
import { groupFightHref, storyFightHref } from './fightLinks';

export function TestFightLink({
  book,
  enemy,
  origin,
  enemyGroup,
}: {
  book: BookDef;
  enemy: EnemyDef;
  origin?: string;
  enemyGroup?: string[];
}) {
  const group = enemyGroup?.length ? [enemy.id, ...enemyGroup] : undefined;
  return (
    <a
      href={group ? groupFightHref(book, group, origin) : storyFightHref(book, enemy, origin)}
      target="_blank"
      rel="noopener"
      aria-label={
        group
          ? 'Test group fight (opens in a new tab)'
          : `Test this fight: ${enemy.name} (opens in a new tab)`
      }
    >
      {group ? 'Test group fight' : 'Test this fight'}
    </a>
  );
}
