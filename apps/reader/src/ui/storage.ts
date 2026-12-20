import {
  checkCampaignSave,
  checkSave,
  type BookDef,
  type CampaignDef,
  type CampaignSave,
  type GameState,
} from '@litrpg-cyoa/engine';

/** The save slot the reader writes after every move. */
export const AUTOSAVE = 'auto';
/** The save slot that keeps a copy of an autosave that couldn't be restored. */
export const AUTOSAVE_BACKUP = 'auto-backup';
/** The manual save slots, in the order they are shown. */
export const SLOTS = ['1', '2', '3'];
/** The most undo steps kept in a save. */
export const MAX_UNDO = 50;
/** The largest saved undo history, in bytes of UTF-8 JSON. */
export const MAX_UNDO_BYTES = 512 * 1024;

/** A book save as stored in local storage. */
export interface SaveEnvelope {
  /** When the save was written, as an ISO 8601 timestamp. */
  savedAt: string;
  /** The saved game. Unvalidated until passed through `checkSave`. */
  state: GameState;
  /** Earlier states for undo, oldest first. Left out when no history was saved. */
  undo?: GameState[];
}

/** Returns the local storage key for a book's save slot or ending collection. */
const key = (slug: string, slot: string) => `litrpg-cyoa:${slug}:${slot}`;

/**
 * Returns the newest undo states that fit within {@link MAX_UNDO} steps and
 * {@link MAX_UNDO_BYTES}, dropping the oldest first. Doesn't change `history`.
 */
export function boundUndo(history: GameState[]): GameState[] {
  const bounded = history.slice(-MAX_UNDO);
  while (
    bounded.length &&
    new TextEncoder().encode(JSON.stringify(bounded)).length > MAX_UNDO_BYTES
  )
    bounded.shift();
  return bounded;
}

/**
 * Returns the valid states from saved undo data, bounded like {@link boundUndo}. Invalid or
 * damaged entries are dropped one by one.
 *
 * @param book - The book the states belong to.
 * @param data - The saved undo history. Anything other than an array gives no history.
 */
export function restoreUndo(book: BookDef, data: unknown): GameState[] {
  if (!Array.isArray(data)) return [];
  const valid: GameState[] = [];
  for (const entry of data.slice(-MAX_UNDO)) {
    try {
      const result = checkSave(book, entry);
      if (result.ok) valid.push(result.state);
    } catch {
      // Older or damaged snapshots may throw during validation; discard only that entry.
    }
  }
  return boundUndo(valid);
}

/**
 * Writes the autosave, with state and undo together so a partial write can never attach
 * history to another run. Falls back to saving without undo if the full save doesn't fit.
 *
 * @returns A notice to show the reader if undo or the whole save could not be stored, otherwise
 *   `undefined`.
 */
export function writeAutosave(
  slug: string,
  state: GameState,
  history: GameState[],
): string | undefined {
  const undo = boundUndo(history);
  if (writeSave(slug, AUTOSAVE, state, undo)) return;
  if (writeSave(slug, AUTOSAVE, state)) {
    return 'Your run was saved, but undo history could not be saved. Undo is available for this visit only.';
  }
  return 'Could not autosave to browser storage. Your run and undo history are available for this visit only. Export a save before closing.';
}

/**
 * Creates an autosaver for a book whose latest storage error can be watched with
 * `useSyncExternalStore`.
 *
 * @returns An object with `write`, which autosaves a state and its undo history, and
 *   `subscribe` and `getSnapshot`, which report the notice from the last write, or `undefined`
 *   when it succeeded.
 */
export function createAutosaver(slug: string) {
  let error: string | undefined;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => error,
    write: (state: GameState, history: GameState[]) => {
      const nextError = writeAutosave(slug, state, history);
      if (nextError === error) return;
      error = nextError;
      for (const listener of listeners) listener();
    },
  };
}

/** The endings a reader has found in a book. */
interface EndingCollection {
  /** The passage ids of the endings found. */
  ids: string[];
  /** A notice to show when the collection couldn't be read or saved. Left out otherwise. */
  error?: string;
}

/** Returns the endings found in a book, from local storage. */
export function readEndings(slug: string): EndingCollection {
  try {
    const raw = localStorage.getItem(key(slug, 'endings'));
    if (raw === null) return { ids: [] };
    const ids: unknown = JSON.parse(raw);
    if (Array.isArray(ids) && ids.every((id) => typeof id === 'string')) return { ids };
    return { ids: [], error: 'The saved ending collection is damaged.' };
  } catch (error) {
    return {
      ids: [],
      error:
        error instanceof SyntaxError
          ? 'The saved ending collection is damaged.'
          : 'Browser storage is unavailable. Endings can only be tracked for this visit.',
    };
  }
}

