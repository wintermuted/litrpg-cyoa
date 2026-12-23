import type {
  CombatStatus,
  DamageElement,
  ElementAffinity,
  EnemyDamage,
  EnemyDef,
} from '@litrpg-cyoa/engine';
import type { TFunction } from 'i18next';
import { createFormatters, type Formatters } from './formatters';

/** The element affinities, in the order they are described. */
const AFFINITIES = ['weak', 'resist', 'immune'] as const satisfies readonly ElementAffinity[];

/** Returns the display name of a damage type, such as "Fire". */
export function elementName(t: TFunction, element: DamageElement): string {
  return t(`terms.element.${element}`);
}

/**
 * Returns an enemy's damage as text in the reader's language: the flat number, or dice such as
 * `1d6+2` in the catalog's dice notation, with the numbers formatted for the locale. Author
 * notation, as typed in the enemy editor, comes from the engine's `formatEnemyDamage` instead.
 *
 * @param t - The translation function.
 * @param format - The formatters for the reader's language.
 * @param damage - The flat damage or dice.
 */
export function enemyDamageText(
  t: TFunction,
  format: Pick<Formatters, 'number' | 'signed'>,
  damage: EnemyDamage,
): string {
  if (typeof damage === 'number') return format.number(damage);
  const dice = { number: format.number(damage.count), sides: format.number(damage.sides) };
  return damage.modifier
    ? t('terms.diceModifier', { ...dice, modifier: format.signed(damage.modifier) })
    : t('terms.dice', dice);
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
