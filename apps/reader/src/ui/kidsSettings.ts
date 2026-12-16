export const KIDS_SKILL_LEVEL_KEY = 'litrpg-cyoa:kids:skill-level';

export const KIDS_SKILL_LEVELS = ['level-1', 'level-2'] as const;
export type KidsSkillLevel = (typeof KIDS_SKILL_LEVELS)[number];

export const DEFAULT_KIDS_SKILL_LEVEL: KidsSkillLevel = 'level-1';

export const KIDS_SKILL_LEVEL_OPTIONS: {
  value: KidsSkillLevel;
  label: string;
}[] = [
  { value: 'level-1', label: 'Level 1' },
  { value: 'level-2', label: 'Level 2' },
];

export const isKidsSkillLevel = (value: string): value is KidsSkillLevel =>
  value === 'level-1' || value === 'level-2';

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

export function writeKidsSkillLevel(skillLevel: KidsSkillLevel): string | undefined {
  try {
    localStorage.setItem(KIDS_SKILL_LEVEL_KEY, skillLevel);
    return undefined;
  } catch {
    return 'Could not save the skill level. This choice applies for this visit only.';
  }
}
