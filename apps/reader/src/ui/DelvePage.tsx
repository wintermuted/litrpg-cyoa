import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  choose,
  combatAction,
  consumeItem,
  newGame,
  randomSeed,
  rollCheck,
  trade,
  type GameState,
  type StockEnemy,
} from '@litrpg-cyoa/engine';
import { deriveCues, musicFor, type Move } from '../audio/cues';
import type { AudioPlayer } from '../audio/player';
import { useFormatters, type Formatters } from '../i18n/formatters';
import { errorText } from '../i18n/engineMessages';
import { CombatEncounter, CombatFeedback, CombatLog, useCombatFinale } from './Combat';
import { CheckLabel } from './CheckLabel';
import { DiceRoll } from './DiceRoll';
import { Shop } from './Shop';
import {
  DELVE_FLOORS,
  DELVE_HEALTH,
  delveDepth,
  delveSeedLink as seedLink,
  generateDelve,
  parseDelveSeed,
} from './delve';
import {
  dailyDelveDate,
  dailyDelveSeed,
  delveSummary,
  emptyDelveRecords,
  loadDelve,
  recordDelve,
  saveDelve,
} from './delveStorage';
import { STOCK_CHARACTER } from './practiceBattle';
import { CONTENT_ATTRIBUTES } from './content';

/** The largest seed a delve accepts, the top of the unsigned 32-bit range. */
const MAX_SEED = 4294967295;

/**
 * Returns a Daily Delve's UTC calendar date, such as `2026-12-15`, as a localized date such as
 * `Dec 15, 2026`. Returns the date as given if it isn't a valid date.
 *
 * @param date - The challenge date, as `YYYY-MM-DD` in UTC.
 * @param formatters - The formatters for the language the reader shows.
 */
export function challengeDay(date: string, formatters: Formatters): string {
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(time)
    ? formatters.date(time, { dateStyle: 'medium', timeZone: 'UTC' })
    : date;
}

/**
 * Lets the user play a delve or the Daily Delve: a seeded run through {@link DELVE_FLOORS}
 * generated floors with the stock character. Saves the run and records in browser storage after
 * every move, shows the user's records, and lets them start, resume, replay or share a seed.
 * Plays music and sound effects when `audio` is given.
 */
