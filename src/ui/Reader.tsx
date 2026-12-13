import { useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import { checkSave, choose, newGame, rollCheck, type BookDef, type GameState } from '../engine';
import { CharacterSheet } from './CharacterSheet';
import { DiceRoll } from './DiceRoll';
import { SaveMenu } from './SaveMenu';
import { AUTOSAVE, readSave, writeSave } from './storage';

const MAX_UNDO = 50;

function initialState(book: BookDef): { state: GameState; notice?: string } {
  const saved = readSave(book.slug, AUTOSAVE);
  if (!saved) return { state: newGame(book) };
  const result = checkSave(book, saved.state);
  if (result.ok) return { state: result.state, notice: result.warning };
  return { state: newGame(book), notice: `Your previous run couldn't be restored, so a new one has started. ${result.reason}` };
}

export function Reader({ book }: { book: BookDef }) {
  const [initial] = useState(() => initialState(book));
  const [state, setState] = useState(initial.state);
  const [history, setHistory] = useState<GameState[]>([]);
  const [notice, setNotice] = useState(initial.notice);
  const [showSaves, setShowSaves] = useState(false);
  const [showFlags, setShowFlags] = useState(false);

  useEffect(() => {
    writeSave(book.slug, AUTOSAVE, state);
  }, [book.slug, state]);

  useEffect(() => {
    document.title = `${book.title} · Lit RPG Adventures`;
  }, [book.title]);

  // Passage Markdown comes from the book author at build time; values interpolated
  // from game state are HTML-escaped by the engine.
  const html = useMemo(() => marked.parse(state.scene.markdown, { async: false }) as string, [state.scene.markdown]);

  const go = (next: GameState) => {
    setHistory((h) => [...h.slice(-(MAX_UNDO - 1)), state]);
    setState(next);
    setNotice(undefined);
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    setNotice(undefined);
  };

  const { scene } = state;
  return (
    <div className="reader">
      <main className="story">
        <div className="toolbar">
          <h1>{book.title}</h1>
          <div className="toolbar-actions">
            <button className="ghost" onClick={undo} disabled={!history.length} title="Undo your last move">
              ↶ Undo
            </button>
            <button className="ghost" onClick={() => go(newGame(book))} title="Start over (you can undo this)">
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
        {scene.lastRoll && <DiceRoll key={state.turn} roll={scene.lastRoll} />}

        <article className="passage" dangerouslySetInnerHTML={{ __html: html }} />

        {(scene.choices.length > 0 || scene.checks.length > 0) && (
          <ul className="choices">
            {scene.checks.map((c) => (
              <li key={`check-${c.id}`}>
                <button className="choice check" onClick={() => attempt(() => rollCheck(book, state, c.id))}>
                  <span>🎲 {c.label}</span>
                  <span className="hint">{c.source}</span>
                </button>
              </li>
            ))}
            {scene.choices.map((c) => (
              <li key={`choice-${c.id}`}>
                <button className="choice" disabled={c.locked} onClick={() => attempt(() => choose(book, state, c.id))}>
                  <span>
                    {c.locked && <span aria-label="Locked">🔒 </span>}
                    {c.text}
                  </span>
                  {c.locked && c.requirement && <span className="hint">Requires {c.requirement}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}

        {scene.ending && (
          <div className="ending">
            <p>The End</p>
            <div className="toolbar-actions">
              <button onClick={() => go(newGame(book))}>Play again</button>
              <a className="button ghost" href="#/">
                Back to the library
              </a>
            </div>
          </div>
        )}
      </main>

      <CharacterSheet book={book} state={state} showFlags={showFlags} onToggleFlags={setShowFlags} />

      {showSaves && (
        <SaveMenu
          book={book}
          state={state}
          onClose={() => setShowSaves(false)}
          onLoad={(loaded, warning) => {
            go(loaded);
            setNotice(warning);
          }}
        />
      )}
    </div>
  );
}
