import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { marked } from 'marked';
import {
  checkSave,
  choose,
  combatAction,
  jumpToPassage,
  newGame,
  rollCheck,
  setEquipment,
  spendStatPoints,
  trade,
  consumeItem,
  type BookDef,
  type DiceOverride,
  type GameState,
} from '@litrpg-cyoa/engine';
import { CharacterSheet } from './CharacterSheet';
import { DiceRoll } from './DiceRoll';
import { SaveMenu } from './SaveMenu';
import { LevelUp } from './LevelUp';
import { PlaytestPanel } from './PlaytestPanel';
import { Journal } from './Journal';
import { StoryMap } from './StoryMap';
import { Shop } from './Shop';
import { Typewriter } from './Typewriter';
import { RunIdentity, SeededRunForm } from './SeededRun';
import { clearSeededRunLink, readSeededRun } from './seededRuns';
import type { AudioPlayer } from '../audio/player';
import { deriveCues, musicFor, type Move } from '../audio/cues';
import { scrollContentToTop } from './layout';
import {
  AUTOSAVE,
  AUTOSAVE_BACKUP,
  boundUndo,
  createAutosaver,
  SLOTS,
  readEndings,
  readSave,
  recordEnding,
  restoreUndo,
  writeSave,
} from './storage';

function initialState(
  book: BookDef,
  resumeSlot?: string,
  startNew = false,
): {
  state: GameState | null;
  notice?: string;
  preserveAutosave?: boolean;
  choosingOrigin?: boolean;
  history?: GameState[];
} {
  const start = () =>
    book.origins?.length ? { state: null, choosingOrigin: true } : { state: newGame(book) };
  const slot = resumeSlot && SLOTS.includes(resumeSlot) ? resumeSlot : AUTOSAVE;
  let saved: ReturnType<typeof readSave> = null;
  try {
    if (startNew) return start();
    saved = readSave(book.slug, slot);
    if (!saved) {
      return slot === AUTOSAVE
        ? start()
        : { ...start(), preserveAutosave: true, notice: 'That save slot is no longer available.' };
    }
    const result = checkSave(book, saved.state);
    if (result.ok)
      return {
        state: result.state,
        notice: result.warning,
        history: slot === AUTOSAVE ? restoreUndo(book, saved.undo) : [],
      };
    writeSave(book.slug, AUTOSAVE_BACKUP, saved.state);
    return {
      ...start(),
      preserveAutosave: true,
      notice: `Your previous run couldn't be restored. Its save is preserved as a backup until you make a move. ${result.reason}`,
    };
  } catch (error) {
    if (saved) writeSave(book.slug, AUTOSAVE_BACKUP, saved.state);
    return {
      state: null,
      preserveAutosave: true,
      notice: `This book couldn't be started: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** Lets the reader play one adventure inside a campaign instead of a standalone run. */
export interface CampaignPlay {
  title: string;
  hubHref: string;
  initial: GameState;
  history: GameState[];
  notice?: string;
  /** Persists the adventure; returns a storage notice when saving failed. */
  onChange: (state: GameState, history: GameState[]) => string | undefined;
  /** Commits the ending to the campaign. */
  onFinish: (state: GameState) => void;
}

export function Reader({
  book,
  resumeSlot,
  startNew,
  reducedMotion,
  audio,
  footerSlot,
  campaign,
}: {
  book: BookDef;
  resumeSlot?: string;
  startNew?: boolean;
  reducedMotion: boolean;
  audio?: AudioPlayer;
  /** Footer element that hosts the run seed panel; renders inline when absent. */
  footerSlot?: HTMLElement | null;
  /** Present when the book is played as part of a campaign. */
  campaign?: CampaignPlay;
}) {
  const debug = new URLSearchParams(window.location.search).has('debug');
  const [linkedRun] = useState<ReturnType<typeof readSeededRun>>(() =>
    campaign ? { kind: 'none' } : readSeededRun(book, new URL(window.location.href)),
  );
  const [initial] = useState<ReturnType<typeof initialState>>(() =>
    campaign
      ? { state: campaign.initial, history: campaign.history, notice: campaign.notice }
      : linkedRun.kind === 'none'
        ? initialState(book, resumeSlot, startNew)
        : { state: null, preserveAutosave: true },
  );
  const [autosaver] = useState(() => createAutosaver(book.slug));
  const autosaveNotice = useSyncExternalStore(
    autosaver.subscribe,
    autosaver.getSnapshot,
    autosaver.getSnapshot,
  );
  const [campaignNotice, setCampaignNotice] = useState<string>();
  const storageNotice = campaign ? campaignNotice : autosaveNotice;
  const exitHref = campaign?.hubHref ?? '#/';
  const exitLabel = campaign ? 'Back to the campaign' : 'Back to the library';
  const [showSeededRun, setShowSeededRun] = useState(linkedRun.kind !== 'none');
  useEffect(() => {
    if (linkedRun.kind === 'none' && (resumeSlot || startNew)) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}#/book/${book.slug}`,
      );
    }
  }, [book.slug, resumeSlot, startNew, linkedRun.kind]);
  // Open the journal when resuming a run so the player can see where they left off.
  const [resumed] = useState(() => (initial.state?.journal.length ?? 0) > 0);
  const [state, setState] = useState<GameState | null>(initial.state);
  const [history, setHistory] = useState<GameState[]>(debug ? [] : (initial.history ?? []));
  const [notice, setNotice] = useState(initial.notice);
  const [showSaves, setShowSaves] = useState(false);
  const [showFlags, setShowFlags] = useState(false);
  const [choosingOrigin, setChoosingOrigin] = useState(!!initial.choosingOrigin);
  const collectEnding = (next: GameState | null, known: string[]) => {
    const reached = next?.scene.ending
      ? book.endings?.find((entry) => entry.passage === next.scene.passageId)
      : undefined;
    return reached && !debug && !known.includes(reached.passage)
      ? recordEnding(book.slug, reached.passage, known)
      : undefined;
  };
  const [collection, setCollection] = useState(() => {
    const stored = book.endings?.length ? readEndings(book.slug) : { ids: [] };
    return collectEnding(initial.state, stored.ids) ?? stored;
  });
  const originHeading = useRef<HTMLHeadingElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const [diceOverride, setDiceOverride] = useState<DiceOverride>();
  const override = debug ? diceOverride : undefined;
  const ending = state?.scene.ending
    ? book.endings?.find((entry) => entry.passage === state.scene.passageId)
    : undefined;

  useEffect(() => {
    const list = logRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [state]);
  const [deferredLevelUp, setDeferredLevelUp] = useState<string | null>(null);
  const [levelUpGeneration, setLevelUpGeneration] = useState(0);
  const [stateGeneration, setStateGeneration] = useState(0);
  const [shouldWriteSave, setShouldWriteSave] = useState(!initial.preserveAutosave);
  const levelUpKey = `${levelUpGeneration}:${state?.level}:${state?.statPoints}`;
  const showLevelUp =
    !!state && !!book.leveling && state.statPoints > 0 && deferredLevelUp !== levelUpKey;

  const campaignRef = useRef(campaign);
  useEffect(() => {
    campaignRef.current = campaign;
  });
  useEffect(() => {
    if (!state || !shouldWriteSave || debug) return;
    const play = campaignRef.current;
    if (play) setCampaignNotice(play.onChange(state, history));
    else autosaver.write(state, history);
  }, [autosaver, state, history, shouldWriteSave, debug]);

  useEffect(() => {
    if (choosingOrigin) originHeading.current?.focus();
  }, [choosingOrigin]);

  useEffect(() => {
    document.title = `${book.title} · Lit RPG Adventures`;
  }, [book.title]);

  const track = musicFor(book, state);
  useEffect(() => {
    audio?.setMusic(track);
  }, [audio, track]);
  useEffect(() => () => audio?.setMusic(null), [audio]);

  // Passage Markdown comes from the book author at build time; values interpolated
  // from game state are HTML-escaped by the engine.
  const html = useMemo(
    () => marked.parse(state?.scene.markdown ?? '', { async: false }) as string,
    [state?.scene.markdown],
  );
  const passageKey = `${state?.scene.passageId}\u0000${html}`;
  const [typedPassage, setTypedPassage] = useState<string>();
  const textRevealed = reducedMotion || typedPassage === passageKey;
  const finishTyping = useCallback(() => setTypedPassage(passageKey), [passageKey]);

  const go = (
    next: GameState,
    { resetLevelUpDeferral = false, keepScroll = false, newRun = false } = {},
    move?: Move,
  ) => {
    if (move && state) audio?.play(deriveCues(state, next, move));
    const nextHistory = newRun ? [] : boundUndo(state ? [...history, state] : history);
    setHistory(nextHistory);
    setState(next);
    const updated = collectEnding(next, collection.ids);
    if (updated) setCollection(updated);
    setChoosingOrigin(false);
    setStateGeneration((generation) => generation + 1);
    if (resetLevelUpDeferral) setLevelUpGeneration((generation) => generation + 1);
    setShouldWriteSave(true);
    setNotice(undefined);
    const ongoingRound = !!state?.combat && !!next.combat && next.combat.round > state.combat.round;
    if (!keepScroll && !ongoingRound) scrollContentToTop(reducedMotion ? 'instant' : 'smooth');
  };
  const attempt = (
    fn: () => GameState,
    options?: { resetLevelUpDeferral?: boolean; keepScroll?: boolean; newRun?: boolean },
    move?: Move,
  ) => {
    try {
      go(fn(), options, move);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    const nextHistory = history.slice(0, -1);
    setHistory(nextHistory);
    setState(prev);
    setStateGeneration((generation) => generation + 1);
    setLevelUpGeneration((generation) => generation + 1);
    setShouldWriteSave(true);
    setNotice(undefined);
  };
  const startNewRun = () => {
    if (book.origins?.length) {
      setChoosingOrigin(true);
    } else {
      attempt(() => newGame(book), { resetLevelUpDeferral: true, newRun: true });
    }
  };
  const clearRunLink = () =>
    window.history.replaceState(null, '', clearSeededRunLink(new URL(window.location.href)));
  const cancelSeededRun = () => {
    clearRunLink();
    if (!state && linkedRun.kind !== 'none') {
      window.location.hash = '#/';
      return;
    }
    setShowSeededRun(false);
  };
  const saves = showSaves && (
    <SaveMenu
      book={book}
      state={state}
      onClose={() => setShowSaves(false)}
      onLoad={(loaded, warning) => {
        go(loaded, { resetLevelUpDeferral: true });
        setNotice(warning);
      }}
    />
  );
  const discovered = book.endings?.filter((entry) => collection.ids.includes(entry.passage));
  const endingCollection = book.endings && discovered && (
    <div className="ending-collection">
      <details>
        <summary>
          Endings{' '}
          <span className="muted">
            {discovered.length} of {book.endings.length} discovered
          </span>
        </summary>
        {discovered.length > 0 ? (
          <ul>
            {discovered.map((entry) => (
              <li key={entry.passage}>{entry.title}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">No endings discovered yet.</p>
        )}
      </details>
      {collection.error && (
        <p className="notice" role="status">
          {collection.error}
        </p>
      )}
    </div>
  );

  if (showSeededRun) {
    return (
      <main className="empty">
        <h1>{book.title}</h1>
        {notice && <p role="alert">{notice}</p>}
        <SeededRunForm
          book={book}
          input={linkedRun}
          onStart={(seed, origin) =>
            attempt(
              () => {
                const next = newGame(book, seed, origin);
                clearRunLink();
                setShowSeededRun(false);
                return next;
              },
              { resetLevelUpDeferral: true, newRun: true },
            )
          }
          onCancel={cancelSeededRun}
        />
      </main>
    );
  }

  if (choosingOrigin && book.origins) {
    return (
      <main className="empty origins">
        <div className="toolbar">
          <h1>{book.title}</h1>
          <button className="ghost" onClick={() => setShowSaves(true)}>
            Saves
          </button>
        </div>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        <h2 tabIndex={-1} ref={originHeading}>
          Choose an origin
        </h2>
        <p>Your background determines your starting stats and what you bring.</p>
        <button className="ghost" onClick={() => setShowSeededRun(true)}>
          Start from seed
        </button>
        <ul className="origin-options">
          {book.origins.map((origin) => {
            const startingStats = book.stats
              .filter((stat) => !stat.hidden && Object.hasOwn(origin.stats, stat.id))
              .map((stat) => `${stat.name} ${origin.stats[stat.id]}`);
            const startingItems = book.items
              .filter((item) => Object.hasOwn(origin.inventory, item.id))
              .map((item) => `${item.name} ×${origin.inventory[item.id]}`);
            const changes = [...startingStats, ...startingItems].join(' · ');
            return (
              <li key={origin.id}>
                <div>
                  <h3>{origin.name}</h3>
                  <p>{origin.description}</p>
                  {changes && <p className="muted">{changes}</p>}
                </div>
                <button
                  aria-label={`Begin as ${origin.name}`}
                  onClick={() =>
                    attempt(() => newGame(book, undefined, origin.id), {
                      resetLevelUpDeferral: true,
                      newRun: true,
                    })
                  }
                >
                  Begin
                </button>
              </li>
            );
          })}
        </ul>
        {state ? (
          <button className="ghost" onClick={() => setChoosingOrigin(false)}>
            Return to current run
          </button>
        ) : (
          <a className="button ghost" href="#/">
            Back to the library
          </a>
        )}
        {endingCollection}
        {saves}
      </main>
    );
  }

  if (!state) {
    return (
      <main className="empty">
        <h1>{book.title} couldn't be started</h1>
        <p className="notice" role="alert">
          {notice}
        </p>
        <p>
          {campaign
            ? 'Your campaign progress was not changed.'
            : 'Your existing autosave was not changed.'}
        </p>
        <a className="button ghost" href={exitHref}>
          {exitLabel}
        </a>
      </main>
    );
  }

  const { scene } = state;
  const enemy = book.enemies.find((e) => e.id === state.combat?.enemy);
  const combatLog = [...(scene.combatLog ?? []), ...(state.combat?.log ?? [])];
  const showCombatLog = !!state.combat || !!scene.combatLog;
  return (
    <div className="reader">
      <main className="story">
        <div className="toolbar">
          <h1>{book.title}</h1>
          <div className="toolbar-actions">
            <button
              className="ghost"
              onClick={undo}
              disabled={!history.length}
              title="Undo your last move"
            >
              ↶ Undo
            </button>
            {campaign ? (
              <a className="button ghost" href={campaign.hubHref}>
                🗺️ {campaign.title}
              </a>
            ) : (
              <>
                <button
                  className="ghost"
                  onClick={startNewRun}
                  title="Start over (clears undo history)"
                >
                  ⟲ Restart
                </button>
                <button className="ghost" onClick={() => setShowSaves(true)}>
                  💾 Saves
                </button>
              </>
            )}
          </div>
        </div>

        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        {storageNotice && (
          <p className="notice" role="status">
            {storageNotice}
          </p>
        )}
        {endingCollection}
        {!campaign &&
          (() => {
            const identity = (
              <RunIdentity
                key={`${state.runSeed}:${state.player.origin ?? ''}`}
                book={book}
                state={state}
                onEnterSeed={() => setShowSeededRun(true)}
              />
            );
            return footerSlot ? createPortal(identity, footerSlot) : identity;
          })()}
        <Journal book={book} state={state} defaultOpen={resumed} />
        {debug && (
          <PlaytestPanel
            key={JSON.stringify(state)}
            book={book}
            state={state}
            override={override}
            onOverride={setDiceOverride}
            onMove={attempt}
          />
        )}
        {debug && (
          <StoryMap
            book={book}
            state={state}
            onJump={(id) => attempt(() => jumpToPassage(book, state, id))}
          />
        )}
        {scene.lastRoll && <DiceRoll key={state.turn} roll={scene.lastRoll} />}

        {showLevelUp && (
          <LevelUp
            key={`${stateGeneration}:${state.turn}:${state.level}:${state.statPoints}`}
            book={book}
            state={state}
            onClose={() => setDeferredLevelUp(levelUpKey)}
            onConfirm={(allocations) =>
              attempt(() => {
                const next = spendStatPoints(book, state, allocations);
                setDeferredLevelUp(`${levelUpGeneration}:${next.level}:${next.statPoints}`);
                return next;
              })
            }
          />
        )}
        {reducedMotion ? (
          <article className="passage" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <Typewriter html={html} skip={textRevealed} onDone={finishTyping} />
        )}
        {!textRevealed && (
          <button className="ghost skip-typing" onClick={finishTyping}>
            Show full text
          </button>
        )}

        {textRevealed && (
          <div className="reveal" key={passageKey}>
            {!showLevelUp && !state.combat && scene.shop && (
              <Shop
                book={book}
                state={state}
                onTrade={(kind, item) =>
                  attempt(
                    () => trade(book, state, kind, item),
                    { keepScroll: true },
                    { kind: 'trade', trade: kind },
                  )
                }
              />
            )}

            {!showLevelUp && state.combat && enemy && (
              <section className="combat" aria-label="Combat encounter">
                <header
                  className={
                    enemy.portrait ? 'portrait-heading combat-portrait-heading' : undefined
                  }
                >
                  {enemy.portrait && (
                    <img
                      className="portrait"
                      src={`${import.meta.env.BASE_URL}${enemy.portrait}`}
                      alt=""
                      width={112}
                      height={112}
                    />
                  )}
                  <div>
                    <h2>{enemy.name}</h2>
                    <p>
                      Enemy health: {state.combat.hp} / {enemy.hp} · Round {state.combat.round + 1}
                    </p>
                  </div>
                </header>
                <progress aria-label="Enemy health" value={state.combat.hp} max={enemy.hp} />
                <div className="toolbar-actions">
                  <button
                    onClick={() =>
                      attempt(
                        () => combatAction(book, state, { kind: 'attack' }, override),
                        undefined,
                        { kind: 'combat', action: 'attack' },
                      )
                    }
                  >
                    Attack
                  </button>
                  <button
                    onClick={() =>
                      attempt(
                        () => combatAction(book, state, { kind: 'defend' }, override),
                        undefined,
                        { kind: 'combat', action: 'defend' },
                      )
                    }
                  >
                    Defend
                  </button>
                  <button
                    disabled={!state.combat.flee}
                    onClick={() =>
                      attempt(
                        () => combatAction(book, state, { kind: 'flee' }, override),
                        undefined,
                        { kind: 'combat', action: 'flee' },
                      )
                    }
                  >
                    Flee
                  </button>
                </div>
                <fieldset>
                  <legend>Use item</legend>
                  {book.items
                    .filter((item) => item.heal)
                    .map((item) => (
                      <button
                        key={item.id}
                        disabled={!(state.inventory[item.id] > 0)}
                        onClick={() =>
                          attempt(
                            () =>
                              combatAction(book, state, { kind: 'item', item: item.id }, override),
                            undefined,
                            { kind: 'combat', action: 'item' },
                          )
                        }
                      >
                        {item.name} ({state.inventory[item.id] ?? 0})
                      </button>
                    ))}
                  {!book.items.some((item) => item.heal) && <p>No healing items in this book.</p>}
                </fieldset>
              </section>
            )}
            {showCombatLog && (
              <section className="combat-log" aria-label="Combat log">
                <h3>Combat log</h3>
                <ol ref={logRef} aria-live="polite" aria-relevant="additions">
                  {combatLog.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ol>
              </section>
            )}

            {!showLevelUp &&
              !state.combat &&
              (scene.choices.length > 0 || scene.checks.length > 0) && (
                <ul className="choices">
                  {scene.checks.map((c) => (
                    <li key={`check-${c.id}`}>
                      <button
                        className="choice check"
                        onClick={() =>
                          attempt(() => rollCheck(book, state, c.id, override), undefined, {
                            kind: 'check',
                          })
                        }
                      >
                        <span>🎲 {c.label}</span>
                        <span className="hint">{c.source}</span>
                      </button>
                    </li>
                  ))}
                  {scene.choices.map((c) => (
                    <li key={`choice-${c.id}`}>
                      <button
                        className="choice"
                        disabled={c.locked}
                        onClick={() =>
                          attempt(() => choose(book, state, c.id), undefined, { kind: 'choice' })
                        }
                      >
                        <span>
                          {c.locked && <span aria-label="Locked">🔒 </span>}
                          {c.text}
                        </span>
                        {c.locked && c.requirement && (
                          <span className="hint">Requires {c.requirement}</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

            {!showLevelUp && scene.ending && (
              <div className="ending">
                <h2>{ending?.title ?? 'The End'}</h2>
                {campaign ? (
                  <>
                    <p className="muted">
                      Continuing records this ending in the campaign. Undo is still available until
                      you do.
                    </p>
                    <div className="toolbar-actions">
                      <button onClick={() => campaign.onFinish(state)}>
                        Continue the campaign
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="toolbar-actions">
                    <button onClick={startNewRun}>Play again</button>
                    <a className="button ghost" href="#/">
                      Back to the library
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <CharacterSheet
        book={book}
        state={state}
        showFlags={showFlags}
        onToggleFlags={setShowFlags}
        onSpendPoints={() => setDeferredLevelUp(null)}
        onEquipmentChange={(itemId) =>
          attempt(() => setEquipment(book, state, itemId), { keepScroll: true }, { kind: 'equip' })
        }
        onUseItem={(itemId) =>
          attempt(() => consumeItem(book, state, itemId), { keepScroll: true })
        }
      />

      {saves}
    </div>
  );
}
