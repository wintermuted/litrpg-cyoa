import { useEffect, useRef, useState } from 'react';
import { checkSave, type BookDef, type GameState } from '@litrpg-cyoa/engine';
import { SLOTS, deleteSave, readSave, writeSave } from './storage';

/** Props for {@link SaveMenu}. */
interface Props {
  /** The book being played, whose saves are listed. */
  book: BookDef;
  /** The game to save or export, or `null` when there is none, which turns off saving. */
  state: GameState | null;
  /**
   * Called when the user loads a slot or imports a file that passes the save check, with the
   * checked state and a note to show the user, such as that the save was updated for a newer
   * version of the book.
   */
  onLoad: (state: GameState, warning?: string) => void;
  /** Called when the user closes the menu, presses Escape, or loads a save. */
  onClose: () => void;
}

/**
 * Returns the text of the last journal entry in a saved game, or `undefined` if there is none.
 *
 * Slot data is unvalidated, so this only returns the text if it looks like a journal entry.
 */
function lastMove(state: GameState): string | undefined {
  const journal: unknown = state.journal;
  if (!Array.isArray(journal)) return undefined;
  const text: unknown = journal[journal.length - 1]?.text;
  return typeof text === 'string' ? text : undefined;
}

/**
 * Shows a dialog that lets the user save to, load from and delete the book's save slots, and
 * export or import a save as a JSON file. Saving writes to local storage.
 */
export function SaveMenu({ book, state, onLoad, onClose }: Props) {
  const [, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = () => setRevision((r) => r + 1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const load = (data: unknown) => {
    const result = checkSave(book, data);
    if (!result.ok) {
      setMessage(result.reason);
      return;
    }
    onLoad(result.state, result.warning);
    onClose();
  };

  const exportSave = () => {
    if (!state) return;
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${book.slug}-turn-${state.turn}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importSave = async (file: File) => {
    try {
      load(JSON.parse(await file.text()));
    } catch {
      setMessage('That file is not a valid save.');
    }
  };

  return (
    // Clicking the backdrop is a pointer shortcut; keyboard users close with Escape or Close.
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="Saves">
        <header>
          <h2>Saves</h2>
          <button className="ghost" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <ul className="slots">
          {SLOTS.map((slot) => {
            const save = readSave(book.slug, slot);
            return (
              <li key={slot}>
                <div>
                  <strong>Slot {slot}</strong>
                  <span className="muted">
                    {save
                      ? `Turn ${save.state.turn} · ${new Date(save.savedAt).toLocaleString()}`
                      : 'Empty'}
                  </span>
                  {save && lastMove(save.state) && (
                    <span className="muted">Last move: {lastMove(save.state)}</span>
                  )}
                </div>
                <div className="toolbar-actions">
                  <button
                    disabled={!state}
                    onClick={() => {
                      if (!state) return;
                      setMessage(
                        writeSave(book.slug, slot, state)
                          ? `Saved to slot ${slot}.`
                          : 'Could not save: browser storage is unavailable.',
                      );
                      refresh();
                    }}
                  >
                    Save
                  </button>
                  <button disabled={!save} onClick={() => save && load(save.state)}>
                    Load
                  </button>
                  <button
                    className="ghost"
                    disabled={!save}
                    onClick={() => {
                      deleteSave(book.slug, slot);
                      refresh();
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="toolbar-actions">
          <button disabled={!state} onClick={exportSave}>
            Export to file
          </button>
          <button onClick={() => fileRef.current?.click()}>Import from file</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importSave(file);
              e.target.value = '';
            }}
          />
        </div>
        {message && <p className="muted">{message}</p>}
      </div>
    </div>
  );
}
