import {
  MAX_ENEMY_LEVEL,
  scaleEnemy,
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

export function balanceGroups(books: readonly BookDef[], stockEnemies: readonly StockEnemy[]) {
  const levels = Array.from({ length: MAX_ENEMY_LEVEL }, (_, i) => i + 1);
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
          rows: book.enemies.map((enemy) => ({
            id: enemy.id,
            name: enemy.name,
            matchups: origins.map((origin): Matchup => ({
              href: storyFightHref(book, enemy, origin.id),
              source: book,
              enemy,
              origin: origin.id,
            })),
          })),
        };
      }),
  ];
}

export function measureMatchup({ source, enemy, origin }: Matchup) {
  return estimatePracticeOdds(practiceBook(source, enemy.id, enemy), origin, undefined, LAB_RUNS);
}
