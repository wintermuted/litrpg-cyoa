import { evaluate, truthy } from './expr';
import { knownNpcs } from './standing';
import type { BookDef, Expr, GameState, JournalEntry, JournalNote } from './types';

export interface JournalLead {
  id: string;
  text: string;
  resolved: boolean;
}

export interface JournalView {
  npcs: ReturnType<typeof knownNpcs>;
  /** Moves made this run, oldest first. */
  path: JournalEntry[];
  decisions: { id: string; text: string }[];
  discoveries: { id: string; text: string }[];
  leads: JournalLead[];
}

function holds(book: BookDef, state: GameState, expr: Expr): boolean {
  try {
    return truthy(evaluate(expr, { book, state }));
  } catch {
    return false;
  }
}

/**
 * Derives the journal from the current state, so it always matches the run being
 * played, including after undo, loading a save or playtest edits.
 */
export function journalView(book: BookDef, state: GameState): JournalView {
  const shown = (notes: JournalNote[] = []) =>
    notes.filter((note) => holds(book, state, note.cond));
  return {
    npcs: knownNpcs(book, state),
    path: state.journal ?? [],
    decisions: shown(book.journal?.decisions).map(({ id, text }) => ({ id, text })),
    discoveries: shown(book.journal?.discoveries).map(({ id, text }) => ({ id, text })),
    leads: shown(book.journal?.leads).map(({ id, text, until }) => ({
      id,
      text,
      resolved: !!until && holds(book, state, until),
    })),
  };
}
