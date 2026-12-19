import { useEffect, useRef, useState } from 'react';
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
import { CombatEncounter, CombatFeedback, CombatLog, useCombatFinale } from './Combat';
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
  const [session, setSession] = useState(() => loadDelve(stockEnemies, undefined, daily));
  const [today, setToday] = useState(dailyDelveDate);
  const [nextSeed] = useState(randomSeed);
  const [error, setError] = useState<string>();
  const [copyNotice, setCopyNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const requestedSeed = daily || rawSeed === null ? undefined : parseDelveSeed(rawSeed);
  const invalidSeed = !daily && rawSeed !== null && requestedSeed === undefined;
  const savedSeed = session.run?.state.runSeed;
  const run =
    !invalidSeed && (requestedSeed === undefined || requestedSeed === savedSeed)
      ? session.run
      : undefined;
  const { book, state, challengeDate } = run ?? {};
  const mode = daily ? 'Daily Delve' : 'Delve';
  const depth = state && delveDepth(state);
  const seed = state?.runSeed;
  const finale = useCombatFinale(book ?? STOCK_CHARACTER, state);
  const track = run ? musicFor(run.book, run.state) : null;
  const passage = finale ? undefined : state?.scene.passageId;

  useEffect(() => {
    document.title = `${mode} · Lit RPG Adventures`;
  }, [mode]);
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
      setError(error instanceof Error ? error.message : String(error));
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
      setError(error instanceof Error ? error.message : String(error));
    }
  };

  async function copyLink(seed: number) {
    try {
      await navigator.clipboard.writeText(new URL(seedLink(seed), window.location.href).href);
      setCopyNotice('Delve link copied.');
    } catch {
      setCopyNotice('Could not copy the link. Open the seed link to copy it from the address bar.');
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
        <a href="#/battler">Back to Battler</a>
        <h1 ref={heading} tabIndex={-1}>
          {summary
            ? summary.cleared
              ? `${mode} cleared`
              : `${mode} ended in defeat`
            : depth
              ? `${mode}: Floor ${depth} of ${DELVE_FLOORS}`
              : mode}
        </h1>
        {daily && <p>Challenge date: {challengeDate ?? today} (UTC)</p>}
        {!daily && linkSeed !== undefined && (
          <div className="toolbar-actions">
            <a href={seedLink(linkSeed)}>Seed {linkSeed}</a>
            <button type="button" className="ghost" onClick={() => void copyLink(linkSeed)}>
              Copy link
            </button>
            {copyNotice && <span role="status">{copyNotice}</span>}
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
          <p>Choose your way through five seeded floors, then defeat the depths guardian.</p>
          {invalidSeed && (
            <p className="notice" role="alert">
              Use a seed between 0 and 4294967295.
            </p>
          )}
          {savedSeed !== undefined && (
            <p>
              <a href="#/delve">{activeSave ? 'Resume saved run' : 'View last run'}</a>
            </p>
          )}
          {!stockEnemies.length ? (
            <p>{mode} is unavailable without stock enemies.</p>
          ) : daily ? (
            <button onClick={startDaily}>Start daily challenge</button>
          ) : !invalidSeed && requestedSeed !== undefined ? (
            <>
              {activeSave && <p>Starting this seed replaces the run saved in this browser.</p>}
              <button onClick={() => start(requestedSeed)}>
                {activeSave ? 'Replace saved run' : 'Start run'}
              </button>
            </>
          ) : (
            <a className="button" href={seedLink(nextSeed)}>
              New random seed
            </a>
          )}
        </section>
      ) : (
        <section className="battle-ready" aria-label={`${mode} run`}>
          <p>
            Health: {state.stats.hp}/{DELVE_HEALTH} · Gold: {state.inventory.gold ?? 0} · Potions:{' '}
            {potions}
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
              <p>{state.scene.markdown}</p>
              {state.scene.lastRoll && <DiceRoll key={state.turn} roll={state.scene.lastRoll} />}
              <CombatLog state={state} />
              {summary ? (
                <>
                  <p>
                    Depth reached: {summary.depth} · Enemies defeated: {summary.enemies} · Gold
                    found: {summary.gold}
                  </p>
                  {daily ? (
                    <button onClick={startDaily}>
                      {challengeDate === today
                        ? 'Retry daily challenge'
                        : "Start today's challenge"}
                    </button>
                  ) : (
                    <div className="toolbar-actions">
                      <a className="button" href={seedLink(nextSeed)}>
                        New random seed
                      </a>
                      <button className="ghost" onClick={() => start(summary.seed)}>
                        Replay seed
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
                      Drink a healing potion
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
                          {check.label}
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
                          {choice.text}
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
              <a href={seedLink(nextSeed)}>Try a different seed</a>
            </p>
          )}
        </section>
      )}
      <section aria-label={daily ? 'Daily Delve personal best' : 'Delve records'}>
        <h2>{daily ? 'Personal best' : 'Delve records'}</h2>
        {!daily && (
          <p>
            {records.runs} finished · {records.cleared} cleared
          </p>
        )}
        {records.best ? (
          <p>
            Best: {daily && records.best.cleared ? 'Cleared · ' : ''}Floor {records.best.depth} ·{' '}
            {records.best.enemies} enemies defeated · {records.best.gold} gold found
            {!daily && (
              <>
                {' · '}
                <a href={seedLink(records.best.seed)}>Seed {records.best.seed}</a>
              </>
            )}
          </p>
        ) : daily ? (
          <p>No finished attempts for this challenge yet.</p>
        ) : null}
      </section>
    </main>
  );
}
