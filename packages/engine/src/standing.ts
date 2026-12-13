import type { BookDef, GameState } from './types';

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

/** Derive known relationships from the current save, including after undo. */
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
