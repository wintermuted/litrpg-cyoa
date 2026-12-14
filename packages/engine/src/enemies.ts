import type { EnemyDef, EnemyStat, StockEnemy } from './types';

export const MAX_ENEMY_LEVEL = 10;
export const ENEMY_STATS = [
  'hp',
  'attack',
  'defense',
  'damage',
  'fleeDc',
] as const satisfies readonly EnemyStat[];

export function isEnemyLevel(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_ENEMY_LEVEL
  );
}

/** Level 1 uses the authored stats; missing growth is zero. */
export function scaleEnemy(stock: StockEnemy, level: number): EnemyDef {
  if (!isEnemyLevel(level))
    throw new Error(`Enemy level must be a whole number from 1 to ${MAX_ENEMY_LEVEL}`);
  const { growth, ...base } = stock;
  const enemy: EnemyDef = { ...base, level };
  for (const stat of ENEMY_STATS) {
    const value = base[stat] + (growth[stat] ?? 0) * (level - 1);
    if (!Number.isSafeInteger(value))
      throw new Error(
        `Enemy '${base.id}' ${stat} exceeds the safe integer range at level ${level}`,
      );
    enemy[stat] = value;
  }
  return enemy;
}
