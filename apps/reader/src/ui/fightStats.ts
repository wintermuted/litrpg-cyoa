import type { CombatReport } from '@litrpg-cyoa/engine';

/**
 * Returns statistics about a finished fight for the results screen.
 *
 * @returns The rounds fought; damage dealt and taken, including status damage; the player's
 *   attacks and hits; natural 20s (crits) and natural 1s (fumbles) on each side; healing items
 *   used; and the player's best and worst d20 attack rolls, or `null` if they never attacked.
 */
export function summarizeFight({ rounds, events }: CombatReport) {
  const stats = {
    rounds,
    damageDealt: 0,
    damageTaken: 0,
    attacks: 0,
    hits: 0,
    playerCrits: 0,
    playerFumbles: 0,
    enemyCrits: 0,
    enemyFumbles: 0,
    healingItemsUsed: 0,
    bestRoll: null as number | null,
    worstRoll: null as number | null,
  };
  for (const event of events) {
    if (event.kind === 'healing-item') {
      stats.healingItemsUsed++;
    } else if (event.kind === 'status-damage') {
      if (event.side === 'enemy') stats.damageDealt += event.damage;
      else stats.damageTaken += event.damage;
    } else if (event.attacker === 'player') {
      stats.attacks++;
      if (event.damage !== undefined) {
        stats.hits++;
        stats.damageDealt += event.damage;
      }
      if (event.roll === 20) stats.playerCrits++;
      if (event.roll === 1) stats.playerFumbles++;
      stats.bestRoll = Math.max(stats.bestRoll ?? event.roll, event.roll);
      stats.worstRoll = Math.min(stats.worstRoll ?? event.roll, event.roll);
    } else {
      stats.damageTaken += event.damage ?? 0;
      if (event.roll === 20) stats.enemyCrits++;
      if (event.roll === 1) stats.enemyFumbles++;
    }
  }
  return stats;
}
