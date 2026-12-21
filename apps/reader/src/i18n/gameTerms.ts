import type { CombatStatus, DamageElement, ElementAffinity, EnemyDef } from '@litrpg-cyoa/engine';
import type { TFunction } from 'i18next';
import { createFormatters } from './formatters';

/** The element affinities, in the order they are described. */
const AFFINITIES = ['weak', 'resist', 'immune'] as const satisfies readonly ElementAffinity[];

/** Returns the display name of a damage type, such as "Fire". */
export function elementName(t: TFunction, element: DamageElement): string {
  return t(`terms.element.${element}`);
}

/** Returns the display name of a combat status, such as "Poison". */
export function statusName(t: TFunction, kind: CombatStatus['kind']): string {
  return t(`terms.status.${kind}`);
}

/**
 * Returns an enemy's affinities as text, such as "Weak to Fire · Resists Frost", or an empty
 * string when it has none.
 *
 * @param t - The translation function.
 * @param enemy - The enemy's affinity lists.
 * @param locale - The language to join element names in.
 */
export function describeAffinities(
  t: TFunction,
  enemy: Pick<EnemyDef, ElementAffinity>,
  locale: string,
): string {
  const { list } = createFormatters(locale);
  return AFFINITIES.filter((affinity) => enemy[affinity]?.length)
    .map((affinity) =>
      t(`terms.affinity.${affinity}`, {
        elements: list(
          enemy[affinity]!.map((element) => elementName(t, element)),
          { type: 'unit', style: 'short' },
        ),
      }),
    )
    .join(' · ');
}
