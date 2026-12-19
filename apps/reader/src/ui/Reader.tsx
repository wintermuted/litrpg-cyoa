import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { marked } from 'marked';
import {
  checkSave,
  choose,
  combatAction,
  continueLearning,
  jumpToPassage,
  newGame,
  rollCheck,
  setEquipment,
  spendStatPoints,
  submitLearningAnswer,
  trade,
  consumeItem,
  type BookDef,
  type DiceOverride,
  type GameState,
} from '@litrpg-cyoa/engine';
import { CharacterSheet } from './CharacterSheet';
import { CombatEncounter, CombatLog, CombatFeedback, useCombatFinale } from './Combat';
import { DiceRoll } from './DiceRoll';
import { SaveMenu } from './SaveMenu';
import { LevelUp } from './LevelUp';
import { PlaytestPanel } from './PlaytestPanel';
import { Journal } from './Journal';
import { StoryMap } from './StoryMap';
import { Shop } from './Shop';
import { LearningInteraction } from './LearningInteraction';
import { ReadAloudButton, speechText } from './ReadAloud';
import { Typewriter } from './Typewriter';
import { RunIdentity, SeededRunForm } from './SeededRun';
import { clearSeededRunLink, readSeededRun } from './seededRuns';
import type { AudioPlayer } from '../audio/player';
import { deriveCues, musicFor, type Move } from '../audio/cues';
import { scrollContentToTop } from './layout';
import { DEFAULT_KIDS_SKILL_LEVEL, type KidsSkillLevel } from './kidsSettings';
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

