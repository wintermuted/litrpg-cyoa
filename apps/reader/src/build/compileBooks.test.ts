import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { choose, newGame } from '@litrpg-cyoa/engine';
import { compileBooks } from './compileBooks';

describe('bundled books', () => {
  const result = compileBooks(fileURLToPath(new URL('../../../../books', import.meta.url)));

  it('compile without errors', () => {
    expect(result.errors).toEqual([]);
    expect(result.books.length).toBeGreaterThan(0);
  });

  it('can be started and played', () => {
    const book = result.books.find((b) => b.slug === 'sunken-vault')!;
    const s = newGame(book, 1);
    expect(s.scene.markdown).toContain('Wren');
    const pews = choose(book, s, s.scene.choices.find((c) => c.target === 'pews')!.id);
    expect(pews.inventory.lockpick).toBe(1);
  });
});
