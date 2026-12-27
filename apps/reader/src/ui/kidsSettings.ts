import { DEFAULT_KIDS_SKILL_LEVEL, type KidsSkillLevel } from '@litrpg-cyoa/engine';

export { DEFAULT_KIDS_SKILL_LEVEL, type KidsSkillLevel };

/** The local storage key that holds the kids' skill level. */
export const KIDS_SKILL_LEVEL_KEY = 'litrpg-cyoa:kids:skill-level';

/** The skill levels a parent can choose, with the catalog keys of their labels, in the order shown. */
export const KIDS_SKILL_LEVEL_OPTIONS: {
  value: KidsSkillLevel;
  label: `library.skillLevel.options.${KidsSkillLevel}`;
}[] = [
  { value: 'level-1', label: 'library.skillLevel.options.level-1' },
  { value: 'level-2', label: 'library.skillLevel.options.level-2' },
];

/**
 * The catalog key of a message about a kids' skill level that couldn't be loaded or saved. The
 * damaged and unavailable messages name the level in use, passed as `level`.
 */
export type KidsSkillLevelError =
  | 'library.skillLevel.damaged'
  | 'library.skillLevel.unavailable'
  | 'library.skillLevel.saveError';

/** Returns whether a stored string is a known kids' skill level. */
export const isKidsSkillLevel = (value: string): value is KidsSkillLevel =>
  value === 'level-1' || value === 'level-2';

/**
 * Loads the kids' skill level from local storage.
 *
 * @returns The saved level, or the default when none is saved. When the saved value can't be
 *   read or is unknown, the default with the catalog key of an `error` message to show.
 */
export function readKidsSkillLevel(): { skillLevel: KidsSkillLevel; error?: KidsSkillLevelError } {
  try {
    const stored = localStorage.getItem(KIDS_SKILL_LEVEL_KEY);
    if (stored === null) return { skillLevel: DEFAULT_KIDS_SKILL_LEVEL };
    if (isKidsSkillLevel(stored)) return { skillLevel: stored };
    return {
      skillLevel: DEFAULT_KIDS_SKILL_LEVEL,
      error: 'library.skillLevel.damaged',
    };
  } catch {
    return {
      skillLevel: DEFAULT_KIDS_SKILL_LEVEL,
      error: 'library.skillLevel.unavailable',
    };
  }
}

/**
 * Saves the kids' skill level to local storage.
 *
 * @returns The catalog key of an error message to show if saving failed, otherwise `undefined`.
 */
export function writeKidsSkillLevel(skillLevel: KidsSkillLevel): KidsSkillLevelError | undefined {
  try {
    localStorage.setItem(KIDS_SKILL_LEVEL_KEY, skillLevel);
    return undefined;
  } catch {
    return 'library.skillLevel.saveError';
  }
}
