import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { readSettings, resolveSettings, writeSettings } from './preferences';
import type { ReadingSettings as Settings } from './preferences';

const darkQuery = '(prefers-color-scheme: dark)';
const motionQuery = '(prefers-reduced-motion: reduce)';

function subscribePreferences(onChange: () => void) {
  const queries = [matchMedia(darkQuery), matchMedia(motionQuery)];
  queries.forEach((query) => query.addEventListener('change', onChange));
  return () => queries.forEach((query) => query.removeEventListener('change', onChange));
}

export function useReadingSettings() {
  const [initial] = useState(readSettings);
  const [settings, setSettings] = useState(initial.settings);
  const [error, setError] = useState(initial.error);
  const dark = useSyncExternalStore(subscribePreferences, () => matchMedia(darkQuery).matches);
  const reduce = useSyncExternalStore(subscribePreferences, () => matchMedia(motionQuery).matches);
  const resolved = resolveSettings(settings, dark, reduce);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolved.theme;
    root.dataset.reducedMotion = String(resolved.reducedMotion);
    root.dataset.textSize = settings.textSize;
    root.dataset.lineSpacing = settings.lineSpacing;
  }, [resolved.theme, resolved.reducedMotion, settings.textSize, settings.lineSpacing]);

  const update = (next: Settings) => {
    setSettings(next);
    setError(writeSettings(next));
  };
  return { settings, update, error, reducedMotion: resolved.reducedMotion };
}

export function ReadingSettings({
  settings,
  update,
  error,
}: {
  settings: Settings;
  update: (settings: Settings) => void;
  error?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="ghost" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        Reading settings
      </button>
      <dialog
        ref={dialog}
        className="modal reading-settings"
        aria-labelledby="reading-settings-title"
      >
        <header>
          <h2 id="reading-settings-title">Reading settings</h2>
          <button className="ghost" onClick={() => dialog.current?.close()} autoFocus>
            Close
          </button>
        </header>
        <p className="muted" id="reading-settings-description">
          Applies to every book in this browser, separately from your game saves.
        </p>
        <form
          aria-describedby="reading-settings-description"
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="reading-setting">
            <label htmlFor="reading-text-size">Text size</label>
            <select
              id="reading-text-size"
              value={settings.textSize}
              onChange={(event) =>
                update({ ...settings, textSize: event.target.value as Settings['textSize'] })
              }
            >
              <option value="standard">Standard</option>
              <option value="large">Large</option>
              <option value="larger">Larger</option>
            </select>
          </div>
          <div className="reading-setting">
            <label htmlFor="reading-line-spacing">Line spacing</label>
            <select
              id="reading-line-spacing"
              value={settings.lineSpacing}
              onChange={(event) =>
                update({ ...settings, lineSpacing: event.target.value as Settings['lineSpacing'] })
              }
            >
              <option value="compact">Compact</option>
              <option value="comfortable">Comfortable</option>
              <option value="spacious">Spacious</option>
            </select>
          </div>
          <div className="reading-setting">
            <label htmlFor="reading-theme">Theme</label>
            <select
              id="reading-theme"
              value={settings.theme}
              onChange={(event) =>
                update({ ...settings, theme: event.target.value as Settings['theme'] })
              }
            >
              <option value="system">Use system preference</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="sepia">Sepia</option>
            </select>
          </div>
          <div className="reading-setting">
            <label htmlFor="reading-motion">Motion</label>
            <select
              id="reading-motion"
              value={settings.motion}
              onChange={(event) =>
                update({ ...settings, motion: event.target.value as Settings['motion'] })
              }
            >
              <option value="system">Use system preference</option>
              <option value="reduce">Reduced motion</option>
              <option value="full">Full motion</option>
            </select>
          </div>
          <p className="muted">Reduced motion turns off animations and smooth scrolling.</p>
        </form>
        {error && (
          <p className="notice" role="status">
            {error}
          </p>
        )}
      </dialog>
      {error && (
        <span className="visually-hidden" role="status">
          {error}
        </span>
      )}
    </>
  );
}
