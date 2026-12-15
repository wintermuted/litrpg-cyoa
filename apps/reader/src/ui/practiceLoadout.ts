import { newGame, type BookDef, type DamageElement, type SkillDef } from '@litrpg-cyoa/engine';
import { STOCK_CHARACTER } from './practiceBattle';

// Field order, element order and skill bits are part of the version 1 fight-link format.
export const PRACTICE_STATS = [
  { id: 'hp', label: 'Health', min: 1, max: 30 },
  { id: 'str', label: 'Strength', min: 0, max: 12 },
  { id: 'dex', label: 'Dexterity', min: 0, max: 12 },
] as const;
export const PRACTICE_ITEMS = ['potion', 'antidote', 'battle-tonic'] as const;
export const MAX_PRACTICE_ITEMS = 9;
export const PRACTICE_ELEMENTS = [
  'physical',
  'fire',
  'frost',
  'lightning',
  'poison',
] as const satisfies readonly DamageElement[];
export const PRACTICE_SKILLS: readonly SkillDef[] = [
  {
    id: 'power-strike',
    name: 'Power strike',
    description: 'Strike for +3 damage.',
    usesPerFight: 2,
    effect: { kind: 'strike', attackBonus: 0, damageBonus: 3 },
  },
  {
    id: 'second-wind',
    name: 'Second wind',
    description: 'Recover 4 health.',
    usesPerFight: 1,
    effect: { kind: 'heal', amount: 4 },
  },
];

export type PracticeLoadout = {
  stats: Record<(typeof PRACTICE_STATS)[number]['id'], number>;
  items: Record<(typeof PRACTICE_ITEMS)[number], number>;
  skills: number;
  element: DamageElement;
};

export const DEFAULT_PRACTICE_LOADOUT: PracticeLoadout = {
  stats: { hp: 10, str: 2, dex: 3 },
  items: { potion: 1, antidote: 1, 'battle-tonic': 1 },
  skills: 0,
  element: 'physical',
};

export function encodePracticeLoadout({ stats, items, skills, element }: PracticeLoadout): string {
  return `1${[
    ...PRACTICE_STATS.map(({ id }) => stats[id]),
    ...PRACTICE_ITEMS.map((id) => items[id]),
    skills,
    PRACTICE_ELEMENTS.indexOf(element),
  ]
    .map((value) => value.toString(36))
    .join('')}`;
}

export const DEFAULT_PRACTICE_CODE = encodePracticeLoadout(DEFAULT_PRACTICE_LOADOUT);

export function decodePracticeLoadout(code: string): PracticeLoadout | undefined {
  if (!/^1[0-9a-z]{8}$/.test(code) || code.length !== 9) return undefined;
  const [hp, str, dex, potion, antidote, tonic, skills, elementIndex] = Array.from(
    code.slice(1),
    (digit) => parseInt(digit, 36),
  );
  const stats = { hp, str, dex };
  const element = PRACTICE_ELEMENTS[elementIndex];
  if (
    PRACTICE_STATS.some(({ id, min, max }) => stats[id] < min || stats[id] > max) ||
    [potion, antidote, tonic].some((count) => count > MAX_PRACTICE_ITEMS) ||
    skills >= 1 << PRACTICE_SKILLS.length ||
    !element
  ) {
    return undefined;
  }
  return { stats, items: { potion, antidote, 'battle-tonic': tonic }, skills, element };
}

const PRACTICE_WEAPON = 'practice-weapon';

export function customPracticeCharacter({
  stats,
  items,
  skills,
  element,
}: PracticeLoadout): BookDef {
  const skillIds = PRACTICE_SKILLS.filter((_, index) => skills & (1 << index)).map(({ id }) => id);
  return {
    ...STOCK_CHARACTER,
    stats: STOCK_CHARACTER.stats.map((stat) => {
      const setting = PRACTICE_STATS.find(({ id }) => id === stat.id);
      if (!setting) return stat;
      const value = stats[setting.id];
      return { ...stat, default: value, ...(setting.id === 'hp' ? { max: value } : {}) };
    }),
    items:
      element === 'physical'
        ? STOCK_CHARACTER.items
        : [
            ...STOCK_CHARACTER.items,
            { id: PRACTICE_WEAPON, name: 'Practice weapon', equip: {}, element },
          ],
    inventory: element === 'physical' ? items : { ...items, [PRACTICE_WEAPON]: 1 },
    skills: [...PRACTICE_SKILLS],
    ...(skillIds.length
      ? { leveling: { thresholds: [0], pointsPerLevel: 0, skills: { 1: skillIds } } }
      : {}),
  };
}

export function startPracticeFight(book: BookDef, seed?: number, origin?: string, custom = false) {
  return newGame(book, seed, origin, (state) => {
    if (custom && state.inventory[PRACTICE_WEAPON] > 0) {
      state.equipment = PRACTICE_WEAPON;
    }
  });
}
