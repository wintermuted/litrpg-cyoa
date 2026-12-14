import type { AudioSettings } from '../audio/audioSettings';

export function SoundSettings({
  settings,
  error,
  onChange,
}: {
  settings: AudioSettings;
  error?: string;
  onChange: (settings: AudioSettings) => void;
}) {
  const volume = (key: 'music' | 'effects', label: string) => (
    <label>
      {label} volume
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(settings[key] * 100)}
        disabled={!settings.enabled}
        aria-valuetext={`${Math.round(settings[key] * 100)}%`}
        onChange={(event) => onChange({ ...settings, [key]: Number(event.target.value) / 100 })}
      />
    </label>
  );
  return (
    <details className="reading-settings">
      <summary>Sound {settings.enabled ? 'on' : 'off'}</summary>
      <div className="settings-controls">
        <label className="sound-toggle">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(event) => onChange({ ...settings, enabled: event.target.checked })}
          />
          Play music and sound effects
        </label>
        {volume('music', 'Music')}
        {volume('effects', 'Effects')}
        <p className="muted">
          Off by default. Every sound repeats something shown on screen. Audio downloads the first
          time it plays and is then available offline.
        </p>
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
