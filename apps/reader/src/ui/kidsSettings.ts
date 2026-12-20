import { DEFAULT_KIDS_SKILL_LEVEL, type KidsSkillLevel } from '@litrpg-cyoa/engine';

export { DEFAULT_KIDS_SKILL_LEVEL, type KidsSkillLevel };

/** The local storage key that holds the kids' skill level. */
export const KIDS_SKILL_LEVEL_KEY = 'litrpg-cyoa:kids:skill-level';

/** The skill levels a parent can choose, with their labels, in the order shown. */
export const KIDS_SKILL_LEVEL_OPTIONS: {
  value: KidsSkillLevel;
  label: string;
}[] = [
  { value: 'level-1', label: 'Level 1' },
  { value: 'level-2', label: 'Level 2' },
];

/** Returns whether a stored string is a known kids' skill level. */
export const isKidsSkillLevel = (value: string): value is KidsSkillLevel =>
  value === 'level-1' || value === 'level-2';

/**
 * Loads the kids' skill level from local storage.
 *
 * @returns The saved level, or the default when none is saved. When the saved value can't be
 *   read or is unknown, the default with an `error` message to show.
 */
export function readKidsSkillLevel(): { skillLevel: KidsSkillLevel; error?: string } {
  try {
    const stored = localStorage.getItem(KIDS_SKILL_LEVEL_KEY);
    if (stored === null) return { skillLevel: DEFAULT_KIDS_SKILL_LEVEL };
    if (isKidsSkillLevel(stored)) return { skillLevel: stored };
    return {
      skillLevel: DEFAULT_KIDS_SKILL_LEVEL,
      error: 'The saved skill level is damaged. Using Level 1.',
    };
  } catch {
    return {
      skillLevel: DEFAULT_KIDS_SKILL_LEVEL,
      error: 'Browser storage is unavailable. Using Level 1 for this visit.',
    };
  }
}

/**
 * Saves the kids' skill level to local storage.
 *
 * @returns An error message to show if saving failed, otherwise `undefined`.
 */
export function writeKidsSkillLevel(skillLevel: KidsSkillLevel): string | undefined {
  try {
    localStorage.setItem(KIDS_SKILL_LEVEL_KEY, skillLevel);
    return undefined;
  } catch {
    return 'Could not save the skill level. This choice applies for this visit only.';
  }
}
