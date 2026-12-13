import { useEffect, useState } from 'react';
import books from 'virtual:books';
import { Library } from './ui/Library';
import { Reader } from './ui/Reader';
import { ReadingSettings, useSystemPreferences } from './ui/ReaderPreferences';
import { OfflineStatus } from './ui/OfflineStatus';
import {
  readReadingSettings,
  resolveReadingSettings,
  writeReadingSettings,
  type ReadingSettings as Settings,
} from './ui/readingSettings';

function useHash() {
  // Start parameters are consumed with replaceState; revisiting the same link must still remount.
  const [route, setRoute] = useState({ hash: window.location.hash, revision: 0 });
  useEffect(() => {
    const onChange = () =>
      setRoute((previous) => ({
        hash: window.location.hash,
        revision: previous.revision + 1,
      }));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function App() {
  const [preferences, setPreferences] = useState(readReadingSettings);
  const { prefersDark, prefersReducedMotion } = useSystemPreferences();
  const { theme, reducedMotion } = resolveReadingSettings(
    preferences.settings,
    prefersDark,
    prefersReducedMotion,
  );
  const { textSize, lineSpacing } = preferences.settings;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.textSize = textSize;
    root.dataset.lineSpacing = lineSpacing;
    root.dataset.reducedMotion = String(reducedMotion);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
  }, [theme, textSize, lineSpacing, reducedMotion]);
  const changeSettings = (settings: Settings) => {
    setPreferences({ settings, error: writeReadingSettings(settings) });
  };
  const { hash, revision } = useHash();
  const match = /^#\/book\/([\w-]+)/.exec(hash);
  const book = match ? books.find((b) => b.slug === match[1]) : undefined;
  const params = new URLSearchParams(hash.split('?')[1]);

  const inLibrary = !match;

  useEffect(() => {
    if (inLibrary) {
      document.title = 'Lit RPG Adventures';
      const url = new URL(window.location.href);
      if (url.searchParams.has('seed') || url.searchParams.has('origin')) {
        url.searchParams.delete('seed');
        url.searchParams.delete('origin');
        window.history.replaceState(null, '', url.href);
      }
    }
  }, [inLibrary]);

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand">
          <span aria-hidden="true">📖</span> Lit RPG Adventures
        </a>
        <a className="art-credits-link" href={`${import.meta.env.BASE_URL}art-credits.html`}>
          Art credits
        </a>
      </header>
      <OfflineStatus />
      <ReadingSettings
        settings={preferences.settings}
        error={preferences.error}
        onChange={changeSettings}
      />
      {match ? (
        book ? (
          <Reader
            key={`${book.slug}:${revision}`}
            book={book}
            resumeSlot={params.get('slot') ?? undefined}
            startNew={params.has('new')}
            reducedMotion={reducedMotion}
          />
        ) : (
          <main className="empty">
            <h1>Book not found</h1>
            <p>
              <a href="#/">Back to the library</a>
            </p>
          </main>
        )
      ) : (
        <Library books={books} />
      )}
    </div>
  );
}
