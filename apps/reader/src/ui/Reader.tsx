import { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import {
  checkSave,
  choose,
  combatAction,
  newGame,
  rollCheck,
  spendStatPoints,
  type BookDef,
  type DiceOverride,
  type GameState,
} from '@litrpg-cyoa/engine';
import { CharacterSheet } from './CharacterSheet';
import { DiceRoll } from './DiceRoll';
import { SaveMenu } from './SaveMenu';
import { LevelUp } from './LevelUp';
import { PlaytestPanel } from './PlaytestPanel';
import { AUTOSAVE, AUTOSAVE_BACKUP, readSave, writeSave } from './storage';

const MAX_UNDO = 50;

function initialState(book: BookDef): {
  state: GameState | null;
  notice?: string;
  preserveAutosave?: boolean;
} {
  let saved: ReturnType<typeof readSave> = null;
  try {
    saved = readSave(book.slug, AUTOSAVE);
    if (!saved) return { state: newGame(book) };
    const result = checkSave(book, saved.state);
    if (result.ok) return { state: result.state, notice: result.warning };
    writeSave(book.slug, AUTOSAVE_BACKUP, saved.state);
    return {
      state: newGame(book),
      preserveAutosave: true,
      notice: `Your previous run couldn't be restored, so a new one has started. Its autosave is preserved as a backup and won't be replaced until you make a move. ${result.reason}`,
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

export function Reader({ book }: { book: BookDef }) {
  const [initial] = useState(() => initialState(book));
  const [state, setState] = useState<GameState | null>(initial.state);
  const [history, setHistory] = useState<GameState[]>([]);
  const [notice, setNotice] = useState(initial.notice);
  const [showSaves, setShowSaves] = useState(false);
  const [showFlags, setShowFlags] = useState(false);
  const logRef = useRef<HTMLOListElement>(null);
  const debug = new URLSearchParams(window.location.search).has('debug');
  const [diceOverride, setDiceOverride] = useState<DiceOverride>();
  const override = debug ? diceOverride : undefined;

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

  useEffect(() => {
    if (state && shouldWriteSave) writeSave(book.slug, AUTOSAVE, state);
  }, [book.slug, state, shouldWriteSave]);

  useEffect(() => {
    document.title = `${book.title} · Lit RPG Adventures`;
  }, [book.title]);

  // Passage Markdown comes from the book author at build time; values interpolated
  // from game state are HTML-escaped by the engine.
  const html = useMemo(
    () => marked.parse(state?.scene.markdown ?? '', { async: false }) as string,
    [state?.scene.markdown],
  );

  const go = (next: GameState, resetLevelUpDeferral = false) => {
    if (!state) return;
    setHistory((h) => [...h.slice(-(MAX_UNDO - 1)), state]);
    setState(next);
    setStateGeneration((generation) => generation + 1);
    if (resetLevelUpDeferral) setLevelUpGeneration((generation) => generation + 1);
    setShouldWriteSave(true);
    setNotice(undefined);
    const ongoingRound = !!state.combat && !!next.combat && next.combat.round > state.combat.round;
    if (!ongoingRound) window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const attempt = (fn: () => GameState) => {
    try {
      go(fn());
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(history.slice(0, -1));
    setState(prev);
    setStateGeneration((generation) => generation + 1);
    setLevelUpGeneration((generation) => generation + 1);
    setShouldWriteSave(true);
    setNotice(undefined);
  };

  if (!state) {
    return (
      <main className="empty">
        <h1>{book.title} couldn't be started</h1>
        <p className="notice" role="alert">
          {notice}
        </p>
        <p>Your existing autosave was not changed.</p>
        <a className="button ghost" href="#/">
          Back to the library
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
            <button
              className="ghost"
              onClick={() => go(newGame(book), true)}
              title="Start over (you can undo this)"
            >
              ⟲ Restart
            </button>
            <button className="ghost" onClick={() => setShowSaves(true)}>
              💾 Saves
            </button>
          </div>
        </div>

        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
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
        <article className="passage" dangerouslySetInnerHTML={{ __html: html }} />

        {!showLevelUp && state.combat && enemy && (
          <section className="combat" aria-label="Combat encounter">
            <h2>{enemy.name}</h2>
            <p>
              Enemy health: {state.combat.hp} / {enemy.hp} · Round {state.combat.round + 1}
            </p>
            <progress aria-label="Enemy health" value={state.combat.hp} max={enemy.hp} />
            <div className="toolbar-actions">
              <button
                onClick={() =>
                  attempt(() => combatAction(book, state, { kind: 'attack' }, override))
                }
              >
                Attack
              </button>
              <button
                onClick={() =>
                  attempt(() => combatAction(book, state, { kind: 'defend' }, override))
                }
              >
                Defend
              </button>
              <button
                disabled={!state.combat.flee}
                onClick={() => attempt(() => combatAction(book, state, { kind: 'flee' }, override))}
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
                      attempt(() =>
                        combatAction(book, state, { kind: 'item', item: item.id }, override),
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

        {!showLevelUp && !state.combat && (scene.choices.length > 0 || scene.checks.length > 0) && (
          <ul className="choices">
            {scene.checks.map((c) => (
              <li key={`check-${c.id}`}>
                <button
                  className="choice check"
                  onClick={() => attempt(() => rollCheck(book, state, c.id, override))}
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
                  onClick={() => attempt(() => choose(book, state, c.id))}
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
            <p>The End</p>
            <div className="toolbar-actions">
              <button onClick={() => go(newGame(book), true)}>Play again</button>
              <a className="button ghost" href="#/">
                Back to the library
              </a>
            </div>
          </div>
        )}
      </main>

      <CharacterSheet
        book={book}
        state={state}
        showFlags={showFlags}
        onToggleFlags={setShowFlags}
        onSpendPoints={() => setDeferredLevelUp(null)}
      />

      {showSaves && (
        <SaveMenu
          book={book}
          state={state}
          onClose={() => setShowSaves(false)}
          onLoad={(loaded, warning) => {
            go(loaded, true);
            setNotice(warning);
          }}
        />
      )}
    </div>
  );
}
