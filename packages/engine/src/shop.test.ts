import { describe, expect, it } from 'vitest';
import { checkSave, choose, newGame, setEquipment, trade } from './engine';
import { combatBook, compileFixture } from './testFixtures';
import { storyMap } from './storyMap';

const yaml = `
title: Trading
start: start
stats: { str: 0 }
items:
  gold: Gold
  glove: { name: Glove, equip: { str: 2 } }
  key: Key
  token: Token
inventory: { gold: 6, glove: 1 }
merchants:
  nessa:
    currency: gold
    inventory:
      glove: { price: 4, buyBack: 2, stock: 1 }
      key: 2
      token: { price: 0, buyBack: 0, stock: 1 }
  other:
    currency: gold
    inventory:
      glove: { price: 4, stock: 1 }
`;
const md = `
## start
{give: gold}
Text roll: {{1d6}}.
{shop: nessa}
[[Unlock -> done | req: 1d6 > 0 && has(key)]]
[[Hidden -> done | if: has(key)]]
[[Other shop -> other]]
## other
{shop: other}
[[Back -> start]]
## done
Done.
`;
function fixture(settings = yaml, passages = md) {
  const result = compileFixture(settings, passages);
  if (!result.book) throw new Error(result.errors.join('\n'));
  return result.book;
}

describe('merchant trades', () => {
  const book = fixture();

  it('buys and sells immutable moves, updating gates without replaying effects, text or dice', () => {
    const start = newGame(book, 42);
    const before = structuredClone(start);
    expect(start.scene.choices[0].locked).toBe(true);
    const bought = trade(book, start, 'buy', 'key');
    expect(bought.inventory).toEqual({ gold: 5, glove: 1, key: 1 });
    expect(bought.scene.choices[0].locked).toBe(false);
    expect(bought.scene.choices.some((choice) => choice.text === 'Hidden')).toBe(true);
    expect(bought.turn).toBe(start.turn + 1);
    expect(bought.rng).toBe(start.rng);
    expect(bought.sceneDice).toEqual(start.sceneDice);
    expect(bought.scene.markdown).toBe(start.scene.markdown);
    expect(start).toEqual(before);
    expect(trade(book, start, 'buy', 'key')).toEqual(bought);
    const equipped = setEquipment(book, bought, 'glove');
    const sold = trade(book, equipped, 'sell', 'glove');
    expect(sold.inventory).toEqual({ gold: 7, glove: 0, key: 1 });
    expect(sold.equipment).toBeUndefined();
    expect(sold.shopStock).toEqual({ nessa: { glove: 2 } });
    expect(sold.scene.markdown).toBe(start.scene.markdown);
  });

  it('persists independent finite stock across visits and save/load and leaves unlimited offers unlimited', () => {
    const richBook = fixture(yaml.replace('gold: 6', 'gold: 10'));
    const start = newGame(richBook, 1);
    const bought = trade(richBook, start, 'buy', 'glove');
    expect(bought.shopStock).toEqual({ nessa: { glove: 0 } });
    expect(() => trade(richBook, bought, 'buy', 'glove')).toThrow('sold out');
    const restored = checkSave(richBook, JSON.parse(JSON.stringify(bought)));
    expect(restored).toEqual({ ok: true, state: bought });
    const other = choose(
      richBook,
      bought,
      bought.scene.choices.find((c) => c.target === 'other')!.id,
    );
    const second = trade(richBook, other, 'buy', 'glove');
    const returned = choose(richBook, second, 0);
    expect(returned.shopStock).toEqual({ nessa: { glove: 0 }, other: { glove: 0 } });
    expect(() => trade(richBook, returned, 'buy', 'glove')).toThrow('sold out');
  });

  it('restocks a sold copy, unequips sold gear even when another copy is owned, and respects zero-price trades', () => {
    const start = newGame(book, 1);
    const equipped = setEquipment(book, trade(book, start, 'buy', 'glove'), 'glove');
    const sold = trade(book, equipped, 'sell', 'glove');
    expect(sold.inventory.glove).toBe(1);
    expect(sold.equipment).toBeUndefined();
    expect(sold.shopStock?.nessa.glove).toBe(1);
    expect(trade(book, sold, 'buy', 'glove').shopStock?.nessa.glove).toBe(0);
    const free = trade(book, start, 'buy', 'token');
    expect(free.inventory.gold).toBe(start.inventory.gold);
    expect(trade(book, free, 'sell', 'token').inventory.token).toBe(0);
    expect(trade(book, trade(book, start, 'buy', 'key'), 'buy', 'key').shopStock).toBeUndefined();
  });

  it('rejects unavailable, unaffordable, unowned and overflowing trades without mutating state', () => {
    const start = newGame(book, 1);
    expect(() => trade(book, start, 'sell', 'key')).toThrow('does not buy');
    expect(() => trade(book, start, 'sell', 'token')).toThrow('do not own');
    expect(() => trade(book, start, 'buy', 'gold')).toThrow('not available');
    const fighting = newGame(combatBook(), 1);
    expect(() => trade(book, { ...start, combat: fighting.combat }, 'buy', 'key')).toThrow(
      'not available',
    );
    expect(() => trade(book, { ...start, inventory: { gold: 0 } }, 'buy', 'glove')).toThrow(
      'currency',
    );
    expect(() =>
      trade(book, { ...start, scene: { ...start.scene, shop: undefined } }, 'buy', 'key'),
    ).toThrow('not available');
    const overflow = { ...start, inventory: { gold: Number.MAX_SAFE_INTEGER, glove: 1 } };
    expect(() => trade(book, overflow, 'sell', 'glove')).toThrow('safe whole');
    expect(start.inventory).toEqual({ gold: 7, glove: 1 });
  });

  it('loads legacy saves and rejects malformed stock and undeclared shop access', () => {
    const start = newGame(book, 1);
    const legacy = structuredClone(start);
    delete legacy.scene.shop;
    expect(checkSave(book, legacy).ok).toBe(true);
    expect(checkSave(book, { ...legacy, bookVersion: 'before-shops' })).toMatchObject({
      ok: true,
      warning: expect.stringContaining('book was updated'),
    });
    for (const shopStock of [
      null,
      [],
      { missing: {} },
      { nessa: [] },
      { nessa: { missing: 1 } },
      { nessa: { key: 1 } },
      { nessa: { glove: -1 } },
      { nessa: { glove: 0.5 } },
      { nessa: { glove: '1' } },
      { nessa: { glove: Number.MAX_SAFE_INTEGER + 1 } },
    ]) {
      expect(checkSave(book, { ...start, shopStock }).ok).toBe(false);
    }
    expect(checkSave(book, { ...start, scene: { ...start.scene, shop: 'other' } }).ok).toBe(false);
    expect(checkSave(book, { ...start, scene: { ...start.scene, shop: 3 } }).ok).toBe(false);
  });

  it('does not label a shop-only passage as an ending', () => {
    const shopOnly = fixture(yaml, '## start\n{shop: nessa}');
    expect(newGame(shopOnly, 1).scene.ending).toBe(false);
    expect(storyMap(shopOnly).nodes[0].terminal).toBe(false);
  });

  it('reevaluates conditional shop availability after trading', () => {
    const conditional = fixture(
      yaml,
      md.replace('{shop: nessa}', '{if: !has(key)}{shop: nessa}{/if}'),
    );
    const state = trade(conditional, newGame(conditional, 1), 'buy', 'key');
    expect(state.scene.shop).toBeUndefined();
    expect(state.scene.choices[0].locked).toBe(false);
    expect(() => trade(conditional, state, 'buy', 'glove')).toThrow('not available');
  });
});
