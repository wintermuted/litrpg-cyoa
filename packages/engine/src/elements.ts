import { skillEffects } from './skills';
import type {
  BookDef,
  DamageElement,
  ElementAffinity,
  EnemyDef,
  GameState,
  SkillDef,
} from './types';

export const DAMAGE_ELEMENTS = ['physical', 'fire', 'frost', 'lightning', 'poison'] as const;

export const elementNames: Record<DamageElement, string> = {
  physical: 'Physical',
  fire: 'Fire',
  frost: 'Frost',
  lightning: 'Lightning',
  poison: 'Poison',
};

export const ELEMENT_AFFINITIES = ['weak', 'resist', 'immune'] as const;

export const affinityPhrases: Record<ElementAffinity, string> = {
  weak: 'super effective',
  resist: 'resisted',
  immune: 'immune',
};

export function isDamageElement(value: unknown): value is DamageElement {
  return DAMAGE_ELEMENTS.some((element) => element === value);
}

export function elementAffinity(
  enemy: Pick<EnemyDef, ElementAffinity>,
  element: DamageElement,
): ElementAffinity | undefined {
  return ELEMENT_AFFINITIES.find((affinity) => enemy[affinity]?.includes(element));
}

/** Weak hits deal half again (rounded up), resisted hits half (rounded down, min 1), immune none. */
export function applyAffinity(damage: number, affinity?: ElementAffinity): number {
  if (affinity === 'weak') return Math.ceil(damage * 1.5);
  if (affinity === 'resist') return Math.max(1, Math.floor(damage / 2));
  if (affinity === 'immune') return 0;
  return damage;
}

/** A strike skill's element wins; otherwise the equipped gear's; otherwise physical. */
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

/** e.g. "Weak to Fire · Resists Frost"; empty when the enemy has no affinities. */
export function describeAffinities(enemy: Pick<EnemyDef, ElementAffinity>): string {
  const label = { weak: 'Weak to', resist: 'Resists', immune: 'Immune to' } as const;
  return ELEMENT_AFFINITIES.filter((affinity) => enemy[affinity]?.length)
    .map(
      (affinity) =>
        `${label[affinity]} ${enemy[affinity]!.map((element) => elementNames[element]).join(', ')}`,
    )
    .join(' · ');
}
