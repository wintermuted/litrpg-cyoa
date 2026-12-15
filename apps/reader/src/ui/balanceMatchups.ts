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

export const LAB_RUNS = 100;
export const EASY_WIN_PERCENT = 98;
export const IMPOSSIBLE_WIN_PERCENT = 5;

export function balanceFlag(winPercent: number) {
  if (winPercent >= EASY_WIN_PERCENT) return 'Too easy';
  if (winPercent <= IMPOSSIBLE_WIN_PERCENT) return 'Near-impossible';
}

export type Matchup = {
  href: string;
  source: BookDef;
  enemy: EnemyDef;
  origin?: string;
};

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

export function measureMatchup({ source, enemy, origin }: Matchup) {
  return estimatePracticeOdds(practiceBook(source, enemy.id, enemy), origin, undefined, LAB_RUNS);
}
