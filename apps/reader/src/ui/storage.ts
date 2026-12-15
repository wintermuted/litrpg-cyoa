import {
  checkCampaignSave,
  checkSave,
  type BookDef,
  type CampaignDef,
  type CampaignSave,
  type GameState,
} from '@litrpg-cyoa/engine';

export const AUTOSAVE = 'auto';
export const AUTOSAVE_BACKUP = 'auto-backup';
export const SLOTS = ['1', '2', '3'];
export const MAX_UNDO = 50;
export const MAX_UNDO_BYTES = 512 * 1024;

export interface SaveEnvelope {
  savedAt: string;
  state: GameState;
  undo?: GameState[];
}

const key = (slug: string, slot: string) => `litrpg-cyoa:${slug}:${slot}`;

export function boundUndo(history: GameState[]): GameState[] {
  const bounded = history.slice(-MAX_UNDO);
  while (
    bounded.length &&
    new TextEncoder().encode(JSON.stringify(bounded)).length > MAX_UNDO_BYTES
  )
    bounded.shift();
  return bounded;
}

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

/** Save state and undo together so a partial write can never attach history to another run. */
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

interface EndingCollection {
  ids: string[];
  error?: string;
}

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

/** Returns raw, unvalidated save data. Pass `state` through checkSave() before using it. */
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

export function deleteSave(slug: string, slot: string): void {
  try {
    localStorage.removeItem(key(slug, slot));
  } catch {
    // Storage unavailable; nothing to delete.
  }
}

// Campaign saves live under their own prefix so they never collide with book saves.
const campaignKey = (slug: string, slot: 'auto' | 'backup') =>
  `litrpg-cyoa:campaign:${slug}:${slot}`;

export interface CampaignEnvelope {
  savedAt: string;
  save: CampaignSave;
  /** Undo history for the adventure in progress. */
  undo?: GameState[];
}

export interface CampaignLoad {
  save: CampaignSave | null;
  undo: GameState[];
  notice?: string;
  /** A stored save exists but could not be used; it has been copied to a backup. */
  unavailable?: boolean;
}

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

/** Reads and validates the campaign autosave. Damaged saves are copied to a backup slot. */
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

export function deleteCampaign(slug: string): void {
  try {
    localStorage.removeItem(campaignKey(slug, 'auto'));
  } catch {
    // Storage unavailable; nothing to delete.
  }
}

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
