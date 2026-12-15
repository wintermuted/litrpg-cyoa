import { attackElement, learnedSkills, type EnemyDef } from '@litrpg-cyoa/engine';
import { describe, expect, it } from 'vitest';
import { practiceBook } from './practiceBattle';
import {
  customPracticeCharacter,
  decodePracticeLoadout,
  DEFAULT_PRACTICE_CODE,
  DEFAULT_PRACTICE_LOADOUT,
  encodePracticeLoadout,
  startPracticeFight,
  type PracticeLoadout,
} from './practiceLoadout';

describe('practice loadout links', () => {
  it('round-trips the default and a custom character into real starting combat state', () => {
    const loadout: PracticeLoadout = {
      stats: { hp: 30, str: 12, dex: 0 },
      items: { potion: 0, antidote: 9, 'battle-tonic': 2 },
      skills: 3,
      element: 'lightning',
    };
    const code = encodePracticeLoadout(loadout);
    expect(code).toBe('1uc009233');
    expect(decodePracticeLoadout(DEFAULT_PRACTICE_CODE)).toEqual(DEFAULT_PRACTICE_LOADOUT);
    expect(decodePracticeLoadout(code)).toEqual(loadout);

    const enemy: EnemyDef = {
      id: 'rat',
      name: 'Rat',
      hp: 5,
      attack: 1,
      defense: 1,
      damage: 1,
      fleeDc: 10,
    };
    const book = practiceBook(customPracticeCharacter(loadout), enemy.id, enemy);
    const state = startPracticeFight(book, 41, undefined, true);
    expect(state.stats).toEqual(loadout.stats);
    expect(state.inventory).toMatchObject(loadout.items);
    expect(book.stats.find(({ id }) => id === 'hp')?.max).toBe(30);
    expect(learnedSkills(book, state).map(({ id }) => id)).toEqual(['power-strike', 'second-wind']);
    expect(attackElement(book, state)).toBe('lightning');
    expect(startPracticeFight(book, 41, undefined, true)).toEqual(state);
  });

  it.each([
    '',
    '2a2311100',
    '1a231110',
    '1a2311100\n',
    '1A2311100',
    '102311100',
    '1v2311100',
    '1ad311100',
    '1a23a1100',
    '1a2311140',
    '1a2311105',
  ])('rejects invalid loadout %j', (code) => {
    expect(decodePracticeLoadout(code)).toBeUndefined();
  });
});
