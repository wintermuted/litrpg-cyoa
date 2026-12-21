import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { checkSave, isEngineMessage, type BookDef, type GameState } from '@litrpg-cyoa/engine';
import type { TFunction } from 'i18next';
import { engineMessageText } from '../i18n/engineMessages';
import { useFormatters } from '../i18n/formatters';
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
 * Returns the last journal entry in a saved game as display text, with whether it is book content
 * (choice text, or an older save's English description) rather than a message in the reader's
 * language. Returns `undefined` if there is none.
 *
 * Slot data is unvalidated, so this only returns the entry if it looks like a journal entry.
 *
 * @param state - The saved game.
 * @param t - The translation function, for check and fight outcomes.
 */
function lastMove(state: GameState, t: TFunction): { text: string; content: boolean } | undefined {
  const journal: unknown = state.journal;
  if (!Array.isArray(journal)) return undefined;
  const entry: unknown = journal[journal.length - 1];
  if (!entry || typeof entry !== 'object') return undefined;
  const { text, message } = entry as { text?: unknown; message?: unknown };
  if (isEngineMessage(message)) return { text: engineMessageText(t, message), content: false };
  return typeof text === 'string' ? { text, content: true } : undefined;
}

/** The symbol on the button that closes the dialog. */
const CLOSE_ICON = '✕';

/**
 * Shows a dialog that lets the user save to, load from and delete the book's save slots, and
 * export or import a save as a JSON file. Saving writes to local storage.
 */
export function SaveMenu({ book, state, onLoad, onClose }: Props) {
  const { t } = useTranslation();
  const formatters = useFormatters();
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
      setMessage(engineMessageText(t, result.reason));
      return;
    }
    onLoad(result.state, result.warning && engineMessageText(t, result.warning));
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
      setMessage(t('reader.saves.invalidFile'));
    }
  };

  return (
    // Clicking the backdrop is a pointer shortcut; keyboard users close with Escape or Close.
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={t('reader.saves.heading')}>
        <header>
          <h2>{t('reader.saves.heading')}</h2>
          <button className="ghost" onClick={onClose} aria-label={t('reader.saves.close')}>
            {CLOSE_ICON}
          </button>
        </header>
        <ul className="slots">
          {SLOTS.map((slot) => {
            const save = readSave(book.slug, slot);
            return (
              <li key={slot}>
                <div>
                  <strong>{t('reader.saves.slot', { slot })}</strong>
                  <span className="muted">
                    {save
                      ? Number.isFinite(new Date(save.savedAt).getTime())
                        ? t('reader.saves.savedAt', {
                            turn: formatters.number(save.state.turn),
                            date: formatters.dateTime(new Date(save.savedAt)),
                          })
                        : t('reader.saves.savedAtTurn', {
                            turn: formatters.number(save.state.turn),
                          })
                      : t('reader.saves.empty')}
                  </span>
                  {save && lastMove(save.state, t) && (
                    <span className="muted">
                      <Trans
                        i18nKey="reader.saves.lastMove"
                        values={{ move: lastMove(save.state, t)?.text ?? '' }}
                        components={{
                          content: lastMove(save.state, t)?.content ? (
                            <span lang="en" translate="no" />
                          ) : (
                            <span />
                          ),
                        }}
                      />
                    </span>
                  )}
                </div>
                <div className="toolbar-actions">
                  <button
                    disabled={!state}
                    onClick={() => {
                      if (!state) return;
                      setMessage(
                        writeSave(book.slug, slot, state)
                          ? t('reader.saves.saved', { slot })
                          : t('reader.saves.storageUnavailable'),
                      );
                      refresh();
                    }}
                  >
                    {t('reader.saves.save')}
                  </button>
                  <button disabled={!save} onClick={() => save && load(save.state)}>
                    {t('reader.saves.load')}
                  </button>
                  <button
                    className="ghost"
                    disabled={!save}
                    onClick={() => {
                      deleteSave(book.slug, slot);
                      refresh();
                    }}
                  >
                    {t('reader.saves.delete')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="toolbar-actions">
          <button disabled={!state} onClick={exportSave}>
            {t('reader.saves.exportFile')}
          </button>
          <button onClick={() => fileRef.current?.click()}>{t('reader.saves.importFile')}</button>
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
