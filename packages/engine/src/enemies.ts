import type { EnemyDamage, EnemyDef, EnemyStat, StockEnemy } from './types';

export const MAX_ENEMY_LEVEL = 10;
export const FIXED_ENEMY_STATS = [
  'hp',
  'attack',
  'defense',
  'fleeDc',
] as const satisfies readonly Exclude<EnemyStat, 'damage'>[];
export const ENEMY_STATS = [...FIXED_ENEMY_STATS, 'damage'] as const;

export function formatEnemyDamage(damage: EnemyDamage): string {
  if (typeof damage === 'number') return String(damage);
  const { count, sides, modifier } = damage;
  return `${count}d${sides}${modifier > 0 ? '+' : ''}${modifier || ''}`;
}

/** A critical hit rolls the damage dice twice (flat damage doubles); the modifier applies once. */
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

export function isEnemyLevel(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_ENEMY_LEVEL
  );
}

export function validateEnemyAbilityTotals(enemy: EnemyDef): void {
  const heavy = enemy.abilities?.find((ability) => ability.kind === 'heavy');
  const enrage = enemy.abilities?.find((ability) => ability.kind === 'enrage');
  if (!heavy && !enrage) return;
  const damage = enemy.damage;
  const critMax =
    typeof damage === 'number' ? 2 * damage : 2 * damage.count * damage.sides + damage.modifier;
  if (!Number.isSafeInteger(critMax + (heavy?.damageBonus ?? 0) + (enrage?.damageBonus ?? 0)))
    throw new Error(`Enemy '${enemy.id}' damage with abilities exceeds the safe integer range`);
  if (!Number.isSafeInteger(enemy.attack + (enrage?.attackBonus ?? 0) + 20))
    throw new Error(`Enemy '${enemy.id}' attack with abilities exceeds the safe integer range`);
}

/** Level 1 uses the authored stats; missing growth is zero. */
export function scaleEnemy(stock: StockEnemy, level: number): EnemyDef {
  if (!isEnemyLevel(level))
    throw new Error(`Enemy level must be a whole number from 1 to ${MAX_ENEMY_LEVEL}`);
  const { growth, ...base } = stock;
  const enemy: EnemyDef = { ...base, level };
  const checkRange = (stat: EnemyStat, maximum: number) => {
    if (!Number.isSafeInteger(maximum))
      throw new Error(
        `Enemy '${base.id}' ${stat} exceeds the safe integer range at level ${level}`,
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

/** Rebuild the scaling stats from the template, leaving the story enemy's other fields intact. */
export function scaleStoryEnemy(enemy: EnemyDef, stock: StockEnemy, level: number): EnemyDef {
  if (enemy.stockId !== stock.id || enemy.level === undefined)
    throw new Error(`Enemy '${enemy.id}' does not reference stock template '${stock.id}'`);
  if (level === enemy.level) return enemy;
  const { hp, attack, defense, damage, fleeDc } = scaleEnemy(stock, level);
  const scaled = { ...enemy, level, hp, attack, defense, damage, fleeDc };
  validateEnemyAbilityTotals(scaled);
  return scaled;
}
