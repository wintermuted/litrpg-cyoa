import type { BookDef, CampaignDef } from '@litrpg-cyoa/engine';
import { AUTOSAVE, readCampaignProgress, readLibraryProgress } from './storage';

function campaignProgressText(progress: ReturnType<typeof readCampaignProgress>) {
  if (progress.unavailable) return 'Saved progress could not be restored.';
  if (!progress.started) return 'Not started';
  const parts = [`${progress.completed} of ${progress.total} adventures completed`];
  if (progress.closed) parts.push(`${progress.closed} closed`);
  return parts.join(' · ');
}

export function Library({
  books: allBooks,
  campaigns = [],
}: {
  books: BookDef[];
  campaigns?: CampaignDef[];
}) {
  const books = allBooks.filter((book) => !book.campaignOnly);
  return (
    <main className="library">
      <section className="hero">
        <h1>Choose your path. Roll your fate.</h1>
        <p>
          Short choose-your-own-adventure books with stats, inventory and dice. Your progress saves
          in this browser.
        </p>
      </section>
      {campaigns.length > 0 && (
        <section aria-labelledby="campaigns-heading">
          <h2 id="campaigns-heading">Campaigns</h2>
          <ul className="shelf">
            {campaigns.map((campaign) => {
              const progress = readCampaignProgress(campaign, allBooks);
              return (
                <li key={campaign.slug}>
                  <a className="card" href={`#/campaign/${campaign.slug}`}>
                    <div
                      className="cover"
                      style={{ background: campaign.cover.color }}
                      aria-hidden="true"
                    >
                      {campaign.cover.emoji}
                    </div>
                    <div className="card-body">
                      <h2>{campaign.title}</h2>
                      {campaign.author && <p className="byline">by {campaign.author}</p>}
                      {campaign.description && <p>{campaign.description}</p>}
                      <div className="book-progress">
                        <p>{campaignProgressText(progress)}</p>
                      </div>
                      <span className="cta">{progress.started ? 'Continue' : 'Start'}</span>
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {campaigns.length > 0 && <h2>Books</h2>}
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