/**
 * Returns the game to open a book with: the save in the chosen slot or the autosave, or a new
 * game when there is none or `startNew` is set.
 *
 * Kids' books always use the autosave. When a save can't be restored, it is copied to the
 * backup slot in local storage, except in kids' books, and a new game starts.
 *
 * @param book - The book to open.
 * @param resumeSlot - The manual save slot to resume. Defaults to the autosave, which is also
 *   used when the slot isn't one of {@link SLOTS}.
 * @param startNew - Whether to ignore saves and start a new game. Defaults to `false`.
 * @returns The starting state, or `null` when the player must first pick an origin or the
 *   book couldn't be started; a notice to show; whether to leave the autosave alone until the
 *   player makes a move; whether to show the origin picker; and the undo history.
 */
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
  const kids = book.audience === 'kids';
  const slot = kids || !resumeSlot || !SLOTS.includes(resumeSlot) ? AUTOSAVE : resumeSlot;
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
    if (!kids) writeSave(book.slug, AUTOSAVE_BACKUP, saved.state);
    return {
      ...start(),
      preserveAutosave: true,
      notice: `Your previous run couldn't be restored. Its save is preserved as a backup until you make a move. ${result.reason}`,
    };
  } catch (error) {
    if (saved && !kids) writeSave(book.slug, AUTOSAVE_BACKUP, saved.state);
    return {
      state: null,
      preserveAutosave: true,
      notice: `This book couldn't be started: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** Lets the reader play one adventure inside a campaign instead of a standalone run. */
export interface CampaignPlay {
  /** The campaign's title, shown on the link back to the campaign hub. */
  title: string;
  /** The URL of the campaign hub, used for the exit links. */
  hubHref: string;
  /** The game state to start or resume the adventure from. */
  initial: GameState;
  /** The undo history to resume with, oldest first. */
  history: GameState[];
  /** A message to show when the adventure opens, such as a save warning. Defaults to none. */
  notice?: string;
  /** Persists the adventure; returns a storage notice when saving failed. */
  onChange: (state: GameState, history: GameState[]) => string | undefined;
  /** Commits the ending to the campaign. */
  onFinish: (state: GameState) => void;
}

/**
 * Lets the user play a book: shows the current passage with its choices, checks, fights,
 * shops and learning prompts, plus the character sheet, journal, saves and endings.
 *
 * Autosaves each move to local storage (or hands it to the campaign), records endings
 * reached, and plays music and sound cues through `audio` when given. `resumeSlot` picks the
 * save slot to resume, except in kids' books, and `startNew` starts over; both are ignored in
 * campaigns and when the URL holds a seeded run. `reducedMotion` turns off typewriter text
 * and smooth scrolling.
 */
export function Reader({
  book,
  resumeSlot,
  startNew,
  reducedMotion,
  audio,
  footerSlot,
  campaign,
  skillLevel = DEFAULT_KIDS_SKILL_LEVEL,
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
  /** Current adult-selected level for kids content; it is not part of the saved run. */
  skillLevel?: KidsSkillLevel;
}) {
  const kids = book.audience === 'kids';
  const debug = !kids && new URLSearchParams(window.location.search).has('debug');
  const [linkedRun] = useState<ReturnType<typeof readSeededRun>>(() =>
    campaign || kids ? { kind: 'none' } : readSeededRun(book, new URL(window.location.href)),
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
  const exitHref = campaign?.hubHref ?? (kids ? '#/kids' : '#/');
  const exitLabel = campaign
    ? 'Back to the campaign'
    : kids
      ? "Back to Kids' Adventures"
      : 'Back to the library';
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
    return reached && !kids && !debug && !known.includes(reached.passage)
      ? recordEnding(book.slug, reached.passage, known)
      : undefined;
  };
  const [collection, setCollection] = useState(() => {
    const stored = book.endings?.length && !kids ? readEndings(book.slug) : { ids: [] };
    return collectEnding(initial.state, stored.ids) ?? stored;
  });
  const originHeading = useRef<HTMLHeadingElement>(null);
  const [diceOverride, setDiceOverride] = useState<DiceOverride>();
  const override = debug ? diceOverride : undefined;
  const ending = state?.scene.ending
    ? book.endings?.find((entry) => entry.passage === state.scene.passageId)
    : undefined;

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
  const choiceList = state?.scene.choices
    .filter((c) => !c.locked)
    .map((c) => c.text)
    .join('\n');
  const showsChoices = !!state && !state.combat && !state.scene.learning && !!choiceList;
  const passageMarkdown = state?.scene.markdown ?? '';
  const passageSpeech = useMemo(() => {
    if (!kids) return '';
    const story = speechText(passageMarkdown);
    if (!showsChoices || !choiceList) return story;
    const options = choiceList.split('\n').map((text) => speechText(text));
    return `${story} You can choose: ${options.join('. Or, ')}.`;
  }, [kids, passageMarkdown, showsChoices, choiceList]);
  const [typedPassage, setTypedPassage] = useState<string>();
  const instantText = kids || reducedMotion;
  const textRevealed = instantText || typedPassage === passageKey;
  const finishTyping = useCallback(() => setTypedPassage(passageKey), [passageKey]);
  const finale = useCombatFinale(book, state ?? undefined);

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
  type AttemptOptions = { resetLevelUpDeferral?: boolean; keepScroll?: boolean; newRun?: boolean };
  const attempt = (
    fn: () => GameState,
    options?: AttemptOptions | ((next: GameState) => AttemptOptions),
    move?: Move,
  ) => {
    try {
      const next = fn();
      go(next, typeof options === 'function' ? options(next) : options, move);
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
          {!kids && (
            <button className="ghost" onClick={() => setShowSaves(true)}>
              Saves
            </button>
          )}
        </div>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        <h2 tabIndex={-1} ref={originHeading}>
          Choose an origin
        </h2>
        {!kids && (
          <>
            <p>Your background determines your starting stats and what you bring.</p>
            <button className="ghost" onClick={() => setShowSeededRun(true)}>
              Start from seed
            </button>
          </>
        )}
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
                  {!kids && changes && <p className="muted">{changes}</p>}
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
          <a className="button ghost" href={exitHref}>
            {exitLabel}
          </a>
        )}
        {!kids && endingCollection}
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
  return (
    <div
      className={kids ? 'reader kids-reader' : 'reader'}
      data-skill-level={kids ? skillLevel : undefined}
    >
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
            ) : kids ? (
              <a className="button ghost" href={exitHref}>
                {exitLabel}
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
        {!kids && endingCollection}
        {!kids &&
          !campaign &&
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
        {!kids && <Journal book={book} state={state} defaultOpen={resumed} />}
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
        <CombatFeedback state={state} />

        {finale && (
          <CombatEncounter
            book={book}
            state={finale.state}
            previous={finale.previous}
            ended
            onAction={() => {}}
          />
        )}
        {showLevelUp && !finale && (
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
        {finale ? null : instantText ? (
          <>
            {kids && (
              <ReadAloudButton text={passageSpeech} className="read-aloud-passage">
                Read to me
              </ReadAloudButton>
            )}
            <article className="passage" dangerouslySetInnerHTML={{ __html: html }} />
          </>
        ) : (
          <Typewriter html={html} skip={textRevealed} onDone={finishTyping} />
        )}
        {!finale && !textRevealed && (
          <button className="ghost skip-typing" onClick={finishTyping}>
            Show full text
          </button>
        )}

        {!finale && textRevealed && (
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

            {!showLevelUp && scene.learning && (
              <LearningInteraction
                key={`${scene.passageId}:${scene.learning.kind}`}
                book={book}
                state={state}
                onAnswer={(answer) =>
                  attempt(
                    () => submitLearningAnswer(book, state, answer),
                    (next) => ({ keepScroll: next.scene.passageId === state.scene.passageId }),
                  )
                }
                onContinue={() => attempt(() => continueLearning(book, state))}
              />
            )}

            {!showLevelUp && (
              <CombatEncounter
                book={book}
                state={state}
                onAction={(action) =>
                  attempt(() => combatAction(book, state, action, override), undefined, {
                    kind: 'combat',
                    action: action.kind,
                  })
                }
              />
            )}
            {!state.combat && <CombatLog state={state} />}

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
                    <a className="button ghost" href={exitHref}>
                      {exitLabel}
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {!kids && (
        <CharacterSheet
          book={book}
          state={state}
          showFlags={showFlags}
          onToggleFlags={setShowFlags}
          onSpendPoints={() => setDeferredLevelUp(null)}
          onEquipmentChange={(itemId) =>
            attempt(
              () => setEquipment(book, state, itemId),
              { keepScroll: true },
              { kind: 'equip' },
            )
          }
          onUseItem={(itemId) =>
            attempt(() => consumeItem(book, state, itemId), { keepScroll: true })
          }
        />
      )}

      {saves}
    </div>
  );
}
