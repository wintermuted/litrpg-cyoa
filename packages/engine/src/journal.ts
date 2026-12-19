import { evaluate, truthy } from './expr';
import { knownNpcs } from './standing';
import type { BookDef, Expr, GameState, JournalEntry, JournalNote } from './types';

/** A lead in the journal view. */
export interface JournalLead {
  /** The lead's id. */
  id: string;
  /** The lead's text. */
  text: string;
  /** Whether the lead's `until` condition holds. */
  resolved: boolean;
}

/** The journal as shown to the player. */
export interface JournalView {
  /** The NPCs the player knows, with their standing. */
  npcs: ReturnType<typeof knownNpcs>;
  /** Moves made this run, oldest first. */
  path: JournalEntry[];
  /** The decision notes whose conditions hold, in authored order. */
  decisions: { id: string; text: string }[];
  /** The discovery notes whose conditions hold, in authored order. */
  discoveries: { id: string; text: string }[];
  /** The leads whose conditions hold, in authored order. */
  leads: JournalLead[];
}

/** Returns whether an expression is truthy for the state, treating evaluation errors as false. */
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
