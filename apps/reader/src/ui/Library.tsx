import type { BookDef } from '@litrpg-cyoa/engine';
import { AUTOSAVE, readSave } from './storage';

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
            const save = readSave(b.slug, AUTOSAVE);
            const inProgress = save && save.state.turn > 1 && !save.state.scene?.ending;
            return (
              <li key={b.slug}>
                <a className="card" href={`#/book/${b.slug}`}>
                  <div className="cover" style={{ background: b.cover.color }} aria-hidden="true">
                    {b.cover.emoji}
                  </div>
                  <div className="card-body">
                    <h2>{b.title}</h2>
                    {b.author && <p className="byline">by {b.author}</p>}
                    {b.description && <p>{b.description}</p>}
                    <span className="cta">
                      {inProgress ? `Continue (turn ${save.state.turn})` : 'Begin'}
                    </span>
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
