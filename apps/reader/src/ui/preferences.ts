export const SETTINGS_KEY = 'litrpg-cyoa:reading-settings';

export interface ReadingSettings {
  textSize: 'standard' | 'large' | 'larger';
  lineSpacing: 'compact' | 'comfortable' | 'spacious';
  theme: 'system' | 'light' | 'dark' | 'sepia';
  motion: 'system' | 'reduce' | 'full';
}

export const DEFAULT_SETTINGS: ReadingSettings = {
  textSize: 'standard',
  lineSpacing: 'comfortable',
  theme: 'system',
  motion: 'system',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readSettings(): { settings: ReadingSettings; error?: string } {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { settings: { ...DEFAULT_SETTINGS } };
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) throw new Error('Invalid settings');
    const settings = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(settings) as (keyof ReadingSettings)[]) {
      const options = {
        textSize: ['standard', 'large', 'larger'],
        lineSpacing: ['compact', 'comfortable', 'spacious'],
        theme: ['system', 'light', 'dark', 'sepia'],
        motion: ['system', 'reduce', 'full'],
      };
      if (value[key] !== undefined) {
        if (typeof value[key] !== 'string' || !options[key].includes(value[key])) {
          throw new Error('Invalid settings');
        }
        Object.assign(settings, { [key]: value[key] });
      }
    }
    return { settings };
  } catch {
    return {
      settings: { ...DEFAULT_SETTINGS },
      error: 'Could not read reading settings. Defaults are in use.',
    };
  }
}

export function writeSettings(settings: ReadingSettings): string | undefined {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return undefined;
  } catch {
    return 'Could not save reading settings. Changes apply only until you leave this page.';
  }
}

export function resolveSettings(settings: ReadingSettings, dark: boolean, reduce: boolean) {
  return {
    theme: settings.theme === 'system' ? (dark ? 'dark' : 'light') : settings.theme,
    reducedMotion: settings.motion === 'system' ? reduce : settings.motion === 'reduce',
  };
}
