import type { BookDef, CampaignDef, StockEnemy } from '@litrpg-cyoa/engine';
import { DELVE_FLOORS, delveDepth, delveSeedLink } from './delve';
import { loadDelve } from './delveStorage';
import { isKidsSkillLevel, KIDS_SKILL_LEVEL_OPTIONS, type KidsSkillLevel } from './kidsSettings';
import { AUTOSAVE, readCampaignProgress, readLibraryProgress } from './storage';

function bookRunText(run: NonNullable<ReturnType<typeof readLibraryProgress>['resume']>) {
  return `Turn ${run.state.turn}${run.slot === AUTOSAVE ? '' : ` · Slot ${run.slot}`}`;
}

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
  stockEnemies,
  kids = false,
  skillLevel,
  skillLevelError,
  onSkillLevelChange,
}: {
  books: BookDef[];
  campaigns?: CampaignDef[];
  stockEnemies: readonly StockEnemy[];
  kids?: boolean;
  skillLevel?: KidsSkillLevel;
  skillLevelError?: string;
  onSkillLevelChange?: (skillLevel: KidsSkillLevel) => void;
}) {
  const books = allBooks
    .filter((book) => !book.campaignOnly && (book.audience === 'kids') === kids)
    .map((book) => {
      const progress = readLibraryProgress(book);
      const { resume } = progress;
      const query = resume ? (resume.slot === AUTOSAVE ? '' : `?slot=${resume.slot}`) : '?new';
      return { book, progress, href: `#/book/${book.slug}${query}` };
    });
  const campaignEntries = (kids ? [] : campaigns).map((campaign) => ({
    campaign,
    progress: readCampaignProgress(campaign, allBooks),
  }));
  const continuing = books.flatMap(({ book, progress: { resume }, href }) =>
    !kids && resume ? [{ title: book.title, detail: `Book · ${bookRunText(resume)}`, href }] : [],
  );
  for (const {
    campaign,
    progress: { current },
  } of campaignEntries) {
    if (!current) continue;
    const adventure = campaign.adventures.find(({ id }) => id === current.adventure);
    const book = allBooks.find(({ slug }) => slug === adventure?.book);
    if (!book) continue;
    const cue = current.game.scene.ending ? 'Ending to confirm' : `Turn ${current.game.turn}`;
    continuing.push({
      title: campaign.title,
      detail: `Campaign · ${book.title} · ${cue}`,
      href: `#/campaign/${campaign.slug}/play`,
    });
  }
  const delve = kids ? undefined : loadDelve(stockEnemies).run;
  const seed = delve?.state.runSeed;
  if (delve && !delve.state.scene.ending && seed !== undefined) {
    continuing.push({
      title: delve.book.title,
      detail: `Floor ${delveDepth(delve.state)} of ${DELVE_FLOORS} · Seed ${seed}`,
      href: delveSeedLink(seed),
    });
  }
  return (
    <main className="library">
      <section className="hero">
        <h1>{kids ? "Kids' Adventures" : 'Choose your path. Roll your fate.'}</h1>
        {kids ? (
          <p>Pick a story. Read a little, then choose what happens next.</p>
        ) : (
          <>
            <p>
              Short choose-your-own-adventure books with stats, inventory and dice. Your progress
              saves in this browser.
            </p>
            <p>
              <a href="#/kids">Explore Kids' Adventures</a>
            </p>
          </>
        )}
      </section>
      {kids && skillLevel && onSkillLevelChange && (
        <section className="kids-skill-level" aria-labelledby="kids-skill-level-heading">
          <h2 id="kids-skill-level-heading">Skill level</h2>
          <label htmlFor="kids-skill-level">Choose a level</label>
          <select
            id="kids-skill-level"
            value={skillLevel}
            onChange={(event) => {
              const { value } = event.currentTarget;
              if (isKidsSkillLevel(value)) onSkillLevelChange(value);
            }}
          >
            {KIDS_SKILL_LEVEL_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p>An adult chooses the level. We never ask for a child's age.</p>
          {skillLevelError && (
            <p className="notice" role="status">
              {skillLevelError}
            </p>
          )}
        </section>
      )}
      {continuing.length > 0 && (
        <section aria-labelledby="continue-playing-heading">
          <h2 id="continue-playing-heading">Continue playing</h2>
          <ul className="shelf">
            {continuing.map(({ title, detail, href }) => (
              <li key={href}>
                <a className="card" href={href}>
                  <div className="card-body">
                    <h3>{title}</h3>
                    <p className="book-progress">{detail}</p>
                    <span className="cta">Continue</span>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {campaignEntries.length > 0 && (
        <section aria-labelledby="campaigns-heading">
          <h2 id="campaigns-heading">Campaigns</h2>
          <ul className="shelf">
            {campaignEntries.map(({ campaign, progress }) => {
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
      {campaignEntries.length > 0 && <h2>Books</h2>}
      {books.length === 0 ? (
        <p className="muted">
          {kids ? (
            'There are no kids stories on the shelf yet.'
          ) : (
            <>
              No books yet. Add one under <code>books/</code>.
            </>
          )}
        </p>
      ) : (
        <ul className="shelf">
          {books.map(({ book: b, progress, href }) => {
            const run = progress.resume;
            return (
              <li key={b.slug}>
                <a className="card" href={href}>
                  <div className="cover" style={{ background: b.cover.color }} aria-hidden="true">
                    {b.cover.emoji}
                  </div>
                  <div className="card-body">
                    <h2>{b.title}</h2>
                    {b.author && <p className="byline">by {b.author}</p>}
                    {b.description && <p>{b.description}</p>}
                    <div className="book-progress">
                      {!kids && (
                        <p>
                          {run ? `Run in progress · ${bookRunText(run)}` : 'No run in progress'}
                        </p>
                      )}
                      {!kids && progress.total > 0 && !progress.error && (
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
      {!kids && (
        <footer className="footnote">
          Want to write one? See the{' '}
          <a href="https://github.com/wintermuted/litrpg-cyoa/blob/main/docs/story-format.md">
            story format guide
          </a>
          .
        </footer>
      )}
    </main>
  );
}
