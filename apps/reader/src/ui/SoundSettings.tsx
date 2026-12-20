import type { AudioSettings } from '../audio/audioSettings';
import { FooterPopover } from './FooterPopover';

/**
 * Lets the user turn music and sound effects on or off and set their volumes, in a footer
 * popover.
 */
export function SoundSettings({
  settings,
  error,
  onChange,
}: {
  /** The current audio settings. */
  settings: AudioSettings;
  /** An audio error to show as an alert. Nothing is shown when unset. */
  error?: string;
  /** Called when the user changes a setting, with the complete new settings. */
  onChange: (settings: AudioSettings) => void;
}) {
  const volume = (key: 'music' | 'effects', label: string) => (
    <label>
      {label} volume
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(settings[key] * 100)}
        disabled={!settings.enabled}
        aria-valuetext={`${Math.round(settings[key] * 100)}%`}
        onChange={(event) => onChange({ ...settings, [key]: Number(event.target.value) / 100 })}
      />
    </label>
  );
  return (
    <FooterPopover id="sound-settings" title="Sound" status={settings.enabled ? 'On' : 'Off'}>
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
        On by default. Every sound repeats something shown on screen. Audio downloads the first time
        it plays and is then available offline.
      </p>
      {error && <p role="alert">{error}</p>}
    </FooterPopover>
  );
}
