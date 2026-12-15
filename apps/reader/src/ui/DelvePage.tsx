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
import { DELVE_FLOORS, DELVE_HEALTH, delveDepth, generateDelve, parseDelveSeed } from './delve';
import { delveSummary, loadDelve, recordDelve, saveDelve } from './delveStorage';
import { STOCK_CHARACTER } from './practiceBattle';

const seedLink = (seed: number) => `#/delve?seed=${seed}`;

export function DelvePage({
  stockEnemies,
  rawSeed,
  audio,
}: {
  stockEnemies: readonly StockEnemy[];
  rawSeed: string | null;
  audio?: AudioPlayer;
}) {
  const [session, setSession] = useState(() => loadDelve(stockEnemies));
  const [nextSeed] = useState(randomSeed);
  const [error, setError] = useState<string>();
  const [copyNotice, setCopyNotice] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const requestedSeed = rawSeed === null ? undefined : parseDelveSeed(rawSeed);
  const invalidSeed = rawSeed !== null && requestedSeed === undefined;
  const savedSeed = session.run?.state.runSeed;
  const run =
    !invalidSeed && (requestedSeed === undefined || requestedSeed === savedSeed)
      ? session.run
      : undefined;
  const { book, state } = run ?? {};
  const depth = state && delveDepth(state);
  const seed = state?.runSeed;
  const finale = useCombatFinale(book ?? STOCK_CHARACTER, state);
  const track = run ? musicFor(run.book, run.state) : null;
  const passage = finale ? undefined : state?.scene.passageId;

  useEffect(() => {
    document.title = 'Delve · Lit RPG Adventures';
  }, []);
  useEffect(() => {
    if (!finale) heading.current?.focus();
  }, [passage, finale]);
  useEffect(() => audio?.setMusic(track), [audio, track]);
  useEffect(() => () => audio?.setMusic(null), [audio]);

  const start = (seed: number) => {
    try {
      const book = generateDelve(stockEnemies, seed);
      const state = newGame(book, seed);
      setSession({ records: session.records, run: { book, state } });
      setError(saveDelve(state, session.records));
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  };

  const move = (action: () => GameState, cue?: Move) => {
    if (!book || !state || seed === undefined || state.scene.ending) return;
    try {
      const next = action();
      const records = next.scene.ending
        ? recordDelve(session.records, delveSummary(next, seed))
        : session.records;
      setSession({ records, run: { book, state: next } });
      setError(saveDelve(next, records));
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
              ? 'Delve cleared'
              : 'Delve ended in defeat'
            : depth
              ? `Delve: Floor ${depth} of ${DELVE_FLOORS}`
              : 'Delve'}
        </h1>
        {linkSeed !== undefined && (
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
            <p>Delve is unavailable without stock enemies.</p>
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
        <section className="battle-ready" aria-label="Delve run">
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
                  <div className="toolbar-actions">
                    <a className="button" href={seedLink(nextSeed)}>
                      New random seed
                    </a>
                    <button className="ghost" onClick={() => start(summary.seed)}>
                      Replay seed
                    </button>
                  </div>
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
          {!summary && !finale && (
            <p>
              <a href={seedLink(nextSeed)}>Try a different seed</a>
            </p>
          )}
        </section>
      )}
      <section aria-label="Delve records">
        <h2>Delve records</h2>
        <p>
          {records.runs} finished · {records.cleared} cleared
        </p>
        {records.best && (
          <p>
            Best: Floor {records.best.depth} · {records.best.enemies} enemies defeated ·{' '}
            {records.best.gold} gold found ·{' '}
            <a href={seedLink(records.best.seed)}>Seed {records.best.seed}</a>
          </p>
        )}
      </section>
    </main>
  );
}
