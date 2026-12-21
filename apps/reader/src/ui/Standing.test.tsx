import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { compileBook, choose, newGame } from '@litrpg-cyoa/engine';
import { CharacterSheet } from './CharacterSheet';
import { Journal } from './Journal';

const result = compileBook(
  'standing',
  `
title: People
start: start
npcs:
  dagny:
    name: Dagny Rusk
    thresholds: { wary: -1, friendly: 3 }
`,
  [{ file: 'story.md', text: '## start\n[[Help -> help]]\n## help\n{set: npc.dagny = 3}\nDone.' }],
);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;

describe('relationship presentation', () => {
  it('hides unknown names and derives sheet and journal labels from the current state', () => {
    const start = newGame(book, 1);
    const sheet = (state: typeof start) =>
      renderToStaticMarkup(
        <CharacterSheet
          book={book}
          state={state}
          showFlags={false}
          onToggleFlags={() => {}}
          onSpendPoints={() => {}}
          onEquipmentChange={() => {}}
          onUseItem={() => {}}
        />,
      );
    const journal = (state: typeof start) =>
      renderToStaticMarkup(<Journal book={book} state={state} defaultOpen />);
    expect(sheet(start)).not.toContain('Dagny');
    expect(journal(start)).not.toContain('Dagny');
    const helped = choose(book, start, 0);
    expect(sheet(helped)).toContain('aria-label="NPC standing"');
    expect(sheet(helped)).toContain('Dagny Rusk');
    expect(sheet(helped)).toContain('friendly (3)');
    expect(journal(helped).replace(/<[^>]+>/g, '')).toContain('Dagny Rusk: friendly (3)');
    expect(sheet(start)).not.toContain('Dagny');
  });
});
