import type { BookDef } from '@litrpg-cyoa/engine';
import { AUTOSAVE, readLibraryProgress } from './storage';

export function Library({ books }: { books: BookDef[] }) {
  return (
    <main className="library">
      <section className="hero">
        <h1>Choose your path. Roll your fate.</h1>
        <p>
          Short choose-your-own-adventure books with stats, inventory and dice. Your progress saves
          in this browser.
        </p>
      </section>
      {books.length === 0 ? (
        <p className="muted">
          No books yet. Add one under <code>books/</code>.
        </p>
      ) : (
        <ul className="shelf">
          {books.map((b) => {
            const progress = readLibraryProgress(b);
            const run = progress.resume;
            const query = run ? (run.slot === AUTOSAVE ? '' : `?slot=${run.slot}`) : '?new';
            return (
              <li key={b.slug}>
                <a className="card" href={`#/book/${b.slug}${query}`}>
                  <div className="cover" style={{ background: b.cover.color }} aria-hidden="true">
                    {b.cover.emoji}
                  </div>
                  <div className="card-body">
                    <h2>{b.title}</h2>
                    {b.author && <p className="byline">by {b.author}</p>}
                    {b.description && <p>{b.description}</p>}
                    <div className="book-progress">
                      <p>
                        {run
                          ? `Run in progress · Turn ${run.state.turn}${run.slot === AUTOSAVE ? '' : ` · Slot ${run.slot}`}`
                          : 'No run in progress'}
                      </p>
                      {progress.total > 0 && !progress.error && (
                        <p>
                          {progress.found} of {progress.total} endings found
                        </p>
                      )}
                      {progress.error && <p>{progress.error}</p>}
                      {progress.unavailableSave && (
                        <p>A saved run could not be restored. Your saves have not been changed.</p>
                      )}
                    </div>
                    <span className="cta">{run ? 'Continue' : 'Start'}</span>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <footer className="footnote">
        Want to write one? See the{' '}
        <a href="https://github.com/wintermuted/litrpg-cyoa/blob/main/docs/story-format.md">
          story format guide
        </a>
        .
      </footer>
    </main>
  );
}
