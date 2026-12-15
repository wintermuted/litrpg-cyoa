import { attackElement, learnedSkills, newGame } from '@litrpg-cyoa/engine';
import { describe, expect, it } from 'vitest';
import {
  decodePracticeCharacter,
  DEFAULT_PRACTICE_CHARACTER,
  encodePracticeCharacter,
  equipPracticeWeapon,
  practiceCharacterBook,
  type PracticeCharacter,
} from './practiceCharacter';

describe('practice character links', () => {
  it('round-trips the loadout and initializes the corresponding engine character', () => {
    const character: PracticeCharacter = {
      ...DEFAULT_PRACTICE_CHARACTER,
      hp: 27,
      potion: 0,
      'battle-tonic': 3,
      skills: ['mend', 'venom-strike'],
      element: 'fire',
    };
    const token = encodePracticeCharacter(character);
    expect(token).toBe('1.27.2.3.0.1.3.5.fire');
    const decoded = decodePracticeCharacter(new URLSearchParams(`pc=${token}`));
    expect(decoded).toEqual(character);
    const source = practiceCharacterBook(decoded ?? undefined);
    const book = {
      ...source,
      passages: { arena: { id: 'arena', body: [], file: 'test', line: 1 } },
    };
    const state = newGame(book, 1, undefined, equipPracticeWeapon);
    expect(state.stats.hp).toBe(27);
    expect(book.stats.find(({ id }) => id === 'hp')?.max).toBe(27);
    expect(state.inventory.potion).toBe(0);
    expect(state.inventory['battle-tonic']).toBe(3);
    expect(learnedSkills(book, state).map(({ id }) => id)).toEqual(character.skills);
    expect(attackElement(book, state)).toBe('fire');
  });

  it('clamps whole numbers to the supported ranges', () => {
    const decoded = decodePracticeCharacter(
      new URLSearchParams('pc=1.900.-10.50.40.-2.2.0.physical'),
    );
    expect(decoded).toEqual({
      ...DEFAULT_PRACTICE_CHARACTER,
      hp: 100,
      str: 0,
      dex: 20,
      potion: 10,
      antidote: 0,
      'battle-tonic': 2,
    });
  });

  it('treats a missing or explicitly default loadout as the original character', () => {
    expect(encodePracticeCharacter(DEFAULT_PRACTICE_CHARACTER)).toBeUndefined();
    expect(decodePracticeCharacter(new URLSearchParams())).toBeUndefined();
    expect(
      decodePracticeCharacter(new URLSearchParams('pc=1.10.2.3.1.1.1.0.physical')),
    ).toBeUndefined();
  });

  it.each([
    'pc=',
    'pc=2.10.2.3.1.1.1.0.physical',
    'pc=1.9007199254740992.2.3.1.1.1.0.physical',
    'pc=1.10.2.3.1.1.1.8.physical',
    'pc=1.10.2.3.1.1.1.0.light',
    'pc=1.10.2.3.1.1.1.0.physical&pc=1.10.2.3.1.1.1.0.physical',
  ])('rejects malformed or unsupported customization (%s)', (query) => {
    expect(decodePracticeCharacter(new URLSearchParams(query))).toBeNull();
  });
});