export function DelvePage({
  stockEnemies,
  rawSeed,
  audio,
  daily = false,
}: {
  /** The enemies a delve can draw its fights from. A delve can't start when this is empty. */
  stockEnemies: readonly StockEnemy[];
  /**
   * The `seed` parameter of the page's link, unparsed, or `null` when there is none. Ignored
   * for the Daily Delve, which uses the day's seed.
   */
  rawSeed: string | null;
  /** The player for music and sound effects. The page is silent when unset. */
  audio?: AudioPlayer;
  /**
   * Whether to play the Daily Delve, which uses the same seed for everyone each UTC day.
   * Defaults to `false`.
   */
  daily?: boolean;
}) {
  const { t } = useTranslation();
  const formatters = useFormatters();
  const { number } = formatters;
  const [session, setSession] = useState(() => loadDelve(stockEnemies, undefined, daily));
  const [today, setToday] = useState(dailyDelveDate);
  const [nextSeed] = useState(randomSeed);
  const [error, setError] = useState<string>();
  const [copyNotice, setCopyNotice] = useState<'delve.copied' | 'delve.copyFailed'>();
  const heading = useRef<HTMLHeadingElement>(null);
  const requestedSeed = daily || rawSeed === null ? undefined : parseDelveSeed(rawSeed);
  const invalidSeed = !daily && rawSeed !== null && requestedSeed === undefined;
  const savedSeed = session.run?.state.runSeed;
  const run =
    !invalidSeed && (requestedSeed === undefined || requestedSeed === savedSeed)
      ? session.run
      : undefined;
  const { book, state, challengeDate } = run ?? {};
  const mode = daily ? t('delve.mode.daily') : t('delve.mode.delve');
  const depth = state && delveDepth(state);
  const seed = state?.runSeed;
  const finale = useCombatFinale(book ?? STOCK_CHARACTER, state);
  const track = run ? musicFor(run.book, run.state) : null;
  const passage = finale ? undefined : state?.scene.passageId;

  useEffect(() => {
    document.title = t('delve.documentTitle', { mode });
  }, [mode, t]);
  useEffect(() => {
    if (!daily) return;
    const midnight = Date.parse(`${today}T00:00:00Z`) + 86_400_000;
    const timeout = window.setTimeout(
      () => setToday(dailyDelveDate()),
      Math.max(1, midnight - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [daily, today]);
  useEffect(() => {
    if (!finale) heading.current?.focus();
  }, [passage, finale]);
  useEffect(() => audio?.setMusic(track), [audio, track]);
  useEffect(() => () => audio?.setMusic(null), [audio]);

  const start = (seed: number, date?: string) => {
    try {
      const book = generateDelve(stockEnemies, seed);
      const state = newGame(book, seed);
      const records = date && date !== challengeDate ? emptyDelveRecords : session.records;
      setSession({ records, run: { book, state, challengeDate: date } });
      setError(saveDelve(state, records, undefined, date));
    } catch (error) {
      setError(errorText(t, error));
    }
  };

  const startDaily = () => {
    const date = dailyDelveDate();
    setToday(date);
    start(dailyDelveSeed(date), date);
  };

  const move = (action: () => GameState, cue?: Move) => {
    if (!book || !state || seed === undefined || state.scene.ending) return;
    try {
      const next = action();
      const records = next.scene.ending
        ? recordDelve(session.records, delveSummary(next, seed))
        : session.records;
      setSession({ records, run: { book, state: next, challengeDate } });
      setError(saveDelve(next, records, undefined, challengeDate));
      if (cue) audio?.play(deriveCues(state, next, cue));
    } catch (error) {
      setError(errorText(t, error));
    }
  };

  async function copyLink(seed: number) {
    try {
      await navigator.clipboard.writeText(new URL(seedLink(seed), window.location.href).href);
      setCopyNotice('delve.copied');
    } catch {
      setCopyNotice('delve.copyFailed');
    }
  }

  const { records } = session;
  const linkSeed = seed ?? requestedSeed;
  const summary =
    !finale && state?.scene.ending && seed !== undefined ? delveSummary(state, seed) : undefined;
  const activeSave = session.run && !session.run.state.scene.ending;
  const potions = state?.inventory.potion ?? 0;

  return (
    <main className="battler">
      <header className="hero">
        <a href="#/battler">{t('delve.backToBattler')}</a>
        <h1 ref={heading} tabIndex={-1}>
          {summary
            ? summary.cleared
              ? t('delve.heading.cleared', { mode })
              : t('delve.heading.defeated', { mode })
            : depth
              ? t('delve.heading.floor', {
                  mode,
                  depth: number(depth),
                  floors: number(DELVE_FLOORS),
                })
              : mode}
        </h1>
        {daily && (
          <p>
            {t('delve.challengeDate', {
              date: challengeDay(challengeDate ?? today, formatters),
            })}
          </p>
        )}
        {!daily && linkSeed !== undefined && (
          <div className="toolbar-actions">
            <a href={seedLink(linkSeed)}>{t('delve.seed', { seed: linkSeed })}</a>
            <button type="button" className="ghost" onClick={() => void copyLink(linkSeed)}>
              {t('delve.copyLink')}
            </button>
            {copyNotice && <span role="status">{t(copyNotice)}</span>}
          </div>
        )}
      </header>
      {(error || session.error) && (
        <p className="notice" role="alert">
          {error ?? session.error}
        </p>
      )}
      {!book || !state ? (
        <section className="battle-ready">
          <p>{t('delve.intro')}</p>
          {invalidSeed && (
            <p className="notice" role="alert">
              {t('delve.invalidSeed', { min: 0, max: MAX_SEED })}
            </p>
          )}
          {savedSeed !== undefined && (
            <p>
              <a href="#/delve">{activeSave ? t('delve.resume') : t('delve.viewLast')}</a>
            </p>
          )}
          {!stockEnemies.length ? (
            <p>{t('delve.unavailable', { mode })}</p>
          ) : daily ? (
            <button onClick={startDaily}>{t('delve.startDaily')}</button>
          ) : !invalidSeed && requestedSeed !== undefined ? (
            <>
              {activeSave && <p>{t('delve.replaceWarning')}</p>}
              <button onClick={() => start(requestedSeed)}>
                {activeSave ? t('delve.replace') : t('delve.startRun')}
              </button>
            </>
          ) : (
            <a className="button" href={seedLink(nextSeed)}>
              {t('delve.newSeed')}
            </a>
          )}
        </section>
      ) : (
        <section className="battle-ready" aria-label={t('delve.runLabel', { mode })}>
          <p>
            {t('delve.status', {
              hp: number(state.stats.hp),
              max: number(DELVE_HEALTH),
              gold: number(state.inventory.gold ?? 0),
              potions: number(potions),
            })}
          </p>
          <CombatFeedback state={state} />
          {finale ? (
            <CombatEncounter
              book={book}
              state={finale.state}
              previous={finale.previous}
              ended
              onAction={() => {}}
            />
          ) : state.combat ? (
            <CombatEncounter
              book={book}
              state={state}
              onAction={(action) =>
                move(() => combatAction(book, state, action), {
                  kind: 'combat',
                  action: action.kind,
                })
              }
            />
          ) : (
            <>
              <p {...CONTENT_ATTRIBUTES}>{state.scene.markdown}</p>
              {state.scene.lastRoll && <DiceRoll key={state.turn} roll={state.scene.lastRoll} />}
              <CombatLog state={state} />
              {summary ? (
                <>
                  <p>
                    {t('delve.summary', {
                      depth: number(summary.depth),
                      enemies: number(summary.enemies),
                      gold: number(summary.gold),
                    })}
                  </p>
                  {daily ? (
                    <button onClick={startDaily}>
                      {challengeDate === today ? t('delve.retryDaily') : t('delve.startToday')}
                    </button>
                  ) : (
                    <div className="toolbar-actions">
                      <a className="button" href={seedLink(nextSeed)}>
                        {t('delve.newSeed')}
                      </a>
                      <button className="ghost" onClick={() => start(summary.seed)}>
                        {t('delve.replaySeed')}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <Shop
                    book={book}
                    state={state}
                    onTrade={(kind, item) =>
                      move(() => trade(book, state, kind, item), { kind: 'trade', trade: kind })
                    }
                  />
                  {potions > 0 && state.stats.hp < DELVE_HEALTH && (
                    <button
                      className="ghost"
                      onClick={() => move(() => consumeItem(book, state, 'potion'))}
                    >
                      {t('delve.drinkPotion')}
                    </button>
                  )}
                  <ul className="choices">
                    {state.scene.checks.map((check) => (
                      <li key={`check-${check.id}`}>
                        <button
                          className="choice check"
                          onClick={() =>
                            move(() => rollCheck(book, state, check.id), { kind: 'check' })
                          }
                        >
                          <CheckLabel label={check.label} source={check.source} />
                        </button>
                      </li>
                    ))}
                    {state.scene.choices.map((choice) => (
                      <li key={choice.id}>
                        <button
                          className="choice"
                          onClick={() =>
                            move(() => choose(book, state, choice.id), { kind: 'choice' })
                          }
                        >
                          <span {...CONTENT_ATTRIBUTES}>{choice.text}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          {!daily && !summary && !finale && (
            <p>
              <a href={seedLink(nextSeed)}>{t('delve.differentSeed')}</a>
            </p>
          )}
        </section>
      )}
      <section aria-label={daily ? t('delve.records.dailyLabel') : t('delve.records.label')}>
        <h2>{daily ? t('delve.records.dailyHeading') : t('delve.records.heading')}</h2>
        {!daily && (
          <p>
            {t('delve.records.totals', {
              runs: number(records.runs),
              cleared: number(records.cleared),
            })}
          </p>
        )}
        {records.best ? (
          <p>
            {daily ? (
              t(records.best.cleared ? 'delve.records.bestCleared' : 'delve.records.best', {
                depth: number(records.best.depth),
                enemies: number(records.best.enemies),
                gold: number(records.best.gold),
              })
            ) : (
              <Trans
                i18nKey="delve.records.bestWithSeed"
                values={{
                  depth: number(records.best.depth),
                  enemies: number(records.best.enemies),
                  gold: number(records.best.gold),
                  seed: records.best.seed,
                }}
                components={{ seed: <SeedLink seed={records.best.seed} /> }}
              />
            )}
          </p>
        ) : daily ? (
          <p>{t('delve.records.noAttempts')}</p>
        ) : null}
      </section>
    </main>
  );
}

/** Shows a link that starts a delve with a seed, whose text `<Trans>` fills in from the message. */
function SeedLink({
  seed,
  children,
}: {
  /** The seed to link to. */
  seed: number;
  /** The link text. */
  children?: ReactNode;
}) {
  return <a href={seedLink(seed)}>{children}</a>;
}
