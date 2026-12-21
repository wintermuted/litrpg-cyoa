import {
  createRng,
  newGame,
  scaleEnemy,
  type BookDef,
  type GameState,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import type { TFunction } from 'i18next';
import { currentFormatters } from '../i18n/formatters';
import { combatEvents } from './combatEffects';
import { summarizeFight } from './fightStats';
import { practiceBook, STOCK_CHARACTER } from './practiceBattle';

/** The number of fights in a Gauntlet run. Opponent levels rise from `1` to this number. */
export const GAUNTLET_FIGHTS = 5;
const MAX_HEALTH = 18;
const HEAL_REWARD = 6;

const GAUNTLET_CHARACTER: BookDef = {
  ...STOCK_CHARACTER,
  stats: STOCK_CHARACTER.stats.map((stat) =>
    stat.id === 'hp' ? { ...stat, default: MAX_HEALTH, max: MAX_HEALTH } : stat,
  ),
};

/** The rewards the player can choose between after each Gauntlet win except the last. */
export const GAUNTLET_REWARDS = [{ id: 'heal' }, { id: 'potion' }, { id: 'strength' }] as const;

/** The id of a Gauntlet reward. */
export type GauntletReward = (typeof GAUNTLET_REWARDS)[number]['id'];

/**
 * Returns the text on the button that picks a Gauntlet reward, in the reader's language.
 *
 * @param t - The translation function.
 * @param id - The reward.
 */
export function gauntletRewardLabel(t: TFunction, id: GauntletReward): string {
  if (id === 'heal')
    return t('engine.gauntletReward.heal', { amount: currentFormatters().number(HEAL_REWARD) });
  return id === 'potion' ? t('engine.gauntletReward.potion') : t('engine.gauntletReward.strength');
}
/** The player's stats, inventory and dice state, carried from one Gauntlet fight to the next. */
export type GauntletCarry = Pick<GameState, 'stats' | 'inventory' | 'rng'>;
/** The running totals of a Gauntlet run. */
export type GauntletTotals = {
  /** The number of fights won so far. */
  wins: number;
  /** The number of rounds fought so far. */
  rounds: number;
  /** The total damage the player has dealt, including damage from status effects. */
  damageDealt: number;
  /** The total damage the player has taken, including damage from status effects. */
  damageTaken: number;
};

/**
 * Returns the opponents of a Gauntlet run, scaled to levels `1` to {@link GAUNTLET_FIGHTS}.
 *
 * Opponents are drawn at random without repeats until every stock enemy has been used. The same
 * seed always gives the same opponents.
 *
 * @param stock - The stock enemies to draw from.
 * @param seed - The run's seed.
 * @throws `Error` if `stock` is empty.
 */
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

/**
 * Returns a book that runs one Gauntlet fight against an enemy, with the Gauntlet character and
 * no way to flee.
 */
export function gauntletBook(enemy: BookDef['enemies'][number]) {
  return practiceBook(GAUNTLET_CHARACTER, enemy.id, enemy, { allowFlee: false });
}

/**
 * Starts a Gauntlet fight.
 *
 * @param book - The fight's book, from {@link gauntletBook}.
 * @param seed - The run's seed. Only used for the first fight, since later fights continue the
 *   carried dice state.
 * @param carry - The player's state from the previous fight. Leave it out for the first fight to
 *   start with the Gauntlet character's defaults.
 */
export function startGauntletFight(book: BookDef, seed: number, carry?: GauntletCarry) {
  return newGame(book, seed, undefined, (state) => {
    if (!carry) return;
    state.stats = { ...carry.stats };
    state.inventory = { ...carry.inventory };
    state.rng = carry.rng;
  });
}

/**
 * Returns the state to carry into the next fight after the player picks a reward. Healing can't
 * raise health above the Gauntlet character's maximum.
 */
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

/**
 * Returns the run's totals with a finished fight added. Damage comes from the fight's combat
 * report when it has one, or else from its combat log.
 *
 * @param totals - The totals before the fight. Not changed.
 * @param fight - The game state after the fight ended.
 */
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

/**
 * Returns the number of rounds a finished fight took, from its combat report or, failing that,
 * the last line of its combat log. Returns `0` when neither says.
 */
export function finishedFightRounds(fight: GameState) {
  if (fight.scene.combatReport) return fight.scene.combatReport.rounds;
  // The final line of a finished arena encounter is tagged with its last round.
  const last = fight.scene.combatLog?.at(-1);
  return typeof last === 'object' ? (last.round ?? 0) : 0;
}
