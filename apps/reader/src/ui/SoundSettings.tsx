import { useTranslation } from 'react-i18next';
import type { AudioSettings, AudioSettingsError } from '../audio/audioSettings';
import { useFormatters } from '../i18n/formatters';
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
  /** The catalog key of an audio error to show as an alert. Nothing is shown when unset. */
  error?: AudioSettingsError;
  /** Called when the user changes a setting, with the complete new settings. */
  onChange: (settings: AudioSettings) => void;
}) {
  const { t } = useTranslation();
  const { percent } = useFormatters();
  const volume = (key: 'music' | 'effects', label: string) => (
    <label>
      {label}
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(settings[key] * 100)}
        disabled={!settings.enabled}
        aria-valuetext={percent(Math.round(settings[key] * 100) / 100)}
        onChange={(event) => onChange({ ...settings, [key]: Number(event.target.value) / 100 })}
      />
    </label>
  );
  return (
    <FooterPopover
      id="sound-settings"
      title={t('app.sound.title')}
      status={settings.enabled ? t('app.sound.on') : t('app.sound.off')}
    >
      <label className="sound-toggle">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(event) => onChange({ ...settings, enabled: event.target.checked })}
        />
        {t('app.sound.toggle')}
      </label>
      {volume('music', t('app.sound.musicVolume'))}
      {volume('effects', t('app.sound.effectsVolume'))}
      <p className="muted">{t('app.sound.note')}</p>
      {error && <p role="alert">{t(error)}</p>}
    </FooterPopover>
  );
}
