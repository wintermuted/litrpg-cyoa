import {
  CATALOG_DIFFICULTIES,
  CATALOG_LENGTHS,
  type BookDef,
  type CampaignDef,
  type CatalogMetadata,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import { useState } from 'react';
import { BookCover } from './BookCover';
import { DELVE_FLOORS, delveDepth, delveSeedLink } from './delve';
import { loadDelve } from './delveStorage';
import { isKidsSkillLevel, KIDS_SKILL_LEVEL_OPTIONS, type KidsSkillLevel } from './kidsSettings';
import { ReadAloudNote } from './ReadAloud';
import { AUTOSAVE, readCampaignProgress, readLibraryProgress } from './storage';

/** Returns a short description of a book's saved run: its turn and, unless autosaved, its slot. */
function bookRunText(run: NonNullable<ReturnType<typeof readLibraryProgress>['resume']>) {
  return `Turn ${run.state.turn}${run.slot === AUTOSAVE ? '' : ` · Slot ${run.slot}`}`;
}

/** Returns a short description of a player's progress through a campaign. */
function campaignProgressText(progress: ReturnType<typeof readCampaignProgress>) {
  if (progress.unavailable) return 'Saved progress could not be restored.';
  if (!progress.started) return 'Not started';
  const parts = [`${progress.completed} of ${progress.total} adventures completed`];
  if (progress.closed) parts.push(`${progress.closed} closed`);
  return parts.join(' · ');
}

const EMPTY_FILTERS = { type: '', genre: '', length: '', difficulty: '' };
/**
 * The library filters the user has picked, by catalog field. An empty string matches any value;
 * `type` is `book` or `campaign`.
 */
type LibraryFilters = typeof EMPTY_FILTERS;

/**
 * Returns whether a book or campaign matches every picked filter. An entry without catalog
 * metadata only matches when no genre, length or difficulty is picked.
 */
function matchesFilters(
  type: 'book' | 'campaign',
  catalog: CatalogMetadata | undefined,
  filters: LibraryFilters,
) {
  return (
    (!filters.type || type === filters.type) &&
    (!filters.genre || catalog?.genres?.includes(filters.genre) === true) &&
    (!filters.length || catalog?.length === filters.length) &&
    (!filters.difficulty || catalog?.difficulty === filters.difficulty)
  );
}

/** Returns the label shown for a filter option, such as `Books` or `Dark fantasy`. */
function filterLabel(key: keyof LibraryFilters, value: string) {
  if (key === 'type') return value === 'book' ? 'Books' : 'Campaigns';
  return value.replace(/-/g, ' ').replace(/^\w/, (first) => first.toUpperCase());
}

/**
 * Shows the library: runs to continue, catalog filters, and the shelves of campaigns and books
 * with each one's progress, read from browser storage. The kids' library shows only kids' books,
 * with a skill level picker and a read-aloud note, and no filters, campaigns or delve.
 */
export function Library({
  books: allBooks,
  campaigns = [],
  stockEnemies,
  kids = false,
  skillLevel,
  skillLevelError,
  onSkillLevelChange,
}: {
  /** Every book, including campaign-only books, which are hidden from the shelf. */
  books: BookDef[];
  /** The campaigns to show. Defaults to none. */
  campaigns?: CampaignDef[];
  /** The stock enemies, used to restore a saved delve to continue. */
  stockEnemies: readonly StockEnemy[];
  /** Whether to show the kids' library. Defaults to `false`. */
  kids?: boolean;
  /** The kids' skill level. The picker is hidden when this or `onSkillLevelChange` is unset. */
  skillLevel?: KidsSkillLevel;
  /** A message about the skill level, such as a failure to save it. Nothing is shown when unset. */
  skillLevelError?: string;
  /** Called when the adult picks a kids' skill level. The picker is hidden when unset. */
  onSkillLevelChange?: (skillLevel: KidsSkillLevel) => void;
}) {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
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
  const hasFilters = !kids && Object.values(filters).some(Boolean);
  const visibleBooks = hasFilters
    ? books.filter(({ book }) => matchesFilters('book', book.catalog, filters))
    : books;
  const visibleCampaigns = hasFilters
    ? campaignEntries.filter(({ campaign }) =>
        matchesFilters('campaign', campaign.catalog, filters),
      )
    : campaignEntries;
  const totalVisible = visibleBooks.length + visibleCampaigns.length;
  const catalog = kids
    ? []
    : [...books.map(({ book }) => book), ...campaignEntries.map(({ campaign }) => campaign)];
  const filterOptions: { key: keyof LibraryFilters; label: string; options: string[] }[] = [
    {
      key: 'type',
      label: 'Type',
      options: [...(books.length ? ['book'] : []), ...(campaignEntries.length ? ['campaign'] : [])],
    },
    {
      key: 'genre',
      label: 'Genre',
      options: [...new Set(catalog.flatMap((entry) => entry.catalog?.genres ?? []))].sort(),
    },
    {
      key: 'length',
      label: 'Length',
      options: CATALOG_LENGTHS.filter((value) =>
        catalog.some((entry) => entry.catalog?.length === value),
      ),
    },
    {
      key: 'difficulty',
      label: 'Difficulty',
      options: CATALOG_DIFFICULTIES.filter((value) =>
        catalog.some((entry) => entry.catalog?.difficulty === value),
      ),
    },
  ];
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
      {kids && <ReadAloudNote />}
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
      {catalog.length > 0 && (
        <section aria-labelledby="library-filters-heading">
          <h2 id="library-filters-heading">Browse the Library</h2>
          <div className="library-filters">
            {filterOptions.map(({ key, label, options }) => (
              <label key={key}>
                {label}
                <select
                  name={key}
                  value={filters[key]}
                  disabled={options.length === 0 && !filters[key]}
                  onChange={(event) => {
                    const { value } = event.currentTarget;
                    setFilters((current) => ({ ...current, [key]: value }));
                  }}
                >
                  <option value="">Any {label.toLowerCase()}</option>
                  {options.map((option) => (
                    <option key={option} value={option}>
                      {filterLabel(key, option)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <button
              type="button"
              className="ghost"
              disabled={!hasFilters}
              onClick={() => setFilters(EMPTY_FILTERS)}
            >
              Clear filters
            </button>
          </div>
          <p className="muted" role="status">
            {totalVisible === 0
              ? 'No books or campaigns match. Change a filter or clear filters to see all titles.'
              : `${totalVisible} ${totalVisible === 1 ? 'title' : 'titles'}`}
          </p>
        </section>
      )}
      {visibleCampaigns.length > 0 && (
        <section aria-labelledby="campaigns-heading">
          <h2 id="campaigns-heading">Campaigns</h2>
          <ul className="shelf">
            {visibleCampaigns.map(({ campaign, progress }) => {
              return (
                <li key={campaign.slug}>
                  <a className="card" href={`#/campaign/${campaign.slug}`}>
                    <BookCover entry={campaign} />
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
      {!kids && visibleBooks.length > 0 && <h2>Books</h2>}
      {visibleBooks.length === 0 && (kids || catalog.length === 0) && (
        <p className="muted">
          {kids ? (
            'There are no kids stories on the shelf yet.'
          ) : (
            <>
              No books yet. Add one under <code>books/</code>.
            </>
          )}
        </p>
      )}
      {visibleBooks.length > 0 && (
        <ul className="shelf">
          {visibleBooks.map(({ book: b, progress, href }) => {
            const run = progress.resume;
            return (
              <li key={b.slug}>
                <a className="card" href={href}>
                  <BookCover entry={b} />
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
