import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { compileBook, newGame, setEquipment } from '@litrpg-cyoa/engine';
import { Inventory } from './Inventory';

const result = compileBook(
  'inventory',
  `
title: Pack
start: start
stats:
  hp: { name: Health, default: 10, min: 0, max: 10 }
  dex: { name: Dexterity, default: 2 }
  str: { name: Strength, default: 1 }
items:
  gold: Gold
  potion: { name: Potion, description: Smells of mint., heal: 4 }
  cloak: { name: Cloak, equip: { dex: 2, str: -1 } }
  map: Old map
inventory: { gold: 5, potion: 2, cloak: 1, map: 1 }
merchants:
  vendor: { name: Vendor, currency: gold, inventory: { potion: 2 } }
`,
  [{ file: 'story.md', text: '## start\n{shop: vendor}' }],
);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;
const render = (state = newGame(book, 1)) =>
  renderToStaticMarkup(
    <Inventory book={book} state={state} onEquipmentChange={() => {}} onUseItem={() => {}} />,
  );

describe('inventory', () => {
  it('pins currency, groups items and shows descriptions and effects inline', () => {
    const html = render();
    expect(html).toContain('aria-label="Currency"');
    expect(html).toContain('<strong>5</strong> Gold');
    expect(html).not.toContain('<span class="item-name">Gold</span>');
    expect(html).toContain('<h4>Gear</h4>');
    expect(html).toContain('<h4>Consumables</h4>');
    expect(html).toContain('Smells of mint.');
    expect(html).toContain('Heals 4');
    expect(html).toContain('<li class="positive">+2 Dexterity</li>');
    expect(html).toContain('<li class="negative">-1 Strength</li>');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Use Potion"/);
  });

  it('highlights equipped gear and enables healing when hurt', () => {
    const state = setEquipment(book, newGame(book, 1), 'cloak');
    state.stats.hp = 5;
    const html = render(state);
    expect(html).toContain('<h4>Equipped</h4>');
    expect(html).toContain('item-card equipped');
    expect(html).toContain('aria-label="Remove Cloak"');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*aria-label="Use Potion"/);
  });
});
