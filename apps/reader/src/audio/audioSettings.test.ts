import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIO_SETTINGS_KEY,
  DEFAULT_AUDIO_SETTINGS,
  readAudioSettings,
  writeAudioSettings,
} from './audioSettings';

afterEach(() => vi.unstubAllGlobals());

describe('audio settings', () => {
  it('is on by default and round-trips under its own key', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    expect(readAudioSettings()).toEqual({ settings: DEFAULT_AUDIO_SETTINGS });
    expect(DEFAULT_AUDIO_SETTINGS.enabled).toBe(true);
    const settings = { enabled: false, music: 0.25, effects: 1 };
    expect(writeAudioSettings(settings)).toBeUndefined();
    expect(readAudioSettings()).toEqual({ settings });
    expect([...storage.keys()]).toEqual([AUDIO_SETTINGS_KEY]);
  });

  it.each(['not json', '{}', '{"enabled":true,"music":2,"effects":0.5}'])(
    'falls back to the defaults for invalid settings (%s)',
    (raw) => {
      vi.stubGlobal('localStorage', { getItem: () => raw, setItem: vi.fn() });
      expect(readAudioSettings()).toMatchObject({
        settings: DEFAULT_AUDIO_SETTINGS,
        error: expect.stringContaining('reset to the defaults'),
      });
    },
  );
});
