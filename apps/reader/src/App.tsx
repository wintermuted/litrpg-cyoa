import { useEffect, useState } from 'react';
import books from 'virtual:books';
import { Library } from './ui/Library';
import { Reader } from './ui/Reader';
import { ReadingSettings, useReadingSettings } from './ui/ReadingSettings';

function useHash(): string {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

export function App() {
  const preferences = useReadingSettings();
  const hash = useHash();
  const match = /^#\/book\/([\w-]+)/.exec(hash);
  const book = match ? books.find((b) => b.slug === match[1]) : undefined;
  const params = new URLSearchParams(hash.split('?')[1]);

  const inLibrary = !match;

  useEffect(() => {
    if (inLibrary) document.title = 'Lit RPG Adventures';
  }, [inLibrary]);

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/" className="brand">
          <span aria-hidden="true">📖</span> Lit RPG Adventures
        </a>
        <div className="topbar-actions">
          <ReadingSettings {...preferences} />
          <a className="art-credits-link" href={`${import.meta.env.BASE_URL}art-credits.html`}>
            Art credits
          </a>
        </div>
      </header>
      {match ? (
        book ? (
          <Reader
            key={`${book.slug}:${hash}`}
            book={book}
            resumeSlot={params.get('slot') ?? undefined}
            startNew={params.has('new')}
            reducedMotion={preferences.reducedMotion}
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
