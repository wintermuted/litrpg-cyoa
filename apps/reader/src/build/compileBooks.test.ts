import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkSave,
  choose,
  combatAction,
  newGame,
  rollCheck,
  setEquipment,
  type GameState,
} from '@litrpg-cyoa/engine';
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

  it('opens a different route and carry-in for each Sunken Vault origin', () => {
    const book = result.books.find((entry) => entry.slug === 'sunken-vault')!;
    const smuggler = newGame(book, 1, 'smuggler');
    const scholar = newGame(book, 1, 'scholar');
    const delver = newGame(book, 1, 'delver');
    const move = (state: GameState, target: string) =>
      choose(book, state, state.scene.choices.find((choice) => choice.target === target)!.id);

    expect(move(move(smuggler, 'smuggler_chute'), 'landing').inventory.lockpick).toBe(1);
    expect(move(move(scholar, 'guard'), 'charter_passage').flags.guard_bribed).toBe(true);
    expect(scholar.inventory.charter).toBe(1);
    const landing = move(move(smuggler, 'smuggler_chute'), 'landing');
    expect(landing.scene.choices.some((choice) => choice.target === 'delver_climb')).toBe(false);
    const down = move(move(move(move(delver, 'guard'), 'bribe'), 'stairs'), 'landing');
    expect(move(move(down, 'delver_climb'), 'rubble_ok').inventory.rope).toBe(1);
    expect(checkSave(book, JSON.parse(JSON.stringify(delver)))).toEqual({
      ok: true,
      state: delver,
    });
  });

  it('makes the gauntlet useful at the vault and risky at the exit; all three endings are reachable', () => {
    const book = result.books.find((entry) => entry.slug === 'sunken-vault')!;
    const move = (state: GameState, target: string) =>
      choose(book, state, state.scene.choices.find((choice) => choice.target === target)!.id);
    const start = newGame(book, 1, 'smuggler');
    const landing = move(move(start, 'smuggler_chute'), 'landing');
    const rubble = rollCheck(book, move(landing, 'rubble'), 0, 'max');
    const door = move(rubble, 'vault_door');
    expect(door.scene.choices.find((choice) => choice.target === 'forced')?.locked).toBe(true);
    const fight = move(move(setEquipment(book, door, 'gauntlet'), 'forced'), 'vault');
    expect(() => setEquipment(book, fight)).toThrow('during combat');

    const treasure = combatAction(book, fight, { kind: 'attack' }, 'max');
    const ascent = move(treasure, 'ascent');
    const confronted = rollCheck(book, ascent, 0, 3);
    expect(confronted.scene.passageId).toBe('confronted');
    const returnChalice = move(confronted, 'return_chalice');
    expect(returnChalice.inventory.chalice).toBe(0);
    const escape = rollCheck(book, setEquipment(book, ascent), 0, 3);
    expect(escape.scene.passageId).toBe('escape');

    let defeat = fight;
    for (let round = 0; round < 5; round++)
      defeat = combatAction(book, defeat, { kind: 'defend' }, 'max');
    expect(
      [escape, returnChalice, defeat].map((state) => {
        expect(state.scene.ending).toBe(true);
        return book.endings?.find((ending) => ending.passage === state.scene.passageId)?.title;
      }),
    ).toEqual(['Vaultbreaker', 'The Chalice Stays', 'Taken by the Tide']);
  });
});
