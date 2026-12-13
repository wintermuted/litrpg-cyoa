import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { compileBook, newGame, setEquipment, trade } from '@litrpg-cyoa/engine';
import { Shop } from './Shop';

const result = compileBook(
  'market',
  `
title: Market
start: start
stats: { str: 0 }
items:
  gold: Coins
  glove: { name: Glove, description: Good grip., equip: { str: 2 } }
  key: Key
inventory: { gold: 3 }
merchants:
  trader:
    name: Nessa
    currency: gold
    inventory:
      glove: { price: 3, buyBack: 2, stock: 1 }
      key: 5
`,
  [{ file: 'story.md', text: '## start\n{shop: trader}' }],
);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;

describe('shop controls', () => {
  it('shows authored currency, owned counts, stock and only supported selling controls', () => {
    const html = renderToStaticMarkup(
      <Shop book={book} state={newGame(book, 1)} onTrade={() => {}} />,
    );
    expect(html).toContain('Shop: Nessa');
    expect(html).toContain('Coins: 3');
    expect(html).toContain('Owned: 0');
    expect(html).toContain('Stock: 1');
    expect(html).toContain('Stock: Unlimited');
    expect(html).toMatch(/aria-label="Buy Key for 5 Coins" disabled=""/);
    expect(html).toMatch(/aria-label="Sell Glove for 2 Coins" disabled=""/);
    expect(html).not.toContain('Sell Key');
  });

  it('shows sold-out and equipped states after a purchase and restores buying after a sale', () => {
    const equipped = setEquipment(book, trade(book, newGame(book, 1), 'buy', 'glove'), 'glove');
    const html = renderToStaticMarkup(<Shop book={book} state={equipped} onTrade={() => {}} />);
    expect(html).toContain('(equipped)');
    expect(html).toContain('Owned: 1');
    expect(html).toMatch(/aria-label="Buy Glove for 3 Coins" disabled="">Sold out/);
    expect(html).not.toMatch(/aria-label="Sell Glove for 2 Coins" disabled/);
    const sold = trade(book, equipped, 'sell', 'glove');
    const after = renderToStaticMarkup(<Shop book={book} state={sold} onTrade={() => {}} />);
    expect(after).toContain('Stock: 1');
    expect(after).not.toContain('(equipped)');
    expect(after).toContain('Coins: 2');
  });
});