/**
 * Adds endings to a book's collection and saves it to local storage. When the stored collection
 * is damaged it is left alone and the error is returned.
 *
 * @param slug - The book's slug.
 * @param passage - The ending just reached.
 * @param known - Endings already known this visit, saved too in case storage was unavailable.
 * @returns The updated collection.
 */
export function recordEnding(slug: string, passage: string, known: string[]): EndingCollection {
  const saved = readEndings(slug);
  const ids = [...new Set([...saved.ids, ...known, passage])];
  if (saved.error) return { ids, error: saved.error };
  try {
    localStorage.setItem(key(slug, 'endings'), JSON.stringify(ids));
    return { ids };
  } catch {
    return { ids, error: 'Could not save your ending collection to browser storage.' };
  }
}

/**
 * Writes a book save to a slot in local storage.
 *
 * @param slug - The book's slug.
 * @param slot - The slot to write, such as {@link AUTOSAVE} or one of {@link SLOTS}.
 * @param state - The game to save.
 * @param undo - The undo history to save with it. Defaults to none.
 * @returns Whether the save was written.
 */
export function writeSave(
  slug: string,
  slot: string,
  state: GameState,
  undo?: GameState[],
): boolean {
  try {
    const envelope: SaveEnvelope = { savedAt: new Date().toISOString(), state, undo };
    localStorage.setItem(key(slug, slot), JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns raw, unvalidated save data. Pass `state` through checkSave() before using it.
 *
 * @returns The save, or `null` when the slot is empty, unreadable or has no state.
 */
export function readSave(slug: string, slot: string): SaveEnvelope | null {
  try {
    const raw = localStorage.getItem(key(slug, slot));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveEnvelope;
    return parsed && typeof parsed === 'object' && parsed.state ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Returns a book's progress for the library card, from its saves and ending collection.
 *
 * @returns The run to resume (the autosave, or else the newest unfinished save), whether a save
 *   couldn't be used, the endings `found` out of `total`, and a storage `error`, if any. Kids'
 *   books only check the autosave and have no ending counts.
 */
export function readLibraryProgress(book: BookDef) {
  const runs: { slot: string; state: GameState; savedAt: string }[] = [];
  let unavailableSave = false;
  for (const slot of book.audience === 'kids' ? [AUTOSAVE] : [AUTOSAVE, ...SLOTS]) {
    const save = readSave(book.slug, slot);
    if (!save) continue;
    try {
      const result = checkSave(book, save.state);
      if (!result.ok) {
        unavailableSave = true;
      } else if (!result.state.scene.ending) {
        runs.push({ slot, state: result.state, savedAt: save.savedAt });
      }
    } catch {
      unavailableSave = true;
    }
  }
  // Prefer the autosave; otherwise resume the most recently saved active slot.
  const resume =
    runs.find((run) => run.slot === AUTOSAVE) ??
    runs.sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0))[0];
  const endings =
    book.audience !== 'kids' && book.endings?.length ? readEndings(book.slug) : { ids: [] };
  const total = book.audience === 'kids' ? 0 : (book.endings?.length ?? 0);
  const found =
    book.audience === 'kids'
      ? 0
      : (book.endings?.filter((ending) => endings.ids.includes(ending.passage)).length ?? 0);
  return {
    resume,
    unavailableSave,
    found,
    total,
    error: endings.error,
  };
}

/** Deletes a book's save slot from local storage. Does nothing if storage is unavailable. */
export function deleteSave(slug: string, slot: string): void {
  try {
    localStorage.removeItem(key(slug, slot));
  } catch {
    // Storage unavailable; nothing to delete.
  }
}

/**
 * Returns the local storage key for a campaign save slot. Campaign saves live under their own
 * prefix so they never collide with book saves.
 */
const campaignKey = (slug: string, slot: 'auto' | 'backup') =>
  `litrpg-cyoa:campaign:${slug}:${slot}`;

/** A campaign save as stored in local storage. */
export interface CampaignEnvelope {
  /** When the save was written, as an ISO 8601 timestamp. */
  savedAt: string;
  /** The campaign progress. */
  save: CampaignSave;
  /** Undo history for the adventure in progress. Left out when it couldn't be saved. */
  undo?: GameState[];
}

/** The result of {@link readCampaign}. */
export interface CampaignLoad {
  /** The validated campaign progress, or `null` when there is none to use. */
  save: CampaignSave | null;
  /** The undo history for the adventure in progress, or empty. */
  undo: GameState[];
  /** A message to show the reader about the load. Left out when there is nothing to say. */
  notice?: string;
  /** A stored save exists but could not be used; it has been copied to a backup. */
  unavailable?: boolean;
}

/**
 * Writes a campaign envelope, or a damaged value being backed up, to a slot in local storage.
 *
 * @returns Whether it was written.
 */
function writeCampaignEnvelope(
  slug: string,
  slot: 'auto' | 'backup',
  envelope: CampaignEnvelope | unknown,
): boolean {
  try {
    localStorage.setItem(campaignKey(slug, slot), JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/** Saves campaign progress with bounded undo; returns a notice if storage failed. */
export function writeCampaign(
  slug: string,
  save: CampaignSave,
  history: GameState[] = [],
): string | undefined {
  const savedAt = new Date().toISOString();
  const undo = save.current ? boundUndo(history) : [];
  if (writeCampaignEnvelope(slug, 'auto', { savedAt, save, undo })) return;
  if (writeCampaignEnvelope(slug, 'auto', { savedAt, save })) {
    return 'Your campaign was saved, but undo history could not be saved. Undo is available for this visit only.';
  }
  return 'Could not save your campaign to browser storage. Progress is available for this visit only.';
}

/**
 * Reads and validates the campaign autosave. Damaged saves are copied to a backup slot unless
 * the `backup` option is `false`; it defaults to `true`.
 *
 * @param campaign - The campaign to load.
 * @param books - The compiled books, used to validate the save and its undo history.
 */
export function readCampaign(
  campaign: CampaignDef,
  books: BookDef[],
  { backup = true } = {},
): CampaignLoad {
  let raw: string | null;
  try {
    raw = localStorage.getItem(campaignKey(campaign.slug, 'auto'));
  } catch {
    return {
      save: null,
      undo: [],
      notice: 'Browser storage is unavailable. Campaign progress lasts for this visit only.',
    };
  }
  if (!raw) return { save: null, undo: [] };
  let envelope: Partial<CampaignEnvelope> | null = null;
  try {
    envelope = JSON.parse(raw) as Partial<CampaignEnvelope>;
  } catch {
    // Treated as damaged below.
  }
  let result: ReturnType<typeof checkCampaignSave>;
  try {
    result = checkCampaignSave(campaign, books, envelope?.save);
  } catch (error) {
    result = { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
  if (!result.ok) {
    if (backup) writeCampaignEnvelope(campaign.slug, 'backup', envelope ?? raw);
    return {
      save: null,
      undo: [],
      unavailable: true,
      notice: `Your campaign couldn't be restored and was kept as a backup. ${result.reason}`,
    };
  }
  const current = result.save.current;
  const adventure = current && campaign.adventures.find((entry) => entry.id === current.adventure);
  const book = adventure && books.find((entry) => entry.slug === adventure.book);
  return {
    save: result.save,
    undo: book ? restoreUndo(book, envelope?.undo) : [],
    ...(result.warning ? { notice: result.warning } : {}),
  };
}

/** Deletes a campaign's autosave from local storage. Does nothing if storage is unavailable. */
export function deleteCampaign(slug: string): void {
  try {
    localStorage.removeItem(campaignKey(slug, 'auto'));
  } catch {
    // Storage unavailable; nothing to delete.
  }
}

/**
 * Returns a campaign's progress for the library card, without backing up a damaged save.
 *
 * @returns Whether it was `started`, whether the save is `unavailable`, the `current`
 *   adventure, and how many visible adventures are `completed` or `closed` out of `total`.
 *   Hidden adventures count only once they are available or completed.
 */
export function readCampaignProgress(campaign: CampaignDef, books: BookDef[]) {
  const { save, unavailable } = readCampaign(campaign, books, { backup: false });
  const visible = campaign.adventures.filter((adventure) => {
    const status = save?.adventures[adventure.id]?.status;
    return !adventure.hidden || status === 'available' || status === 'completed';
  });
  const count = (status: string) =>
    visible.filter((adventure) => save?.adventures[adventure.id]?.status === status).length;
  return {
    started: !!save,
    unavailable: !!unavailable,
    current: save?.current,
    completed: count('completed'),
    closed: count('closed'),
    total: visible.length,
  };
}
