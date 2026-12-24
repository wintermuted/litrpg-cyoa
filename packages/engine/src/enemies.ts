import { engineError } from './messages';
import type { EnemyDamage, EnemyDef, EnemyStat, StockEnemy } from './types';

/** The highest level a stock enemy can be scaled to. */
export const MAX_ENEMY_LEVEL = 10;
/** The enemy stats that are plain numbers, as opposed to damage, which can be dice. */
export const FIXED_ENEMY_STATS = [
  'hp',
  'attack',
  'defense',
  'fleeDc',
] as const satisfies readonly Exclude<EnemyStat, 'damage'>[];
/** Every enemy stat that grows with level. */
export const ENEMY_STATS = [...FIXED_ENEMY_STATS, 'damage'] as const;

/** Returns enemy damage as text: the flat number, or dice notation such as `1d6+2`. */
export function formatEnemyDamage(damage: EnemyDamage): string {
  if (typeof damage === 'number') return String(damage);
  const { count, sides, modifier } = damage;
  return `${count}d${sides}${modifier > 0 ? '+' : ''}${modifier || ''}`;
}

/**
 * Rolls enemy damage. A critical hit rolls the damage dice twice (flat damage doubles); the
 * modifier applies once.
 *
 * @param damage - The flat damage or dice to roll.
 * @param roll - Returns one die roll for a die with the given number of sides.
 * @param critical - Whether the hit is critical. Defaults to `false`.
 */
export function rollEnemyDamage(
  damage: EnemyDamage,
  roll: (sides: number) => number,
  critical = false,
): number {
  if (typeof damage === 'number') return critical ? damage * 2 : damage;
  let total = damage.modifier;
  const count = critical ? damage.count * 2 : damage.count;
  for (let i = 0; i < count; i++) total += roll(damage.sides);
  return total;
}

/** Returns whether a value is a whole number from 1 to `MAX_ENEMY_LEVEL`. */
export function isEnemyLevel(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_ENEMY_LEVEL
  );
}

/**
 * Checks that an enemy's heaviest possible hit and best attack total, with its heavy and enrage
 * bonuses, stay within the safe integer range.
 *
 * @throws `EngineError` if the enemy's maximum damage or attack total isn't a safe integer.
 */
export function validateEnemyAbilityTotals(enemy: EnemyDef): void {
  const heavy = enemy.abilities?.find((ability) => ability.kind === 'heavy');
  const enrage = enemy.abilities?.find((ability) => ability.kind === 'enrage');
  if (!heavy && !enrage) return;
  const damage = enemy.damage;
  const critMax =
    typeof damage === 'number' ? 2 * damage : 2 * damage.count * damage.sides + damage.modifier;
  const { id } = enemy;
  if (!Number.isSafeInteger(critMax + (heavy?.damageBonus ?? 0) + (enrage?.damageBonus ?? 0)))
    throw engineError(
      'compile.enemy.abilityDamageUnsafe',
      `Enemy '${id}' damage with abilities exceeds the safe integer range`,
      { id },
    );
  if (!Number.isSafeInteger(enemy.attack + (enrage?.attackBonus ?? 0) + 20))
    throw engineError(
      'compile.enemy.abilityAttackUnsafe',
      `Enemy '${id}' attack with abilities exceeds the safe integer range`,
      { id },
    );
}

/**
 * Returns a stock enemy scaled to a level. Level 1 uses the authored stats; each level above adds
 * the stat's growth, and missing growth is zero. Damage growth is added to the modifier of dice
 * damage.
 *
 * @throws `Error` if the level isn't a whole number from 1 to `MAX_ENEMY_LEVEL`.
 * @throws `EngineError` if a scaled stat or ability total leaves the safe integer range.
 */
export function scaleEnemy(stock: StockEnemy, level: number): EnemyDef {
  if (!isEnemyLevel(level))
    throw new Error(`Enemy level must be a whole number from 1 to ${MAX_ENEMY_LEVEL}`);
  const { growth, ...base } = stock;
  const enemy: EnemyDef = { ...base, level };
  const checkRange = (stat: EnemyStat, maximum: number) => {
    if (!Number.isSafeInteger(maximum))
      throw engineError(
        'compile.enemy.scaledUnsafe',
        `Enemy '${base.id}' ${stat} exceeds the safe integer range at level ${level}`,
        { id: base.id, field: stat, level },
      );
  };
  for (const stat of FIXED_ENEMY_STATS) {
    enemy[stat] = base[stat] + (growth[stat] ?? 0) * (level - 1);
    checkRange(stat, enemy[stat]);
  }
  const damageGrowth = (growth.damage ?? 0) * (level - 1);
  if (typeof base.damage === 'number') {
    enemy.damage = base.damage + damageGrowth;
    checkRange('damage', enemy.damage);
  } else {
    const { count, sides } = base.damage;
    const modifier = base.damage.modifier + damageGrowth;
    checkRange('damage', count * sides + modifier);
    enemy.damage = { count, sides, modifier };
  }
  validateEnemyAbilityTotals(enemy);
  return enemy;
}

/**
 * Returns a story enemy rescaled to a new level, rebuilding the scaling stats from its stock
 * template and leaving its other fields intact. Returns the same enemy if the level is unchanged.
 *
 * @throws `Error` if the enemy wasn't built from this template, or if the level isn't a whole
 * number from 1 to `MAX_ENEMY_LEVEL`.
 * @throws `EngineError` if a scaled stat or ability total leaves the safe integer range.
 */
export function scaleStoryEnemy(enemy: EnemyDef, stock: StockEnemy, level: number): EnemyDef {
  if (enemy.stockId !== stock.id || enemy.level === undefined)
    throw new Error(`Enemy '${enemy.id}' does not reference stock template '${stock.id}'`);
  if (level === enemy.level) return enemy;
  const { hp, attack, defense, damage, fleeDc } = scaleEnemy(stock, level);
  const scaled = { ...enemy, level, hp, attack, defense, damage, fleeDc };
  validateEnemyAbilityTotals(scaled);
  return scaled;
}
