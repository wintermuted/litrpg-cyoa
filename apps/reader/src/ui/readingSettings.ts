/** The local storage key that holds the {@link ReadingSettings}. */
export const SETTINGS_KEY = 'litrpg-cyoa:reading-settings';

/** The reader's display preferences. */
export interface ReadingSettings {
  /** The size of the story text. */
  textSize: 'standard' | 'large' | 'extra-large';
  /** The space between lines of text. */
  lineSpacing: 'standard' | 'relaxed' | 'wide';
  /** The color theme. `system` follows the device's light or dark setting. */
  theme: 'system' | 'light' | 'dark' | 'sepia';
  /** Whether to reduce animation. `system` follows the device's setting. */
  motion: 'system' | 'reduced' | 'full';
}

/** The reading settings used when none are saved or the saved ones are invalid. */
export const DEFAULT_SETTINGS: ReadingSettings = {
  textSize: 'standard',
  lineSpacing: 'standard',
  theme: 'system',
  motion: 'system',
};

/** The catalog key of a message about reading settings that couldn't be loaded or saved. */
export type ReadingSettingsError =
  | 'app.readingSettings.loadError'
  | 'app.readingSettings.saveError';

/** Returns whether a parsed value has the shape of valid {@link ReadingSettings}. */
function isReadingSettings(value: unknown): value is ReadingSettings {
  if (!value || typeof value !== 'object') return false;
  const settings = value as Record<string, unknown>;
  return (
    ['standard', 'large', 'extra-large'].includes(String(settings.textSize)) &&
    ['standard', 'relaxed', 'wide'].includes(String(settings.lineSpacing)) &&
    ['system', 'light', 'dark', 'sepia'].includes(String(settings.theme)) &&
    ['system', 'reduced', 'full'].includes(String(settings.motion))
  );
}

/**
 * Loads the reading settings from local storage.
 *
 * @returns The saved settings, or the defaults when none are saved. When the saved value can't
 *   be read or is invalid, the defaults with the catalog key of an `error` message to show the
 *   reader.
 */
export function readReadingSettings(): {
  settings: ReadingSettings;
  error?: ReadingSettingsError;
} {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw === null) return { settings: DEFAULT_SETTINGS };
    const settings: unknown = JSON.parse(raw);
    if (!isReadingSettings(settings)) throw new Error('Invalid reading settings');
    return { settings };
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      error: 'app.readingSettings.loadError',
    };
  }
}

/**
 * Saves the reading settings to local storage.
 *
 * @returns The catalog key of an error message to show the reader if saving failed, otherwise
 *   `undefined`.
 */
export function writeReadingSettings(settings: ReadingSettings): ReadingSettingsError | undefined {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return undefined;
  } catch {
    return 'app.readingSettings.saveError';
  }
}

/**
 * Returns the theme and motion to use, replacing `system` choices with the device's preferences.
 *
 * @returns The concrete `theme`, never `system`, and whether to reduce motion.
 */
export function resolveReadingSettings(
  settings: ReadingSettings,
  prefersDark: boolean,
  prefersReducedMotion: boolean,
) {
  return {
    theme: settings.theme === 'system' ? (prefersDark ? 'dark' : 'light') : settings.theme,
    reducedMotion:
      settings.motion === 'system' ? prefersReducedMotion : settings.motion === 'reduced',
  };
}
