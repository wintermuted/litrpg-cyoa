/** The local storage key that holds the {@link AudioSettings}. */
export const AUDIO_SETTINGS_KEY = 'litrpg-cyoa:audio-settings';

/** The reader's sound preferences. */
export interface AudioSettings {
  /** Whether music and sound effects play at all. */
  enabled: boolean;
  /** The music volume, from 0 to 1. */
  music: number;
  /** The sound effects volume, from 0 to 1. */
  effects: number;
}

/** The sound settings used when none are saved or the saved ones are invalid. */
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  enabled: true,
  music: 0.375,
  effects: 0.375,
};

/** Returns whether a value is a finite volume from 0 to 1. */
const isVolume = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

/** Returns whether a parsed value has the shape of valid {@link AudioSettings}. */
function isAudioSettings(value: unknown): value is AudioSettings {
  if (!value || typeof value !== 'object') return false;
  const settings = value as Record<string, unknown>;
  return (
    typeof settings.enabled === 'boolean' && isVolume(settings.music) && isVolume(settings.effects)
  );
}

/**
 * Loads the sound settings from local storage.
 *
 * @returns The saved settings, or the defaults when none are saved. When the saved value can't
 *   be read or is invalid, the defaults with an `error` message to show the reader.
 */
export function readAudioSettings(): { settings: AudioSettings; error?: string } {
  try {
    const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
    if (raw === null) return { settings: DEFAULT_AUDIO_SETTINGS };
    const settings: unknown = JSON.parse(raw);
    if (!isAudioSettings(settings)) throw new Error('Invalid audio settings');
    return { settings };
  } catch {
    return {
      settings: DEFAULT_AUDIO_SETTINGS,
      error:
        'Could not load sound settings, so they were reset to the defaults. Your game saves are unchanged.',
    };
  }
}

/**
 * Saves the sound settings to local storage.
 *
 * @returns An error message to show the reader if saving failed, otherwise `undefined`.
 */
export function writeAudioSettings(settings: AudioSettings): string | undefined {
  try {
    localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
    return undefined;
  } catch {
    return 'Could not save sound settings. Changes apply for this visit only.';
  }
}
