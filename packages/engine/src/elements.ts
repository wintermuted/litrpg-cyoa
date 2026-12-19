import { skillEffects } from './skills';
import type {
  BookDef,
  DamageElement,
  ElementAffinity,
  EnemyDef,
  GameState,
  SkillDef,
} from './types';

/** Every damage type an attack can have. */
export const DAMAGE_ELEMENTS = ['physical', 'fire', 'frost', 'lightning', 'poison'] as const;

/** The display name of each damage type. */
export const elementNames: Record<DamageElement, string> = {
  physical: 'Physical',
  fire: 'Fire',
  frost: 'Frost',
  lightning: 'Lightning',
  poison: 'Poison',
};

/** The ways an enemy can react to a damage type, in the order they are checked. */
export const ELEMENT_AFFINITIES = ['weak', 'resist', 'immune'] as const;

/** The combat log phrase for a hit of each affinity. */
export const affinityPhrases: Record<ElementAffinity, string> = {
  weak: 'super effective',
  resist: 'resisted',
  immune: 'immune',
};

/** Returns whether a value is one of the damage types. */
export function isDamageElement(value: unknown): value is DamageElement {
  return DAMAGE_ELEMENTS.some((element) => element === value);
}

/**
 * Returns how an enemy reacts to a damage type, or `undefined` if it takes normal damage. If
 * the type is listed under several affinities, weak wins over resist and resist over immune.
 */
export function elementAffinity(
  enemy: Pick<EnemyDef, ElementAffinity>,
  element: DamageElement,
): ElementAffinity | undefined {
  return ELEMENT_AFFINITIES.find((affinity) => enemy[affinity]?.includes(element));
}

/**
 * Returns damage adjusted for an affinity. Weak hits deal half again (rounded up), resisted hits
 * half (rounded down, min 1), immune none, and no affinity leaves the damage unchanged.
 */
export function applyAffinity(damage: number, affinity?: ElementAffinity): number {
  if (affinity === 'weak') return Math.ceil(damage * 1.5);
  if (affinity === 'resist') return Math.max(1, Math.floor(damage / 2));
  if (affinity === 'immune') return 0;
  return damage;
}

/**
 * Returns the damage type of a player attack: the strike skill's element if it has one,
 * otherwise the equipped gear's, otherwise physical.
 */
export function attackElement(
  book: BookDef,
  state: Pick<GameState, 'equipment'>,
  skill?: SkillDef,
): DamageElement {
  const strike = skill && skillEffects(skill).find((effect) => effect.kind === 'strike');
  if (strike?.element) return strike.element;
  const gear = state.equipment ? book.items.find((item) => item.id === state.equipment) : undefined;
  return gear?.element ?? 'physical';
}

/**
 * Returns an enemy's affinities as text, such as "Weak to Fire · Resists Frost", or an empty
 * string when it has none.
 */
export function describeAffinities(enemy: Pick<EnemyDef, ElementAffinity>): string {
  const label = { weak: 'Weak to', resist: 'Resists', immune: 'Immune to' } as const;
  return ELEMENT_AFFINITIES.filter((affinity) => enemy[affinity]?.length)
    .map(
      (affinity) =>
        `${label[affinity]} ${enemy[affinity]!.map((element) => elementNames[element]).join(', ')}`,
    )
    .join(' · ');
}
