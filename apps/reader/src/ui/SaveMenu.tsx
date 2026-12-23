import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  checkSave,
  isEngineMessage,
  type BookDef,
  type EngineMessage,
  type GameState,
} from '@litrpg-cyoa/engine';
import { engineMessageText } from '../i18n/engineMessages';
import { useFormatters } from '../i18n/formatters';
import { EngineMessageText } from './EngineMessageText';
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
 * Returns the last journal entry in a saved game: book text, such as a choice's text or an older
 * save's English description, or a message for a check or fight outcome. Returns `undefined` if
 * there is none.
 *
 * Slot data is unvalidated, so this only returns the entry if it looks like a journal entry.
 */
function lastMove(state: GameState): { text: string } | { message: EngineMessage } | undefined {
  const journal: unknown = state.journal;
  if (!Array.isArray(journal)) return undefined;
  const entry: unknown = journal[journal.length - 1];
  if (!entry || typeof entry !== 'object') return undefined;
  const { text, message } = entry as { text?: unknown; message?: unknown };
  if (isEngineMessage(message)) return { message };
  return typeof text === 'string' ? { text } : undefined;
}

/**
 * Shows a saved game's last move. Book text in it, such as a check's label, is marked as English.
 */
function LastMove({
  state,
}: {
  /** The saved game. */
  state: GameState;
}) {
  const move = lastMove(state);
  if (!move) return null;
  return (
    <span className="muted">
      <Trans
        i18nKey="reader.saves.lastMove"
        values={{ move: 'text' in move ? move.text : '' }}
        components={{
          // A message fills the slot itself, in place of the empty `move`.
          content:
            'text' in move ? (
              <span lang="en" translate="no" />
            ) : (
              <EngineMessageText message={move.message} />
            ),
        }}
      />
    </span>
  );
}

/** The symbol on the button that closes the dialog. */
const CLOSE_ICON = '✕';

/** Matches the elements that can take keyboard focus, apart from disabled and hidden ones. */
const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** Returns the controls in a dialog that Tab reaches, in order, leaving out hidden ones. */
function tabbable(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => !element.closest('[hidden]'),
  );
}

/**
 * Wraps Tab from the dialog's last control to its first, and Shift+Tab from its first control to
 * its last, so keyboard focus never leaves the dialog for the browser's own controls.
 *
 * @param dialog - The open dialog.
 * @param event - A key press inside it.
 */
function keepTabInside(dialog: HTMLDialogElement, event: KeyboardEvent) {
  if (event.key !== 'Tab') return;
  const controls = tabbable(dialog);
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (!first || !last) return;
  const focused = document.activeElement;
  if (event.shiftKey && (focused === first || focused === dialog)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && focused === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Returns whether a click on a modal dialog landed on its backdrop. Clicks on the backdrop reach
 * the dialog itself, outside its box.
 */
function isBackdropClick(dialog: HTMLDialogElement, event: MouseEvent): boolean {
  if (event.target !== dialog) return false;
  const box = dialog.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
}

/**
 * Shows a modal dialog that lets the user save to, load from and delete the book's save slots,
 * and export or import a save as a JSON file. Saving writes to local storage.
 *
 * Opening it moves focus to its first control and makes the page behind it inert. Tab and
 * Shift+Tab stay inside it, and closing it returns focus to the control that opened it.
 */
export function SaveMenu({ book, state, onLoad, onClose }: Props) {
  const { t } = useTranslation();
  const formatters = useFormatters();
  const [, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const refresh = () => setRevision((r) => r + 1);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => keepTabInside(dialog, event);
    // A modal dialog focuses its first control and makes the rest of the page inert.
    dialog.showModal();
    dialog.addEventListener('keydown', onKeyDown);
    return () => {
      dialog.removeEventListener('keydown', onKeyDown);
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  // Clicking the backdrop is a pointer shortcut; keyboard users close with Escape or Close.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClick = (event: MouseEvent) => {
      if (isBackdropClick(dialog, event)) onClose();
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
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
    <dialog
      ref={dialogRef}
      className="modal"
      aria-labelledby={headingId}
      onCancel={(event) => {
        // Escape closes through onClose, so the menu's owner stays in charge of whether it shows.
        event.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2 id={headingId}>{t('reader.saves.heading')}</h2>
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
                {save && <LastMove state={save.state} />}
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
    </dialog>
  );
}
