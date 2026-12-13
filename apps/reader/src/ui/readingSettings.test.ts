import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  readSettings,
  resolveSettings,
  writeSettings,
} from './preferences';

afterEach(() => vi.unstubAllGlobals());

describe('reading preferences', () => {
  let storage: Map<string, string>;
  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
  });

  it('follows system theme and motion until explicitly overridden', () => {
    expect(readSettings()).toEqual({ settings: DEFAULT_SETTINGS });
    expect(resolveSettings(DEFAULT_SETTINGS, true, true)).toEqual({
      theme: 'dark',
      reducedMotion: true,
    });
    expect(resolveSettings(DEFAULT_SETTINGS, false, false)).toEqual({
      theme: 'light',
      reducedMotion: false,
    });
    expect(
      resolveSettings({ ...DEFAULT_SETTINGS, theme: 'sepia', motion: 'full' }, true, true),
    ).toEqual({ theme: 'sepia', reducedMotion: false });
    expect(
      resolveSettings({ ...DEFAULT_SETTINGS, motion: 'reduce' }, false, false).reducedMotion,
    ).toBe(true);
  });

  it('round-trips global settings without changing game saves', () => {
    storage.set('litrpg-cyoa:book:auto', 'saved game');
    const settings = {
      ...DEFAULT_SETTINGS,
      textSize: 'larger' as const,
      lineSpacing: 'spacious' as const,
      theme: 'light' as const,
      motion: 'reduce' as const,
    };
    expect(writeSettings(settings)).toBeUndefined();
    expect(readSettings()).toEqual({ settings });
    expect([...storage.keys()]).toEqual(['litrpg-cyoa:book:auto', SETTINGS_KEY]);
    expect(storage.get('litrpg-cyoa:book:auto')).toBe('saved game');
  });

  it.each(['{', 'null', '[]', '{"theme":"invalid"}', '{"textSize":500}', '{"motion":false}'])(
    'reports invalid persisted settings: %s',
    (raw) => {
      storage.set(SETTINGS_KEY, raw);
      expect(readSettings()).toMatchObject({
        settings: DEFAULT_SETTINGS,
        error: expect.stringContaining('Could not read'),
      });
      expect(storage.get(SETTINGS_KEY)).toBe(raw);
    },
  );

  it('fills missing fields and ignores unrelated fields', () => {
    storage.set(SETTINGS_KEY, '{"theme":"sepia","extra":true}');
    expect(readSettings()).toEqual({ settings: { ...DEFAULT_SETTINGS, theme: 'sepia' } });
  });

  it('reports blocked reads and failed writes', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Blocked');
      },
      setItem: () => {
        throw new Error('Full');
      },
    });
    expect(readSettings().error).toContain('Could not read');
    expect(writeSettings(DEFAULT_SETTINGS)).toContain('Could not save');
  });
});
