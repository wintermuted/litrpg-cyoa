export const SETTINGS_KEY = 'litrpg-cyoa:reading-settings';

export interface ReadingSettings {
  textSize: 'standard' | 'large' | 'extra-large';
  lineSpacing: 'standard' | 'relaxed' | 'wide';
  theme: 'system' | 'light' | 'dark' | 'sepia';
  motion: 'system' | 'reduced' | 'full';
}

export const DEFAULT_SETTINGS: ReadingSettings = {
  textSize: 'standard',
  lineSpacing: 'standard',
  theme: 'system',
  motion: 'system',
};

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

export function readReadingSettings(): { settings: ReadingSettings; error?: string } {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw === null) return { settings: DEFAULT_SETTINGS };
    const settings: unknown = JSON.parse(raw);
    if (!isReadingSettings(settings)) throw new Error('Invalid reading settings');
    return { settings };
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      error: 'Could not load reading settings. Using defaults; your game saves are unchanged.',
    };
  }
}

export function writeReadingSettings(settings: ReadingSettings): string | undefined {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return undefined;
  } catch {
    return 'Could not save reading settings. Changes apply for this visit only.';
  }
}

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
