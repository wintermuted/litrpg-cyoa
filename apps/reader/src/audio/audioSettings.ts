export const AUDIO_SETTINGS_KEY = 'litrpg-cyoa:audio-settings';

export interface AudioSettings {
  enabled: boolean;
  /** Volumes from 0 to 1. */
  music: number;
  effects: number;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  enabled: true,
  music: 0.375,
  effects: 0.375,
};

const isVolume = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

function isAudioSettings(value: unknown): value is AudioSettings {
  if (!value || typeof value !== 'object') return false;
  const settings = value as Record<string, unknown>;
  return (
    typeof settings.enabled === 'boolean' && isVolume(settings.music) && isVolume(settings.effects)
  );
}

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

export function writeAudioSettings(settings: AudioSettings): string | undefined {
  try {
    localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
    return undefined;
  } catch {
    return 'Could not save sound settings. Changes apply for this visit only.';
  }
}
