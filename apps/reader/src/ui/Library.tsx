import {
  CATALOG_DIFFICULTIES,
  CATALOG_LENGTHS,
  type BookDef,
  type CampaignDef,
  type CatalogMetadata,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import type { TFunction } from 'i18next';
import { useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useFormatters } from '../i18n/formatters';
import { BookCover } from './BookCover';
import { DELVE_FLOORS, delveDepth, delveSeedLink } from './delve';
import { loadDelve } from './delveStorage';
import {
  isKidsSkillLevel,
  KIDS_SKILL_LEVEL_OPTIONS,
  type KidsSkillLevel,
  type KidsSkillLevelError,
} from './kidsSettings';
import { ReadAloudNote } from './ReadAloud';
import { AUTOSAVE, readCampaignProgress, readLibraryProgress } from './storage';

/** The folder that books are added to, shown when the library is empty. */
const BOOKS_FOLDER = 'books/';

/** The guide to writing books, linked from the foot of the library. */
const STORY_FORMAT_URL =
  'https://github.com/wintermuted/litrpg-cyoa/blob/main/docs/story-format.md';

/**
 * Returns a short description of a book's saved run: its turn and, unless autosaved, its slot.
 *
 * @param t - Translates catalog keys into the active language.
 * @param number - Formats a number for the active language.
 * @param run - The saved run to describe.
 */
function bookRunText(
  t: TFunction,
  number: (value: number) => string,
  run: NonNullable<ReturnType<typeof readLibraryProgress>['resume']>,
) {
  const turn = number(run.state.turn);
  return run.slot === AUTOSAVE
    ? t('library.run.autosave', { turn })
    : t('library.run.slot', { turn, slot: run.slot });
}

/**
 * Returns a short description of a player's progress through a campaign.
 *
 * @param t - Translates catalog keys into the active language.
 * @param number - Formats a number for the active language.
 * @param progress - The campaign progress to describe.
 */
function campaignProgressText(
  t: TFunction,
  number: (value: number) => string,
  progress: ReturnType<typeof readCampaignProgress>,
) {
  if (progress.unavailable) return t('library.campaigns.unavailable');
  if (!progress.started) return t('library.campaigns.notStarted');
  const parts: string[] = [
    t('library.campaigns.completed', {
      completed: number(progress.completed),
      count: progress.total,
    }),
  ];
  if (progress.closed) parts.push(t('library.campaigns.closed', { count: progress.closed }));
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

/** Returns an author-written genre tag as a label, such as `Dark fantasy` for `dark-fantasy`. */
function genreLabel(value: string) {
  return value.replace(/-/g, ' ').replace(/^\w/, (first) => first.toUpperCase());
}

/**
 * Returns the label shown for a type, length or difficulty filter option, such as `Books` or
 * `Short`.
 *
 * @param t - Translates catalog keys into the active language.
 * @param key - The filter the option belongs to.
 * @param value - The option's value, a catalog type, length or difficulty.
 */
function filterLabel(t: TFunction, key: Exclude<keyof LibraryFilters, 'genre'>, value: string) {
  if (key === 'type') {
    return value === 'book' ? t('library.filters.type.book') : t('library.filters.type.campaign');
  }
  if (key === 'length') {
    return t(`library.filters.length.${value as (typeof CATALOG_LENGTHS)[number]}`);
  }
  return t(`library.filters.difficulty.${value as (typeof CATALOG_DIFFICULTIES)[number]}`);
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
  /**
   * The catalog key of a message about the skill level, such as a failure to save it. Nothing is
   * shown when unset.
   */
  skillLevelError?: KidsSkillLevelError;
  /** Called when the adult picks a kids' skill level. The picker is hidden when unset. */
  onSkillLevelChange?: (skillLevel: KidsSkillLevel) => void;
}) {
  const { t } = useTranslation();
  const { number } = useFormatters();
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
  const continuing: { title: string; content: boolean; detail: string; href: string }[] =
    books.flatMap(({ book, progress: { resume }, href }) =>
      !kids && resume
        ? [
            {
              title: book.title,
              content: true,
              detail: t('library.continue.book', { run: bookRunText(t, number, resume) }),
              href,
            },
          ]
        : [],
    );
  for (const {
    campaign,
    progress: { current },
  } of campaignEntries) {
    if (!current) continue;
    const adventure = campaign.adventures.find(({ id }) => id === current.adventure);
    const book = allBooks.find(({ slug }) => slug === adventure?.book);
    if (!book) continue;
    const cue = current.game.scene.ending
      ? t('library.continue.endingToConfirm')
      : t('library.continue.turn', { turn: number(current.game.turn) });
    continuing.push({
      title: campaign.title,
      content: true,
      detail: t('library.continue.campaign', { book: book.title, cue }),
      href: `#/campaign/${campaign.slug}/play`,
    });
  }
  const delve = kids ? undefined : loadDelve(stockEnemies).run;
  const seed = delve?.state.runSeed;
  if (delve && !delve.state.scene.ending && seed !== undefined) {
    continuing.push({
      title: t('delve.mode.delve'),
      content: false,
      detail: t('library.continue.delve', {
        depth: number(delveDepth(delve.state)),
        floors: number(DELVE_FLOORS),
        seed,
      }),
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
  const filterOptions: {
    key: keyof LibraryFilters;
    label: string;
    any: string;
    options: string[];
  }[] = [
    {
      key: 'type',
      label: t('library.filters.type.label'),
      any: t('library.filters.type.any'),
      options: [...(books.length ? ['book'] : []), ...(campaignEntries.length ? ['campaign'] : [])],
    },
    {
      key: 'genre',
      label: t('library.filters.genre.label'),
      any: t('library.filters.genre.any'),
      options: [...new Set(catalog.flatMap((entry) => entry.catalog?.genres ?? []))].sort(),
    },
    {
      key: 'length',
      label: t('library.filters.length.label'),
      any: t('library.filters.length.any'),
      options: CATALOG_LENGTHS.filter((value) =>
        catalog.some((entry) => entry.catalog?.length === value),
      ),
    },
    {
      key: 'difficulty',
      label: t('library.filters.difficulty.label'),
      any: t('library.filters.difficulty.any'),
      options: CATALOG_DIFFICULTIES.filter((value) =>
        catalog.some((entry) => entry.catalog?.difficulty === value),
      ),
    },
  ];
  return (
    <main className="library">
      <section className="hero">
        <h1>{kids ? t('library.kids.title') : t('library.hero.title')}</h1>
        {kids ? (
          <p>{t('library.kids.body')}</p>
        ) : (
          <>
            <p>{t('library.hero.body')}</p>
            <p>
              <a href="#/kids">{t('library.hero.kidsLink')}</a>
            </p>
          </>
        )}
      </section>
      {kids && skillLevel && onSkillLevelChange && (
        <section className="kids-skill-level" aria-labelledby="kids-skill-level-heading">
          <h2 id="kids-skill-level-heading">{t('library.skillLevel.heading')}</h2>
          <label htmlFor="kids-skill-level">{t('library.skillLevel.choose')}</label>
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
                {t(label)}
              </option>
            ))}
          </select>
          <p>{t('library.skillLevel.note')}</p>
          {skillLevelError && (
            <p className="notice" role="status">
              {t(skillLevelError)}
            </p>
          )}
        </section>
      )}
      {kids && <ReadAloudNote />}
      {continuing.length > 0 && (
        <section aria-labelledby="continue-playing-heading">
          <h2 id="continue-playing-heading">{t('library.continue.heading')}</h2>
          <ul className="shelf">
            {continuing.map(({ title, content, detail, href }) => (
              <li key={href}>
                <a className="card" href={href}>
                  <div className="card-body">
                    {content ? (
                      <h3 lang="en" translate="no">
                        {title}
                      </h3>
                    ) : (
                      <h3>{title}</h3>
                    )}
                    <p className="book-progress">{detail}</p>
                    <span className="cta">{t('library.continue.action')}</span>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {catalog.length > 0 && (
        <section aria-labelledby="library-filters-heading">
          <h2 id="library-filters-heading">{t('library.filters.heading')}</h2>
          <div className="library-filters">
            {filterOptions.map(({ key, label, any, options }) => (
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
                  <option value="">{any}</option>
                  {options.map((option) =>
                    key === 'genre' ? (
                      <option key={option} value={option} lang="en" translate="no">
                        {genreLabel(option)}
                      </option>
                    ) : (
                      <option key={option} value={option}>
                        {filterLabel(t, key, option)}
                      </option>
                    ),
                  )}
                </select>
              </label>
            ))}
            <button
              type="button"
              className="ghost"
              disabled={!hasFilters}
              onClick={() => setFilters(EMPTY_FILTERS)}
            >
              {t('library.filters.clear')}
            </button>
          </div>
          <p className="muted" role="status">
            {totalVisible === 0
              ? t('library.filters.none')
              : t('library.filters.count', { count: totalVisible })}
          </p>
        </section>
      )}
      {visibleCampaigns.length > 0 && (
        <section aria-labelledby="campaigns-heading">
          <h2 id="campaigns-heading">{t('library.campaigns.heading')}</h2>
          <ul className="shelf">
            {visibleCampaigns.map(({ campaign, progress }) => {
              return (
                <li key={campaign.slug}>
                  <a className="card" href={`#/campaign/${campaign.slug}`}>
                    <BookCover entry={campaign} />
                    <div className="card-body">
                      <h2 lang="en" translate="no">
                        {campaign.title}
                      </h2>
                      {campaign.author && <Byline author={campaign.author} />}
                      {campaign.description && (
                        <p lang="en" translate="no">
                          {campaign.description}
                        </p>
                      )}
                      <div className="book-progress">
                        <p>{campaignProgressText(t, number, progress)}</p>
                      </div>
                      <span className="cta">
                        {progress.started ? t('library.continue.action') : t('library.start')}
                      </span>
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!kids && visibleBooks.length > 0 && <h2>{t('library.books.heading')}</h2>}
      {visibleBooks.length === 0 && (kids || catalog.length === 0) && (
        <p className="muted">
          {kids ? (
            t('library.kids.empty')
          ) : (
            <Trans
              i18nKey="library.books.empty"
              values={{ folder: BOOKS_FOLDER }}
              components={{ code: <code translate="no" /> }}
            />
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
                    <h2 lang="en" translate="no">
                      {b.title}
                    </h2>
                    {b.author && <Byline author={b.author} />}
                    {b.description && (
                      <p lang="en" translate="no">
                        {b.description}
                      </p>
                    )}
                    <div className="book-progress">
                      {!kids && (
                        <p>
                          {run
                            ? t('library.books.runInProgress', {
                                run: bookRunText(t, number, run),
                              })
                            : t('library.books.noRun')}
                        </p>
                      )}
                      {!kids && progress.total > 0 && !progress.error && (
                        <p>
                          {t('library.books.endingsFound', {
                            found: number(progress.found),
                            count: progress.total,
                          })}
                        </p>
                      )}
                      {progress.error && <p>{progress.error}</p>}
                      {progress.unavailableSave && <p>{t('library.books.unavailableSave')}</p>}
                    </div>
                    <span className="cta">
                      {run ? t('library.continue.action') : t('library.start')}
                    </span>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {!kids && (
        <footer className="footnote">
          <Trans i18nKey="library.footnote" components={{ guide: <GuideLink /> }} />
        </footer>
      )}
    </main>
  );
}

/** Shows the author line on a library card, with the author's name marked as book content. */
function Byline({
  author,
}: {
  /** The author's name, as written in the book or campaign. */
  author: string;
}) {
  return (
    <p className="byline">
      <Trans
        i18nKey="library.byline"
        values={{ author }}
        components={{ content: <span lang="en" translate="no" /> }}
      />
    </p>
  );
}

/** Shows the link to the story format guide, whose text `<Trans>` fills in from the message. */
function GuideLink({
  children,
}: {
  /** The link text. */
  children?: ReactNode;
}) {
  return <a href={STORY_FORMAT_URL}>{children}</a>;
}
