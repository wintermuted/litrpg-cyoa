import { useTranslation } from 'react-i18next';
import type { BookDef, EnemyDef } from '@litrpg-cyoa/engine';
import { groupFightHref, storyFightHref } from './fightLinks';

/** Shows a link that opens a practice fight against a story enemy or group in a new tab. */
export function TestFightLink({
  book,
  enemy,
  origin,
  enemyGroup,
}: {
  /** The book the enemy and player character come from. */
  book: BookDef;
  /** The enemy to fight, or the main enemy of a group. */
  enemy: EnemyDef;
  /** The id of the player's origin. Leave it out for the default character. */
  origin?: string;
  /** The ids of the enemies fought alongside `enemy`. Leave it out or empty for a solo fight. */
  enemyGroup?: string[];
}) {
  const { t } = useTranslation();
  const group = enemyGroup?.length ? [enemy.id, ...enemyGroup] : undefined;
  return (
    <a
      href={group ? groupFightHref(book, group, origin) : storyFightHref(book, enemy, origin)}
      target="_blank"
      rel="noopener"
      aria-label={
        group
          ? t('battler.testFight.groupLabel')
          : t('battler.testFight.soloLabel', { name: enemy.name })
      }
    >
      {group ? t('battler.testFight.group') : t('battler.testFight.solo')}
    </a>
  );
}
