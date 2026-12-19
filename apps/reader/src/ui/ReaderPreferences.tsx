import { useSyncExternalStore } from 'react';
import type { ReadingSettings as Settings } from './readingSettings';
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
 * Lets the user choose the text size, line spacing, theme and motion for every book, in a footer
 * popover.
 */
export function ReadingSettings({
  settings,
  error,
  onChange,
}: {
  /** The current reading settings. */
  settings: Settings;
  /** An error to show as an alert, such as a failure to save. Nothing is shown when unset. */
  error?: string;
  /** Called when the user changes a setting, with the complete new settings. */
  onChange: (settings: Settings) => void;
}) {
  return (
    <FooterPopover id="reading-settings" title="Reading settings">
      <label>
        Text size
        <select
          value={settings.textSize}
          onChange={(event) =>
            onChange({ ...settings, textSize: event.target.value as Settings['textSize'] })
          }
        >
          <option value="standard">Standard</option>
          <option value="large">Large</option>
          <option value="extra-large">Extra large</option>
        </select>
      </label>
      <label>
        Line spacing
        <select
          value={settings.lineSpacing}
          onChange={(event) =>
            onChange({ ...settings, lineSpacing: event.target.value as Settings['lineSpacing'] })
          }
        >
          <option value="standard">Standard</option>
          <option value="relaxed">Relaxed</option>
          <option value="wide">Wide</option>
        </select>
      </label>
      <label>
        Theme
        <select
          value={settings.theme}
          onChange={(event) =>
            onChange({ ...settings, theme: event.target.value as Settings['theme'] })
          }
        >
          <option value="system">System preference</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
          <option value="sepia">Sepia</option>
        </select>
      </label>
      <label>
        Motion
        <select
          value={settings.motion}
          onChange={(event) =>
            onChange({ ...settings, motion: event.target.value as Settings['motion'] })
          }
        >
          <option value="system">System preference</option>
          <option value="reduced">Reduced motion</option>
          <option value="full">Full motion</option>
        </select>
      </label>
      <p className="muted">Applies to every book on this browser, without changing your saves.</p>
      {error && <p role="alert">{error}</p>}
    </FooterPopover>
  );
}
