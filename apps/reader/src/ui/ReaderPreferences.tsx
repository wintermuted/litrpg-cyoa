import { useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReaderLanguage } from '../i18n/config';
import { languageName } from '../i18n/formatters';
import type { ReadingSettings as Settings, ReadingSettingsError } from './readingSettings';
import { FooterPopover } from './FooterPopover';

/**
 * Subscribes to changes of a CSS media query.
 *
 * @param query - The media query to watch, such as `(prefers-color-scheme: dark)`.
 * @param onChange - Called when the query starts or stops matching.
 * @returns A function that unsubscribes.
 */
function subscribeMedia(query: string, onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** Subscribes to changes of the system dark mode preference and returns an unsubscriber. */
const subscribeDark = (onChange: () => void) =>
  subscribeMedia('(prefers-color-scheme: dark)', onChange);
/** Subscribes to changes of the system reduced motion preference and returns an unsubscriber. */
const subscribeMotion = (onChange: () => void) =>
  subscribeMedia('(prefers-reduced-motion: reduce)', onChange);

/**
 * Returns the system color scheme and motion preferences, and re-renders when they change.
 *
 * @returns `prefersDark`, whether the system prefers a dark color scheme, and
 * `prefersReducedMotion`, whether it prefers reduced motion.
 */
export function useSystemPreferences() {
  const prefersDark = useSyncExternalStore(
    subscribeDark,
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const prefersReducedMotion = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  return { prefersDark, prefersReducedMotion };
}

/**
 * Lets the user choose the language, text size, line spacing, theme and motion for every book, in
 * a footer popover. The language picker shows only when the build has more than one language.
 * Other settings, such as backup and restore, follow when given.
 */
export function ReadingSettings({
  settings,
  error,
  onChange,
  languages,
  onLanguageChange,
  children,
}: {
  /** The current reading settings. */
  settings: Settings;
  /**
   * The catalog key of an error to show as an alert, such as a failure to save. Nothing is shown
   * when unset.
   */
  error?: ReadingSettingsError;
  /** Called when the user changes a setting, with the complete new settings. */
  onChange: (settings: Settings) => void;
  /** The languages the reader can pick from, each named in its own language. */
  languages: readonly ReaderLanguage[];
  /** Called when the user picks a language. */
  onLanguageChange: (language: ReaderLanguage) => void;
  /** More settings shown after the reading settings. Nothing more is shown when unset. */
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const field = <Key extends keyof Settings>(
    key: Key,
    label: string,
    options: Record<Settings[Key], string>,
  ) => (
    <label>
      {label}
      <select
        value={settings[key]}
        onChange={(event) => onChange({ ...settings, [key]: event.target.value as Settings[Key] })}
      >
        {Object.entries<string>(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <FooterPopover id="reading-settings" title={t('app.readingSettings.title')}>
      {languages.length > 1 && (
        <label>
          {t('app.readingSettings.language')}
          <select
            value={i18n.resolvedLanguage ?? i18n.language}
            onChange={(event) => onLanguageChange(event.target.value as ReaderLanguage)}
          >
            {/* Each name is in its own language and direction, which the page's don't change. */}
            {languages.map((language) => (
              <option
                key={language}
                value={language}
                lang={language}
                dir={i18n.dir(language)}
                translate="no"
              >
                {languageName(language)}
              </option>
            ))}
          </select>
        </label>
      )}
      {field('textSize', t('app.readingSettings.textSize.label'), {
        standard: t('app.readingSettings.textSize.standard'),
        large: t('app.readingSettings.textSize.large'),
        'extra-large': t('app.readingSettings.textSize.extra-large'),
      })}
      {field('lineSpacing', t('app.readingSettings.lineSpacing.label'), {
        standard: t('app.readingSettings.lineSpacing.standard'),
        relaxed: t('app.readingSettings.lineSpacing.relaxed'),
        wide: t('app.readingSettings.lineSpacing.wide'),
      })}
      {field('theme', t('app.readingSettings.theme.label'), {
        system: t('app.readingSettings.theme.system'),
        light: t('app.readingSettings.theme.light'),
        dark: t('app.readingSettings.theme.dark'),
        sepia: t('app.readingSettings.theme.sepia'),
      })}
      {field('motion', t('app.readingSettings.motion.label'), {
        system: t('app.readingSettings.motion.system'),
        reduced: t('app.readingSettings.motion.reduced'),
        full: t('app.readingSettings.motion.full'),
      })}
      <p className="muted">{t('app.readingSettings.note')}</p>
      {error && <p role="alert">{t(error)}</p>}
      {children}
    </FooterPopover>
  );
}
