import {
  createRng,
  newGame,
  scaleEnemy,
  type BookDef,
  type GameState,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import { combatEvents } from './combatEffects';
import { summarizeFight } from './fightStats';
import { practiceBook, STOCK_CHARACTER } from './practiceBattle';

export const GAUNTLET_FIGHTS = 5;
const MAX_HEALTH = 18;
const HEAL_REWARD = 6;

const GAUNTLET_CHARACTER: BookDef = {
  ...STOCK_CHARACTER,
  stats: STOCK_CHARACTER.stats.map((stat) =>
    stat.id === 'hp' ? { ...stat, default: MAX_HEALTH, max: MAX_HEALTH } : stat,
  ),
};

export const GAUNTLET_REWARDS = [
  { id: 'heal', label: `Recover up to ${HEAL_REWARD} HP` },
  { id: 'potion', label: 'Gain a healing potion' },
  { id: 'strength', label: 'Gain +1 Strength for this run' },
] as const;

export type GauntletReward = (typeof GAUNTLET_REWARDS)[number]['id'];
export type GauntletCarry = Pick<GameState, 'stats' | 'inventory' | 'rng'>;
export type GauntletTotals = {
  wins: number;
  rounds: number;
  damageDealt: number;
  damageTaken: number;
};

export function gauntletOpponents(stock: readonly StockEnemy[], seed: number) {
  if (!stock.length) throw new Error('Gauntlet requires stock opponents');
  const rng = createRng(seed);
  let pool = [...stock];
  return Array.from({ length: GAUNTLET_FIGHTS }, (_, index) => {
    if (!pool.length) pool = [...stock];
    const [enemy] = pool.splice(rng.int(0, pool.length - 1), 1);
    return scaleEnemy(enemy, index + 1);
  });
}

export function gauntletBook(enemy: BookDef['enemies'][number]) {
  return practiceBook(GAUNTLET_CHARACTER, enemy.id, enemy, { allowFlee: false });
}

export function startGauntletFight(book: BookDef, seed: number, carry?: GauntletCarry) {
  return newGame(book, seed, undefined, (state) => {
    if (!carry) return;
    state.stats = { ...carry.stats };
    state.inventory = { ...carry.inventory };
    state.rng = carry.rng;
  });
}

export function applyGauntletReward(fight: GauntletCarry, reward: GauntletReward): GauntletCarry {
  const { stats, inventory, rng } = fight;
  switch (reward) {
    case 'heal':
      return {
        stats: { ...stats, hp: Math.min(MAX_HEALTH, stats.hp + HEAL_REWARD) },
        inventory,
        rng,
      };
    case 'potion':
      return { stats, inventory: { ...inventory, potion: (inventory.potion ?? 0) + 1 }, rng };
    case 'strength':
      return { stats: { ...stats, str: stats.str + 1 }, inventory, rng };
  }
}

export function summarizeGauntletFight(totals: GauntletTotals, fight: GameState): GauntletTotals {
  const log = fight.scene.combatLog ?? [];
  const next = {
    ...totals,
    wins: totals.wins + Number(fight.scene.passageId === 'victory'),
    rounds: totals.rounds + finishedFightRounds(fight),
  };
  if (fight.scene.combatReport) {
    const stats = summarizeFight(fight.scene.combatReport);
    next.damageDealt += stats.damageDealt;
    next.damageTaken += stats.damageTaken;
    return next;
  }
  for (const event of combatEvents(log)) {
    if (event.kind === 'enemy-hit') next.damageDealt += event.amount;
    if (event.kind === 'player-hit') next.damageTaken += event.amount;
    if (event.kind === 'status-damage') {
      if (event.side === 'enemy') next.damageDealt += event.amount;
      else next.damageTaken += event.amount;
    }
  }
  return next;
}

export function finishedFightRounds(fight: GameState) {
  if (fight.scene.combatReport) return fight.scene.combatReport.rounds;
  // The final line of a finished arena encounter is tagged with its last round.
  return Number(/^Round (\d+):/.exec(fight.scene.combatLog?.at(-1) ?? '')?.[1] ?? 0);
}
