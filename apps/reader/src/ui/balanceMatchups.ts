import {
  MAX_ENEMY_LEVEL,
  scaleEnemy,
  scaleStoryEnemy,
  type BookDef,
  type EnemyDef,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import { stockFightHref, storyFightHref } from './fightLinks';
import { estimatePracticeOdds, practiceBook, STOCK_CHARACTER } from './practiceBattle';

/** The number of seeded fights simulated for each Balance lab matchup. */
export const LAB_RUNS = 100;
/** The win rate, in percent, at or above which a matchup is flagged as too easy. */
export const EASY_WIN_PERCENT = 98;
/** The win rate, in percent, at or below which a matchup is flagged as near-impossible. */
export const IMPOSSIBLE_WIN_PERCENT = 5;

/**
 * Returns the balance warning for a matchup's win rate.
 *
 * @param winPercent - The estimated win rate, from `0` to `100`.
 * @returns `'Too easy'`, `'Near-impossible'`, or `undefined` when the win rate is in between.
 */
export function balanceFlag(winPercent: number) {
  if (winPercent >= EASY_WIN_PERCENT) return 'Too easy';
  if (winPercent <= IMPOSSIBLE_WIN_PERCENT) return 'Near-impossible';
}

/** One practice fight measured by the Balance lab: an enemy against a character. */
export type Matchup = {
  /** The Battler link that opens this exact fight. Also identifies the matchup. */
  href: string;
  /** The book that provides the player character, or the stock character for stock enemies. */
  source: BookDef;
  /** The opponent, already scaled to the matchup's level. */
  enemy: EnemyDef;
  /** The id of the player's origin. Left out for the default character. */
  origin?: string;
};

/**
 * Returns the Balance lab's tables: one for the stock bestiary, with a column per level, and
 * one per book with enemies, with a column per origin.
 *
 * @param books - The books whose enemies to include. Books with no enemies are skipped.
 * @param stockEnemies - The stock bestiary.
 * @param storyLevel - The level to rescale stock-based story enemies to. Leave it out to keep
 *   their authored levels. Inline story enemies always keep their authored stats.
 */
export function balanceGroups(
  books: readonly BookDef[],
  stockEnemies: readonly StockEnemy[],
  storyLevel?: number,
) {
  const levels = Array.from({ length: MAX_ENEMY_LEVEL }, (_, i) => i + 1);
  const templates = new Map(stockEnemies.map((stock) => [stock.id, stock]));
  return [
    {
      id: 'stock',
      title: 'Stock bestiary',
      columns: levels.map((level) => `Lv ${level}`),
      rows: stockEnemies.map((stock) => ({
        id: stock.id,
        name: stock.name,
        matchups: levels.map((level): Matchup => ({
          href: stockFightHref(stock.id, level),
          source: STOCK_CHARACTER,
          enemy: scaleEnemy(stock, level),
        })),
      })),
    },
    ...books
      .filter((book) => book.enemies.length)
      .map((book) => {
        const origins = book.origins?.length
          ? book.origins
          : [{ id: undefined, name: 'Default character' }];
        return {
          id: `book:${book.slug}`,
          title: book.title,
          columns: origins.map((origin) => origin.name),
          rows: book.enemies.map((enemy) => {
            const template = enemy.stockId ? templates.get(enemy.stockId) : undefined;
            const level = template ? storyLevel : undefined;
            const opponent =
              template && level !== undefined ? scaleStoryEnemy(enemy, template, level) : enemy;
            return {
              id: enemy.id,
              name: enemy.name,
              matchups: origins.map((origin): Matchup => ({
                href: storyFightHref(book, enemy, origin.id, level),
                source: book,
                enemy: opponent,
                origin: origin.id,
              })),
            };
          }),
        };
      }),
  ];
}

/** Estimates a matchup's odds from {@link LAB_RUNS} simulated fights, attacking every round. */
export function measureMatchup({ source, enemy, origin }: Matchup) {
  return estimatePracticeOdds(practiceBook(source, enemy.id, enemy), origin, undefined, LAB_RUNS);
}
