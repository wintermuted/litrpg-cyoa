import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/config';
import {
  DEFAULT_KIDS_SKILL_LEVEL,
  KIDS_SKILL_LEVEL_KEY,
  readKidsSkillLevel,
  writeKidsSkillLevel,
} from './kidsSettings';

afterEach(() => vi.unstubAllGlobals());

describe('kids skill level', () => {
  it('defaults to Level 1 and stores the level independently of story progress', () => {
    const storage = new Map([['litrpg-cyoa:trail:auto', '{"state":"progress"}']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });

    expect(readKidsSkillLevel()).toEqual({ skillLevel: DEFAULT_KIDS_SKILL_LEVEL });
    expect(writeKidsSkillLevel('level-2')).toBeUndefined();
    expect(readKidsSkillLevel()).toEqual({ skillLevel: 'level-2' });
    expect(storage.get('litrpg-cyoa:trail:auto')).toBe('{"state":"progress"}');
    expect([...storage.keys()]).toContain(KIDS_SKILL_LEVEL_KEY);
  });

  it('reports damaged and unavailable skill-level storage without rewriting data', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', {
      getItem: () => 'age-8',
      setItem,
    });
    const damaged = readKidsSkillLevel();
    const level = i18n.t(`library.skillLevel.options.${DEFAULT_KIDS_SKILL_LEVEL}`);
    expect(damaged.skillLevel).toBe(DEFAULT_KIDS_SKILL_LEVEL);
    expect(i18n.t(damaged.error!, { level })).toContain('damaged');
    expect(setItem).not.toHaveBeenCalled();

    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Blocked');
      },
      setItem: () => {
        throw new Error('Blocked');
      },
    });
    expect(i18n.t(readKidsSkillLevel().error!, { level })).toContain('unavailable');
    expect(i18n.t(writeKidsSkillLevel('level-2')!, { level })).toContain('this visit only');
  });
});
