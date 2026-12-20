import type { BookDef, GameState } from './types';

/**
 * Returns an NPC's current standing: the saved value if there is one, otherwise the authored
 * starting standing, otherwise 0.
 *
 * @throws `Error` if the book has no NPC with the id.
 */
export function npcStanding(
  book: Pick<BookDef, 'npcs'>,
  state: Pick<GameState, 'standing'>,
  id: string,
): number {
  const npc = book.npcs?.find((entry) => entry.id === id);
  if (!npc) throw new Error(`Unknown NPC '${id}'`);
  return state.standing && Object.hasOwn(state.standing, id)
    ? state.standing[id]
    : (npc.standing ?? 0);
}

/**
 * Returns the NPCs the player knows, with their standing and threshold label, derived from the
 * current save so it stays correct after undo. An NPC is known if it has an authored starting
 * standing or a saved one. Values below every threshold get the lowest label.
 */
export function knownNpcs(book: BookDef, state: Pick<GameState, 'standing'>) {
  return (book.npcs ?? [])
    .filter((npc) => npc.standing !== undefined || Object.hasOwn(state.standing ?? {}, npc.id))
    .map((npc) => {
      const value = npcStanding(book, state, npc.id);
      const thresholds = Object.entries(npc.thresholds).sort((a, b) => a[1] - b[1]);
      const label =
        thresholds.filter(([, minimum]) => value >= minimum).at(-1)?.[0] ?? thresholds[0][0];
      return { id: npc.id, name: npc.name, standing: value, label };
    });
}
