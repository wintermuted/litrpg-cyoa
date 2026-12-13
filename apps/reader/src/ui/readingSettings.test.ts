import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  readReadingSettings,
  resolveReadingSettings,
  writeReadingSettings,
  type ReadingSettings,
} from './readingSettings';

afterEach(() => vi.unstubAllGlobals());

describe('reading preferences', () => {
  it('follows changing system preferences unless explicitly overridden', () => {
    expect(resolveReadingSettings(DEFAULT_SETTINGS, false, false)).toEqual({
      theme: 'light',
      reducedMotion: false,
    });
    expect(resolveReadingSettings(DEFAULT_SETTINGS, true, true)).toEqual({
      theme: 'dark',
      reducedMotion: true,
    });
    expect(
      resolveReadingSettings({ ...DEFAULT_SETTINGS, theme: 'sepia', motion: 'full' }, true, true),
    ).toEqual({ theme: 'sepia', reducedMotion: false });
    expect(
      resolveReadingSettings(
        { ...DEFAULT_SETTINGS, theme: 'light', motion: 'reduced' },
        true,
        false,
      ),
    ).toEqual({ theme: 'light', reducedMotion: true });
  });

  it('round-trips preferences without touching game saves or other book data', () => {
    const storage = new Map([['litrpg-cyoa:vault:auto', '{"state":"untouched"}']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    expect(readReadingSettings()).toEqual({ settings: DEFAULT_SETTINGS });
    const settings: ReadingSettings = {
      textSize: 'extra-large',
      lineSpacing: 'wide',
      theme: 'sepia',
      motion: 'reduced',
    };
    expect(writeReadingSettings(settings)).toBeUndefined();
    expect(readReadingSettings()).toEqual({ settings });
    expect([...storage]).toEqual([
      ['litrpg-cyoa:vault:auto', '{"state":"untouched"}'],
      [SETTINGS_KEY, JSON.stringify(settings)],
    ]);
  });

  it.each(['not json', 'null', '[]', '{}', '{"theme":"unknown"}'])(
    'reports invalid preferences (%s) without rewriting storage',
    (raw) => {
      const setItem = vi.fn();
      vi.stubGlobal('localStorage', { getItem: () => raw, setItem });
      expect(readReadingSettings()).toMatchObject({
        settings: DEFAULT_SETTINGS,
        error: expect.stringContaining('Could not load'),
      });
      expect(setItem).not.toHaveBeenCalled();
    },
  );

  it('reports blocked storage while allowing session-only changes', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Blocked');
      },
      setItem: () => {
        throw new Error('Blocked');
      },
    });
    expect(readReadingSettings().error).toContain('Could not load');
    expect(writeReadingSettings(DEFAULT_SETTINGS)).toContain('this visit only');
  });
});
