import {
  isDamageElement,
  type BookDef,
  type DamageElement,
  type GameState,
} from '@litrpg-cyoa/engine';
import { STOCK_CHARACTER } from './practiceBattle';

export const PRACTICE_CHARACTER_PARAM = 'pc';

// Field order and skill bits are part of the v1 URL format.
export const PRACTICE_CHARACTER_FIELDS = [
  { key: 'hp', label: 'Maximum health', min: 1, max: 100 },
  { key: 'str', label: 'Strength', min: 0, max: 20 },
  { key: 'dex', label: 'Dexterity', min: 0, max: 20 },
  { key: 'potion', label: 'Healing potion', min: 0, max: 10 },
  { key: 'antidote', label: 'Antidote', min: 0, max: 10 },
  { key: 'battle-tonic', label: 'Battle tonic', min: 0, max: 10 },
] as const;

type Field = (typeof PRACTICE_CHARACTER_FIELDS)[number];
export type PracticeCharacter = Record<Field['key'], number> & {
  skills: string[];
  element: DamageElement;
};

export const DEFAULT_PRACTICE_CHARACTER: PracticeCharacter = {
  hp: 10,
  str: 2,
  dex: 3,
  potion: 1,
  antidote: 1,
  'battle-tonic': 1,
  skills: [],
  element: 'physical',
};

export const PRACTICE_SKILLS: NonNullable<BookDef['skills']> = [
  {
    id: 'mend',
    name: 'Mend',
    description: 'Restore 4 health.',
    usesPerFight: 1,
    effect: { kind: 'heal', amount: 4 },
  },
  {
    id: 'precise-strike',
    name: 'Precise strike',
    description: 'Attack with +2 to hit and +2 damage.',
    cooldown: 2,
    effect: { kind: 'strike', attackBonus: 2, damageBonus: 2 },
  },
  {
    id: 'venom-strike',
    name: 'Venom strike',
    description: 'Attack and poison the enemy if you hit.',
    usesPerFight: 1,
    effects: [
      { kind: 'strike', attackBonus: 0, damageBonus: 0 },
      { kind: 'inflict', status: { kind: 'poison', rounds: 2, amount: 1 } },
    ],
  },
];

export function clampPracticeField(value: number, { min, max }: Field) {
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function pack(character: PracticeCharacter) {
  const mask = PRACTICE_SKILLS.reduce(
    (bits, { id }, index) => (character.skills.includes(id) ? bits | (1 << index) : bits),
    0,
  );
  return [
    '1',
    ...PRACTICE_CHARACTER_FIELDS.map((field) => clampPracticeField(character[field.key], field)),
    mask,
    character.element,
  ].join('.');
}

const DEFAULT_TOKEN = pack(DEFAULT_PRACTICE_CHARACTER);

/** Default characters use the original URL, with no pc parameter. */
export function encodePracticeCharacter(character: PracticeCharacter): string | undefined {
  const token = pack(character);
  return token === DEFAULT_TOKEN ? undefined : token;
}

/** Undefined means default; null means a malformed or unsupported customization. */
export function decodePracticeCharacter(
  params: URLSearchParams,
): PracticeCharacter | null | undefined {
  const values = params.getAll(PRACTICE_CHARACTER_PARAM);
  if (!values.length) return undefined;
  if (values.length !== 1 || values[0].length > 128) return null;

  const [version, ...parts] = values[0].split('.');
  const element = parts.pop();
  const rawMask = parts.pop();
  const mask = Number(rawMask);
  if (
    version !== '1' ||
    !isDamageElement(element) ||
    rawMask === undefined ||
    !/^\d+$/.test(rawMask) ||
    mask >= 2 ** PRACTICE_SKILLS.length ||
    parts.length !== PRACTICE_CHARACTER_FIELDS.length
  ) {
    return null;
  }
  const character: PracticeCharacter = {
    ...DEFAULT_PRACTICE_CHARACTER,
    element,
    skills: PRACTICE_SKILLS.filter((_, index) => mask & (1 << index)).map(({ id }) => id),
  };
  for (const [index, field] of PRACTICE_CHARACTER_FIELDS.entries()) {
    const raw = parts[index];
    const value = Number(raw);
    if (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(value)) return null;
    character[field.key] = clampPracticeField(value, field);
  }
  return encodePracticeCharacter(character) ? character : undefined;
}

const PRACTICE_WEAPON = 'practice-weapon';

export function practiceCharacterBook(character?: PracticeCharacter): BookDef {
  if (!character) return STOCK_CHARACTER;
  const { hp, str, dex, potion, antidote, 'battle-tonic': tonic, skills, element } = character;
  return {
    ...STOCK_CHARACTER,
    stats: STOCK_CHARACTER.stats.map((stat) =>
      stat.id === 'hp'
        ? { ...stat, default: hp, max: hp }
        : { ...stat, default: stat.id === 'str' ? str : dex },
    ),
    items: [
      ...STOCK_CHARACTER.items,
      ...(element === 'physical'
        ? []
        : [{ id: PRACTICE_WEAPON, name: 'Practice weapon', equip: {}, element }]),
    ],
    inventory: {
      potion,
      antidote,
      'battle-tonic': tonic,
      ...(element === 'physical' ? {} : { [PRACTICE_WEAPON]: 1 }),
    },
    skills: PRACTICE_SKILLS,
    leveling: { thresholds: [0], pointsPerLevel: 0, skills: { 1: skills } },
  };
}

export function equipPracticeWeapon(state: GameState) {
  if (state.inventory[PRACTICE_WEAPON] > 0) state.equipment = PRACTICE_WEAPON;
}
